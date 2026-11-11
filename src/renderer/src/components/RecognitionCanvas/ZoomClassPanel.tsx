/**
 * Floating panel in the zoom window (spec §4.9 extension): lists the classes actually present
 * among this image's boxes, alphabetically (a "group" per class). Hovering a group asks the
 * parent to highlight every box of that class; clicking it (or Shift+clicking, for the delete-
 * without-a-dialog path) asks the parent to act on the whole class.
 *
 * Re-classing or deleting a single box is the more common case, so each group is expanded by
 * default into a subgroup -- one entry per box of that class, same hover/click/Shift+click
 * semantics but scoped to that one box -- and can be collapsed with its chevron (not the row
 * itself, so it doesn't fight with the row's own click).
 */
import { useState } from 'react'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import type { Box as RecognitionBox, ClassEntry } from '@shared/domain/recognition'
import { COLOR_BY_SOURCE } from './boxSelection'

export interface ZoomClassPanelProps {
  boxes: readonly RecognitionBox[]
  classes: readonly ClassEntry[]
  onHoverGroup: (classId: number | null) => void
  onHoverBox: (boxId: string | null) => void
  onPickGroup: (classId: number, shiftKey: boolean) => void
  onPickBox: (box: RecognitionBox, shiftKey: boolean) => void
}

export default function ZoomClassPanel({
  boxes,
  classes,
  onHoverGroup,
  onHoverBox,
  onPickGroup,
  onPickBox
}: ZoomClassPanelProps) {
  // Tracking collapsed (not expanded) ids means every group -- including one that only now
  // gained its first box -- defaults to expanded without having to know all class ids upfront.
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const toggleExpanded = (classId: number): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(classId)) next.delete(classId)
      else next.add(classId)
      return next
    })
  }

  const presentClassIds = new Set(boxes.map((box) => box.classId))
  const imageClasses = classes
    .filter((entry) => presentClassIds.has(entry.id))
    .slice()
    .sort((a, b) => a.class.localeCompare(b.class))
  if (imageClasses.length === 0) return null

  return (
    <Box
      data-testid="recognition-zoom-class-panel"
      sx={{
        position: 'absolute',
        top: 8,
        right: 8,
        zIndex: 1,
        maxHeight: 'calc(100% - 16px)',
        overflowY: 'auto',
        bgcolor: 'rgba(0, 0, 0, 0.75)',
        borderRadius: 1,
        p: 0.5,
        minWidth: 160
      }}
    >
      {imageClasses.map((entry) => {
        const classBoxes = boxes.filter((box) => box.classId === entry.id)
        const isExpanded = !collapsed.has(entry.id)
        return (
          <Box key={entry.id}>
            <Box
              data-testid="recognition-zoom-class-item"
              role="button"
              tabIndex={0}
              onMouseEnter={() => onHoverGroup(entry.id)}
              onMouseLeave={() => onHoverGroup(null)}
              onClick={(event) => onPickGroup(entry.id, event.shiftKey)}
              sx={{
                display: 'flex',
                alignItems: 'center',
                py: 0.25,
                borderRadius: 0.5,
                cursor: 'pointer',
                '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.15)' }
              }}
            >
              <IconButton
                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                size="small"
                onClick={(event) => {
                  event.stopPropagation()
                  toggleExpanded(entry.id)
                }}
                sx={{ color: '#ffffff', p: 0.25 }}
              >
                {isExpanded ? (
                  <ExpandMoreIcon fontSize="small" />
                ) : (
                  <ChevronRightIcon fontSize="small" />
                )}
              </IconButton>
              <Typography
                data-testid="recognition-zoom-class-name"
                component="span"
                sx={{ fontSize: 13, color: '#ffffff' }}
              >
                {entry.class}
              </Typography>
              <Typography component="span" sx={{ fontSize: 11, color: 'grey.400', ml: 0.5 }}>
                ({classBoxes.length})
              </Typography>
              {entry.key !== undefined && (
                <Typography component="span" sx={{ fontSize: 11, color: 'grey.400', ml: 0.5 }}>
                  [{entry.key}]
                </Typography>
              )}
            </Box>
            {isExpanded && (
              <Box sx={{ pl: 4 }}>
                {classBoxes.map((box, index) => (
                  <Box
                    key={box.id}
                    data-testid="recognition-zoom-class-subitem"
                    role="button"
                    tabIndex={0}
                    onMouseEnter={() => onHoverBox(box.id)}
                    onMouseLeave={() => onHoverBox(null)}
                    onClick={(event) => onPickBox(box, event.shiftKey)}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.75,
                      px: 1,
                      py: 0.25,
                      borderRadius: 0.5,
                      cursor: 'pointer',
                      '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.15)' }
                    }}
                  >
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: COLOR_BY_SOURCE[box.source],
                        flexShrink: 0
                      }}
                    />
                    <Typography component="span" sx={{ fontSize: 12, color: 'grey.300' }}>
                      Box {index + 1}
                    </Typography>
                  </Box>
                ))}
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}
