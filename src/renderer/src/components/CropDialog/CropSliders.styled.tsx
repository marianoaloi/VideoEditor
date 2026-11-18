import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'

export const SlidersRow = styled(Box)(({ theme }) => `
    display: flex;
    gap: ${theme.spacing(2)};
    padding-left: ${theme.spacing(2)};
    padding-right: ${theme.spacing(2)};
    flex-wrap: wrap;
`)

export const SliderCell = styled(Box)(({ theme }) => `
    flex: 1;
    min-width: 180px;
    padding-left: ${theme.spacing(1)};
    padding-right: ${theme.spacing(1)};
`)
