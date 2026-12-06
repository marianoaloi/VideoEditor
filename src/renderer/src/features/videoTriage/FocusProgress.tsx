/** Determinate progress of the focus-class analysis with a Cancel button. */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import type { FocusProgressState } from './useFocusCut'

export interface FocusProgressProps {
  progress: FocusProgressState
  onCancel: () => void
}

export default function FocusProgress({ progress, onCancel }: FocusProgressProps) {
  const { doneSec, totalSec } = progress
  const value = totalSec > 0 ? Math.min(100, (doneSec / totalSec) * 100) : 0
  return (
    <Box
      role="status"
      aria-label="Focus analysis"
      sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
    >
      <Typography variant="body2" noWrap>
        Analysing focus classes {doneSec} / {totalSec} s
      </Typography>
      <LinearProgress
        variant="determinate"
        value={value}
        aria-label="Analysing focus classes"
        sx={{ flex: 1 }}
      />
      <Button size="small" onClick={onCancel}>
        Cancel
      </Button>
    </Box>
  )
}
