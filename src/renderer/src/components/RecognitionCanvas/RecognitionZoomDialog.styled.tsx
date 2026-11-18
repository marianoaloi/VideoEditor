import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Slider from '@mui/material/Slider'
import Typography, { type TypographyProps } from '@mui/material/Typography'

export const DialogRoot = styled(Box)(({ theme }) => `
    display: flex;
    flex-direction: column;
    height: 100%;
    background-color: ${theme.palette.background.default};
`)

export const HeaderRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    padding: ${theme.spacing(0.5, 2)};
    gap: ${theme.spacing(1)};
`)

export const TitleText = styled(Typography)`
    flex: 1;
`

export const KeyCollisionWarning = styled(Typography)(({ theme }) => `
    padding-left: ${theme.spacing(2)};
    padding-right: ${theme.spacing(2)};
`)

export const StageArea = styled(Box)`
    flex: 1;
    min-height: 0;
    position: relative;
`

export const OverlayContainer = styled(Box)<{ $drawMode: boolean }>(({ $drawMode }) => `
    position: absolute;
    inset: 0;
    overflow: hidden;
    touch-action: none;
    cursor: ${$drawMode ? 'crosshair' : 'default'};
`)

export const HintRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
    padding: ${theme.spacing(0.5, 2)};
`)

export const HintText = styled(Typography)(({ theme }) => `
    color: ${theme.palette.text.secondary};
`)

export const ZoomControlsRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(2)};
    padding: ${theme.spacing(1, 2)};
`)

export const ZoomLabel = styled(Typography)<TypographyProps>(({ theme }) => `
    background-color: ${theme.palette.secondary.light};
    color: ${theme.palette.secondary.contrastText};
    padding-left: ${theme.spacing(1)};
    padding-right: ${theme.spacing(1)};
    border-radius: ${theme.shape.borderRadius}px;
    min-width: 90px;
    text-align: center;
    user-select: none;
`)

export const ZoomSlider = styled(Slider)`
    flex: 1;
`
