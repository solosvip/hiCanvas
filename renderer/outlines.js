import { createElement as h, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useValue } from '@tldraw/state-react'
import { connectionView } from './connection-view.js'
import { createOutlinePainter } from './outline-painter.js'
import { warmUpOutlines } from './outline-warm-up.js'
import { connected, createOutlinePaths, outlineIds } from './outline-paths.js'
import { createAnchorLines } from './anchor-painter.js'
import { renderFault } from './words.js'

// The lines around selected and hovered objects, the selection box, its handles and
// what a gesture is about to do.
// 2026-11-30, isolated legacy, its own overlay canvas read back (D22–D26), the
// same on a light and a dark board: rgb(49,130,237), 1.5 screen px wide at every
// zoom from 5% to 800% and never snapped to a pixel row (on a whole position two
// rows of 191/255), round joins and caps. Every outline is in one path stroked
// once: where two objects meet the line is no stronger, and hovering a selected
// object changes nothing. The box is a stroke of its own over them (239 where it
// lies on an outline). A group has its box dashed instead, selected or hovered:
// each side is floor(length / 8) dashes of 4 px, evenly apart, beginning and
// ending with half a one, so that corners are always covered.
// The line around what an arrow would hold on to is another outline. A frame about to
// take in what is moved has 2.5 px instead, centred on its edge like the rest (64 and
// 255 on a whole position), at every zoom, light and dark (I03, I04). Where an elbow's end can
// be put on its target is marked by points, over the lines and under the arrow's own.
// One canvas for all of it: 5000 outlines are a single stroke, where an element
// per object would be 5000 more layers to move on every step. It is painted in
// the commit that moves the board, so the lines never trail what they go round.
const canvasStyle = Object.freeze({ position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', pointerEvents: 'none', visibility: 'hidden' })
const empty = Object.freeze([])
const outlineOf = items => items.find(item => item.kind === 'outline')
const boxed = item => item.kind === 'selection' || item.kind === 'crop'
const boxOf = items => items.find(item => boxed(item) && item.edges !== false)
// Not the picture of a crop: what changed is told by comparing the text of this.
const handlesOf = items => { const { kind, bounds, rotation, handles } = items.find(item => boxed(item) && item.handles?.length) || {}; return handles ? { kind, bounds, rotation, handles } : null }
const pointsOf = items => items.find(item => ['connection', 'note'].includes(item.kind)) || null
const hintsOf = items => items.find(item => item.kind === 'hints') || null

const checkedIds = new WeakSet()
// Copies of thousands of ids on every pointer step would be the slowest part of
// hovering. The caller hands over frozen lists and keeps them while they hold.
function idList(value) {
  if (checkedIds.has(value)) return value
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string')) throw renderFault('overlays', 'An outline needs a list of shape ids.')
  const list = Object.isFrozen(value) ? value : Object.freeze([...value])
  checkedIds.add(list)
  return list
}
function groupFrames(groups = empty) {
  if (!Array.isArray(groups) || groups.some(f => !f || ![f.x, f.y, f.w, f.h, f.rotation].every(Number.isFinite) || f.w < 0 || f.h < 0)) {
    throw renderFault('overlays', 'A group box needs valid canvas bounds.')
  }
  return Object.freeze(groups.map(f => Object.freeze({ x: f.x, y: f.y, w: f.w, h: f.h, rotation: f.rotation })))
}
const maybeId = value => value === undefined || value === null || typeof value === 'string'
export function checkedOutline(item) {
  if (!maybeId(item.hoveredId)) throw renderFault('overlays', 'A hover outline needs a shape id or null.')
  return Object.freeze({ kind: 'outline', ids: idList(item.ids || empty), labelIds: idList(item.labelIds || empty), hoveredId: item.hoveredId ?? null, groups: groupFrames(item.groups) })
}
export function checkedHints(item) {
  const { targetId = null, frameId = null, arrowId = null, places = null, marks = false } = item
  if (![targetId, frameId, arrowId].every(maybeId) || typeof marks !== 'boolean') throw renderFault('overlays', 'A hint needs a shape id or null.')
  const finite = point => Number.isFinite(point?.x) && Number.isFinite(point.y)
  if (places && (!Array.isArray(places.points) || ![...places.points, ...places.at ? [places.at] : []].every(finite) || typeof places.edge !== 'boolean')) {
    throw renderFault('overlays', 'An anchor needs finite canvas coordinates.')
  }
  return Object.freeze({ kind: 'hints', targetId, frameId, arrowId, places: places && Object.freeze({ points: Object.freeze(places.points.map(({ x, y }) => Object.freeze({ x, y }))), at: places.at ? Object.freeze({ x: places.at.x, y: places.at.y }) : null, edge: places.edge }), marks })
}

const sameBox = (a, b) => a === b || Boolean(a && b && a.rotation === b.rotation && ['x', 'y', 'w', 'h'].every(key => a.bounds[key] === b.bounds[key]))
const sameGroups = (a, b) => a === b || a.length === b.length && a.every((frame, i) => ['x', 'y', 'w', 'h', 'rotation'].every(key => frame[key] === b[i][key]))
const sameOutline = (a, b) => a === b || Boolean(a && b && a.ids === b.ids && a.labelIds === b.labelIds && a.hoveredId === b.hoveredId)
const alike = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
// Overlays are described afresh on every input. Keeping the previous value while
// it says the same spares both the geometry and the paint.
function useKept(value, same) {
  const kept = useRef(value)
  if (!same(kept.current, value)) kept.current = value
  return kept.current
}

export function CanvasOutlines({ scene, camera, overlays, theme }) {
  const view = useValue(camera), items = useValue(overlays), ref = useRef(null), painter = useRef(null)
  const item = useKept(outlineOf(items), sameOutline), groups = useKept(outlineOf(items)?.groups || empty, sameGroups), box = useKept(boxOf(items), sameBox)
  const handles = useKept(handlesOf(items), alike), points = useKept(pointsOf(items), alike), hints = useKept(hintsOf(items), alike), colors = useValue('outline theme', () => theme?.get() ?? null, [theme])
  const targetId = hints?.targetId ?? null, frameId = hints?.frameId ?? null, arrowId = hints?.arrowId ?? null
  const [read] = useState(() => createOutlinePaths(scene.store)), [readFrame] = useState(() => createOutlinePaths(scene.store)), [readAnchors] = useState(() => createAnchorLines(scene.store)), [routes] = useState(() => ({ version: 0 }))
  // A bound arrow moves with its target, which is in none of these records.
  const subscribe = useCallback(notify => {
    const connections = connectionView(scene.store), changed = () => { routes.version++; notify() }
    const ids = [...new Set([...outlineIds(item, targetId), ...(arrowId ? [arrowId] : [])])].filter(id => connected.has(scene.store.get(id)?.type))
    const stops = ids.map(id => connections.subscribe(id, changed))
    // Routes are only kept current while something listens to them: what was read
    // before this is read again.
    if (ids.length) routes.version++
    return () => stops.forEach(stop => stop())
  }, [scene, item, targetId, arrowId, routes])
  const version = useSyncExternalStore(subscribe, () => routes.version, () => 0)
  const entries = useValue('outlines', () => read(item, targetId), [read, item, targetId, version])
  const taking = useValue('taking frame', () => readFrame(null, frameId), [readFrame, frameId])
  const anchors = useValue('anchor lines', () => readAnchors(arrowId), [readAnchors, arrowId, version])
  useLayoutEffect(() => {
    const canvas = ref.current, host = canvas.parentElement, window = canvas.ownerDocument.defaultView
    painter.current = createOutlinePainter(canvas)
    const measure = (w = host.clientWidth, h = host.clientHeight) => painter.current.resize({ w, h, ratio: window.devicePixelRatio || 1 })
    const observer = new window.ResizeObserver(([change]) => measure(change.contentRect.width, change.contentRect.height))
    // A window moved to a finer screen keeps its size in CSS pixels, and nothing
    // says it was resized: only the query for the old scale stops matching.
    let scale = null
    const watch = () => { scale = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`); scale.addEventListener('change', rescale, { once: true }) }
    const rescale = () => { measure(); watch() }
    observer.observe(host); watch()
    const stopWarmUp = warmUpOutlines(window, () => painter.current.warmUp())
    return () => { stopWarmUp(); observer.disconnect(); scale.removeEventListener('change', rescale); painter.current = null }
  }, [])
  useLayoutEffect(() => { painter.current.paint({ view, entries, groups, box, handles, points, taking, places: hints?.places || null, anchors, marks: Boolean(hints?.marks), theme: colors }) })
  useEffect(() => () => { read(null); readFrame(null); readAnchors(null) }, [read, readFrame, readAnchors])
  return h('canvas', { ref, 'data-canvas-outlines': '', 'aria-hidden': true, style: canvasStyle })
}
