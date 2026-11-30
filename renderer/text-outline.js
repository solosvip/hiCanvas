import { createElement as h, useEffect, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { canvasBackgrounds } from './text-tokens.js'

// 2026-11-30 在隔离旧版读正文、几何标签、箭头标签的文字投影，23 个缩放值：文字四周
// 一圈画板底色，由六份不模糊的投影组成（上、下和四角，没有正左正右），错开 1 个文字
// 自己的单位，放大过 2 倍后改成屏幕 2 像素，缩到 0.35 以下不画。便签和高亮里的字没有。
const offsets = Object.freeze([[0, -1], [0, 1], [-1, -1], [1, -1], [1, 1], [-1, 1]])
export const textOutlineUnit = zoom => zoom < .35 ? 0 : Math.min(1, 2 / zoom)
const shadows = (unit, color) => unit ? offsets.map(([x, y]) => `${x * unit}px ${y * unit}px 0 ${color}`).join(', ') : 'none'

// For the text being edited, which has a style of its own.
export const textOutline = (theme, zoom = 1) => shadows(textOutlineUnit(zoom), canvasBackgrounds[theme])

// Lines under and through text are shapes of their own in SVG, and a shape has no
// text shadow: it is drawn six times, moved. On the page the rule below moves them.
export const pageOutline = theme => ({ color: canvasBackgrounds[theme] })
export const pageCopies = offsets.map(([x, y]) => ({ style: { transform: `translate(calc(${x} * var(--canvas-text-outline)), calc(${y} * var(--canvas-text-outline)))` } }))
// `id` is not used elsewhere in the picture.
export const exportOutline = (theme, id) => ({ color: canvasBackgrounds[theme], id })
export const exportCopies = offsets.map(([x, y]) => `translate(${x} ${y})`)

// One rule for all labels of a board: neither they nor anything else on it follow the
// camera for it. A new outline lays out every label again, so the rule waits until the
// zoom has rested, and stays when the outline comes out the same.
let boards = 0
export const nextOutlineBoard = () => String(++boards)
export function textOutlineRule(board, unit) {
  const labels = `[data-text-outline="${board}"] :is([data-shape-text], [data-connection-label])`
  return `${labels} { --canvas-text-outline: ${unit}px; text-shadow: ${shadows(unit, 'var(--color-canvas-background)')}; }`
    + (unit ? '' : ` [data-text-outline="${board}"] [data-text-outline-copy] { display: none; }`)
}
export const outlineRest = 120
export function TextOutline({ camera, board }) {
  const zoom = useValue('text outline zoom', () => camera.get().z, [camera]), [rested, setRested] = useState(zoom)
  useEffect(() => {
    if (zoom === rested) return
    const timer = setTimeout(setRested, outlineRest, zoom)
    return () => clearTimeout(timer)
  }, [zoom, rested])
  return h('style', null, textOutlineRule(board, textOutlineUnit(rested)))
}
