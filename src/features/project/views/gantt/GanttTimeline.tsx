/**
 * Gantt SVG pieces: `GanttHeader` (month/week/day bands + today marker) and
 * `GanttBody` (weekend shading, row bands, today line, bars with progress
 * fill, milestone diamonds, dependency arrows, critical-path highlight and
 * the drag preview). Pure rendering — all state and mutations live in
 * `GanttView`.
 *
 * Props: see `GanttHeaderProps` / `GanttBodyProps`.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import { cn } from '@/lib/cn'
import { STATUS_HEX, hexToRgba, statusHex } from '@/lib/colors'
import { BAR_HEIGHT, HEADER_HEIGHT, ROW_HEIGHT, edgePath, headerBands, previewGeometry, weekendRects, xForDate, type BarGeometry, type DependencyEdge, type DragMode, type DragPreview, type GanttRange, type GanttRow, type GanttZoom } from './ganttModel'

const CRITICAL = STATUS_HEX.overdue
const HANDLE = 6
const DIAMOND = 8

export interface GanttHeaderProps {
  range: GanttRange
  zoom: GanttZoom
  pxPerDay: number
  width: number
  today: string
}

export function GanttHeader({ range, zoom, pxPerDay, width, today }: GanttHeaderProps) {
  const { top, bottom } = headerBands(range, zoom, pxPerDay)
  const half = HEADER_HEIGHT / 2
  const todayX = xForDate(today, range, pxPerDay)
  return (
    <svg width={width} height={HEADER_HEIGHT} className="block select-none" aria-hidden="true" data-testid="gantt-header">
      {top.map((b) => (
        <g key={b.key}>
          <line x1={b.x} y1={0} x2={b.x} y2={HEADER_HEIGHT} stroke="var(--color-border)" />
          <text x={b.x + 6} y={half - 7} fontSize={11} fontWeight={600} fill="var(--color-text-2)">
            {b.label}
          </text>
        </g>
      ))}
      <line x1={0} y1={half} x2={width} y2={half} stroke="var(--color-border)" />
      {bottom.map((b) => (
        <g key={b.key}>
          <line x1={b.x} y1={half} x2={b.x} y2={HEADER_HEIGHT} stroke="var(--color-border)" />
          {b.width >= 14 && (
            <text x={b.x + (zoom === 'day' ? b.width / 2 : 5)} y={HEADER_HEIGHT - 8} fontSize={10.5} textAnchor={zoom === 'day' ? 'middle' : 'start'} fill={zoom === 'day' && b.key === today ? 'var(--color-brand)' : 'var(--color-text-3)'} fontWeight={zoom === 'day' && b.key === today ? 700 : 400}>
              {b.label}
            </text>
          )}
        </g>
      ))}
      <rect x={todayX + pxPerDay / 2 - 1} y={0} width={2} height={HEADER_HEIGHT} fill="var(--color-brand)" opacity={0.6} />
    </svg>
  )
}

export interface GanttBodyProps {
  rows: GanttRow[]
  range: GanttRange
  zoom: GanttZoom
  pxPerDay: number
  width: number
  today: string
  edges: DependencyEdge[]
  critical: ReadonlySet<string>
  showCritical: boolean
  drag: DragPreview | null
  canEdit: boolean
  hovered: string | null
  onHover: (name: string | null) => void
  onOpen: (name: string) => void
  onBarPointerDown: (e: ReactPointerEvent<SVGElement>, row: GanttRow, mode: DragMode) => void
  onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => void
  onPointerUp: (e: ReactPointerEvent<SVGSVGElement>) => void
  onPointerCancel: () => void
}

export function GanttBody({ rows, range, zoom, pxPerDay, width, today, edges, critical, showCritical, drag, canEdit, hovered, onHover, onOpen, onBarPointerDown, onPointerMove, onPointerUp, onPointerCancel }: GanttBodyProps) {
  const height = Math.max(ROW_HEIGHT, rows.length * ROW_HEIGHT)
  const weekends = zoom === 'day' ? weekendRects(range, pxPerDay) : []
  const todayX = xForDate(today, range, pxPerDay) + pxPerDay / 2
  const index = new Map<string, number>()
  const geometry = new Map<string, BarGeometry>()
  rows.forEach((r, i) => {
    index.set(r.task.name, i)
    if (r.bar) geometry.set(r.task.name, previewGeometry(r.bar, r.task.name, drag, pxPerDay))
  })
  const dimOthers = showCritical && critical.size > 0

  return (
    <svg
      width={width}
      height={height}
      className={cn('block select-none', drag && 'cursor-grabbing')}
      role="list"
      aria-label="Timeline"
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onMouseLeave={() => onHover(null)}
      data-testid="gantt-timeline"
    >
      <defs>
        <marker id="gantt-arrow" markerWidth={6} markerHeight={6} refX={5} refY={3} orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0,0 L6,3 L0,6 z" fill="var(--color-text-3)" />
        </marker>
        <marker id="gantt-arrow-critical" markerWidth={6} markerHeight={6} refX={5} refY={3} orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0,0 L6,3 L0,6 z" fill={CRITICAL} />
        </marker>
        {/* hatch for the synthetic lead-in of bars that have a due date but no start */}
        <pattern id="gantt-nostart" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={6} stroke="var(--color-bg-elevated)" strokeWidth={2} />
        </pattern>
      </defs>

      {/* weekends (day zoom) */}
      {weekends.map((w) => (
        <rect key={w.x} x={w.x} y={0} width={w.width} height={height} fill="var(--color-bg-subtle)" />
      ))}

      {/* row bands + separators */}
      {rows.map((r, i) => (
        <g key={r.task.name} role="listitem" aria-label={r.task.subject}>
          <rect
            x={0}
            y={i * ROW_HEIGHT}
            width={width}
            height={ROW_HEIGHT}
            fill={hovered === r.task.name ? 'var(--color-bg-hover)' : 'transparent'}
            onMouseEnter={() => onHover(r.task.name)}
            onClick={() => onOpen(r.task.name)}
            className="cursor-pointer"
          />
          <line x1={0} y1={(i + 1) * ROW_HEIGHT - 0.5} x2={width} y2={(i + 1) * ROW_HEIGHT - 0.5} stroke="var(--color-border)" opacity={0.6} />
        </g>
      ))}

      {/* today */}
      <line x1={todayX} y1={0} x2={todayX} y2={height} stroke="var(--color-brand)" strokeWidth={1.5} strokeDasharray="4 3" opacity={0.8} data-testid="gantt-today" />

      {/* dependency arrows */}
      {edges.map((e) => {
        const fi = index.get(e.from)
        const ti = index.get(e.to)
        const from = geometry.get(e.from)
        const to = geometry.get(e.to)
        if (fi === undefined || ti === undefined || !from || !to) return null
        const onPath = critical.has(e.from) && critical.has(e.to)
        const x1 = from.milestone ? from.x + from.width - pxPerDay / 2 + DIAMOND : from.x + from.width
        const x2 = to.milestone ? to.x + to.width - pxPerDay / 2 - DIAMOND : to.x
        return (
          <path
            key={`${e.from}>${e.to}`}
            d={edgePath(x1, fi * ROW_HEIGHT + ROW_HEIGHT / 2, x2, ti * ROW_HEIGHT + ROW_HEIGHT / 2)}
            fill="none"
            stroke={onPath ? CRITICAL : 'var(--color-text-3)'}
            strokeWidth={onPath ? 2 : 1.25}
            opacity={dimOthers && !onPath ? 0.3 : 0.9}
            markerEnd={onPath ? 'url(#gantt-arrow-critical)' : 'url(#gantt-arrow)'}
            pointerEvents="none"
            data-testid="gantt-edge"
          />
        )
      })}

      {/* bars */}
      {rows.map((r, i) => {
        const bar = geometry.get(r.task.name)
        if (!bar) return null
        const y = i * ROW_HEIGHT
        const color = statusHex(r.task.status)
        const onPath = critical.has(r.task.name)
        const dim = dimOthers && !onPath
        const cy = y + ROW_HEIGHT / 2
        const progress = Math.min(100, Math.max(0, r.task.progress || 0))
        const label = `${r.task.subject}${bar.hasStart ? ` · ${bar.start}` : ''} → ${bar.end}${drag?.name === r.task.name && drag.delta !== 0 ? ` (${drag.delta > 0 ? '+' : ''}${drag.delta}d)` : ''}`
        const interactive = canEdit
          ? {
              onPointerDown: (e: ReactPointerEvent<SVGElement>) => onBarPointerDown(e, r, 'move'),
            }
          : { onClick: () => onOpen(r.task.name) }
        if (bar.milestone) {
          const cx = bar.x + bar.width - pxPerDay / 2
          return (
            <g key={r.task.name} opacity={dim ? 0.35 : 1} className={canEdit ? 'cursor-grab' : 'cursor-pointer'} onMouseEnter={() => onHover(r.task.name)} data-testid="gantt-bar" data-task={r.task.name} data-milestone="true" {...interactive}>
              <title>{label}</title>
              <polygon points={`${cx},${cy - DIAMOND} ${cx + DIAMOND},${cy} ${cx},${cy + DIAMOND} ${cx - DIAMOND},${cy}`} fill={color} stroke={onPath ? CRITICAL : 'var(--color-bg)'} strokeWidth={onPath ? 2 : 1.5} />
              <text x={cx + DIAMOND + 6} y={cy + 4} fontSize={11} fill="var(--color-text-2)" pointerEvents="none">
                {r.task.subject}
              </text>
            </g>
          )
        }
        const by = y + (ROW_HEIGHT - BAR_HEIGHT) / 2
        return (
          <g key={r.task.name} opacity={dim ? 0.35 : 1} className={canEdit ? 'cursor-grab' : 'cursor-pointer'} onMouseEnter={() => onHover(r.task.name)} data-testid="gantt-bar" data-task={r.task.name} {...interactive}>
            <title>{label}</title>
            <rect x={bar.x} y={by} width={bar.width} height={BAR_HEIGHT} rx={4} fill={hexToRgba(color, 0.28)} stroke={onPath ? CRITICAL : color} strokeWidth={onPath ? 2 : 1} />
            {progress > 0 && <rect x={bar.x} y={by} width={Math.max(2, (bar.width * progress) / 100)} height={BAR_HEIGHT} rx={4} fill={color} />}
            {!bar.hasStart && <rect x={bar.x} y={by} width={Math.min(bar.width / 2, pxPerDay)} height={BAR_HEIGHT} rx={4} fill="url(#gantt-nostart)" opacity={0.6} />}
            {canEdit && (
              <>
                <rect x={bar.x} y={by} width={HANDLE} height={BAR_HEIGHT} fill="transparent" className="cursor-ew-resize" onPointerDown={(e) => onBarPointerDown(e, r, 'start')} data-testid="gantt-handle-start" />
                <rect x={bar.x + bar.width - HANDLE} y={by} width={HANDLE} height={BAR_HEIGHT} fill="transparent" className="cursor-ew-resize" onPointerDown={(e) => onBarPointerDown(e, r, 'end')} data-testid="gantt-handle-end" />
              </>
            )}
            <text x={bar.x + bar.width + 6} y={cy + 4} fontSize={11} fill="var(--color-text-2)" pointerEvents="none">
              {r.task.subject}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
