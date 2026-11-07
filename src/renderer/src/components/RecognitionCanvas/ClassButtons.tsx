/**
 * One button per configured class (spec §3.3/§4.2): only classes with a `key` get a button, same
 * as the legacy app. Clicking with a pending rect adds a box; without one, it removes the class.
 */
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import type { ClassEntry } from '@shared/domain/recognition'

export interface ClassButtonsProps {
  classes: readonly ClassEntry[]
  onPick: (classId: number) => void
}

export default function ClassButtons({ classes, onPick }: ClassButtonsProps) {
  const withKey = classes.filter((entry) => entry.key !== undefined)
  if (withKey.length === 0) return null
  return (
    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
      {withKey.map((entry) => (
        <Button key={entry.id} size="small" variant="outlined" onClick={() => onPick(entry.id)}>
          {entry.class} [{entry.key}]
        </Button>
      ))}
    </Stack>
  )
}
