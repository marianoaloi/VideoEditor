/** Virtualised table: one row per duplicate group, one picture+info pair per member. */
import { useVirtualizer } from '@tanstack/react-virtual'
import type { RefObject } from 'react'
import type { HashKind } from '@shared/domain/hash'
import { EmptyMessage, MemberCellBox, RowBox, ScrollContainer, VirtualSpacer } from './DuplicatesTable.styled'
import { InfoCell, INFO_WIDTH, PictureCell } from './MemberCells'
import { pathKey } from '@shared/core/duplicates'
import type { FactsMap, TableRow } from './grouping'

export interface DuplicatesTableProps {
  rows: readonly TableRow[]
  kind: HashKind
  facts: FactsMap
  selected: readonly string[]
  cellSize: number
  scrollRef: RefObject<HTMLDivElement | null>
  onToggle(path: string): void
}

export default function DuplicatesTable(props: DuplicatesTableProps) {
  const { rows, kind, facts, selected, cellSize, scrollRef, onToggle } = props
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => cellSize,
    overscan: 2,
    // jsdom has no layout: give the virtualizer a viewport so tests render rows.
    initialRect: { width: 1200, height: 800 }
  })
  const chosen = new Set(selected.map((p) => pathKey(p)))
  return (
    <ScrollContainer ref={scrollRef} data-testid="dup-scroll">
      {rows.length === 0 && (
        <EmptyMessage color="text.secondary">No duplicate groups for this key.</EmptyMessage>
      )}
      <VirtualSpacer $height={virtualizer.getTotalSize()}>
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index]
          if (row === undefined) return null
          const firstSize = row.members[0]?.row.sizeFile ?? 0
          return (
            <RowBox
              key={row.id}
              data-testid="dup-row"
              $height={cellSize}
              style={{ transform: `translateY(${item.start}px)` }}
            >
              {row.members.map((member) => {
                const isSel = chosen.has(pathKey(member.path))
                return (
                  <MemberCellBox
                    key={member.path}
                    role="button"
                    aria-pressed={isSel}
                    aria-label={member.path}
                    data-selected={isSel}
                    onClick={() => onToggle(member.path)}
                    $width={cellSize + INFO_WIDTH}
                    $height={cellSize}
                    $selected={isSel}
                  >
                    <PictureCell member={member} kind={kind} size={cellSize} />
                    <InfoCell
                      member={member}
                      kind={kind}
                      facts={facts[member.path]}
                      firstSize={firstSize}
                      height={cellSize}
                    />
                  </MemberCellBox>
                )
              })}
            </RowBox>
          )
        })}
      </VirtualSpacer>
    </ScrollContainer>
  )
}
