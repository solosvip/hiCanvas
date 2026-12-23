import { createElement as h, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { FittedPicture } from './fitted-picture.js'
import { StaticFrame } from './image.js'
import { ownSize } from './picture-copies.js'
import { checkedScribble, ScribbleOverlay } from './scribble-overlay.js'
import { checkedConnectionOverlay, SnapPoint } from './connection-overlay.js'
import { checkedSnapGuides, SnapGuides } from './snap-guides.js'
import { checkedGrid } from './grid.js'
import { checkedEraser, EraserOverlay } from './eraser-overlay.js'
import { checkedLaser, LaserOverlay } from './laser-overlay.js'
import { checkedHints, checkedOutline } from './outlines.js'
import { wholePixel } from './whole-pixel.js'
import { renderFault } from './words.js'
const overlayStyle = Object.freeze({ position: 'absolute', inset: 'var(--spacing-none)', pointerEvents: 'none', transformOrigin: '0 0' })
const itemStyle = Object.freeze({ position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', transformOrigin: '0 0' })

export function checkedOverlays(value) {
  if (!Array.isArray(value)) throw renderFault('overlays', 'Overlays need a list of descriptions.')
  const laserIds = new Set()
  return Object.freeze(value.map(item => {
    if (item?.kind === 'scribble') return checkedScribble(item)
    if (item?.kind === 'eraser') return checkedEraser(item)
    if (item?.kind === 'laser') {
      const checked = checkedLaser(item)
      if (laserIds.has(checked.id)) throw renderFault('overlays', 'Laser trail ids must be unique.')
      if (laserIds.size === 32) throw renderFault('overlays', 'There can be at most 32 laser trails.')
      laserIds.add(checked.id)
      return checked
    }
    if (item?.kind === 'snap-guides') return checkedSnapGuides(item)
    if (item?.kind === 'grid') return checkedGrid(item)
    if (item?.kind === 'outline') return checkedOutline(item)
    if (item?.kind === 'hints') return checkedHints(item)
    if (['connection', 'snap', 'note'].includes(item?.kind)) return checkedConnectionOverlay(item)
    const b = item?.bounds
    if (!['selection', 'marquee', 'crop', 'focused-group'].includes(item?.kind) || !b || ![b.x, b.y, b.w, b.h].every(Number.isFinite) || b.w < 0 || b.h < 0) {
      throw renderFault('overlays', 'An overlay needs a valid kind and canvas bounds.')
    }
    const image = item.image
    if (item.kind === 'crop'
      && (!image || typeof image.src !== 'string' || ![image.x, image.y, image.w, image.h].every(Number.isFinite) || image.w <= 0 || image.h <= 0)) {
      throw renderFault('overlays', 'A crop overlay needs a valid description of the original.')
    }
    if (item.rotation !== undefined && !Number.isFinite(item.rotation)) throw renderFault('overlays', 'An overlay rotation must be a finite number of radians.')
    const badHandle = h => !h || typeof h.id !== 'string' || !['resize', 'rotate'].includes(h.kind) || ![h.x, h.y].every(Number.isFinite)
    if (item.handles !== undefined && (!Array.isArray(item.handles) || item.handles.some(badHandle))) {
      throw renderFault('overlays', 'A handle needs a valid kind and a position in the selection.')
    }
    if (item.edges !== undefined && typeof item.edges !== 'boolean') throw renderFault('overlays', 'The selection outline switch must be true or false.')
    return Object.freeze({ ...(item.edges === false && { edges: false }), ...(item.kind === 'crop' && { image: Object.freeze({ src: image.src, x: image.x, y: image.y, w: image.w, h: image.h, flipX: Boolean(image.flipX), flipY: Boolean(image.flipY), isAnimated: Boolean(image.isAnimated), playing: image.playing !== false }) }), ...(item.rotation !== undefined && { rotation: item.rotation }), ...(item.handles && { handles: Object.freeze(item.handles.map(h => Object.freeze({ ...h }))) }), kind: item.kind, ...(typeof item.id === 'string' && { id: item.id }), bounds: Object.freeze({ x: b.x, y: b.y, w: b.w, h: b.h }) })
  }))
}

// The whole picture, pale, round what is left of it.
function CropSource({ image, zoom, reduceMotion, pictureScale }) {
  // The picture it is cut from is on the board, drawn from copies when it has some: so is this, from the first and
  // for as long as the crop lasts, that nothing is put in its place under the hand.
  const [own] = useState(() => pictureScale && ownSize(image.src))
  if (!image.src) return null
  const size = { width: image.w * zoom, height: image.h * zoom }
  const style = { position: 'absolute', left: image.x * zoom, top: image.y * zoom, ...size,
    maskImage: 'linear-gradient(var(--color-overlay-crop-ghost),var(--color-overlay-crop-ghost))',
    transform: `scale(${image.flipX ? -1 : 1},${image.flipY ? -1 : 1})` }
  if (image.isAnimated && (reduceMotion || !image.playing)) return h(StaticFrame, { src: image.src, alt: '', style })
  if (!own) return h('img', { src: image.src, alt: '', draggable: false, style })
  return h('div', { style }, h(FittedPicture, { scale: pictureScale, source: image.src, own, alt: '', long: Math.max(image.w, image.h), ...size }))
}

export function CanvasOverlays({ camera, overlays, reduceMotion, pictureScale }) {
  const { x, y, z: zoom } = useValue(camera), items = useValue(overlays)
  const still = useValue('crop image motion', () => reduceMotion?.get() || false, [reduceMotion])
  // The layer follows the camera by whole pixels and is never scaled: what lies in it is laid out as large as it shows.
  // WebKit draws what is in a scaled layer at 100% and magnifies that, and the trails, the box dragged out to choose
  // with and the picture round a crop turned soft (#846, #878).
  // SVG camera transforms invalidate Chromium layout even with no rectangles: an HTML layer is moved, as the scene is.
  const follow = { ...overlayStyle, transform: `translate3d(${wholePixel(x * zoom)}px,${wholePixel(y * zoom)}px,0)` }
  return h('div', { style: follow, 'data-canvas-overlays': '', 'aria-hidden': true },
    items.map((item, i) => {
      // The grid lives below the shape world, a focused group's frame in it, lines,
      // handles and hints on a canvas of their own.
      if (['grid', 'outline', 'hints', 'selection', 'connection', 'note', 'focused-group'].includes(item.kind)) return null
      if (item.kind === 'scribble') return h(ScribbleOverlay, { key: `scribble:${i}`, item, zoom })
      if (item.kind === 'eraser') return h(EraserOverlay, { key: `eraser:${i}`, item, zoom })
      if (item.kind === 'laser') return h(LaserOverlay, { key: `laser:${item.id}`, item, zoom })
      if (item.kind === 'snap-guides') return h(SnapGuides, { key: `snap-guides:${i}`, item, zoom })
      if (item.kind === 'snap') return h(SnapPoint, { key: `snap:${i}`, item, zoom })
      const { kind, bounds } = item, named = { key: `${kind}:${item.id || i}`, 'data-overlay-kind': kind, 'data-overlay-id': item.id }
      // The frame itself is with the other lines; this is the rest of the picture. No layer of its own: turned, one is
      // drawn straight first and then turned, and that is soft too.
      if (kind === 'crop') {
        const turned = `translate(${bounds.x * zoom}px,${bounds.y * zoom}px) rotate(${item.rotation || 0}rad)`
        return h('div', { ...named, style: { ...itemStyle, width: bounds.w * zoom, height: bounds.h * zoom, transform: turned } },
          h(CropSource, { key: item.image.src, image: item.image, zoom, pictureScale, reduceMotion: still }))
      }
      // Each edge on a whole pixel by itself: the one that stays does not tremble while the other is dragged.
      const [left, top, right, bottom] = [bounds.x, bounds.y, bounds.x + bounds.w, bounds.y + bounds.h].map(value => wholePixel(value * zoom))
      return h('div', { ...named, style: { ...itemStyle, width: right - left, height: bottom - top, transform: `translate3d(${left}px,${top}px,0)`,
        backgroundColor: 'var(--color-overlay-brush-fill)', outline: 'var(--spacing-overlay-brush-stroke) solid var(--color-overlay-brush-stroke)',
        outlineOffset: 'calc(var(--spacing-overlay-brush-stroke) / -2)' } })
    }))
}
