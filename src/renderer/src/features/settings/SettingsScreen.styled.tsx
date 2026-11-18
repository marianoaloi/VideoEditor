import { styled } from "@mui/material/styles";
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import Tabs from '@mui/material/Tabs'

export const ScreenRoot = styled(Box)(({ theme }) => `
    padding: ${theme.spacing(2)};
    display: flex;
    flex-direction: column;
    height: 100%;
    box-sizing: border-box;
`)

export const LoadingAlert = styled(Alert)(({ theme }) => `
    margin-top: ${theme.spacing(2)};
`)

export const SectionTabs = styled(Tabs)(({ theme }) => `
    border-bottom: 1px solid ${theme.palette.divider};
    margin-bottom: ${theme.spacing(2)};
`)

export const ScrollArea = styled(Box)(({ theme }) => `
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-right: ${theme.spacing(1)};
`)

export const ValidationAlert = styled(Alert)(({ theme }) => `
    margin-top: ${theme.spacing(1)};
`)

export const ActionsBar = styled(Stack)(({ theme }) => `
    padding-top: ${theme.spacing(1.5)};
    border-top: 1px solid ${theme.palette.divider};
`)

export const ActionsSpacer = styled(Box)`
    flex: 1;
`

export const ToolsAlert = styled(Alert)(({ theme }) => `
    margin-bottom: ${theme.spacing(2)};
`)

export const EncodersBox = styled(Box)(({ theme }) => `
    margin-top: ${theme.spacing(0.5)};
`)

export const EncoderChip = styled(Chip)(({ theme }) => `
    margin-right: ${theme.spacing(0.5)};
`)

export const SectionGrid = styled(Box)(({ theme }) => `
    display: grid;
    gap: ${theme.spacing(2)};
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    margin-top: ${theme.spacing(1)};
`)
