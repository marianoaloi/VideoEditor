/**
 * One picture cell. Shows the original through `media://`; a decode error or a format the browser
 * cannot draw switches to the converted preview (original untouched, badge), and if that fails
 * too a placeholder with the file name (the item stays triageable).
 */
import { useEffect, useState, type MouseEvent } from 'react'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import type { TriageItem } from '../../app/triage/triageCore'
import { FileNameLabel, PreviewChip, TileImage, TileRoot } from './ImageTile.styled'
import { needsConvertedPreview } from './logic'
import { requestPreview } from './preview'

type Source = { kind: 'original' } | { kind: 'preview'; url: string } | { kind: 'failed' }

interface Props {
  item: TriageItem
  onLeftClick?: () => void
  onRightClick?: () => void
  /** Middle (wheel) click: zoom this picture. */
  onMiddleClick?: () => void
  /** The pointer entering the tile, e.g. to check a modifier key (Shift) and zoom. */
  onMouseEnter?: (event: MouseEvent) => void
  minHeight?: number
}

export default function ImageTile({ item, onLeftClick, onRightClick, onMiddleClick, onMouseEnter, minHeight = 80 }: Props) {
  const direct = !needsConvertedPreview(item.name)
  const [source, setSource] = useState<Source>(direct ? { kind: 'original' } : { kind: 'failed' })

  const convert = (force: boolean): void => {
    void requestPreview(item.path, force).then((preview) => {
      setSource(preview === null ? { kind: 'failed' } : { kind: 'preview', url: preview.url })
    })
  }

  useEffect(() => {
    setSource(direct ? { kind: 'original' } : { kind: 'failed' })
    if (!direct) convert(false)
    // Reset when the file or its edit version changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.path, item.version])

  const handle = (event: MouseEvent, action?: () => void): void => {
    event.preventDefault()
    action?.()
  }
  const url = source.kind === 'preview' ? source.url : toMediaUrl(item.path, { version: item.version })

  return (
    <TileRoot
      data-testid="image-tile"
      onClick={(e) => handle(e, onLeftClick)}
      onContextMenu={(e) => handle(e, onRightClick)}
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault() // stop the browser's middle-click autoscroll
      }}
      onAuxClick={(e) => {
        if (e.button === 1) handle(e, onMiddleClick)
      }}
      onMouseEnter={onMouseEnter}
      $minHeight={minHeight}
    >
      {source.kind === 'failed' ? (
        <FileNameLabel variant="caption" noWrap>
          {item.name}
        </FileNameLabel>
      ) : (
        <TileImage
          src={url}
          alt={item.name}
          draggable={false}
          onError={() => {
            if (source.kind === 'original') convert(true)
            else setSource({ kind: 'failed' })
          }}
        />
      )}
      {source.kind === 'preview' && (
        <PreviewChip size="small" label="preview, original untouched" />
      )}
    </TileRoot>
  )
}
