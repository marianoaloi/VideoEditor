import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export const ScrollContainer = styled(Box)`
    flex: 1;
    overflow: auto;
    min-height: 0;
`

export const EmptyMessage = styled(Typography)(({ theme }) => `
    padding: ${theme.spacing(2)};
`)

export const VirtualSpacer = styled(Box)<{ $height: number }>`
    height: ${(p) => p.$height}px;
    position: relative;
    min-width: max-content;
`

export const RowBox = styled(Box)<{ $height: number }>`
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    height: ${(p) => p.$height}px;
`

export const MemberCellBox = styled(Box)<{ $width: number; $height: number; $selected: boolean }>(
  ({ theme, $width, $height, $selected }) => `
    display: flex;
    width: ${$width}px;
    height: ${$height}px;
    cursor: pointer;
    border: 2px solid ${$selected ? theme.palette.primary.main : theme.palette.divider};
    background-color: ${$selected ? theme.palette.action.selected : 'transparent'};
`
)
