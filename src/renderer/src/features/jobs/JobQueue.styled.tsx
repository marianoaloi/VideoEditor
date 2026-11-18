import { styled } from "@mui/material/styles";
import Alert from "@mui/material/Alert"
import Box, { type BoxProps } from "@mui/material/Box"
import Paper from "@mui/material/Paper"
import Stack from "@mui/material/Stack"
import TableCell from "@mui/material/TableCell"
import TableContainer, { type TableContainerProps } from "@mui/material/TableContainer"
import TableRow from "@mui/material/TableRow"
import Typography from "@mui/material/Typography"

export const LogPaper = styled(Paper)(({ theme }) => `
    padding: ${theme.spacing(1)};
    margin-top: ${theme.spacing(1)};
`)

export const LogHeaderStack = styled(Stack)`
    align-items: center;
`

export const LogTitle = styled(Typography)`
    flex: 1;
`

export const LogErrorAlert = styled(Alert)(({ theme }) => `
    margin-top: ${theme.spacing(1)};
    margin-bottom: ${theme.spacing(1)};
`)

export const LogBody = styled(Box)<BoxProps>(({ theme }) => `
    margin: 0;
    margin-top: ${theme.spacing(1)};
    max-height: 220px;
    overflow: auto;
    font-family: monospace;
    font-size: 12px;
`)

export const QueueTableContainer = styled(TableContainer)<TableContainerProps & { variant?: 'elevation' | 'outlined' }>`
    max-height: 280px;
`

export const ProgressHeaderCell = styled(TableCell)`
    width: 220px;
`

export const ClickableRow = styled(TableRow)`
    cursor: pointer;
`

export const ActionsCell = styled(TableCell)`
    white-space: nowrap;
`
