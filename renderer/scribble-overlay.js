import { createElement as h } from 'react'
import { renderFault } from './words.js'

export function checkedScribble(item) {
  // Engine tails retain at most 128 points. Allow up to 256 at this public
  // renderer boundary, bounding validation and SVG work even for hostile input.
  if (!Array.isArray(item?.points) || !item.points.length || item.points.length > 256
    || Array.from(item.points).some(p => !p || ![p.x, p.y].every(Number.isFinite))) throw renderFault('overlays', 'A scribble needs 1 to 256 finite points.')
  const points = Object.freeze(item.points.map(({ x, y }) => Object.freeze({ x, y })))
  const x = Math.min(...points.map(p => p.x)), y = Math.min(...points.map(p => p.y))
  const bounds = { x, y, w: Math.max(...points.map(p => p.x)) - x, h: Math.max(...points.map(p => p.y)) - y }
  if (![bounds.w, bounds.h].every(Number.isFinite)) throw renderFault('overlays', 'A scribble’s bounds need a finite size.')
  return Object.freeze({ kind: 'scribble', points, bounds: Object.freeze(bounds) })
}

export function ScribbleOverlay({ item, zoom }) {
  const points = item.points, first = points[0], path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')
  // Still on one spot it is a round dot. WebKit paints a path of no length with round caps twice over,
  // its colour twice as strong (seen 2026-12-10, #622, as in trail-overlay.js), so the dot is a segment
  // too short to see: a hundredth of a screen pixel.
  const still = points.every(p => p.x === first.x && p.y === first.y)
  const style = { position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', overflow: 'visible', pointerEvents: 'none' }
  return h('svg', { 'data-overlay-kind': 'scribble', 'aria-hidden': true, width: '100%', height: '100%', style },
    h('path', {
      d: still ? `M${first.x},${first.y} L${first.x + 0.01 / zoom},${first.y}` : path, fill: 'none', stroke: 'var(--color-overlay-scribble-stroke)',
      strokeLinecap: 'round', strokeLinejoin: 'round', style: { strokeWidth: `calc(var(--spacing-overlay-scribble-stroke) / ${zoom})` },
    }))
}
