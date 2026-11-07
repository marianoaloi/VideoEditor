import { describe, expect, it, vi } from 'vitest'
import type { Box } from '@shared/domain/recognition'
import { createRecognitionInferenceTasks, type PredictProgress } from './batch'
import type { InferenceEngine } from './engine'

const engine: InferenceEngine = { inputSize: 640, predict: async () => [] }

function box(path: string): Box {
  return { id: path, classId: 0, cx: 0.5, cy: 0.5, w: 0.1, h: 0.1, confidence: 0.9, source: 'ai' }
}

describe('createRecognitionInferenceTasks', () => {
  it('predicts every path and reports the final progress event', async () => {
    const progress: PredictProgress[] = []
    const tasks = createRecognitionInferenceTasks({
      emit: (p) => progress.push(p),
      predictImage: async (_engine, path) => [box(path)]
    })
    const result = await tasks.predict('t1', ['/a.png', '/b.png'], engine)
    expect(result).toMatchObject({ taskId: 't1', done: 2, failed: 0, cancelled: false })
    expect(Object.keys(result.boxesByPath).sort()).toEqual(['/a.png', '/b.png'])
    expect(progress.at(-1)).toMatchObject({ done: 2, total: 2 })
  })

  it('counts a failed prediction without aborting the rest of the batch', async () => {
    const tasks = createRecognitionInferenceTasks({
      emit: () => {},
      predictImage: async (_engine, path) => {
        if (path === '/bad.png') throw new Error('boom')
        return [box(path)]
      }
    })
    const result = await tasks.predict('t1', ['/good.png', '/bad.png'], engine)
    expect(result.done).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.boxesByPath).toEqual({ '/good.png': [box('/good.png')] })
  })

  it('cancel aborts a running batch; cancelled paths are not reported as failed', async () => {
    let started = 0
    const release = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))
    const tasks = createRecognitionInferenceTasks({
      emit: () => {},
      predictImage: async (_engine, path) => {
        started += 1
        await release()
        return [box(path)]
      }
    })
    const promise = tasks.predict('t1', ['/a.png', '/b.png', '/c.png', '/d.png'], engine)
    tasks.cancel('t1')
    const result = await promise
    expect(result.cancelled).toBe(true)
    expect(result.failed).toBe(0)
    expect(started).toBeGreaterThan(0)
  })

  it('refuses to start a second batch under the same taskId while one is running', async () => {
    let resolveFirst: (() => void) | undefined
    const tasks = createRecognitionInferenceTasks({
      emit: () => {},
      predictImage: () => new Promise((resolve) => (resolveFirst = () => resolve([])))
    })
    const first = tasks.predict('t1', ['/a.png'], engine)
    await expect(tasks.predict('t1', ['/b.png'], engine)).rejects.toMatchObject({
      code: 'CONFLICT'
    })
    resolveFirst?.()
    await first
  })

  it('uses vi.fn to confirm predictImage is called once per path', async () => {
    const predictImage = vi.fn(async (_engine: InferenceEngine, path: string) => [box(path)])
    const tasks = createRecognitionInferenceTasks({ emit: () => {}, predictImage })
    await tasks.predict('t1', ['/a.png', '/b.png', '/c.png'], engine)
    expect(predictImage).toHaveBeenCalledTimes(3)
  })
})
