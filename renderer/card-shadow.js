import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { cardShadowFar, cardShadowNear } from './text-tokens.js'

// 2026-11-30 在隔离旧版读书签和嵌入的投影：两层，深浅相同，在屏幕上永远落向正下方，
// 因此在对象自己的坐标里要反着整页的旋转（连同父框）偏移，五个角度和一处嵌套读数一致。
const layers = Object.freeze([{ fall: 2, blur: 4, color: cardShadowNear }, { fall: 3, blur: 6, color: cardShadowFar }])
const round = value => Math.round(value * 1e4) / 1e4 || 0
const offset = (fall, rotation) => ({ x: round(Math.sin(rotation) * fall), y: round(Math.cos(rotation) * fall) })

// A page does not turn: its record is not read.
export function pageRotation(getRecord, shape) {
  let sum = 0
  for (let record = shape; record; record = record.parentId?.startsWith('shape:') ? getRecord(record.parentId) : null) sum += record.rotation || 0
  return sum
}
export const cardShadow = rotation => layers.map(({ fall, blur, color }) => { const { x, y } = offset(fall, rotation); return `${x}px ${y}px ${blur}px ${color}` }).join(', ')
// Where it can be seen: a blur fades out within its own radius.
export const cardShadowBoxes = ({ w, h }, rotation) => layers.map(({ fall, blur }) => { const { x, y } = offset(fall, rotation); return { x: x - blur, y: y - blur, w: w + blur * 2, h: h + blur * 2 } })
export const useCardShadow = (scene, shape) => useValue('card shadow', () => cardShadow(pageRotation(id => scene.store.get(id), shape)), [scene, shape])

// Colour and opacity apart: not every reader of SVG knows colours with alpha.
export const alphaFill = color => ({ fill: color.slice(0, 7), ...(color.length > 7 && { fillOpacity: round(Number.parseInt(color.slice(7), 16) / 255) }) })

// The same shadow in an SVG document. A blur radius is twice its deviation. What is
// blurred lies under the card and is moved by the filter, so that where a picture may
// not have filters (pasted back, server/svg-sanitize.mjs) the card hides it.
export function ShadowSvg({ id, w, h: height, radius, rotation }) {
  return h('g', { 'data-card-shadow': '' }, layers.map(({ fall, blur, color }, i) => {
    const { x, y } = offset(fall, rotation), room = blur * 2
    return [
      h('filter', { key: `blur-${i}`, id: `${id}-shadow-${i}`, filterUnits: 'userSpaceOnUse', x: Math.min(0, x) - room, y: Math.min(0, y) - room, width: w + room * 2 + Math.abs(x), height: height + room * 2 + Math.abs(y) },
        h('feGaussianBlur', { stdDeviation: blur / 2 }), h('feOffset', { dx: x, dy: y })),
      h('rect', { key: `fall-${i}`, width: w, height, rx: radius, ...alphaFill(color), filter: `url(#${id}-shadow-${i})` }),
    ]
  }))
}
