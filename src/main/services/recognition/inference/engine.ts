/**
 * The ONNX inference backend. `onnxruntime-node` is imported ONLY here — a deliberate ADR-007
 * deviation (pure TypeScript over native deps): the user chose in-process ONNX over a Python
 * sidecar, so this file contains the one unavoidable native dependency. Swapping backends later
 * (WASM, a sidecar, ...) means touching only this file, never `predict.ts`/`batch.ts`.
 */
import * as ort from 'onnxruntime-node'
import { appError } from '../../../ipc/errors'

export interface RawDetection {
  readonly classId: number
  readonly confidence: number
  /** Pixel-space center/size in the letterboxed input (`inputSize` x `inputSize`). */
  readonly cx: number
  readonly cy: number
  readonly w: number
  readonly h: number
}

export interface InferenceEngine {
  readonly inputSize: number
  predict(letterboxed: Float32Array): Promise<RawDetection[]>
}

const MODEL_INPUT_SIZE = 640
const CONFIDENCE_THRESHOLD = 0.25

/** Decodes a YOLOv5-exported ONNX output: `[1, N, 5 + numClasses]` (xywh, objectness, class scores). */
function decodeYoloOutput(data: Float32Array, dims: readonly number[]): RawDetection[] {
  const numBoxes = dims[1] ?? 0
  const numAttrs = dims[2] ?? 0
  const numClasses = numAttrs - 5
  const detections: RawDetection[] = []
  for (let i = 0; i < numBoxes; i += 1) {
    const base = i * numAttrs
    const objectness = data[base + 4] ?? 0
    if (objectness < CONFIDENCE_THRESHOLD) continue
    let bestClass = 0
    let bestScore = 0
    for (let c = 0; c < numClasses; c += 1) {
      const score = data[base + 5 + c] ?? 0
      if (score > bestScore) {
        bestScore = score
        bestClass = c
      }
    }
    const confidence = objectness * bestScore
    if (confidence < CONFIDENCE_THRESHOLD) continue
    detections.push({
      classId: bestClass,
      confidence,
      cx: data[base] ?? 0,
      cy: data[base + 1] ?? 0,
      w: data[base + 2] ?? 0,
      h: data[base + 3] ?? 0
    })
  }
  return detections
}

/** Loads a YOLOv5-exported `.onnx` model (`yolov5 export.py --include onnx`). */
export async function loadOnnxEngine(modelPath: string): Promise<InferenceEngine> {
  const session = await ort.InferenceSession.create(modelPath).catch((cause: unknown) => {
    throw appError('NOT_FOUND', `Could not load the ONNX model: ${modelPath}`, {
      path: modelPath,
      cause: String(cause)
    })
  })
  const inputName = session.inputNames[0]
  if (inputName === undefined) throw appError('VALIDATION', `Model has no input: ${modelPath}`)

  return {
    inputSize: MODEL_INPUT_SIZE,
    async predict(letterboxed) {
      const tensor = new ort.Tensor('float32', letterboxed, [
        1,
        3,
        MODEL_INPUT_SIZE,
        MODEL_INPUT_SIZE
      ])
      const outputs = await session.run({ [inputName]: tensor })
      const outputName = session.outputNames[0]
      const output = outputName === undefined ? undefined : outputs[outputName]
      if (output === undefined) return []
      return decodeYoloOutput(output.data as Float32Array, output.dims)
    }
  }
}
