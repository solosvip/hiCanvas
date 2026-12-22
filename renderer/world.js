import { createElement as h, useEffect, useReducer, useRef } from 'react'
import { useValue } from '@tldraw/state-react'
import { BackgroundLayer } from './backgrounds.js'
import { Children, drawings } from './shapes.js'
import { outlineRest } from './text-outline.js'

// The board's world under the camera. WebKit lays the page out and paints everything in sight again
// for each change of a transform that has no layer of its own: about 35 ms a frame with 5000 shapes,
// 21 frames a second, where Chromium needs neither (#727). A layer of its own moves without either,
// but WebKit draws it at the scale it was made at, so what is zoomed in turns soft, and it would be
// made at the size of the whole board. So a board with many shapes has a carrier around the world: the
// world stays as it was last drawn, the carrier alone follows the camera, and once the camera has
// rested the world is drawn again where it is, sharp: at the moment the text's outline follows the
// zoom (outlineRest), so that both are one drawing. Boards with fewer are drawn anew each frame.
export const manyShapes = 1000
const reach = 1.5

// Where the carrier puts a world drawn at camera `drawn` for it to show as at `now`: a point p of the
// board is drawn at drawn.z * (p + drawn.x) and belongs at now.z * (p + now.x). Moved without a zoom it
// lands on whole screen pixels (`ratio` to a point), so that nothing softens on the way. null when it is
// there already; the world is drawn anew when `now` is zoomed too far from it (reaches).
export function carried(drawn, now, ratio = 1) {
  if (drawn.x === now.x && drawn.y === now.y && drawn.z === now.z) return null
  const scale = now.z / drawn.z, whole = value => scale === 1 ? Math.round(value * ratio) / ratio : value
  return `translate(${whole(now.z * (now.x - drawn.x))}px, ${whole(now.z * (now.y - drawn.y))}px) scale(${scale})`
}
export const reaches = (drawn, now) => now.z / drawn.z <= reach && drawn.z / now.z <= reach

export const isHeavy = children => {
  let count = 0
  for (const ids of children.values()) if ((count += ids.length) > manyShapes) return true
  return false
}

export function CanvasWorld({ scene, camera }) {
  const now = useValue(camera), heavy = useValue('many shapes', () => isHeavy(scene.children.get()), [scene])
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
  const { x, y, z } = drawn, style = { position: 'absolute', left: 0, top: 0, transformOrigin: '0 0' }
  return h('div', { 'data-renderer-carrier': '', style: { ...style, ...(heavy && { willChange: 'transform', transform: place ?? 'none' }) } },
    h('div', { 'data-renderer-world': '', style: { ...style, transform: `scale(${z}) translate(${x}px, ${y}px)` } },
      h(BackgroundLayer, { scene, drawings }), h(Children, { scene, parentId: scene.pageId, camera })))
}
