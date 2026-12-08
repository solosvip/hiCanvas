import { createElement as h } from 'react'
import { checkedTrailPoints, TrailOverlay } from './trail-overlay.js'
import { renderFault } from './words.js'

export function checkedEraser(item) {
  if (!Array.isArray(item.ids) || Array.from(item.ids).some(id => typeof id !== 'string' || !id.startsWith('shape:') || id.length <= 6)
    || item.tailScale !== undefined && (!Number.isFinite(item.tailScale) || item.tailScale < 0 || item.tailScale > 1)) {
    throw renderFault('overlays', 'An eraser needs shape ids, at most 256 finite points and a tail scale from 0 to 1.')
  }
  const trail = checkedTrailPoints(item.points, 256, 'An eraser trail')
  return Object.freeze({ kind: 'eraser', ids: Object.freeze([...new Set(item.ids)]), ...trail, tailScale: item.tailScale ?? 1 })
}

export function EraserOverlay({ item, zoom }) {
  return h(TrailOverlay, { item, zoom })
}
