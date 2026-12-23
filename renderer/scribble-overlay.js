import { createElement as h } from 'react'
import { TrailOverlay } from './trail-overlay.js'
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
  return h(TrailOverlay, { item, zoom })
}
