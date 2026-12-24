import { createElement as h } from 'react'
import { wholePixel } from './whole-pixel.js'
import { renderFault } from './words.js'

// Where a point being dragged would snap to. The points of connections and notes
// themselves are on the outlines' canvas.
const style = Object.freeze({ position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', transformOrigin: '0 0' })
export function SnapPoint({ item, zoom }) {
  return h('div', { 'data-overlay-kind': item.kind, 'data-overlay-id': item.id, style }, item.handles.map(handle => h('div', {
    key: handle.id, 'data-connection-handle': handle.id, 'data-connection-kind': handle.kind,
    style: { ...style, width: 'var(--spacing-overlay-handle-size)', height: 'var(--spacing-overlay-handle-size)',
      borderRadius: 'var(--radius-full)', backgroundColor: 'var(--color-overlay-selection)',
      transform: `translate3d(${wholePixel(handle.x * zoom)}px,${wholePixel(handle.y * zoom)}px,0) translate(-50%,-50%)` },
  })))
}

export function checkedConnectionOverlay(item) {
  const badHandle = handle => !handle || typeof handle.id !== 'string' || !['vertex', 'create', 'bend', 'elbow'].includes(handle.kind)
    || ![handle.x, handle.y].every(Number.isFinite) || item.kind === 'note' && !Number.isFinite(handle.angle)
  if (!item.bounds || ![item.bounds.x, item.bounds.y, item.bounds.w, item.bounds.h].every(Number.isFinite) || item.bounds.w < 0 || item.bounds.h < 0
    || !Array.isArray(item.handles) || item.handles.some(badHandle)) throw renderFault('connections', 'A connection overlay needs valid control points.')
  return Object.freeze({ kind: item.kind, ...(typeof item.id === 'string' && { id: item.id }), ...(typeof item.activeId === 'string' && { activeId: item.activeId }), ...(item.touch && { touch: true }), bounds: Object.freeze({ ...item.bounds }), handles: Object.freeze(item.handles.map(handle => Object.freeze({ ...handle }))) })
}
