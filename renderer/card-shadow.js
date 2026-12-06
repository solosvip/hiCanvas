import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { cardShadowFar, cardShadowNear, filmShadow as filmColor, filmShadowBlur, filmShadowFall } from './text-tokens.js'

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

// 2026-12-05 对照旧版（#512）：影片的外框不裁边，露出它自己的一层投影（往下 10、模糊 30、深蓝灰），
// 写在影片身上，影片转了角度它跟着转；生成的网页的同一层投影被外框裁掉，看不到。
const film = Object.freeze({ fall: filmShadowFall, blur: filmShadowBlur, color: filmColor })
const filmShadow = () => `0px ${film.fall}px ${film.blur}px ${film.color}`
const filmShadowBoxes = ({ w, h }) => [{ x: -film.blur, y: film.fall - film.blur, w: w + film.blur * 2, h: h + film.blur * 2 }]
// In an SVG document, as the card's: drawn under the film and moved by the filter.
function FilmShadowSvg({ id, w, h: height, radius }) {
  const room = film.blur * 2
  return h('g', { 'data-film-shadow': '' },
    h('filter', { id: `${id}-film-shadow`, filterUnits: 'userSpaceOnUse', x: -room, y: -room, width: w + room * 2, height: height + room * 2 + film.fall },
      h('feGaussianBlur', { stdDeviation: film.blur / 2 }), h('feOffset', { dx: 0, dy: film.fall })),
    h('rect', { width: w, height, rx: radius, ...alphaFill(film.color), filter: `url(#${id}-film-shadow)` }))
}

// Each kind of shadow on the page (CSS), where it can be seen, and in an SVG document; which
// one an object casts is the object's to say (embedShadow in ./embed-content.js).
export const shadows = Object.freeze({
  card: Object.freeze({ css: cardShadow, boxes: cardShadowBoxes, Svg: ShadowSvg }),
  film: Object.freeze({ css: filmShadow, boxes: filmShadowBoxes, Svg: FilmShadowSvg }),
})
export const useShadow = (scene, shape, kind) =>
  useValue('shadow', () => kind?.css(pageRotation(id => scene.store.get(id), shape)), [scene, shape, kind])
