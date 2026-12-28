import { styled } from '@mui/material/styles'
import Box, { type BoxProps } from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export const Screen = styled(Box)(({ theme }) => `
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    padding: ${theme.spacing(1)};
    gap: ${theme.spacing(1)};
`)

export const EmptyState = styled(Typography)(({ theme }) => `
    padding: ${theme.spacing(4)};
    text-align: center;
`)

export const Workspace = styled(Box)(({ theme }) => `
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    gap: ${theme.spacing(1)};
`)

export const SpectrogramBox = styled(Box)`
    min-height: 140px;
    background-color: #000;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: ew-resize;
`

export const SpectrogramImg = styled('img')`
    width: 100%;
    height: 140px;
    object-fit: fill;
    display: block;
`

export const ControlsRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(2)};
    flex-wrap: wrap;
`)

export const VolumeLabel = styled(Typography)`
    font-family: monospace;
    min-width: 48px;
    cursor: ns-resize;
`

export const RangesSection = styled(Box)`
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
`

export const Toolbar = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
    padding: ${theme.spacing(0.5)} 0;
`)

export const PathLabel = styled(Typography)`
    flex: 1;
    min-width: 0;
`

export const PlanList = styled(Box)<BoxProps>(({ theme }) => `
    margin: ${theme.spacing(1)} 0;
    padding-left: ${theme.spacing(3)};
    font-family: monospace;
    font-size: 0.85em;
`)
