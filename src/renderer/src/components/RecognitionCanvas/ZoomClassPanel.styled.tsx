import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography, { type TypographyProps } from '@mui/material/Typography'

export const PanelRoot = styled(Box)(({ theme }) => `
    position: absolute;
    top: ${theme.spacing(8)};
    right: ${theme.spacing(8)};
    z-index: 1;
    max-height: calc(100% - 16px);
    overflow-y: auto;
    background-color: rgba(0, 0, 0, 0.75);
    border-radius: ${theme.shape.borderRadius}px;
    padding: ${theme.spacing(0.5)};
    min-width: 160px;
`)

export const ClassRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    padding-top: ${theme.spacing(0.25)};
    padding-bottom: ${theme.spacing(0.25)};
    border-radius: ${Number(theme.shape.borderRadius) * 0.5}px;
    cursor: pointer;

    &:hover {
        background-color: rgba(255, 255, 255, 0.15);
    }
`)

export const ExpandToggleButton = styled(IconButton)(({ theme }) => `
    color: #ffffff;
    padding: ${theme.spacing(0.25)};
`)

export const ClassNameText = styled(Typography)<TypographyProps>`
    font-size: 13px;
    color: #ffffff;
`

export const ClassMetaText = styled(Typography)<TypographyProps>(({ theme }) => `
    font-size: 11px;
    color: ${theme.palette.grey[400]};
    margin-left: ${theme.spacing(0.5)};
`)

export const SubgroupContainer = styled(Box)(({ theme }) => `
    padding-left: ${theme.spacing(4)};
`)

export const BoxRow = styled(Box)(({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(0.75)};
    padding-left: ${theme.spacing(1)};
    padding-right: ${theme.spacing(1)};
    padding-top: ${theme.spacing(0.25)};
    padding-bottom: ${theme.spacing(0.25)};
    border-radius: ${Number(theme.shape.borderRadius) * 0.5}px;
    cursor: pointer;

    &:hover {
        background-color: rgba(255, 255, 255, 0.15);
    }
`)

export const SourceDot = styled('div')<{ $color: string }>(({ $color }: { $color: string }) => `
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: ${$color};
    flex-shrink: 0;
`)

export const BoxLabelText = styled(Typography)<TypographyProps>(({ theme }) => `
    font-size: 12px;
    color: ${theme.palette.grey[300]};
`)
