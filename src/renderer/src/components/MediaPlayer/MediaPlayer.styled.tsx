import { styled } from "@mui/material/styles";

export const ZoomBox = styled('div')`
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #000;
`

export const VideoEl = styled('video')`
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: #000;
    transform-origin: 50% 50%;
`

export const ZoomBadge = styled('span')`
    position: absolute;
    top: 6px;
    right: 6px;
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 12px;
    line-height: 18px;
    color: #fff;
    background: rgba(0, 0, 0, 0.55);
    pointer-events: none;
`
