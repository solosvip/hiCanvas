import { createElement as h } from 'react'
import { canvasFontStyle } from './font-families.js'
import { textHighlightRadius } from './text-tokens.js'

// What both painters agree on: the page (text-paint.js) and SVG (text-svg.js).
export const markerStyle = font => ({ ...canvasFontStyle(font), fontVariantNumeric: 'tabular-nums' })

// Format order observed in the editor, from the outside in: link, weight and
// slant, lines, code, highlight. A line under or through text takes the font of
// the element that carries it, so code only changes the font inside.
export function formatLayers(run, line, font, { underline = true, strike = true } = {}) {
  const lines = [underline && run.underline && 'underline', strike && run.strike && 'line-through'].filter(Boolean).join(' ')
  const kerning = run.hebrew && { fontKerning: 'none' }
  const own = { ...canvasFontStyle(font, run.weight, run.style), ...kerning, ...(lines && { textDecorationLine: lines }) }
  const code = run.code && { ...canvasFontStyle('mono', run.weight, run.style), ...kerning }, linked = run.link !== undefined
  // Marked words lie on a colour of their own, without an outline (text-outline.js).
  const unlined = run.highlight && { textShadow: 'none' }
  return [
    ...(linked ? [{ link: true, style: { ...canvasFontStyle(font, line.weight), ...(underline && { textDecorationLine: 'underline' }) } }] : []),
    ...(!code || lines ? [{ style: { ...own, ...(!code && unlined) } }] : []),
    ...(code ? [{ style: { ...code, ...unlined } }] : []),
  ]
}

// Top left, top right, bottom right, bottom left. Corners are round only where
// the format begins or ends, not where a line happens to wrap.
export function highlightCorners(starts, ends) {
  const left = starts ? textHighlightRadius : 0, right = ends ? textHighlightRadius : 0
  return [left, right, right, left]
}

export function bullet({ kind, side }, x, y, paint) {
  if (kind === 'square') return h('rect', { x, y, width: side, height: side, fill: paint })
  return h('circle', { cx: x + side / 2, cy: y + side / 2, r: side / 2, ...(kind === 'disc' ? { fill: paint } : { fill: 'none', stroke: paint, strokeWidth: 1 }) })
}
