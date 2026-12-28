import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box"
import { ANIMATED_STATUS_COLOR } from "./logic"

export const Root = styled(Box)`
    display: flex;
    flex-direction: column;
    height: 100%;
`

export const StatusLine = styled(Box)<{ $animated?: boolean }>(({ theme, $animated }) => `
    padding: ${theme.spacing(0.5, 1)};
    white-space: pre;
    overflow: hidden;
    text-overflow: ellipsis;
    ${$animated ? `background-color: ${ANIMATED_STATUS_COLOR}; color: #000;` : ''}
`)

export const MainStrip = styled(Box)(({ theme }) => `
    flex: 1;
    min-height: 0;
    display: flex;
    gap: ${theme.spacing(0.5)};
    padding: ${theme.spacing(0.5)};
    overflow: hidden;
`)

/** One slot of the main strip: wraps a tile so auto-advance can slide it (FLIP), without
 * `ImageTile` itself knowing about the animation. */
export const TileSlot = styled(Box)`
    flex: 1;
    min-width: 0;
    display: flex;
`

export const HistoryRow = styled(Box)(({ theme }) => `
    display: flex;
    gap: ${theme.spacing(1)};
    padding: ${theme.spacing(0.5)};
`)

export const HistoryColumn = styled(Box)`
    flex: 1;
    min-width: 0;
`

export const HistoryGrid = styled(Box)(({ theme }) => `
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: ${theme.spacing(0.5)};
    height: 180px;
`)
