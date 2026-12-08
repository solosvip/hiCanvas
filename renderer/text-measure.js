import { create, registerFormat, registerShaper } from 'fontkit/core'
import { WOFF2Font } from 'fontkit/formats/WOFF2Font'
import { DefaultShaper } from 'fontkit/shapers/DefaultShaper'
import { graphemeSegments } from 'unicode-segmenter/grapheme'
import { FALLBACK_UNITS, fallbackAdvance, isColourEmoji } from './text-fallback.js'
import { arabicAdvance, hebrewAdvance, isArabic, isHebrew } from './text-fallback-rtl.js'
import { mirrored } from './text-bidi.js'
import { drawFontAxes } from './font-families.js'
import { applyChromiumVariableMetrics } from './text-variable-metrics.js'
import { renderFault } from './words.js'

registerFormat(WOFF2Font)
registerShaper(DefaultShaper)
let sources = new Map(), faces = new Map(), measured = new Map(), baseFonts = new Map()
const stats = { parsedFaces: 0, shapedRuns: 0, measurements: 0 }
const faceKey = ({ font = 'sans', weight = 400, style = 'normal' }) => `${font}/${weight === 700 ? 700 : 400}/${style === 'italic' ? 'italic' : 'normal'}`

// The host reads/fetches bytes. This module does no I/O and has no platform
// objects; Node and the browser use exactly the same shaping and fallback math.
export function prepareTextLayout(inputs) {
  const next = new Map()
  for (const { key, weight, style, bytes } of inputs) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 4 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'wOF2') {
      throw renderFault('text-layout', 'Text layout needs the complete local WOFF2 fonts.')
    }
    next.set(faceKey({ font: key, weight: Number(weight), style }), bytes)
  }
  if (next.size !== 16) throw renderFault('text-layout', 'Text layout needs 16 styles: four families, each in two weights, upright and italic.')
  sources = next; faces = new Map(); measured = new Map(); baseFonts = new Map()
}

function face(options) {
  const key = faceKey(options)
  if (!faces.has(key)) {
    const bytes = sources.get(key)
    if (!bytes) throw renderFault('text-layout', 'The host must prepare the text layout fonts first (prepareTextLayout).')
    if (!baseFonts.has(bytes)) baseFonts.set(bytes, create(bytes))
    let font = baseFonts.get(bytes)
    if (key.startsWith('draw/')) {
      font = font.getVariation(drawFontAxes[key.slice(5)])
      applyChromiumVariableMetrics(font)
    }
    faces.set(key, { font, units: font.unitsPerEm, covered: new Set(font.characterSet), widths: new Map() })
    stats.parsedFaces++
  }
  return faces.get(key)
}

export function textSegments(text) {
  return [...graphemeSegments(text)].map(({ segment, index }) => ({ text: segment, start: index, end: index + segment.length }))
}

// Width of the first `length` characters, shaped together with what follows
// them: contextual letter shapes and kerning depend on the neighbours. Hebrew
// shaping uses no kerning from a font without Hebrew.
function shapedWidth(face, text, { hebrew, tabular } = {}, length = text.length) {
  const key = `${hebrew ? 'h' : ''}${tabular ? 't' : ''}${length}/${text}`
  if (!face.widths.has(key)) {
    const { glyphs, positions } = face.font.layout(text, tabular ? ['tnum'] : [])
    let at = 0, width = 0
    for (let i = 0; i < glyphs.length && (at < length || length === text.length); i++) {
      width += hebrew ? glyphs[i].advanceWidth : positions[i].xAdvance
      for (const codePoint of glyphs[i].codePoints) at += codePoint > 0xffff ? 2 : 1
    }
    if (face.widths.size >= 8192) face.widths.delete(face.widths.keys().next().value)
    face.widths.set(key, width); stats.shapedRuns++
  }
  return face.widths.get(key)
}

// `end` measures only the text before it, in the context of all of it. `base` is
// the font of the block around the text: Chromium places tab stops by its space.
export function measureText(source, options = {}) {
  const { size = 24, font = 'sans', style = 'normal', offset = 0, end = source.length, base = options, level = 0, hebrew = false, tabular = false } = options
  const text = level % 2 ? mirrored(source) : source
  if (!Number.isFinite(size) || size <= 0) throw renderFault('text-layout', 'A font size must be a finite positive number.')
  const tabs = text.includes('\t'), initial = tabs ? offset : 0
  const key = JSON.stringify([faceKey(options), size, text, initial, end, tabs && faceKey(base), hebrew, tabular])
  if (measured.has(key)) return measured.get(key)
  stats.measurements++
  const f = face(options), unknown = new Set()
  const weight = options.weight === 700 ? 700 : 400
  let primary = initial * f.units / size, fallback = 0, run = '', word = [], cut = -1
  const flush = () => {
    if (run) primary += shapedWidth(f, run, options, cut < 0 ? run.length : cut)
    if (word.length) fallback += arabicAdvance(word, font, weight, style)
    run = ''; word = []
  }
  for (const { text: cluster, start } of textSegments(text)) {
    const visible = cluster.replace(/[\uFE00-\uFE0F]/gu, ''), arabic = isArabic(cluster), silent = /^[\r\n\u00ad\u200b\u200c\u200d\u2060\ufeff]+$/u.test(cluster)
    const covered = !arabic && !silent && cluster !== '\t' && !isColourEmoji(cluster) && [...visible.normalize('NFC')].every(c => f.covered.has(c.codePointAt(0)))
    if (cut < 0 && start >= end) cut = run.length
    if (cut >= 0 && (!run || !covered && !silent)) break
    if (arabic) { if (run) flush(); word.push(cluster); continue }
    if (word.length) flush()
    if (cluster === '\t') {
      flush()
      const block = face(base), space = shapedWidth(block, ' ') * f.units / block.units, stop = space * 2
      const current = primary * FALLBACK_UNITS + fallback * f.units
      let target = (Math.floor(current / (stop * FALLBACK_UNITS)) + 1) * stop * FALLBACK_UNITS
      // Chromium 148 advances an extra tab stop if less than half a SPACE
      // remains. It uses space advance here, not the CSS draft's half ch.
      if (target - current < space / 2 * FALLBACK_UNITS) target += stop * FALLBACK_UNITS
      primary = target / FALLBACK_UNITS; fallback = 0
      continue
    }
    if (silent) continue
    if (covered) run += visible
    else { flush(); fallback += isHebrew(cluster) ? hebrewAdvance(cluster, font, weight, style) : fallbackAdvance(cluster, font, style, unknown, size) }
  }
  flush()
  const result = Object.freeze({ width: (primary * FALLBACK_UNITS + fallback * f.units) * size / (f.units * FALLBACK_UNITS) - initial, unknown: Object.freeze([...unknown]) })
  if (measured.size >= 8192) measured.delete(measured.keys().next().value)
  measured.set(key, result)
  return result
}

// Content area of one font at a CSS size. Chromium rounds ascent and descent to
// whole pixels, an exact half downwards (304 samples over all 16 faces).
const wholePixel = value => Math.ceil(value - 0.5 - 1e-6)
export function fontMetrics(options = {}) {
  const f = face(options), { size } = options
  f.metrics ||= new Map()
  if (!f.metrics.has(size)) {
    if (f.metrics.size >= 1024) f.metrics.clear()
    f.metrics.set(size, Object.freeze({ ascent: wholePixel(f.font.ascent * size / f.units), descent: wholePixel(-f.font.descent * size / f.units) }))
  }
  return f.metrics.get(size)
}

// Distance from the top of a line box to its baseline, as Chromium places it.
export function lineBaseline(lineHeight, { ascent, descent }) {
  return Math.floor((Math.floor(lineHeight * 64) / 64 - ascent - descent) / 2) + ascent
}

export function getTextLayoutStats() { return { ...stats } }
