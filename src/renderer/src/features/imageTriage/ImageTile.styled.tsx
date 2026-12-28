import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box"
import Chip from "@mui/material/Chip"
import Typography from "@mui/material/Typography"

export const TileRoot = styled(Box)<{ $minHeight: number }>(({ theme, $minHeight }) => `
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: ${$minHeight}px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background-color: ${theme.palette.action.hover};
`)

export const FileNameLabel = styled(Typography)(({ theme }) => `
    padding: 0 ${theme.spacing(1)};
`)

export const TileImage = styled('img')`
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
`

export const PreviewChip = styled(Chip)(({ theme }) => `
    position: absolute;
    bottom: ${theme.spacing(2)};
    left: ${theme.spacing(2)};
`)
