import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'

export const Row = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
    flex-wrap: wrap;
`)

export const TimeTextField = styled(TextField)`
    width: 150px;
`

export const PendingLength = styled(Typography)`
    font-family: monospace;
    min-width: 90px;
`
