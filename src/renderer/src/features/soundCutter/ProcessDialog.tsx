import { useEffect } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import { audioOutputNames } from '@shared/core/audioArgs'
import { basename } from '@shared/core/paths'
import { ProcessingMode } from '@shared/domain/job'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { modalClosed, modalOpened } from '../../app/keymap/keymapSlice'
import { useKeymap } from '../../app/keymap/useKeymap'
import { PlanList } from './SoundCutterScreen.styled'
import { cancelSoundProcess, processClosed, processSound } from './soundCutterSlice'

/** "Process Audio": the plan (output names), progress and Execute / Cancel / Close. */
export function SoundProcessDialog() {
  const dispatch = useAppDispatch()
  const sc = useAppSelector((s) => s.soundCutter)
  const { process, draft, audioPath } = sc
  const concat = draft.posExecution === ProcessingMode.concat
  const running = process.status === 'running'
  const canExecute = !running && draft.ranges.length > 0 && audioPath !== null
  const open = process.open

  useEffect(() => {
    if (!open) return undefined
    dispatch(modalOpened('dialog'))
    return () => {
      dispatch(modalClosed('dialog'))
    }
  }, [open, dispatch])

  const execute = () => {
    if (canExecute) void dispatch(processSound())
  }
  const close = () => {
    if (running) void dispatch(cancelSoundProcess())
    dispatch(processClosed())
  }

  useKeymap(
    'dialog',
    [
      { id: 'dialog.soundExecute', keys: ['Enter'], description: 'Process audio: execute', run: execute },
      { id: 'dialog.soundClose', keys: ['Escape'], description: 'Process audio: close', run: close }
    ],
    { enabled: open }
  )

  const names = audioPath === null ? [] : audioOutputNames(audioPath, draft.ranges.length, concat)
  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth aria-labelledby="sound-process-title">
      <DialogTitle id="sound-process-title">Process Audio</DialogTitle>
      <DialogContent>
        <Typography variant="subtitle2">
          {concat ? 'Concat: one output' : `Cut: ${String(names.length)} output(s)`}
        </Typography>
        <PlanList component="ul">
          {names.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </PlanList>
        {process.status !== 'idle' && (
          <>
            <LinearProgress
              variant="determinate"
              value={Math.round(process.progress * 100)}
              aria-label="Process progress"
            />
            <Typography variant="caption" aria-live="polite">
              {process.status}
              {process.error === null ? '' : `: ${process.error.message}`}
            </Typography>
          </>
        )}
        {process.status === 'done' && process.outputs.length > 0 && (
          <PlanList component="ul">
            {process.outputs.map((out) => (
              <li key={out}>{basename(out)}</li>
            ))}
          </PlanList>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{running ? 'Cancel' : 'Close'}</Button>
        <Button variant="contained" disabled={!canExecute} onClick={execute}>
          Execute
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default SoundProcessDialog
