import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export const ScreenRoot = styled(Box)(
  ({ theme }) => `
    display: flex;
    flex-direction: column;
    height: 100%;
    padding: ${theme.spacing(1)};
    gap: ${theme.spacing(1)};
`
)

export const HeaderRow = styled(Box)(
  ({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
`
)

export const LegendRow = styled(Box)(
  ({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1.5)};
`
)

export const LegendItem = styled(Box)(
  ({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(0.5)};
`
)

export const LegendSwatch = styled(Box)<{ $color: string }>(
  ({ theme, $color }) => `
    width: 12px;
    height: 12px;
    border-radius: ${Number(theme.shape.borderRadius) * 0.5}px;
    background-color: ${$color};
`
)

export const AutoReviewStatus = styled(Typography)<{ $bgColor: string }>(
  ({ theme, $bgColor }) => `
    padding: 0 ${theme.spacing(1)};
    color: #000;
    background-color: ${$bgColor};
`
)

export const PanelsRow = styled(Box)(
  ({ theme }) => `
    display: flex;
    gap: ${theme.spacing(1)};
    flex: 1;
    min-height: 0;
`
)

export const StatusText = styled(Typography)(
  ({ theme }) => `
    padding: ${theme.spacing(2)};
`
)

export const FooterRow = styled(Box)(
  ({ theme }) => `
    display: flex;
    align-items: center;
    gap: ${theme.spacing(2)};
`
)

export const DescriptionLabel = styled(Typography)`
  font-family: monospace;
`
