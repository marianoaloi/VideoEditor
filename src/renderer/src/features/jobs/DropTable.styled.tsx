import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box"
import Paper from "@mui/material/Paper"
import Stack from "@mui/material/Stack"
import TableCell from "@mui/material/TableCell"
import TableContainer from "@mui/material/TableContainer"
import Typography from "@mui/material/Typography"

export const DropZone = styled(Paper)<{ $over: boolean }>(({ theme, $over }) => `
    padding: ${theme.spacing(1)};
    border-style: ${$over ? 'dashed' : 'solid'};
    border-color: ${$over ? theme.palette.primary.main : theme.palette.divider};
`)

export const DropHeaderStack = styled(Stack)(({ theme }) => `
    align-items: center;
    margin-bottom: ${theme.spacing(1)};
`)

export const DropTitle = styled(Typography)`
    flex: 1;
`

export const EmptyDropArea = styled(Box)(({ theme }) => `
    padding: ${theme.spacing(3)};
    text-align: center;
    color: ${theme.palette.text.secondary};
`)

export const DropTableContainer = styled(TableContainer)`
    max-height: 260px;
`

export const InfoCell = styled(TableCell)`
    white-space: nowrap;
`

export const ActionsCell = styled(TableCell)`
    white-space: nowrap;
`
