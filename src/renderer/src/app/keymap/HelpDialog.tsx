/**
 * F1 help: the bindings of the active workspace and of `global`, with conflict warnings.
 * While open it owns the `help` modal scope (Escape or F1 close it).
 */
import { useEffect, useMemo } from 'react'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import type { Binding, KeymapScope } from '@shared/domain/keymap'
import { useAppDispatch, useAppSelector } from '../hooks'
import { bindingsFor, relevantConflicts } from './helpModel'
import { BindingCell, ConflictAlert, KeyChip, SectionBox } from './HelpDialog.styled'
import { helpToggled, modalClosed, modalOpened } from './keymapSlice'
import { useKeymap } from './useKeymap'

function ScopeTable({ scope, rows }: { scope: KeymapScope; rows: Binding[] }) {
  return (
    <SectionBox>
      <Typography variant="subtitle2">{scope}</Typography>
      <Table size="small" aria-label={`${scope} shortcuts`}>
        <TableBody>
          {rows.map((binding) => (
            <TableRow key={binding.id}>
              <BindingCell>
                {binding.keys.map((key) => (
                  <KeyChip key={key} label={key} />
                ))}
              </BindingCell>
              <TableCell>{binding.description}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SectionBox>
  )
}

export default function HelpDialog() {
  const dispatch = useAppDispatch()
  const open = useAppSelector((state) => state.keymap.helpOpen)
  const active = useAppSelector((state) => state.keymap.activeWorkspace)
  const bindings = useAppSelector((state) => state.keymap.bindings)
  const close = (): void => void dispatch(helpToggled(false))

  useEffect(() => {
    if (!open) return undefined
    dispatch(modalOpened('help'))
    return () => void dispatch(modalClosed('help'))
  }, [open, dispatch])

  useKeymap(
    'help',
    [{ id: 'help.close', keys: ['Escape', 'F1'], description: 'Close this help', run: close }],
    { enabled: open }
  )

  const scopes = useMemo<KeymapScope[]>(() => [active, 'global'], [active])
  const conflicts = useMemo(() => relevantConflicts(bindings, scopes), [bindings, scopes])

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth aria-labelledby="help-title">
      <DialogTitle id="help-title">Keyboard shortcuts</DialogTitle>
      <DialogContent dividers>
        {conflicts.map((conflict) => (
          <ConflictAlert key={`${conflict.scope}:${conflict.chord}`} severity="warning">
            {conflict.chord} is bound more than once ({conflict.bindingIds.join(', ')})
          </ConflictAlert>
        ))}
        {scopes.map((scope) => {
          const rows = bindingsFor(bindings, scope)
          return rows.length === 0 ? null : <ScopeTable key={scope} scope={scope} rows={rows} />
        })}
      </DialogContent>
    </Dialog>
  )
}
