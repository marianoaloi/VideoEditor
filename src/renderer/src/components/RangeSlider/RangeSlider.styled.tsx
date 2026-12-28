import { styled } from "@mui/material/styles";
import Box from '@mui/material/Box'
import Slider from '@mui/material/Slider'

export const TrackBox = styled(Box)(({ theme }) => `
    position: relative;
    width: 100%;
    padding: ${theme.spacing(0.5, 1)};
`)

export const RangesTrack = styled(Box)`
    position: relative;
    height: 8px;
    margin-left: 10px;
    margin-right: 10px;
`

export const StyledRangeSlider = styled(Slider)(({ theme }) => `
    margin-top: ${theme.spacing(0.5)};
`)
