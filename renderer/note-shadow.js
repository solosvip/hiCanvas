import { createElement as h } from 'react'
import { NOTE_SHADOW } from './palette.js'

// The paper's shadow, in the paper's own units (it grows with the note's scale).
// 2026-11-25 对照运行中的旧版画面测量：两层投影落在纸下，加纸面上缘一道很淡的内阴影。
// The page paints it as CSS; an export draws the same layers in SVG (#274).
// 2026-12-04 对照隔离旧版（合成画板、断外网，读导出的 SVG）：旧版导出另用一个 SVG 滤镜
// （纸形收缩后模糊、下移、半透明两层，没有内阴影），和它画面上的投影不同；这里跟画面走。
const LAYERS = Object.freeze([
  Object.freeze({ y: 4, blur: 5, spread: -5, color: NOTE_SHADOW.near }),
  Object.freeze({ y: 11, blur: 13, spread: -10, color: NOTE_SHADOW.far }),
])
const INSET = Object.freeze({ y: 48, blur: 10, spread: -10, color: NOTE_SHADOW.inset })
// The paper's corner.
export const NOTE_RADIUS = 1

export const noteShadow = [...LAYERS.map(({ y, blur, spread, color }) => `0 ${y}px ${blur}px ${spread}px ${color}`),
  `0 ${INSET.y}px ${INSET.blur}px ${INSET.spread}px ${INSET.color} inset`].join(', ')

// What a layer covers before it is blurred: the paper moved down and shrunk by its spread.
const cast = ({ y, spread }, w, height) => ({ x: -spread, y: y - spread, w: w + spread * 2, h: height + spread * 2 })

// Where the paper and its shadow can be seen: a blur fades out within its own radius.
export function noteShadowReach(w, height) {
  const boxes = [{ x: 0, y: 0, w, h: height }, ...LAYERS.map(layer => {
    const box = cast(layer, w, height)
    return { x: box.x - layer.blur, y: box.y - layer.blur, w: box.w + layer.blur * 2, h: box.h + layer.blur * 2 }
  })]
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y }
}

// Colour and opacity apart: not every reader of SVG knows colours with alpha.
function paint(color) {
  const [r, g, b, a] = color.match(/[\d.]+/g).map(Number)
  return { fill: `rgb(${r},${g},${b})`, fillOpacity: a }
}

// A blur radius is twice its deviation, as on the page. The region leaves room for it.
function blur(id, { x, y, w, h: height }, radius) {
  const room = radius * 2
  return h('filter', { id, filterUnits: 'userSpaceOnUse', x: x - room, y: y - room, width: w + room * 2, height: height + room * 2 },
    h('feGaussianBlur', { stdDeviation: radius / 2 }))
}

// What lies under the paper (the two layers) and what lies on it (the inner shadow).
export function noteShadowSvg({ id, w, h: height, radius }) {
  const under = LAYERS.map((layer, i) => {
    const box = cast(layer, w, height)
    return h('g', { key: `under-${i}` }, blur(`${id}-note-shadow-${i}`, box, layer.blur),
      h('rect', { x: box.x, y: box.y, width: box.w, height: box.h, rx: Math.max(0, radius + layer.spread),
        ...paint(layer.color), filter: `url(#${id}-note-shadow-${i})` }))
  })
  // Inside the paper: everything but a hole, the paper moved down; a spread below zero
  // grows the hole (and so shrinks the shadow), as CSS does with inner shadows.
  const { y, spread } = INSET, hole = { x: spread, y: y + spread, w: w - spread * 2, h: height - spread * 2 }
  const far = INSET.blur * 3, area = { x: -far, y: -far, w: w + far * 2, h: height + far * 2 }
  const d = `M${area.x},${area.y}h${area.w}v${area.h}h${-area.w}Z M${hole.x},${hole.y}h${hole.w}v${hole.h}h${-hole.w}Z`
  const on = h('g', { key: 'on' }, blur(`${id}-note-inset`, area, INSET.blur),
    h('clipPath', { id: `${id}-note-paper` }, h('rect', { width: w, height, rx: radius })),
    h('g', { clipPath: `url(#${id}-note-paper)` }, h('path', { d, fillRule: 'evenodd', ...paint(INSET.color), filter: `url(#${id}-note-inset)` })))
  return { under, on }
}
