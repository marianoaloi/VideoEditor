/**
 * Re-class (or delete) one box (spec §4.3 "Re-class box group"). Modal keymap scope `dialog`.
 *
 * The configured class keys work here too (same collision policy as the main panel and the zoom
 * window): a class key picks that class while the dialog is open.
 */
import { useEffect } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import type { ClassEntry } from '@shared/domain/recognition'
import { useAppDispatch } from '../../app/hooks'
import { modalClosed, modalOpened } from '../../app/keymap/keymapSlice'
import type { KeyBinding } from '../../app/keymap/types'
import { useKeymap } from '../../app/keymap/useKeymap'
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

  const classBindings: KeyBinding[] = classes
    .filter((entry): entry is ClassEntry & { key: string } => entry.key !== undefined)
    .map((entry) => ({
      id: `reclassDialog.class.${entry.id}`,
      keys: [entry.key],
      description: `${entry.class}: pick this class`,
      run: () => onPick(entry.id)
    }))
  const deleteBinding: KeyBinding = {
    id: 'reclassDialog.delete',
    keys: ['Delete'],
    description: 'Delete the box',
    run: onDelete
  }
  useKeymap('dialog', [deleteBinding, ...classBindings], { enabled: open })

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
