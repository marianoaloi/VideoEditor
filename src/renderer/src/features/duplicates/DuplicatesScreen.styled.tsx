import { styled } from "@mui/material/styles";
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'

export const ScreenRoot = styled(Box)`
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
`

export const ToolbarRow = styled(Stack)(({ theme }) => `
    padding: ${theme.spacing(1)};
    align-items: center;
    flex-wrap: wrap;
`)

export const FolderPathText = styled(Typography)`
    max-width: 360px;
`

export const ProgressBox = styled(Box)(({ theme }) => `
    padding-left: ${theme.spacing(1)};
    padding-right: ${theme.spacing(1)};
`)

export const MarginAlert = styled(Alert)(({ theme }) => `
    margin: ${theme.spacing(1)};
`)

export const KindButtonsRow = styled(Stack)(({ theme }) => `
    padding-left: ${theme.spacing(1)};
    padding-right: ${theme.spacing(1)};
    flex-wrap: wrap;
`)

export const FolderNameField = styled(TextField)`
    width: 160px;
`

export const ScrollSpeedText = styled(Typography)`
    min-width: 28px;
    text-align: right;
`
