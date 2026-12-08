import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { StaticFrame } from './image.js'
import { checkedScribble, ScribbleOverlay } from './scribble-overlay.js'
import { checkedConnectionOverlay, SnapPoint } from './connection-overlay.js'
import { checkedSnapGuides, SnapGuides } from './snap-guides.js'
import { checkedGrid } from './grid.js'
import { checkedEraser, EraserOverlay } from './eraser-overlay.js'
import { checkedLaser, LaserOverlay } from './laser-overlay.js'
import { checkedHints, checkedOutline } from './outlines.js'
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

function CropSource({ image, reduceMotion }) {
  if (!image?.src) return null
  const style = { position: 'absolute', left: image.x, top: image.y, maskImage: 'linear-gradient(var(--color-overlay-crop-ghost),var(--color-overlay-crop-ghost))', transform: `scale(${image.flipX ? -1 : 1},${image.flipY ? -1 : 1})` }
  return image.isAnimated && (reduceMotion || !image.playing) ? h(StaticFrame, { src: image.src, alt: '', width: image.w, height: image.h, style }) : h('img', { src: image.src, alt: '', draggable: false, width: image.w, height: image.h, style })
}

export function CanvasOverlays({ camera, overlays, reduceMotion }) {
  const view = useValue(camera), items = useValue(overlays)
  const still = useValue('crop image motion', () => reduceMotion?.get() || false, [reduceMotion])
  // SVG camera transforms invalidate Chromium layout even with no rectangles.
  // Position the HTML layer through compositing, as the scene does. Each edge
  // counter-scales only its thickness. Fractional CSS outlines round to device
  // pixels before the outer scale, so they cannot keep a constant screen width.
  return h('div', { style: { ...overlayStyle, transform: `scale(${view.z}) translate3d(${view.x}px,${view.y}px,0)` }, 'data-canvas-overlays': '', 'aria-hidden': true },
    items.map((item, i) => {
      // The grid lives below the shape world, a focused group's frame in it, lines,
      // handles and hints on a canvas of their own.
      if (['grid', 'outline', 'hints', 'selection', 'connection', 'note', 'focused-group'].includes(item.kind)) return null
      if (item.kind === 'scribble') return h(ScribbleOverlay, { key: `scribble:${i}`, item, zoom: view.z })
      if (item.kind === 'eraser') return h(EraserOverlay, { key: `eraser:${i}`, item, zoom: view.z })
      if (item.kind === 'laser') return h(LaserOverlay, { key: `laser:${item.id}`, item, zoom: view.z })
      if (item.kind === 'snap-guides') return h(SnapGuides, { key: `snap-guides:${i}`, item, zoom: view.z })
      if (item.kind === 'snap') return h(SnapPoint, { key: `snap:${i}`, item, zoom: view.z })
      const { kind, bounds } = item, place = { ...itemStyle, width: bounds.w, height: bounds.h, transform: `translate3d(${bounds.x}px,${bounds.y}px,0) rotate(${item.rotation || 0}rad)` }
      // The frame itself is with the other lines; this is the rest of the picture.
      if (kind === 'crop') return h('div', { key: `crop:${item.id || i}`, 'data-overlay-kind': kind, 'data-overlay-id': item.id, style: place }, h(CropSource, { image: item.image, reduceMotion: still }))
      const stroke = 'var(--spacing-overlay-brush-stroke)', thin = 1 / view.z
      return h('div', { key: `${kind}:${item.id || i}`, 'data-overlay-kind': kind, 'data-overlay-id': item.id, style: { ...place, backgroundColor: 'var(--color-overlay-brush-fill)' } },
        ['top', 'bottom', 'left', 'right'].map(edge => {
          const horizontal = edge === 'top' || edge === 'bottom'
          return h('div', { key: edge, 'data-overlay-stroke': edge, style: { ...itemStyle,
            left: edge === 'right' ? '100%' : 'var(--spacing-none)', top: edge === 'bottom' ? '100%' : 'var(--spacing-none)',
            width: horizontal ? '100%' : stroke, height: horizontal ? stroke : '100%', backgroundColor: 'var(--color-overlay-brush-stroke)',
            transform: horizontal ? `scaleY(${thin}) translateY(-50%)` : `scaleX(${thin}) translateX(-50%)` } })
        }))
    }))
}
