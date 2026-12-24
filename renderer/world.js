import { createElement as h, useEffect, useMemo, useReducer, useRef } from 'react'
import { computed } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { BackgroundLayer } from './backgrounds.js'
import { useKeepUp } from './keep-up.js'
import { Children, drawings } from './shapes.js'
import { outlineRest } from './text-outline.js'
import { layersOf, levelsOf, paintBands, sameBands, sameLevels } from './paint-bands.js'
import { createPaintReach } from './paint-reach.js'
import { wholePixel } from './whole-pixel.js'

// The board's world under the camera. WebKit lays the page out and paints everything in sight again
// for each change of a transform that has no layer of its own: about 35 ms a frame with 5000 shapes,
// 21 frames a second, where Chromium needs neither (#727). A layer of its own moves without either,
// but WebKit draws it at the scale it was made at, so what is zoomed in turns soft, and it would be
// made at the size of the whole board. So a board with many shapes has a carrier around the world: the
// world stays as it was last drawn, the carrier alone follows the camera, and once the camera has
// rested the world is drawn again where it is, sharp: at the moment the text's outline follows the
// zoom (outlineRest), so that both are one drawing. Boards with fewer are drawn anew each frame, and carried too only
// where they are seen not to keep up that way (keep-up.js).
export const manyShapes = 1000
const reach = 1.5

// Where the carrier puts a world drawn at camera `drawn` for it to show as at `now`: a point p of the
// board is drawn at drawn.z * (p + drawn.x) and belongs at now.z * (p + now.x). Moved without a zoom it
// lands on whole screen pixels (`ratio` to a point), so that nothing softens on the way. null when it is
// there already; the world is drawn anew when `now` is zoomed too far from it (reaches).
export function carried(drawn, now, ratio = 1) {
  if (drawn.x === now.x && drawn.y === now.y && drawn.z === now.z) return null
  const scale = now.z / drawn.z, whole = value => scale === 1 ? wholePixel(value, ratio) : value
  return `translate(${whole(now.z * (now.x - drawn.x))}px, ${whole(now.z * (now.y - drawn.y))}px) scale(${scale})`
}
export const reaches = (drawn, now) => now.z / drawn.z <= reach && drawn.z / now.z <= reach

export const isHeavy = children => {
  let count = 0
  for (const ids of children.values()) if ((count += ids.length) > manyShapes) return true
  return false
}

// The bands as they stand in the page: in the order the board painted them when it opened, and never moved
// after (a node that moved would load its page anew); a new one goes in after the one painted just before it.
// The first, with the bottom of the board, stays first, and reading and Tab keep their order.
export function standing(order, list) {
  const present = new Set(list.map(band => band.key)), next = order.filter(key => present.has(key))
  list.forEach(({ key }, i) => { if (!next.includes(key)) next.splice(i ? next.indexOf(list[i - 1].key) + 1 : 0, 0, key) })
  return next
}

const uncut = Object.freeze([{ key: 'below' }])
// The bands of the page, and apart from them the list of bands, which changes only when the cut does. How high up each
// shape goes is asked by itself: of something dragged at every frame, and the answer is seldom another one.
export function cutSignals(scene) {
  const layers = layersOf(scene.store), reach = createPaintReach(scene)
  const levels = computed('paint levels', () => {
    const isLayer = layers()
    return isLayer ? levelsOf(scene.ids, isLayer, scene.pageId, reach) : null
  }, { isEqual: sameLevels })
  const bands = computed('paint bands', () => {
    const isLayer = layers()
    return isLayer ? paintBands(scene.ids, isLayer, scene.pageId, levels.get()) : null
  })
  return { bands, list: computed('paint band list', () => bands.get()?.bands ?? uncut, { isEqual: sameBands }) }
}
function useBands(scene) {
  const signals = useMemo(() => cutSignals(scene), [scene])
  return [signals.bands, useValue(signals.list)]
}

// Has the world around this element drawn once more, as a move of the camera would. A page in a frame that has given up
// its layers (content-channel/sharp.js) WebKit goes on showing as it drew it with them, magnified, until the `transform`
// around it is another one (27.2, seen in the app's own window; #847, 2026-12-23). So it is said with a hair more, of
// a hundredth of a pixel at 400%, or without it again; the camera's next move says it anew.
const hair = ' translateX(0.0025px)'
export function drawOnceMore(element) {
  const { style } = element.closest('[data-renderer-world]') ?? {}
  if (style) style.transform = style.transform.endsWith(hair) ? style.transform.slice(0, -hair.length) : style.transform + hair
}

const corner = Object.freeze({ position: 'absolute', left: 0, top: 0 })

// One cut of the board: its bands, each above the one before by its zIndex. Each but the bottom of the board is
// made a layer and has no transform, so that what is in it is drawn into it at the size it shows. A shape with a
// cut of its own (paint-bands.js) is a box with that inside, faded here for all of them.
function Bands({ scene, list, world, bottom, ...drawing }) {
  const order = useRef([]), depths = new Map(list.map((one, depth) => [one.key, depth]))
  order.current = standing(order.current, list)
  return order.current.map(key => {
    const depth = depths.get(key), { bands: inside } = list[depth], raised = depth || !bottom
    if (inside) return h(Box, { key, scene, id: key, depth }, h(Bands, { scene, list: inside, world, ...drawing }))
    return h('div', { key, 'data-renderer-band': key, style: { ...corner, ...(raised && { zIndex: depth, willChange: 'transform' }) } },
      h('div', { 'data-renderer-world': '', style: world },
        key === 'below' && h(BackgroundLayer, { scene, drawings }), h(Children, { scene, parentId: scene.pageId, band: key, ...drawing })))
  })
}

function Box({ scene, id, depth, children }) {
  const opacity = useValue('box opacity', () => scene.eraserPreview.opacity(id, scene.store.get(id)?.opacity ?? 1), [scene, id])
  return h('div', { 'data-renderer-box': id, style: { ...corner, zIndex: depth, opacity } }, children)
}

export function CanvasWorld({ scene, camera }) {
  const now = useValue(camera), many = useValue('many shapes', () => isHeavy(scene.children.get()), [scene])
  // Held for its shapes, or for how slow it is seen to be.
  const slow = useKeepUp(camera, many), heavy = many || slow
  const [bands, list] = useBands(scene)
  const last = useRef(now), [, drawAgain] = useReducer(count => count + 1, 0)
  if (!heavy || !reaches(last.current, now)) last.current = now
  const drawn = last.current, place = carried(drawn, now, globalThis.devicePixelRatio || 1)
  useEffect(() => {
    if (!place) return undefined
    const rest = setTimeout(() => { last.current = now; drawAgain() }, outlineRest)
    return () => clearTimeout(rest)
  }, [place, now])
  // A 2D camera lets static siblings share their paint layer. Zero-depth 3D
  // can promote a shape and overlapping siblings; records stay unchanged.
  const { x, y, z } = drawn, world = { ...corner, transformOrigin: '0 0', transform: `scale(${z}) translate(${x}px, ${y}px)` }
  // Cut into bands the page is one stack of its own (zIndex: 0).
  const stack = list.length > 1
  const carrier = { ...corner, ...(stack && { zIndex: 0 }), ...(heavy && { transformOrigin: '0 0', willChange: 'transform', transform: place ?? 'none' }) }
  // Round it all, while something on the board is a layer of its own: a layer of one size that clips. What is
  // drawn after it (the handles, the interface over the board) then stays above it at every zoom; a zoom that
  // changes only what is inside left WebKit drawing those underneath. On every other board the box makes none
  // (display: contents), and it is always in the page: a node that moved would load its page anew.
  const held = stack ? { ...corner, right: 0, bottom: 0, overflow: 'hidden', willChange: 'transform' } : { display: 'contents' }
  return h('div', { 'data-renderer-held': '', style: held }, h('div', { 'data-renderer-carrier': '', style: carrier },
    h(Bands, { scene, list, world, bottom: true, camera, bands })))
}
