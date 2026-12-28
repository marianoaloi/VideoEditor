import type { PointerEvent, Ref, WheelEvent } from 'react'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import { SpectrogramBox, SpectrogramImg } from './SoundCutterScreen.styled'

interface SpectrogramProps {
  status: 'idle' | 'loading' | 'ready' | 'error'
  imageUrl: string | null
  error: string | null
  scrubRef?: Ref<HTMLDivElement>
  onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void
  onPointerMove?: (event: PointerEvent<HTMLDivElement>) => void
  onPointerUp?: (event: PointerEvent<HTMLDivElement>) => void
  onWheel?: (event: WheelEvent<HTMLDivElement>) => void
}

/**
 * The whole-file spectrogram image; the range slider sits right below it, time-aligned.
 * Dragging across it scrubs playback (like the video Cutter's video box); the wheel seeks
 * (Video Triage's convention).
 */
export function Spectrogram({
  status,
  imageUrl,
  error,
  scrubRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onWheel
}: SpectrogramProps) {
  if (status === 'error') {
    return (
      <SpectrogramBox>
        <Typography variant="body2" color="error.light">
          {error ?? 'Could not render the spectrogram'}
        </Typography>
      </SpectrogramBox>
    )
  }
  if (status !== 'ready' || imageUrl === null) {
    return (
      <SpectrogramBox>
        <CircularProgress size={20} aria-label="Rendering the spectrogram" />
      </SpectrogramBox>
    )
  }
  return (
    <SpectrogramBox
      ref={scrubRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onWheel={onWheel}
    >
      <SpectrogramImg src={imageUrl} alt="Audio spectrogram" draggable={false} />
    </SpectrogramBox>
  )
}

export default Spectrogram
