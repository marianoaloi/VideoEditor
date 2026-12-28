import { styled } from "@mui/material/styles";
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import TableCell from '@mui/material/TableCell'

export const SectionBox = styled(Box)(({ theme }) => `
    margin-bottom: ${theme.spacing(2)};
`)

export const BindingCell = styled(TableCell)`
    white-space: nowrap;
    width: 100%;
`

export const KeyChip = styled(Chip)(({ theme }) => `
    margin-right: ${theme.spacing(0.5)};
    font-family: monospace;
`)

export const ConflictAlert = styled(Alert)(({ theme }) => `
    margin-bottom: ${theme.spacing(1)};
`)
