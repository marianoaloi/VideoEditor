import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export const Toolbar = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
    flex-wrap: wrap;
`)

export const PathLabel = styled(Typography)(({ theme }) => `
    flex: 1;
    min-width: 0;
    color: ${theme.palette.text.secondary};
`)
