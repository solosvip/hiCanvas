import { screenToCanvas } from '../../renderer/geometry.js'

// The round handles of connections and notes. Which one the pointer is at:
// the points a connection already has come before those it could get; among
// the same kind the nearest, where legacy took the first (2026-12-01, two ends
// 16 px apart: the left one out to 12 px). A finger is at one only while it
// presses it.
export const isTouch = input => ['touch', 'pen'].includes(input?.pointerType)

export function pointAt(handles, page, zoom, reach) {
  const within = handles.map(handle => ({ handle, gap: Math.hypot(handle.x - page.x, handle.y - page.y) * zoom })).filter(({ gap }) => gap <= reach)
  within.sort((a, b) => (a.handle.kind === 'vertex' ? 0 : 1) - (b.handle.kind === 'vertex' ? 0 : 1) || a.gap - b.gap)
  return within[0]?.handle || null
}

export const pointUnder = (handles, input, camera, metrics) => pointAt(handles, screenToCanvas(input.point, camera), camera.z, isTouch(input) ? metrics.touchHit : metrics.pointHit)
export const hoveredPoint = (handles, pointer, camera, metrics) => pointer && pointer.pointerType !== 'touch' ? pointUnder(handles, pointer, camera, metrics) : null
