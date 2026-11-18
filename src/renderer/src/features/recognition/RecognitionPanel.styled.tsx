import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Typography, { type TypographyProps } from '@mui/material/Typography'

export const PanelFrame = styled(Box)<{ $active: boolean }>(
  ({ theme, $active }) => `
    flex: 1;
    min-width: 0;
    min-height: 0;
    background-color: ${theme.palette.common.black};
    border: 2px solid ${$active ? theme.palette.primary.main : 'transparent'};
    display: flex;
    flex-direction: column;
    overflow: hidden;
`
)

export const ImageWrap = styled(Box)`
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
`

// Below the image, not overlaid on it, so the count never covers the picture
// no matter how tall the image is - it always lands at the end of the panel.
export const ClassCountBar = styled(Box)(
  ({ theme }) => `
    flex-shrink: 0;
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: ${theme.spacing(1)};
    background-color: rgba(0, 0, 0, 0.65);
    padding: ${theme.spacing(0.25, 0.5)};
`
)

export const ClassCountItem = styled(Typography)<TypographyProps>`
  font-size: 18px;
  color: #ffffff;
  white-space: nowrap;
`
