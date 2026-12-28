import { styled } from "@mui/material/styles";
import Alert from '@mui/material/Alert'
import Box, { type BoxProps } from '@mui/material/Box'
import Paper, { type PaperProps } from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography, { type TypographyProps } from '@mui/material/Typography'

export const HookPaper = styled(Paper)<PaperProps>(({ theme }) => `
    padding: ${theme.spacing(1.5)};
`)

export const HookHeaderRow = styled(Stack)(({ theme }) => `
    align-items: center;
    margin-bottom: ${theme.spacing(1)};
`)

export const HookTriggerCaption = styled(Typography)<TypographyProps>`
    flex: 1;
`

export const BuiltInCaption = styled(Typography)<TypographyProps>(({ theme }) => `
    margin-bottom: ${theme.spacing(1)};
`)

export const FieldsGrid = styled(Box)(({ theme }) => `
    display: grid;
    gap: ${theme.spacing(1)};
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
`)

export const CommandRow = styled(Stack)`
    align-items: flex-start;
    grid-column: 1 / -1;
`

export const CommandField = styled(TextField)`
    flex: 1;
`

export const TestAlert = styled(Alert)(({ theme }) => `
    margin-top: ${theme.spacing(1)};
`)

export const PreviewPre = styled(Box)<BoxProps>(({ theme }) => `
    margin: ${theme.spacing(0)};
    white-space: pre-wrap;
    font-family: monospace;
`)
