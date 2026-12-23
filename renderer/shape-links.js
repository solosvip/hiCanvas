import { createElement as h, memo } from 'react'
import { atom } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { normalizeHttpUrl } from '../model/index.js'
import { Link as LinkGlyph } from 'lucide'
import { boxPolygon, clipPolygon } from './polygon-clip.js'
import { Icon } from './icon-element.js'
import { renderFault } from './words.js'
import { useRenderWords } from './language.js'

const positioned = Object.freeze({ position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', transformOrigin: '0 0' })
const style = `.hicanvas-shape-link { color: var(--color-shape-link-ink); }
.hicanvas-shape-link[data-selected="true"], .hicanvas-shape-link:hover { color: var(--color-shape-link-selected); }
.hicanvas-shape-link:focus-visible {
  outline: calc(var(--spacing-overlay-selection-stroke) * var(--shape-link-zoom)) solid var(--color-primary);
  border-radius: calc(var(--radius-xs) * var(--shape-link-zoom));
}`
// Lengths on the board, at the size they show. Laid out that size rather than scaled up by the layer: WebKit paints
// a layer under a scale at 100% and magnifies that, and the icon turned soft (#846).
const onBoard = length => `calc(${length} * var(--shape-link-zoom))`, px = value => onBoard(`${value}px`), size = name => onBoard(`var(--${name})`)

export function checkedShapeLinks(value) {
  if (!Array.isArray(value)) throw renderFault('links', 'Links need a list of descriptions.')
  const ids = new Set(), point = p => p && [p.x, p.y].every(Number.isFinite)
  return Object.freeze(value.map(item => {
    const b = item?.bounds, url = normalizeHttpUrl(item?.url)
    if (!item || typeof item.id !== 'string' || !item.id.startsWith('shape:') || ids.has(item.id) || !url ||
      !point(item.origin) || !b || ![b.x, b.y, b.w, b.h, item.rotation, item.opacity].every(Number.isFinite) || b.w <= 0 || b.h <= 0 || item.opacity < 0 || item.opacity > 1 ||
      !Array.isArray(item.clips) || item.clips.some(polygon => !Array.isArray(polygon) || polygon.length !== 4 || polygon.some(p => !point(p)))) {
      throw renderFault('links', 'A link needs a unique shape, a valid HTTP(S) address and finite geometry.')
    }
    ids.add(item.id)
    return Object.freeze({ id: item.id, url, origin: Object.freeze({ ...item.origin }), bounds: Object.freeze({ ...b }), rotation: item.rotation,
      opacity: item.opacity, selected: Boolean(item.selected), clips: Object.freeze(item.clips.map(polygon => Object.freeze(polygon.map(p => Object.freeze({ x: p.x, y: p.y }))))) })
  }))
}

// Read the generated CSS token only when links are first displayed. Read-only
// hosts with no links need no editing stylesheet. No literal dimension fallback.
export function shapeLinkHitSize(element) {
  const value = element.ownerDocument.defaultView.getComputedStyle(element).getPropertyValue('--spacing-shape-link-hit').trim()
  if (!/^\d+(?:\.\d+)?px$/.test(value) || parseFloat(value) <= 0) throw renderFault('links', 'Links need the shape-link-hit size token generated from DESIGN.')
  return parseFloat(value)
}

function frozenData(value, seen = new Set()) {
  if (typeof value === 'function') return false
  if (!value || typeof value !== 'object') return true
  if (!Object.isFrozen(value)) return false
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== null && prototype !== Object.prototype && !(Array.isArray(value) && prototype === Array.prototype)) return false
  if (seen.has(value)) return true
  seen.add(value)
  return Object.values(Object.getOwnPropertyDescriptors(value)).every(d => 'value' in d && frozenData(d.value, seen))
}

export function createShapeLinkState(measureHitSize) {
  const state = atom('renderer shape links', { items: Object.freeze([]), hitSize: 0 })
  let source = null, immutable = false
  return { state, set(value) {
    if (value === source && immutable) return
    const items = checkedShapeLinks(value)
    state.set({ items, hitSize: items.length ? measureHitSize() : 0 })
    // A frozen outer array may still contain mutable values or accessors.
    // Only proven immutable data may bypass validation on future pointer frames.
    source = value; immutable = frozenData(value)
  } }
}

const Link = memo(function Link({ item, hitSize }) {
  const { board } = useRenderWords()
  if (!item.opacity) return null
  const { bounds: b } = item, hit = boxPolygon({ x: b.x + b.w - hitSize, y: b.y, w: hitSize, h: hitSize })
  let clip = null, visible = hit
  for (const polygon of item.clips) { visible = clipPolygon(visible, polygon); clip = clip ? clipPolygon(clip, polygon) : polygon }
  const area = visible.reduce((sum, p, i) => { const next = visible[(i + 1) % visible.length]; return sum + p.x * next.y - next.x * p.y }, 0)
  if (Math.abs(area) < 1e-9) return null
  const stopPointer = event => event.stopPropagation()
  return h('div', { 'data-shape-link-container': item.id, style: { ...positioned, width: px(b.w), height: px(b.h), opacity: item.opacity,
    transform: `translate(${px(item.origin.x)},${px(item.origin.y)}) rotate(${item.rotation}rad)`,
    ...(clip && { clipPath: `polygon(${clip.map(p => `${px(p.x)} ${px(p.y)}`).join(',')})` }) } },
  h('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer', 'aria-label': board.openLink, title: item.url,
    className: 'hicanvas-shape-link', 'data-shape-link': item.id, 'data-selected': item.selected, draggable: false,
    onPointerDown: stopPointer, onPointerUp: stopPointer, onDoubleClick: stopPointer,
    style: { position: 'absolute', left: onBoard(`(${b.x + b.w}px - var(--spacing-shape-link-hit))`), top: px(b.y),
      width: size('spacing-shape-link-hit'), height: size('spacing-shape-link-hit'),
      pointerEvents: 'auto', display: 'grid', placeItems: 'center', cursor: 'pointer' } },
    h('span', { 'aria-hidden': true, style: { position: 'absolute', right: size('spacing-shape-link-inset'), top: size('spacing-shape-link-inset'),
      width: size('spacing-shape-link-tile'), height: size('spacing-shape-link-tile'), borderRadius: size('radius-xs'),
      backgroundColor: 'var(--color-shape-link-background)', display: 'grid', placeItems: 'center', pointerEvents: 'none' } },
      h(Icon, { icon: LinkGlyph, style: { width: size('spacing-shape-link-icon'), height: size('spacing-shape-link-icon') } }))))
})

function LinkWorld({ camera, items, hitSize }) {
  const { board } = useRenderWords()
  const view = useValue(camera)
  return h('div', {
    'data-shape-links': '', role: 'group', 'aria-label': board.links,
    style: { ...positioned, pointerEvents: 'none', '--shape-link-zoom': view.z, transform: `translate3d(${view.x * view.z}px,${view.y * view.z}px,0)` },
  },
    h('style', null, style), items.map(item => h(Link, { key: item.id, item, hitSize })))
}

export function ShapeLinks({ camera, links }) {
  const value = useValue(links)
  return value.items.length ? h(LinkWorld, { camera, ...value }) : null
}
