import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'

export const InfoBarRoot = styled(Box)(({ theme }) => `
    display: flex;
    flex-wrap: wrap;
    gap: ${theme.spacing(1)};
    align-items: flex-start;
`)

export const FieldCellBox = styled(Box)<{ $swatch: string; $overridden: boolean }>(
  ({ theme, $swatch, $overridden }) => `
    min-width: 92px;
    padding: ${theme.spacing(0.5, 1)};
    border-radius: ${theme.shape.borderRadius}px;
    border-left: 4px solid ${$swatch};
    background-color: ${$overridden ? theme.palette.action.selected : 'transparent'};
`
)

export const InfoCell = styled(Box)(({ theme }) => `
    min-width: 92px;
    padding: ${theme.spacing(0.5, 1)};
`)

export const SelectionCell = styled(Box)<{ $color: string }>(({ theme, $color }) => `
    min-width: 120px;
    padding: ${theme.spacing(0.5, 1)};
    border-left: 4px solid ${$color};
`)
