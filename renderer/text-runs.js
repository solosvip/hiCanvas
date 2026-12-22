import { bidiControls, hebrewScript, textDirection } from './text-bidi.js'
import { textEngine } from './text-measure.js'
import { textHeadingAfter, textHeadingBefore } from './text-tokens.js'

// Legacy samples, 2026-11-29: heading sizes relative to the label's own size,
// always bold, with margins that do not depend on the font size.
export const HEADING_SCALE = Object.freeze([1, 2, 1.5, 1.17, 1, 0.83, 0.67])
export const HEADING_MARGIN = Object.freeze({ top: textHeadingBefore, bottom: textHeadingAfter })
const bullets = ['disc', 'circle', 'square']
const knownMarks = new Set(['bold', 'italic', 'code', 'highlight', 'strike', 'underline', 'link'])
const knownNodes = new Set(['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem'])
const listNodes = new Set(['bulletList', 'orderedList']), joinedNodes = new Set(['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote'])

// One run per format. Only differences that change painting split a run, and
// absent formats are left out so plain text keeps its small records.
function runFormat(marks, heading) {
  const has = type => marks.some(mark => mark.type === type), link = marks.find(mark => mark.type === 'link')?.attrs?.href
  return { weight: heading || has('bold') ? 700 : 400, style: has('italic') ? 'italic' : 'normal',
    ...(has('code') && { code: true }), ...(has('highlight') && { highlight: true }), ...(has('strike') && { strike: true }),
    ...(has('underline') && { underline: true }), ...(typeof link === 'string' && { link }) }
}
const formatKeys = ['weight', 'style', 'code', 'highlight', 'strike', 'underline', 'link']
const sameFormat = (a, b) => formatKeys.every(key => a[key] === b[key])
// The font a run is measured and painted with.
export const runFace = ({ weight, style, code, level, hebrew }, font) => ({ font: code ? 'mono' : font, weight, style, level, hebrew })
// Whether the browser shapes two neighbouring runs as one, so that kerning crosses from one to the
// other. Chromium does unless their fonts differ. WebKit shapes each element of its own, and runs
// that follow one another always differ in some format and so in their element (#709).
export const shapedTogether = (a, b) => textEngine() !== 'webkit'
  && a.weight === b.weight && a.style === b.style && a.code === b.code && a.level === b.level && a.hebrew === b.hebrew

// Text, formatted runs and the leaf blocks that are laid out one below another.
// Formats without a layout are reported; record content is never rewritten.
export function richTextRuns(node) {
  const runs = [], blocks = [], unsupported = new Set()
  let text = '', block = null, markers = []
  const append = (value, format) => {
    if (!value) return
    const previous = runs.at(-1)
    if (previous && sameFormat(previous, format)) { previous.text += value; previous.end += value.length }
    else runs.push({ text: value, start: text.length, end: text.length + value.length, ...format })
    text += value
  }
  const leaf = (item, lists, visitContent) => {
    const level = item.type === 'heading' ? Math.min(6, Math.max(1, item.attrs?.level || 1)) : 0
    block = { start: text.length, end: text.length, heading: level, lists, markers, dir: item.attrs?.dir }
    markers = []
    visitContent(level > 0)
    block.end = text.length
    const { dir, ...rest } = block, value = text.slice(block.start, block.end)
    blocks.push({ ...rest, direction: dir === 'rtl' || dir === 'ltr' ? dir : textDirection(value) })
    if (bidiControls.test(value)) unsupported.add('bidiControls')
    block = null
  }
  const inline = (items, heading) => {
    for (const item of items || []) {
      const marks = item.marks || []
      for (const mark of marks) if (!knownMarks.has(mark.type)) unsupported.add(mark.type)
      if (item.type === 'text') append(item.text || '', runFormat(marks, heading))
      else if (item.type === 'hardBreak') append('\n', runFormat(marks, heading))
      else { unsupported.add(item.type); inline(item.content, heading) }
    }
  }
  const visit = (item, lists) => {
    if (!item) return
    if (!knownNodes.has(item.type)) unsupported.add(item.type)
    if (item.attrs?.textAlign && item.attrs.textAlign !== 'start') unsupported.add('paragraphAlignment')
    const children = item.content || []
    // Anything that holds text directly is one block, whatever it is called.
    if (!joinedNodes.has(item.type)) {
      if (children.some(child => joinedNodes.has(child.type) || ['paragraph', 'heading'].includes(child.type))) children.forEach((child, i) => { if (i) append('\n', runFormat([])); visit(child, lists) })
      else leaf(item, lists, heading => inline(children, heading))
      return
    }
    const ordered = item.type === 'orderedList', list = listNodes.has(item.type) && { ordered, digits: ordered ? String(children.length).length : 1 }
    const inside = list ? [...lists, list] : lists, first = Number.isInteger(item.attrs?.start) ? item.attrs.start : 1
    children.forEach((child, i) => {
      if (i) append('\n', runFormat([]))
      if (list && child.type === 'listItem') markers.push({ kind: ordered ? 'decimal' : bullets[Math.min(lists.length, 2)], depth: inside.length, ...(ordered && { text: `${first + i}.` }) })
      visit(child, inside)
    })
  }
  visit(node, [])
  if (!blocks.length) blocks.push({ start: 0, end: text.length, heading: 0, lists: [], markers: [], direction: textDirection(text) })
  return { text, runs, blocks, unsupported: [...unsupported] }
}

export function sliceTextRuns(runs, start, end) {
  return runs.filter(run => run.start < end && run.end > start).map(run => {
    const from = Math.max(start, run.start), to = Math.min(end, run.end)
    // A highlight keeps its rounded corners only where the format itself ends.
    const ends = run.highlight && { mark: run.mark ?? run.start, opens: run.opens !== false && from === run.start, closes: run.closes !== false && to === run.end }
    return { ...run, ...ends, start: from, end: to, text: run.text.slice(from - run.start, to - run.start) }
  })
}

// Parts of different directions and scripts are shaped on their own, as in browsers.
export function splitByDirection(runs, value, levels, start) {
  const result = [], hebrew = hebrewScript(value)
  for (let from = 0, to; from < levels.length; from = to) {
    for (to = from + 1; to < levels.length && levels[to] === levels[from] && hebrew[to] === hebrew[from];) to++
    result.push(...sliceTextRuns(runs, start + from, start + to).map(run => ({ ...run, level: levels[from], ...(hebrew[from] && { hebrew: true }) })))
  }
  return result
}

export function lineTextRuns(runs, start, end, hyphenated = false) {
  const result = sliceTextRuns(runs, start, end)
  if (hyphenated && result.length) result.at(-1).text = result.at(-1).text.replace(/\u00ad$/, '\u2010')
  return result
}
