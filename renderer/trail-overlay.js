import { createElement as h } from 'react'
import { renderFault } from './words.js'

// Both tools cross the same renderer seam: copy finite world points and derive
// bounds here instead of trusting caller-provided geometry or mutable arrays.
export function checkedTrailPoints(value, maxPoints, label) {
  if (!Array.isArray(value) || value.length > maxPoints || Array.from(value).some(p => !p || ![p.x, p.y].every(Number.isFinite))) {
    throw renderFault('overlays', `${label} needs at most ${maxPoints} finite points.`)
  }
  const points = Object.freeze(value.map(({ x, y }) => Object.freeze({ x, y })))
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const x = points.length ? Math.min(...xs) : 0, y = points.length ? Math.min(...ys) : 0
  const bounds = { x, y, w: points.length ? Math.max(...xs) - x : 0, h: points.length ? Math.max(...ys) - y : 0 }
  if (![bounds.w, bounds.h].every(Number.isFinite)) throw renderFault('overlays', `${label} needs bounds of a finite size.`)
  return { points, bounds: Object.freeze(bounds) }
}

const place = Object.freeze({ position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', overflow: 'visible', pointerEvents: 'none' })
// The trail of the laser, the eraser or the scribble, as large as it shows (overlays.js), in a layer that is no larger.
// The layer's corner is on a whole pixel, so that the trail does not tremble as it grows to the left.
export function TrailOverlay({ item, zoom, checkPaint }) {
  if (!item.points.length) return null
  const left = Math.floor(item.bounds.x * zoom), top = Math.floor(item.bounds.y * zoom)
  const [first, ...rest] = item.points.map(p => ({ x: p.x * zoom - left, y: p.y * zoom - top }))
  // Still on one spot it is a round dot. WebKit paints a path of no length with round caps twice over, its colour twice
  // as strong (tried 2026-12-10, #622), so the dot is a segment too short to see: a hundredth of a pixel.
  const next = rest.some(p => p.x !== first.x || p.y !== first.y) ? rest : [{ x: first.x + 0.01, y: first.y }]
  return h('svg', { ref: checkPaint, 'data-overlay-kind': item.kind, 'data-overlay-id': item.id, 'aria-hidden': true,
    width: Math.ceil(item.bounds.w * zoom) + 1, height: Math.ceil(item.bounds.h * zoom) + 1,
    style: { ...place, transform: `translate3d(${left}px,${top}px,0)` } },
  h('path', { d: `M${first.x},${first.y} L${next.map(p => `${p.x},${p.y}`).join(' ')}`, fill: 'none', stroke: `var(--color-overlay-${item.kind}-stroke)`,
    strokeLinecap: 'round', strokeLinejoin: 'round', style: { strokeWidth: `calc(var(--spacing-overlay-${item.kind}-stroke) * ${item.tailScale ?? 1})` } }))
}
