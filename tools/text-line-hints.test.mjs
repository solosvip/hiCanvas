import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { getSchema } from '@tiptap/core'
import { canvasTextExtensions } from '../renderer/text-schema.js'
import { lineHintPositions } from '../renderer/text-line-hints.js'
import { getShapeTextLayout } from '../renderer/geometry.js'

const schema = getSchema(canvasTextExtensions(null))
const paragraph = (...content) => ({ type: 'paragraph', content: content.map(item => typeof item === 'string' ? { type: 'text', text: item } : item) })
const doc = (...content) => ({ type: 'doc', content })
// The model's lines of a default note holding `richText`, and the places of the hints in its document.
function note(richText, lines = getShapeTextLayout({ type: 'note', props: { font: 'draw', size: 'm', richText } }).lines) {
  const node = schema.nodeFromJSON(richText)
  return { node, lines, positions: lineHintPositions(node, lines) }
}
// How far into the words a place of the document is, as ProseMirror itself counts them.
const offsetAt = (node, position) => node.textBetween(0, position, '\n', '\n').length

test('网址便签：模型在哪几处换行，编辑框就在哪几处得到换行提示（#730）', () => {
  const { lines, positions } = note(doc(paragraph('https://example.com/articles/canvas-guide')))
  assert.deepEqual(lines.map(line => line.text), ['https://', 'example.com/', 'articles/', 'canvas-guide'])
  assert.deepEqual(positions, [9, 21, 30])
})

test('换行提示的位置在多段、列表和手动换行里也对得上（#730）', () => {
  const address = 'https://example.com/articles/canvas-guide'
  const item = (...content) => ({ type: 'listItem', content })
  const { node, lines, positions } = note(doc(paragraph('先看这个', { type: 'hardBreak' }, address), paragraph(),
    { type: 'bulletList', content: [item(paragraph(address)), item(paragraph('短'), paragraph(address))] }))
  const wrapped = lines.filter(line => line.wrapped), hinted = positions.map(position => offsetAt(node, position))
  const atSlash = wrapped.filter(line => line.text.endsWith('/')).map(line => line.end)
  assert.ok(atSlash.length >= 6, `模型没有在网址里换行：${JSON.stringify(lines.map(line => line.text))}`)
  assert.deepEqual(atSlash.filter(end => !hinted.includes(end)), [])
  assert.deepEqual(hinted.filter(offset => !wrapped.some(line => line.end === offset)), [])
})

test('浏览器自己会折的地方和硬拆的长词不加提示（#730）', () => {
  for (const words of ['one two three four five six seven eight nine ten eleven twelve', '中文段落本来就在任何两个字之间换行，编辑框不用帮忙也一样折行。',
    'a'.repeat(60)]) {
    const { lines, positions } = note(doc(paragraph(words)))
    assert.ok(lines.some(line => line.wrapped), words)
    assert.deepEqual(positions, [], words)
  }
})

test('模型算的不是编辑框里这段字时，一个提示也不加（#730）', () => {
  const { lines } = note(doc(paragraph('https://example.com/articles/canvas-guide')))
  assert.deepEqual(note(doc(paragraph('https://example.org/another/address-entirely')), lines).positions, [])
})
