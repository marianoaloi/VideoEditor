import { styled } from "@mui/material/styles";
import Alert from '@mui/material/Alert'
import Box, { type BoxProps } from '@mui/material/Box'

export const OptionsRow = styled(Box)(({ theme }) => `
    display: flex;
    flex-wrap: wrap;
    column-gap: ${theme.spacing(2)};
`)

export const RangesWarning = styled(Alert)(({ theme }) => `
    margin-top: ${theme.spacing(1)};
    margin-bottom: ${theme.spacing(1)};
`)

export const PlanBox = styled(Box)(({ theme }) => `
    margin-top: ${theme.spacing(1)};
    margin-bottom: ${theme.spacing(1)};
`)

export const PlanList = styled(Box)<BoxProps>(({ theme }) => `
    margin: 0;
    padding-left: ${theme.spacing(3)};
    font-family: monospace;
    font-size: 13px;
`)

export const JobLogWrap = styled(Box)(({ theme }) => `
    margin-top: ${theme.spacing(1)};
`)

export const LogPre = styled(Box)<BoxProps>(({ theme }) => `
    margin: 0;
    margin-top: ${theme.spacing(0.5)};
    padding: ${theme.spacing(1)};
    height: 200px;
    overflow: auto;
    font-size: 12px;
    background-color: ${theme.palette.action.hover};
`)
