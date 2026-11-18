import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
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

export const MainRow = styled(Box)(({ theme }) => `
    display: flex;
    gap: ${theme.spacing(1)};
    flex: 1;
    min-height: 0;
`)

export const PlayerColumn = styled(Box)(({ theme }) => `
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    gap: ${theme.spacing(1)};
`)

export const VideoBox = styled(Box)`
    flex: 1;
    min-height: 120px;
    background-color: #000;
    position: relative;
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

export const RangesColumn = styled(Box)`
    width: 380px;
    min-height: 0;
    display: flex;
    flex-direction: column;
`
