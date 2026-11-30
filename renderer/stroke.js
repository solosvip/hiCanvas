import { createElement as h, useId } from 'react'
import { getStrokeGeometry } from './stroke-geometry.js'
import { colorPaint, highlighterPaint } from './palette.js'
import { PATTERN_METRICS } from './geo-metrics.js'
import { strokePath } from './stroke-path.js'
export { strokePath } from './stroke-path.js'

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

export function Stroke({ shape, background = false, theme }) {
  const id = useId(), geometry = getStrokeGeometry(shape)
  if (!geometry) return null
  const props = shape.props, highlight = shape.type === 'highlight', paint = colorPaint(props, theme)
  const color = highlight ? highlighterPaint(props, theme) : paint.stroke
  const patterned = geometry.fill.length > 0 && props.fill === 'pattern'
  const fill = patterned ? `url(#${id})` : props.fill === 'lined-fill' ? paint.lined : paint[props.fill] || paint.solid
  return h('svg', { 'data-stroke-layer': highlight ? background ? 'background' : 'foreground' : 'ink', width: geometry.bounds.w, height: geometry.bounds.h, overflow: 'visible', style: { display: 'block' } },
    patterned ? h(Pattern, { id, scale: Math.abs(props.scale || 1), paint }) : null,
    geometry.fill.length ? h('path', { 'data-stroke-fill': '', d: strokePath(geometry.fill), fill }) : null,
    h('g', { fill: color, opacity: highlight ? background ? 0.82 : 0.35 : 1 },
      geometry.outlines.map((points, i) => h('path', { key: i, 'data-stroke-outline': '', d: strokePath(points), fillRule: 'nonzero' }))))
}
