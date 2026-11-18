import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"

export const Root = styled(Box)(({ theme }) => `
    padding: ${theme.spacing(1.5)};
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1)};
    min-height: 100%;
`)

export const PlayerArea = styled(Box)<{ $infoVisible: boolean }>`
    height: ${(p) => (p.$infoVisible ? '45vh' : '75vh')};
    min-height: 200px;
    background-color: #000;
`

export const AnalysisOffLabel = styled(Typography)(({ theme }) => `
    padding: ${theme.spacing(2)};
    color: #ccc;
`)
