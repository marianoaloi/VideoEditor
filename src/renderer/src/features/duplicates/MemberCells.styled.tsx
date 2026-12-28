import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export const PictureCellBox = styled(Box)<{ $size: number }>`
    width: ${(p) => p.$size}px;
    height: ${(p) => p.$size}px;
    flex: none;
    display: grid;
    place-items: center;
`

export const Thumbnail = styled('img')<{ $size: number; $fill: boolean }>`
    width: ${(p: { $size: number }) => p.$size - 10}px;
    height: ${(p: { $size: number }) => p.$size - 10}px;
    object-fit: ${(p: { $fill: boolean }) => (p.$fill ? 'fill' : 'contain')};
`

export const DifLabel = styled(Typography)<{ $tone: 'blue' | 'red' }>`
    font-weight: 700;
    color: ${(p) => (p.$tone === 'blue' ? '#0d47a1' : '#c62828')};
`

export const BlockCaption = styled(Typography)`
    display: block;
`

export const InfoBox = styled(Box)<{ $width: number; $height: number; $isImage: boolean }>(
  ({ theme, $width, $height, $isImage }) => `
    width: ${$width}px;
    height: ${$height}px;
    flex: none;
    padding: ${theme.spacing(1)};
    overflow: auto;
    word-break: break-all;
    ${$isImage ? 'background-color: #fff59d; color: #0d1b6b;' : ''}
`
)
