import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'

export const DialogBody = styled(Box)`
    width: 92vw;
    height: 88vh;
    display: flex;
    flex-direction: column;
`

export const StyledDialogTitle = styled(DialogTitle)(({ theme }) => `
    padding-bottom: ${theme.spacing(1)};
`)

export const StageArea = styled(DialogContent)(({ theme }) => `
    flex: 1;
    min-height: 0;
    display: flex;
    justify-content: center;
    align-items: center;
    overflow: hidden;
    background-color: ${theme.palette.action.hover};
`)

export const PaddedNote = styled(Typography)(({ theme }) => `
    padding-left: ${theme.spacing(3)};
    padding-right: ${theme.spacing(3)};
`)

export const ActionsRow = styled(DialogActions)(({ theme }) => `
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: ${theme.spacing(1)};
`)

export const ActionsSpacer = styled(Box)`
    flex: 1;
`
