import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography, { type TypographyProps } from "@mui/material/Typography"

export const ScreenRoot = styled(Box)(({ theme }) => `
    padding: ${theme.spacing(2)};
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1.5)};
`)

export const HeaderStack = styled(Stack)`
    align-items: center;
`

export const CounterText = styled(Typography)<TypographyProps>`
    font-family: monospace;
`

export const StatusLine = styled(Typography)`
    flex: 1;
    min-width: 0;
`

export const ToolbarStack = styled(Stack)`
    flex-wrap: wrap;
`

export const OptionsStack = styled(Stack)(({ theme }) => `
    flex-wrap: wrap;
    column-gap: ${theme.spacing(2)};
`)
