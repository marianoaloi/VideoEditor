import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import TextField from '@mui/material/TextField'
import Typography, { type TypographyProps } from '@mui/material/Typography'
import type { SelectionColor } from './timeRangesMath'

export const RootBox = styled(Box)(({ theme }) => `
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1)};
    min-width: 0;
`)

export const ModeRow = styled(Box)(({ theme }) => `
    display: flex;
    gap: ${theme.spacing(1)};
    align-items: center;
    flex-wrap: wrap;
`)

export const SelectedDuration = styled(Typography)<{ $color: SelectionColor }>(({ theme, $color }) => `
    font-family: monospace;
    color: ${theme.palette[$color].main};
`)

export const RangesList = styled(Box)`
    overflow-y: auto;
    min-height: 0;
`

export const EmptyRangesMessage = styled(Typography)(({ theme }) => `
    padding: ${theme.spacing(1)};
`)

export const RangeRowBox = styled(Box)<{ $selected?: boolean }>(({ theme, $selected }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
    padding-left: ${theme.spacing(0.5)};
    padding-right: ${theme.spacing(0.5)};
    border-radius: ${Number(theme.shape.borderRadius) * 0.5}px;
    background-color: ${$selected ? theme.palette.action.selected : 'transparent'};

    &:hover {
        background-color: ${theme.palette.action.hover};
    }
`)

export const RowIndex = styled(Typography)(({ theme }) => `
    width: 20px;
    color: ${theme.palette.text.secondary};
`)

export const DurationButton = styled(Typography)<TypographyProps & { type?: 'button' | 'submit' | 'reset' }>(({ theme }) => `
    all: unset;
    cursor: pointer;
    width: 84px;
    font-family: monospace;
    font-style: italic;
    font-size: 12px;
    color: ${theme.palette.error.main};
`)

export const RemoveButton = styled(IconButton)(({ theme }) => `
    background-color: ${theme.palette.error.main};
    color: ${theme.palette.error.contrastText};
    border-radius: ${Number(theme.shape.borderRadius) * 0.5}px;
    padding: ${theme.spacing(0.25)};
`)

export const SplitFieldBox = styled(Box)(({ theme }) => `
    display: flex;
    gap: ${theme.spacing(0.5)};
    align-items: center;
`)

export const SplitTextField = styled(TextField)`
    width: 110px;
`
