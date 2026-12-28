/** The cell pair of one member: thumbnail (picture cell) and info cell (duplicates-thumbs.md §8.3). */
import Typography from '@mui/material/Typography'
import { useEffect, useState } from 'react'
import { formatSize } from '@shared/core/timeFormat'
import type { HashKind } from '@shared/domain/hash'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import { call } from '../../app/api'
import { difBadge, type FileFacts, type TableMember } from './grouping'
import { BlockCaption, DifLabel, InfoBox, PictureCellBox, Thumbnail } from './MemberCells.styled'

export const DEFAULT_CELL = 310
export const INFO_WIDTH = 300

function splitPath(path: string): { dir: string; name: string } {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf(String.fromCharCode(92)))
  return index < 0 ? { dir: '', name: path } : { dir: path.slice(0, index), name: path.slice(index + 1) }
}

/** Video thumbnail: the cached 4x4 mosaic (`media:mosaic`); failures are shown, never cached. */
function useMosaicUrl(path: string, enabled: boolean): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false })
  useEffect(() => {
    if (!enabled) return undefined
    let cancelled = false
    call('media:mosaic', { path })
      .then((ref) => {
        if (!cancelled) setState({ url: ref.url, failed: false })
      })
      .catch(() => {
        if (!cancelled) setState({ url: null, failed: true })
      })
    return () => {
      cancelled = true
    }
  }, [path, enabled])
  return state
}

export function PictureCell(props: { member: TableMember; kind: HashKind; size: number }) {
  const { member, kind, size } = props
  const isImage = kind === 'image'
  const mosaic = useMosaicUrl(member.path, !isImage)
  const src = isImage ? toMediaUrl(member.path) : mosaic.url
  return (
    <PictureCellBox $size={size}>
      {src === null ? (
        <Typography variant="caption" color={mosaic.failed ? 'error' : 'text.secondary'}>
          {mosaic.failed ? 'No thumbnail' : 'Loading...'}
        </Typography>
      ) : (
        <Thumbnail
          src={src}
          alt={splitPath(member.path).name}
          loading="lazy"
          draggable={false}
          $size={size}
          $fill={isImage}
        />
      )}
    </PictureCellBox>
  )
}

function DifSlot(props: { firstSize: number; size: number }) {
  const badge = difBadge(props.firstSize, props.size)
  if (badge.kind === 'none') return null
  if (badge.kind === 'blue') return <DifLabel $tone="blue">DIF</DifLabel>
  return (
    <DifLabel $tone="red">
      DIF <span data-testid="dif-percent">{badge.percent}%</span>
    </DifLabel>
  )
}

export function InfoCell(props: {
  member: TableMember
  kind: HashKind
  facts: FileFacts | null | undefined
  firstSize: number
  height: number
}) {
  const { member, kind, facts, firstSize, height } = props
  const { dir, name } = splitPath(member.path)
  const isImage = kind === 'image'
  return (
    <InfoBox $width={INFO_WIDTH} $height={height} $isImage={isImage}>
      {isImage ? (
        <>
          <Typography variant="h6" component="h3">
            {facts ? `(${facts.height}, ${facts.width}, 3)` : 'Empty'}
          </Typography>
          <Typography variant="body2">{name}</Typography>
          <BlockCaption variant="caption">{member.row.root}</BlockCaption>
          <BlockCaption variant="caption">{member.value}</BlockCaption>
          <Typography variant="body2">{formatSize(member.row.sizeFile)}</Typography>
          <DifSlot firstSize={firstSize} size={member.row.sizeFile} />
        </>
      ) : (
        <>
          <Typography variant="h6" component="h3">{facts?.hasAudio === true ? 'AA' : 'NA'}</Typography>
          <Typography variant="body2">
            {facts ? `${facts.bitrateKbps}K ${facts.width}X${facts.height}` : '...'}
          </Typography>
          <BlockCaption variant="caption">{member.value}</BlockCaption>
          <Typography variant="body2">{name}</Typography>
          <BlockCaption variant="caption">{dir}</BlockCaption>
          <Typography variant="body2">{formatSize(facts?.sizeBytes ?? member.row.sizeFile)}</Typography>
        </>
      )}
    </InfoBox>
  )
}
