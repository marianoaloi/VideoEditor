import { useState } from 'react'
import Button from '@mui/material/Button'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import CloseIcon from '@mui/icons-material/Close'
import { ProcessingMode, type Range } from '@shared/domain/job'
import { formatMillis } from '@shared/core/timeFormat'
import { totalSelectedMs } from '@shared/core/rangeEditor'
import { parsePartsText } from '@shared/core/splitRanges'
import { TimeCell } from './TimeCell'
import { isWholeVideo, rowBounds, rowLengthMs, selectionColor } from './timeRangesMath'
import {
  DurationButton,
  EmptyRangesMessage,
  ModeRow,
  RangeRowBox,
  RangesList,
  RemoveButton,
  RootBox,
  RowIndex,
  SelectedDuration,
  SplitFieldBox,
  SplitTextField
} from './TimeRanges.styled'
import type { TimeRangesProps } from './types'

interface RowProps {
  range: Range
  index: number
  durationMs: number
  selected: boolean
  onSelect: (index: number | null) => void
  onSeek: TimeRangesProps['onSeek']
  onRemove: (index: number) => void
  onChange: (index: number, range: Range) => void
}

/** Visual order of the legacy row: begin | duration | end | X. */
function RangeRow({ range, index, durationMs, selected, ...handlers }: RowProps) {
  const { startMs, endMs } = rowBounds(range, durationMs)
  const whole = isWholeVideo(range)
  const editable = !whole
  const edit = (start: number | null, end: number | null) => {
    if (start !== null && end !== null && start < end) handlers.onChange(index, [start, end])
  }
  return (
    <RangeRowBox
      role="listitem"
      aria-label={`Range ${index + 1}`}
      aria-current={selected ? 'true' : undefined}
      onClick={() => handlers.onSelect(selected ? null : index)}
      $selected={selected}
    >
      <RowIndex variant="caption">
        {index + 1}
      </RowIndex>
      <TimeCell
        label={`Start of range ${index + 1}`}
        valueMs={startMs}
        onSeek={handlers.onSeek}
        onCommit={
          editable ? (value) => edit(value, endMs) : undefined
        }
      />
      <DurationButton
        component="button"
        type="button"
        aria-label={`Duration of range ${index + 1}`}
        onClick={(event) => {
          event.stopPropagation()
          handlers.onSeek?.(startMs)
        }}
      >
        {whole ? 'whole video' : formatMillis(rowLengthMs(range, durationMs), { millis: true })}
      </DurationButton>
      <TimeCell
        label={`End of range ${index + 1}`}
        valueMs={endMs}
        onSeek={handlers.onSeek}
        onCommit={
          editable ? (value) => edit(startMs, value) : undefined
        }
      />
      <RemoveButton
        size="small"
        aria-label={`Remove range ${index + 1}`}
        onClick={(event) => {
          event.stopPropagation()
          handlers.onRemove(index)
        }}
      >
        <CloseIcon fontSize="inherit" />
      </RemoveButton>
    </RangeRowBox>
  )
}

function SplitField({ onSplit }: { onSplit: (parts: number) => void }) {
  const [text, setText] = useState('')
  const parts = parsePartsText(text)
  const submit = () => {
    if (parts !== null) onSplit(parts)
  }
  return (
    <SplitFieldBox>
      <SplitTextField
        size="small"
        label="Split into"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter') submit()
        }}
        slotProps={{ htmlInput: { inputMode: 'numeric', 'aria-label': 'Split into parts' } }}
      />
      <Button size="small" variant="outlined" disabled={parts === null || parts < 1} onClick={submit}>
        Split
      </Button>
    </SplitFieldBox>
  )
}

/** Marked ranges: select, seek, edit, remove, plus the cut / concat switch and "split into N". */
export function TimeRanges(props: TimeRangesProps) {
  const { ranges, durationMs, mode, selectedIndex, thresholds } = props
  const total = totalSelectedMs(ranges, durationMs)
  return (
    <RootBox>
      <ModeRow>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={mode}
          aria-label="Output mode"
          onChange={(_event, value: number | null) => {
            if (value === ProcessingMode.cut || value === ProcessingMode.concat) {
              props.onModeChange(value)
            }
          }}
        >
          <ToggleButton value={ProcessingMode.cut}>Cut</ToggleButton>
          <ToggleButton value={ProcessingMode.concat}>Concat</ToggleButton>
        </ToggleButtonGroup>
        <SelectedDuration variant="body2" aria-label="Selected duration" $color={selectionColor(total, thresholds)}>
          {formatMillis(total)}
        </SelectedDuration>
        {props.onSplit !== undefined && <SplitField onSplit={props.onSplit} />}
      </ModeRow>
      <RangesList role="list" aria-label="Ranges">
        {ranges.length === 0 && (
          <EmptyRangesMessage variant="body2" color="text.secondary">
            No ranges yet. Press X to start one and X again to end it.
          </EmptyRangesMessage>
        )}
        {ranges.map((range, index) => (
          <RangeRow
            key={`${range[0]}-${range[1]}-${index}`}
            range={range}
            index={index}
            durationMs={durationMs}
            selected={selectedIndex === index}
            onSelect={props.onSelect}
            onSeek={props.onSeek}
            onRemove={props.onRemove}
            onChange={props.onChange}
          />
        ))}
      </RangesList>
    </RootBox>
  )
}

export default TimeRanges
