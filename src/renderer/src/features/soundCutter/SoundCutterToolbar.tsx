import Button from '@mui/material/Button'
import Tooltip from '@mui/material/Tooltip'
import { useAppSelector } from '../../app/hooks'
import { PathLabel, Toolbar } from './SoundCutterScreen.styled'
import type { SoundCutterActions } from './useSoundCutterActions'

interface SoundCutterToolbarProps {
  actions: SoundCutterActions
  onClose: () => void
}

/** Open / Process / Close: the Sound Cutter's only file-level commands (no crop, no save). */
export function SoundCutterToolbar({ actions, onClose }: SoundCutterToolbarProps) {
  const { audioPath, draft } = useAppSelector((s) => s.soundCutter)
  const open = audioPath !== null
  return (
    <Toolbar>
      <Tooltip title="Open an audio file (Ctrl+O)">
        <Button size="small" variant="outlined" onClick={() => void actions.openDialog()}>
          Open
        </Button>
      </Tooltip>
      <Tooltip title="Process now (C cut, V concat)">
        <span>
          <Button
            size="small"
            variant="contained"
            disabled={!open || draft.ranges.length === 0}
            onClick={() => actions.process(draft.posExecution)}
            aria-label="Process"
          >
            Process
          </Button>
        </span>
      </Tooltip>
      <PathLabel variant="body2" noWrap title={audioPath ?? ''}>
        {audioPath ?? 'No file open'}
      </PathLabel>
      {open && (
        <Button size="small" onClick={onClose}>
          Close
        </Button>
      )}
    </Toolbar>
  )
}

export default SoundCutterToolbar
