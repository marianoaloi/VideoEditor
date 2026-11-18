import { styled } from "@mui/material/styles";

export const StageWrapper = styled('div')<{ $width: number; $height: number }>(
  ({ $width, $height }: { $width: number; $height: number }) => `
    width: ${$width}px;
    height: ${$height}px;
    cursor: crosshair;
    touch-action: none;
`
)
