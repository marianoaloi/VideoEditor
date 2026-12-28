import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box"

export const ToolbarRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
    flex-wrap: wrap;
`)
