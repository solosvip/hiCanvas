import { pointInFrame } from './selection-frame.js'
import { resizeHandles } from './selection-transform.js'
import { editFault } from '../words.js'

// Half-extents and radii in screen CSS pixels, the same at every zoom; DESIGN owns
// what is painted. The mouse, isolated legacy with native input: corners take hold
// ±6 px and edges ±4 px, and a circle of 6 px radius 7 px outside each corner in
// both axes turns (2026-11-25, cursor grid and actual drags). Points of connections
// and notes are taken within 12 px (2026-12-01: 13 is past them). A finger: its
// rotate handle stands 15.75 px off; corners, points and that handle were taken
// within 20 px, edges not at all. Ours reach 22 px: 44 px is the least a finger
// should have to hit.
export const selectionHandleMetrics = Object.freeze({ cornerHit: 6, edgeHit: 4, rotationOffset: 7, rotationRadius: 6, pointHit: 12, touchHit: 22, touchRotationOffset: 15.75 })

export function describeSelection(selection, ids, rotation) {
  const frame = selection.get(ids, rotation)
  if (!frame) return null
  const transformable = frame.w > 0 && frame.h > 0
  const handles = []
  const capability = selection.capability(ids), canRotate = selection.canRotate(ids)
  if (transformable && capability.canScale && !capability.hideResizeHandles) for (const [id, [x, y]] of Object.entries(resizeHandles)) handles.push({ id, kind: 'resize', x: x * frame.w, y: y * frame.h, corner: x !== .5 && y !== .5 })
  for (const [id, [x, y]] of Object.entries(resizeHandles)) if (canRotate && x !== .5 && y !== .5) handles.push({ id, kind: 'rotate', x: x * frame.w, y: y * frame.h, directionX: x === 0 ? -1 : 1, directionY: y === 0 ? -1 : 1 })
  return { kind: 'selection', id: ids.join(','), bounds: { x: frame.x, y: frame.y, w: frame.w, h: frame.h }, rotation: frame.rotation, handles }
}

// What of it is drawn depends on its size on the screen. 2026-12-01, isolated
// legacy, its overlay canvas read back at one and four pixels to the CSS pixel:
// a box under 16 px both ways keeps only its top left corner, under 16 px one way
// only that and the bottom right one, whatever was turned or flipped. Selected with
// a finger it has a rotate handle over the middle of its top, or left of it when
// narrower than 32 px, or none when lower than that too; a text object from about
// 46 px up has a bar on each side to widen it (44.5 had none, 47.5 had). Corners
// which are not drawn can still be taken. A single picture or video has the rotate
// handle under its bottom instead, but turned between two and three fifths of a full
// turn over its top again (144° under, 145° and 215° over, 216° under).
const cornerMinimum = 16, rotateMinimum = 32, barMinimum = 46, turn = Math.PI * 2
export function fitSelection({ bounds: { w, h }, rotation = 0, handles }, zoom, touch) {
  const small = [w, h].filter(size => size * zoom < cornerMinimum).length
  const under = ['image', 'video'].includes(touch) && Math.abs((rotation % turn + turn) % turn / turn - .5) >= .1 - 1e-9
  return {
    corners: small === 2 ? 1 : small ? 2 : 4,
    rotate: touch && handles.some(handle => handle.kind === 'rotate') ? w * zoom >= rotateMinimum ? under ? 'bottom' : 'top' : h * zoom >= rotateMinimum ? 'left' : null : null,
    bars: touch === 'text' && h * zoom >= barMinimum,
  }
}
// Cropping (N01, N02, N05, N06): a corner and the middle of every side, but under 40 px
// either way only the top left and the bottom right corner. A finger has the rotate
// handle of a selected picture.
const cropMinimum = 40
export function fitCrop(overlay, zoom, touch) {
  const { w, h } = overlay.bounds, small = Math.min(w, h) * zoom < cropMinimum - 1e-6
  return { corners: small ? 2 : 4, rotate: fitSelection(overlay, zoom, touch && 'image').rotate, edges: small ? 'hidden' : 'drawn' }
}
const drawnCorners = { 1: ['top_left'], 2: ['top_left', 'bottom_right'] }
export function fittedHandles({ bounds: { w, h }, handles }, { corners, rotate, bars, edges }) {
  const fitted = handles.map(handle => handle.corner && drawnCorners[corners] && !drawnCorners[corners].includes(handle.id) ? { ...handle, hidden: true }
    : edges && handle.kind === 'resize' && !handle.corner ? { ...handle, edge: true, ...(edges === 'hidden' && { hidden: true }) }
    : bars && ['left', 'right'].includes(handle.id) ? { ...handle, bar: true } : handle)
  const [x, y, directionX, directionY] = { top: [w / 2, 0, 0, -1], bottom: [w / 2, h, 0, 1], left: [0, h / 2, -1, 0] }[rotate] || []
  if (rotate) fitted.push({ id: 'touch', kind: 'rotate', touch: true, x, y, directionX, directionY })
  return fitted
}

export function checkedHandleMetrics(value) {
  if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))) throw editFault('Handle hit sizes need numbers.', 'interaction')
  const result = { ...selectionHandleMetrics, ...value }
  if (Object.keys(result).some(key => !Object.hasOwn(selectionHandleMetrics, key) || !Number.isFinite(result[key]) || result[key] <= 0)) {
    throw editFault('Handle hit sizes must be finite and positive.', 'interaction')
  }
  return Object.freeze(result)
}

// A finger takes the nearest of what it is drawn. Inside the box a corner reaches
// a quarter across, so that the middle of a small object still moves it. While
// cropping it takes a side as well, all along, unless a corner is there; against the
// rotate handle in front of it, it is how far out the finger is that counts.
function touchedHandle({ bounds: { w, h }, handles }, local, zoom, { cornerHit, touchHit, touchRotationOffset }) {
  let found = null, nearest = Infinity, out = Infinity
  const inward = size => Math.min(touchHit, Math.max(cornerHit, size * zoom / 4))
  for (const handle of handles) {
    const { corner, bar, touch } = handle
    if (!corner && !bar && !touch) continue
    const x = (local.x - handle.x) * zoom - (touch ? handle.directionX * touchRotationOffset : 0), y = (local.y - handle.y) * zoom - (touch ? handle.directionY * touchRotationOffset : 0)
    const inX = touch ? touchHit : (handle.x === 0 ? x : -x) > 0 ? inward(w) : touchHit, inY = corner && (handle.y === 0 ? y : -y) > 0 ? inward(h) : touchHit
    if (Math.abs(x) <= inX && Math.abs(y) <= inY && Math.hypot(x, y) < nearest) { found = handle; nearest = Math.hypot(x, y); out = Math.abs(handle.directionX ? x : y) }
  }
  if (found?.corner) return found
  for (const handle of handles) {
    if (!handle.edge) continue
    const across = ['top', 'bottom'].includes(handle.id), along = across ? local.x : local.y, off = (across ? local.y - handle.y : local.x - handle.x) * zoom
    const inside = (across ? handle.y : handle.x) === 0 ? off > 0 : off < 0, gap = Math.abs(off)
    if (along >= 0 && along <= (across ? w : h) && gap <= (inside ? inward(across ? h : w) : touchHit) && gap < out) { found = handle; out = gap }
  }
  return found
}

export function hitSelectionHandle(overlay, point, zoom, metrics = selectionHandleMetrics, touch = false) {
  if (!overlay) return null
  const frame = { ...overlay.bounds, rotation: overlay.rotation }, local = pointInFrame(frame, point)
  if (touch) return touchedHandle(overlay, local, zoom, metrics)
  const { cornerHit, edgeHit, rotationOffset, rotationRadius } = metrics
  for (const h of overlay.handles.filter(h => h.kind === 'resize' && h.corner)) if (Math.abs(local.x - h.x) * zoom <= cornerHit && Math.abs(local.y - h.y) * zoom <= cornerHit) return h
  for (const h of overlay.handles.filter(h => h.kind === 'resize' && !h.corner)) {
    const horizontal = h.id === 'top' || h.id === 'bottom'
    if (horizontal && local.x >= 0 && local.x <= frame.w && Math.abs(local.y - h.y) * zoom <= edgeHit || !horizontal && local.y >= 0 && local.y <= frame.h && Math.abs(local.x - h.x) * zoom <= edgeHit) return h
  }
  for (const h of overlay.handles.filter(h => h.kind === 'rotate' && !h.touch)) if (Math.hypot((local.x - h.x) * zoom - h.directionX * rotationOffset, (local.y - h.y) * zoom - h.directionY * rotationOffset) <= rotationRadius) return h
  return null
}

export function inSelectionBox(overlay, point) {
  if (!overlay) return false
  const { x, y } = pointInFrame({ ...overlay.bounds, rotation: overlay.rotation }, point), { w, h } = overlay.bounds
  return x >= 0 && y >= 0 && x <= w && y <= h
}

// The cursor of a handle turns with what it turns: a resize cursor lies along the
// line from the middle through the handle, a turn cursor bows out of its corner, both
// at any angle, not snapped (isolated legacy 2026-12-03, C01, C02, C12, C13). The
// angle is on the screen, from x towards y; 0 is the right edge, or the top left
// corner for a turn. A resize cursor points both ways, so its angle is below π.
export function selectionHandleCursor(handle, rotation) {
  if (!handle) return { handleCursor: null }
  // A finger's turn handle is not on a corner; it never shows a cursor.
  const [x, y] = resizeHandles[handle.id] || [0, 0]
  const turn = handle.kind === 'rotate', angle = Math.atan2(y - .5, x - .5) + rotation + (turn ? Math.PI * 3 / 4 : 0), period = turn ? Math.PI * 2 : Math.PI
  return { handleCursor: turn ? 'rotate' : 'resize', cursorRotation: (angle % period + period) % period }
}
