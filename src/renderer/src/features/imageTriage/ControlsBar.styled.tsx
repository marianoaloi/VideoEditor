import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box"
import TextField from "@mui/material/TextField"
import Typography, { type TypographyProps } from "@mui/material/Typography"

export const ToolbarRoot = styled(Box)(({ theme }) => `
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${theme.spacing(1)};
    padding: ${theme.spacing(1)};
`)

export const NameFieldInput = styled(TextField)`
    width: 110px;
`

export const QuickCropsRow = styled(Box)(({ theme }) => `
    display: flex;
    gap: ${theme.spacing(0.5)};
    flex-wrap: wrap;
    width: 100%;
`)

export const TimerIntervalLabel = styled(Typography)<TypographyProps>`
    min-width: 56px;
    text-align: center;
    user-select: none;
`
