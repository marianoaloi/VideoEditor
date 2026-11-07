/** Re-class (or delete) one box (spec §4.3 "Re-class box group"). Modal keymap scope `dialog`. */
import { useEffect } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import type { ClassEntry } from '@shared/domain/recognition'
import { useAppDispatch } from '../../app/hooks'
import { modalClosed, modalOpened } from '../../app/keymap/keymapSlice'
import ClassButtons from './ClassButtons'

export interface ReclassDialogProps {
  open: boolean
  classes: readonly ClassEntry[]
  onPick: (classId: number) => void
  onDelete: () => void
  onCancel: () => void
}

export default function ReclassDialog({
  open,
  classes,
  onPick,
  onDelete,
  onCancel
}: ReclassDialogProps) {
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (!open) return undefined
    dispatch(modalOpened('dialog'))
    return () => {
      dispatch(modalClosed('dialog'))
    }
  }, [open, dispatch])

  return (
    <Dialog open={open} onClose={onCancel}>
      <DialogTitle>Re-class box</DialogTitle>
      <DialogContent>
        <ClassButtons classes={classes} onPick={onPick} />
      </DialogContent>
      <DialogActions>
        <Button color="error" onClick={onDelete}>
          Delete
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </DialogActions>
    </Dialog>
  )
}
