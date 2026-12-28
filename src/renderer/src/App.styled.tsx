import { styled } from "@mui/material/styles";
import Box, { type BoxProps } from '@mui/material/Box'
import ListItemIcon from '@mui/material/ListItemIcon'

export const AppRoot = styled(Box)`
    display: flex;
    height: 100%;
`

export const NavRoot = styled(Box)<BoxProps>(({ theme }) => `
    width: 176px;
    flex-shrink: 0;
    border-right: 1px solid ${theme.palette.divider};
    background-color: ${theme.palette.background.paper};
`)

export const MainRoot = styled(Box)<BoxProps>`
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: auto;
`

export const LoadingBox = styled(Box)(({ theme }) => `
    padding: ${theme.spacing(2)};
`)

export const WorkspaceIconSlot = styled(ListItemIcon)`
    min-width: 36px;
`
