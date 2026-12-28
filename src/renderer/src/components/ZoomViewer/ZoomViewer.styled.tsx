import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Slider from '@mui/material/Slider'
import Typography, { type TypographyProps } from '@mui/material/Typography'

export const RootBox = styled(Box)(({ theme }) => `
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

export const HeaderTitle = styled(Typography)`
    flex: 1;
`

export const CanvasBox = styled(Box)`
    flex: 1;
    min-height: 0;
    overflow: hidden;
`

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

export const FooterRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(2)};
    padding: ${theme.spacing(1, 2)};
`)
