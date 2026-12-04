import { createElement as h, useId } from 'react'
import { getStrokeGeometry } from './stroke-geometry.js'
import { colorPaint, highlighterPaint } from './palette.js'
import { PATTERN_METRICS } from './geo-metrics.js'

function Pattern({ id, scale, paint }) {
  // Same observed document-unit tile as geometry fills. Kept local to the new
  // stroke renderer so this task does not change existing shape drawing.
  const cell = PATTERN_METRICS.cell * scale, half = PATTERN_METRICS.dashLength * scale / (2 * Math.SQRT2)
  const d = Array.from({ length: PATTERN_METRICS.strokesPerCell }, (_, i) => {
    const center = cell * (i + 0.5) / PATTERN_METRICS.strokesPerCell
    return `M${center - half},${center + half} L${center + half},${center - half}`
  }).join(' ')
  return h('defs', null, h('pattern', { id, patternUnits: 'userSpaceOnUse', width: cell, height: cell },
    h('rect', { width: cell, height: cell, fill: paint.semi }),
    h('path', { d, stroke: paint.pattern, strokeWidth: PATTERN_METRICS.lineWidth * scale, strokeLinecap: 'round', fill: 'none' })))
}

// Dashes as legacy sets them (2026-11-25, isolated legacy): twice the width on, twice
// off; dots 0.1 on and twice the width off; round ends, no offset.
const dashes = ({ dash, width }) => dash === 'dashed' ? `${width * 2} ${width * 2}` : dash === 'dotted' ? `0.1 ${width * 2}` : undefined

// The pen's own ink is filled; solid, dashed and dotted lines and the highlighter are
// the line down the middle, stroked (./freehand-ink.js).
function inkPath(ink, color, i) {
  const common = { key: i, 'data-stroke-outline': '', d: ink.paths[i] }
  if (ink.kind === 'fill') return h('path', { ...common, fill: color, fillRule: 'nonzero' })
  return h('path', { ...common, fill: 'none', stroke: color, strokeWidth: ink.width, strokeLinecap: 'round', strokeLinejoin: 'round',
    strokeDasharray: dashes(ink) })
}

export function Stroke({ shape, background = false, theme }) {
  const id = useId(), geometry = getStrokeGeometry(shape)
  if (!geometry) return null
  const props = shape.props, highlight = shape.type === 'highlight', paint = colorPaint(props, theme)
  const color = highlight ? highlighterPaint(props, theme) : paint.stroke
  const patterned = !!geometry.fillPath && props.fill === 'pattern'
  const fill = patterned ? `url(#${id})` : props.fill === 'lined-fill' ? paint.lined : paint[props.fill] || paint.solid
  const { bounds, ink } = geometry
  return h('svg', { 'data-stroke-layer': highlight ? background ? 'background' : 'foreground' : 'ink',
    width: Math.max(1, bounds.w), height: Math.max(1, bounds.h), overflow: 'visible', style: { display: 'block' } },
  patterned ? h(Pattern, { id, scale: Math.abs(props.scale || 1), paint }) : null,
  geometry.fillPath ? h('path', { 'data-stroke-fill': '', d: geometry.fillPath, fill }) : null,
  h('g', { opacity: highlight ? background ? 0.82 : 0.35 : 1 }, ink.paths.map((_, i) => inkPath(ink, color, i))))
}
