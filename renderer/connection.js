import { createElement as h, useCallback, useId, useSyncExternalStore } from 'react'
import { copiedLetters, svgLines } from './text-svg.js'
import { connectionView } from './connection-view.js'
import { colorPaint } from './palette.js'
import { PATTERN_METRICS, dashLayout } from './geo-metrics.js'
import { dashPieces } from './dash-pieces.js'
import { exportOutline, pageOutline } from './text-outline.js'
import { plainId } from './export-ids.js'

// Existing geo drawing is outside #71's edit scope. Keep this private painter
// on the shared metrics; extraction across shape painters belongs to that seam.
function Pattern({ id, props, paint }) {
  const scale = props.scale || 1, cell = PATTERN_METRICS.cell * scale
  const half = PATTERN_METRICS.dashLength * scale / (2 * Math.SQRT2)
  const d = Array.from({ length: PATTERN_METRICS.strokesPerCell }, (_, i) => {
    const center = cell * (i + .5) / PATTERN_METRICS.strokesPerCell
    return `M${center - half},${center + half} L${center + half},${center - half}`
  }).join(' ')
  return h('pattern', { id, patternUnits: 'userSpaceOnUse', width: cell, height: cell },
    h('rect', { width: cell, height: cell, fill: paint.semi }),
    h('path', { d, stroke: paint.pattern, strokeWidth: PATTERN_METRICS.lineWidth * scale, strokeLinecap: 'round', fill: 'none' }))
}

export function Connection({ scene, shape, theme, exported = false }) {
  const view = connectionView(scene.store), id = shape.id, maskId = useId(), patternId = useId()
  const subscribe = useCallback(notify => view.subscribe(id, notify), [view, id])
  const read = useCallback(() => view.get(id), [view, id])
  const geometry = useSyncExternalStore(subscribe, read, read)
  if (!geometry) return null
  const props = shape.props, { path, heads, label, bounds: b, width } = geometry
  const paint = colorPaint(props, theme), labelPaint = colorPaint({ color: props.labelColor }, theme).text, patterned = props.fill === 'pattern'
  const fill = props.fill === 'none' ? 'none' : patterned ? `url(#${patternId})` : props.fill === 'lined-fill' ? paint.lined : paint[props.fill] || paint.solid
  const stroke = { stroke: paint.stroke, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' }
  // Dashed, the body is drawn in pieces, each with its own dashes (#379); heads are always solid.
  const dashed = ['dashed', 'dotted'].includes(props.dash), bodies = dashed ? dashPieces(geometry.dashRuns, false) : [{ d: path.d }]
  const padding = width * 4 + 1, gap = (props.scale || 1) * 4
  // An inline SVG shorter than the text strut is shifted by baseline layout.
  // Anchor it explicitly so drawing and pure geometry share the same origin.
  return h('svg', { width: Math.max(1, b.w), height: Math.max(1, b.h), overflow: 'visible', style: { position: 'absolute', left: 0, top: 0 }, 'data-connection': shape.type },
    h('defs', null,
      patterned ? h(Pattern, { id: patternId, props, paint }) : null,
      h('mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: b.x - padding, y: b.y - padding, width: b.w + padding * 2, height: b.h + padding * 2 },
        h('rect', { x: b.x - padding, y: b.y - padding, width: b.w + padding * 2, height: b.h + padding * 2, fill: 'white' }),
        heads.filter(head => head.closed).map((head, key) => h('path', { key, d: head.d, fill: 'black' })),
        label ? h('rect', { x: label.bounds.x - gap, y: label.bounds.y - gap, width: label.bounds.w + gap * 2, height: label.bounds.h + gap * 2, rx: width, fill: 'black' }) : null)),
    bodies.map((body, i) => {
      const dash = dashed ? dashLayout(props, body.length, body.ends) : null
      return h('path', { key: i, 'data-connection-body': '', d: body.d, fill: 'none', ...stroke,
        strokeDasharray: dash?.array.join(' '), strokeDashoffset: dash?.offset, mask: `url(#${maskId})` })
    }),
    heads.map((head, i) => h('path', { key: i, 'data-connection-head': head.kind, d: head.d, fill: head.closed ? fill : 'none', ...stroke })),
    label ? h('g', { 'data-connection-label': '', 'aria-label': label.text, fill: labelPaint, textAnchor: 'start',
      style: copiedLetters() ? { textShadow: 'none' } : undefined },
    svgLines(label.lines, label.font, labelPaint, theme, exported ? exportOutline(theme, plainId(shape)) : pageOutline(theme))) : null)
}
