import { styled } from "@mui/material/styles";
import Stack from '@mui/material/Stack'

export const ButtonStack = styled(Stack)(({ theme }) => `
    flex-wrap: wrap;
    row-gap: ${theme.spacing(1)};
`)
