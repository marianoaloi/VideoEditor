/**
 * Plain `<audio>` on `media://` (no zoom, no ADR-004 transcode fallback: unlike video, the
 * supported audio formats play directly in Chromium, so there is nothing to fall back to).
 */
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { toMediaUrl } from '@shared/ipc/mediaUrl'

export interface AudioPlayerHandle {
  play(): void
  pause(): void
  toggle(): void
  seekToMs(ms: number): void
  getPositionMs(): number
}

export interface AudioPlayerProps {
  path: string
  volume: number
  muted: boolean
  onPosition(ms: number): void
  onDuration(ms: number): void
  onPlayingChange(playing: boolean): void
  onEnded?(): void
  onError?(message: string): void
  ref?: Ref<AudioPlayerHandle>
}

export function AudioPlayer(props: AudioPlayerProps) {
  const { path, volume, muted, onDuration, ref } = props
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const el = audioRef.current
    if (el === null) return
    el.volume = Math.min(1, Math.max(0, volume))
    el.muted = muted
  }, [volume, muted])

  const reportDuration = (): void => {
    const el = audioRef.current
    if (el !== null && Number.isFinite(el.duration) && el.duration > 0) {
      onDuration(Math.round(el.duration * 1000))
    }
  }

  const emitPosition = (): void => {
    const el = audioRef.current
    if (el !== null) latest.current.onPosition(Math.round(el.currentTime * 1000))
  }

  useImperativeHandle(ref, () => ({
    play: () => {
      const result = audioRef.current?.play()
      result?.catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        latest.current.onError?.(error instanceof Error ? error.message : 'Playback was refused')
      })
    },
    pause: () => audioRef.current?.pause(),
    toggle: () => {
      const el = audioRef.current
      if (el === null) return
      if (el.paused) {
        const result = el.play()
        result.catch(() => undefined)
      } else {
        el.pause()
      }
    },
    seekToMs: (ms: number) => {
      const el = audioRef.current
      if (el === null) return
      el.currentTime = Math.max(0, ms) / 1000
      emitPosition()
    },
    getPositionMs: () => Math.round((audioRef.current?.currentTime ?? 0) * 1000)
  }))

  return (
    <audio
      ref={audioRef}
      src={toMediaUrl(path)}
      preload="auto"
      onLoadedMetadata={reportDuration}
      onDurationChange={reportDuration}
      onTimeUpdate={emitPosition}
      onSeeked={emitPosition}
      onPlay={() => latest.current.onPlayingChange(true)}
      onPause={() => latest.current.onPlayingChange(false)}
      onEnded={() => latest.current.onEnded?.()}
      onError={() => latest.current.onError?.('The audio could not be played')}
    />
  )
}

export default AudioPlayer
