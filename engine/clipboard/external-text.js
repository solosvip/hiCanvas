import { normalizeTextLink } from '../../model/index.js'
import { textLayout } from '../../renderer/geometry.js'
import { editError } from '../words.js'

const fail = key => { throw editError(key) }
const only = (value, allowed) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) {
    fail('externalText.unsupportedField')
  }
}
const marks = new Set(['bold', 'italic', 'code', 'highlight', 'strike', 'underline'])
const blocks = new Set(['paragraph', 'heading', 'bulletList', 'orderedList'])
const attributes = {
  paragraph: { dir: value => [null, 'ltr', 'rtl'].includes(value) },
  heading: { level: value => Number.isInteger(value) && value >= 1 && value <= 6, dir: value => [null, 'ltr', 'rtl'].includes(value) },
  bulletList: {}, listItem: {},
  orderedList: { start: value => Number.isSafeInteger(value) && Math.abs(value) <= 1e9, type: value => [null, '1', 'a', 'A', 'i', 'I'].includes(value) },
  link: { href: value => normalizeTextLink(value) !== null, target: value => [null, '_blank'].includes(value), rel: value => [null, 'noopener noreferrer nofollow'].includes(value), class: value => value === null, title: value => value === null },
}

function checkAttributes(node, required) {
  const rules = attributes[node.type] || {}, attrs = node.attrs
  if (attrs === undefined && !required) return
  only(attrs, Object.keys(rules))
  if (required && !Object.hasOwn(attrs, required)) fail('externalText.badAttributes')
  for (const [key, value] of Object.entries(attrs)) if (!rules[key](value)) fail('externalText.badAttributes')
}

// Text from outside, as the host read it. Nothing the host says is trusted: only
// formats the editor itself can make pass, and only addresses that may be opened.
// Returns null when there are no letters in it.
export function checkExternalText(doc, maxPoints) {
  let points = 0, letters = false
  function inline(node) {
    if (node?.type === 'text') {
      only(node, ['type', 'text', 'marks'])
      if (typeof node.text !== 'string' || !node.text) fail('externalText.badStructure')
      points += [...node.text].length; letters ||= Boolean(node.text.trim())
      if (points > maxPoints) fail('externalText.tooLong')
    } else if (node?.type === 'hardBreak') only(node, ['type', 'marks'])
    else fail('externalText.badParagraph')
    if (node.marks === undefined) return
    if (!Array.isArray(node.marks) || new Set(node.marks.map(mark => mark?.type)).size !== node.marks.length) fail('externalText.badFormat')
    for (const mark of node.marks) {
      if (mark?.type === 'link') { only(mark, ['type', 'attrs']); checkAttributes(mark, 'href') }
      else { only(mark, ['type']); if (!marks.has(mark.type)) fail('externalText.badFormat') }
    }
  }
  function block(node) {
    only(node, ['type', 'attrs', 'content'])
    if (!blocks.has(node.type)) fail('externalText.badStructure')
    checkAttributes(node, node.type === 'heading' ? 'level' : undefined)
    const content = node.content ?? []
    if (!Array.isArray(content)) fail('externalText.badStructure')
    if (['paragraph', 'heading'].includes(node.type)) { content.forEach(inline); return }
    if (!content.length) fail('externalText.emptyList')
    for (const item of content) {
      only(item, ['type', 'attrs', 'content'])
      if (item.type !== 'listItem' || !Array.isArray(item.content) || item.content[0]?.type !== 'paragraph') fail('externalText.badList')
      checkAttributes(item); item.content.forEach(block)
    }
  }
  only(doc, ['type', 'content'])
  if (doc.type !== 'doc' || !Array.isArray(doc.content) || !doc.content.length) fail('externalText.badStructure')
  doc.content.forEach(block)
  return letters ? doc : null
}

// Plain text as the old editor pasted it on the board, 2026-11-30: a tab is two
// spaces, the indent all lines share goes, and so do spaces at the end of a line
// and empty lines at the end. Nothing in it is a format or a link.
export function plainTextDocument(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').split('\n').map(line => line.trimEnd())
  while (lines.length > 1 && !lines.at(-1)) lines.pop()
  const indent = lines.reduce((least, line) => line ? Math.min(least, line.length - line.trimStart().length) : least, Infinity)
  return { type: 'doc', content: lines.map(line => line ? { type: 'paragraph', content: [{ type: 'text', text: line.slice(indent) }] } : { type: 'paragraph' }) }
}

// Style and size of pasted text. Legacy readings, 2026-11-30: it takes the styles
// of the next object. A single block is centred; text wider than the room becomes
// as wide as the room and wraps. The room is 0.9 of the view, for a single block
// at most 920 and at least 200. Differences kept on purpose: the width is measured
// in the style it gets (the old one measured the default style), only one line is
// centred (the old one centred the lines of code and lists too), and right-to-left
// text keeps to its own side by itself (the old one stored `end`, which put it on
// the left).
export function styleExternalText(content, { styles, viewport }) {
  const shape = content.shapes[0]
  if (content.shapes.length !== 1 || shape.type !== 'text') fail('externalText.badContent')
  const [first, ...rest] = shape.props.richText.content, room = viewport.w * 0.9
  const line = !rest.length && ['paragraph', 'heading'].includes(first.type) && !first.content?.some(node => node.type === 'hardBreak')
  const props = { ...shape.props, ...styles.props, textAlign: 'start', autoSize: true }
  const width = rest.length ? room : Math.min(920, Math.max(200, room)), wraps = textLayout(props).w > width
  return { ...content, shapes: [{ ...shape, opacity: styles.opacity, props: { ...props, ...(wraps ? { autoSize: false, w: width } : line && { textAlign: 'middle' }) } }] }
}
