import { createElement as h } from 'react'
import { bullet, formatLayers, highlightCorners, markerStyle } from './text-format.js'
import { fontMetrics, textEngine } from './text-measure.js'
import { lineHighlights, linePieces } from './text-pieces.js'
import { textHighlightColors, textLinkColor } from './text-tokens.js'
import { exportCopies, pageCopies } from './text-outline.js'

// Where the browser draws lines across text, in whole pixels: SVG text would draw them
// thicker and between pixels. Chromium a tenth of the size thick, a twentieth under the
// baseline (in whole pixels from it). WebKit a sixteenth thick, whole pixels up, half of
// that under the baseline, and the line through from two thirds of the way down the
// content area's ascent (WebKit 26, 128 samples over the four fonts, #709).
const decorations = {
  chromium: {
    thickness: size => Math.max(1, Math.floor(size / 10)), under: size => Math.max(1, Math.ceil(size / 20)),
    through: (baseline, size, { ascent }) => Math.round(baseline) + Math.round(ascent * 2 / 3 - size / 20) - ascent,
  },
  webkit: {
    thickness: size => Math.ceil(size / 16), under: size => Math.max(1, Math.ceil(size / 32)),
    through: (baseline, size, { ascent }) => Math.ceil(baseline - ascent / 3),
  },
}
const lineThickness = size => decorations[textEngine()].thickness(size)
const underlineTop = size => decorations[textEngine()].under(size)
const linked = run => run.link !== undefined
const linkPaint = run => linked(run) && { fill: textLinkColor }

// Where the caller wants the letters, if not where they were laid out.
const baselineOf = item => item.y ?? item.top + item.baseline

// Numbers are letters too and have their outline; on the page, and here.
function marker(item, font, paint, key, outline) {
  const named = { key, 'data-text-marker': item.kind }
  if (item.kind !== 'decimal') return h('g', named, bullet(item, Math.round(item.x), Math.round(item.top), paint))
  const number = props => h('text', { ...props, x: item.x, y: baselineOf(item), fontSize: item.size, style: { ...markerStyle(font), whiteSpace: 'pre' } }, item.text)
  return [...outlined(outline?.id && outline, `${key}-outline`, [number({ key: 'text' })]), number(named)]
}

function highlight({ left, top, width, height, starts, ends }, line, theme, key) {
  const x = Math.round(line.left + left), y = Math.round(line.top + top), right = Math.round(line.left + left + width), bottom = Math.round(line.top + top + height)
  const [a, b, c, d] = highlightCorners(starts, ends).map(value => Math.min(value, (right - x) / 2, (bottom - y) / 2))
  const arc = (r, px, py) => r ? `A${r},${r} 0 0 1 ${px},${py}` : ''
  return h('path', { key, 'data-text-highlight': '', fill: textHighlightColors[theme], d: `M${x + a},${y}H${right - b}${arc(b, right, y + b)}V${bottom - c}${arc(c, right - c, bottom)}H${x + d}${arc(d, x, bottom - d)}V${y + a}${arc(a, x + a, y)}Z` })
}

// One group, shaped as a whole from its first letter. Where only one piece of it is
// wanted, the others keep their place and are not painted.
function words({ left, width, rtl, pieces }, line, font, { key, y, underline = false, inherit = false, only }) {
  return h('text', { key, y, fontSize: line.size, style: { whiteSpace: 'pre', ...(rtl && { direction: 'rtl', unicodeBidi: 'bidi-override' }) } },
    pieces.map((piece, i) => {
      const { text, run } = piece, hidden = only && piece !== only
      return formatLayers(run, line, font, { underline, strike: false })
        .reduceRight((child, { style }, depth) => h('tspan', { key: i, ...(!i && !depth && { x: line.left + left + (rtl ? width : 0) }), ...(hidden ? { fill: 'none' } : !inherit && linkPaint(run)), style }, child), text)
    }))
}

// Copies in the colour of the outline, behind what they are copies of. A picture holds
// one of them and refers to it: a board full of labels would weigh twice as much.
function outlined(outline, key, drawn) {
  if (!outline || !drawn.length) return []
  const named = { 'data-text-outline-copy': '', 'aria-hidden': true, fill: outline.color }
  if (!outline.id) return pageCopies.map((copy, i) => h('g', { key: `${key}-${i}`, ...named, ...copy }, drawn))
  const id = `${outline.id}-${key}`, [first, ...rest] = exportCopies
  return [h('g', { key, ...named }, h('g', { transform: first }, h('g', { id }, drawn)), rest.map(transform => h('use', { key: transform, href: `#${id}`, transform })))]
}

// An underline leaves gaps around descenders, which only the browser knows. It is
// drawn with its text, through a window of the right thickness.
function underlines(group, pieces, line, font, key, outline, inherit) {
  const row = Math.round(line.top + line.baseline), y = row + underlineTop(line.size), height = lineThickness(line.size)
  return pieces.filter(({ run, width }) => (run.underline || linked(run)) && width > 0).map(({ left, width }, i) => {
    const x = line.left + left
    return h('svg', { key: `${key}-${i}`, 'data-text-underline': '', 'aria-hidden': true, x, y, width, height, viewBox: `${x} ${y} ${width} ${height}`, ...(outline && { style: { textShadow: 'none' } }) }, words(group, line, font, { key: 'text', y: row, underline: true, inherit }))
  })
}

function strikes(pieces, line, font, key, inherit) {
  const metrics = (run, size) => fontMetrics({ font, weight: run.weight, style: run.style, size })
  const through = (run, size) => decorations[textEngine()].through(line.top + line.baseline, size, metrics(run, size))
  return pieces.filter(({ run }) => run.strike).map(({ run, left, width }, i) => h('rect', { key: `${key}-${i}`, 'data-text-strike': '', ...(!inherit && linkPaint(run)),
    x: line.left + left, y: through(run, line.size), width, height: lineThickness(line.size) }))
}

// From back to front as the page has it: outlines, the line under, letters, the line
// through with its own outline. In an exported picture letters are copied like their
// lines: text shadows are no part of SVG, and where Chromium 146 draws them, it does
// not enlarge them with the picture. On the page they have a text shadow, and the line
// under them is drawn after, or their shadow would cut it.
function paintPieces(group, pieces, line, font, key, outline) {
  const y = baselineOf(line), only = pieces.length < group.pieces.length ? pieces[0] : undefined, plain = outline ? pieces.filter(({ run }) => !run.highlight) : []
  const copy = (name, drawn) => outlined(outline, `${key}-${name}-outline`, drawn)
  const under = underlines(group, pieces, line, font, `${key}-underline`, outline), text = words(group, line, font, { key: `${key}-text`, y, only })
  return [
    ...copy('underline', underlines(group, plain, line, font, 'line', outline, true)),
    ...(outline?.id && plain.length ? copy('text', [words(group, line, font, { key: 'text', y, inherit: true, only })]) : []),
    ...(outline && !outline.id ? [text, ...under] : [...under, text]),
    ...copy('strike', strikes(plain, line, font, 'line', true)), ...strikes(pieces, line, font, `${key}-strike`),
  ]
}

// Lines of text in an SVG document: explicit baselines and group positions, for SVG
// treats tabs as spaces and has no inline backgrounds. Everything but letters rests
// on whole pixels of the shape, which is where the page paints it. Formats follow one
// another as they do there, where each covers the edge of the one before: its outline,
// and its highlight. In a line with a visual order highlights come first.
export function svgLines(lines, font, paint, theme, outline) {
  return lines.map((line, i) => {
    const edge = outline?.id ? { ...outline, id: `${outline.id}-${i}` } : outline
    const placed = linePieces(line, font), areas = lineHighlights(line, font, placed), drawn = []
    const areasBefore = limit => { while (areas.length && areas[0].left < limit) drawn.push(highlight(areas.shift(), line, theme, `highlight-${drawn.length}`)) }
    if (line.order) areasBefore(Infinity)
    placed.forEach((group, g) => {
      const apart = group.pieces.length > 1 && (outline || group.pieces.some(({ run }) => run.highlight))
      for (const [j, pieces] of (apart ? group.pieces.map(piece => [piece]) : [group.pieces]).entries()) {
        areasBefore(pieces.at(-1).left + pieces.at(-1).width)
        if (!group.tab) drawn.push(...paintPieces(group, pieces, line, font, `${g}-${j}`, edge))
      }
    })
    areasBefore(Infinity)
    return h('g', { key: i, 'data-text-line': i }, line.markers?.flatMap((item, j) => marker(item, font, paint, `marker-${j}`, edge)), drawn)
  })
}
