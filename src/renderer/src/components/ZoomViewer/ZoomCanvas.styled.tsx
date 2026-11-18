import { styled } from "@mui/material/styles";

export const Canvas = styled('canvas')<{ $cursor: string }>`
    display: block;
    cursor: ${(p: { $cursor: string }) => p.$cursor};
    touch-action: none;
`
