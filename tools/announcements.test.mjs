import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { canvasFontFaces } from '../renderer/fonts/manifest.js'
import { prepareTextLayout } from '../renderer/geometry.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { strokeProps } from './renderer-preview/stroke-fixtures.js'

await prepareTextLayout(await Promise.all(canvasFontFaces.map(async face => ({ ...face, bytes: new Uint8Array(await readFile(face.url)) }))))

// #498: what a screen reader is told of the selection (I07, I08) and 跳到画布内容 (I01). The words and
// where they are said are the interface's, held to the old one by the native check screen-reader; here,
// what the editing layer tells it.
const doc = (...lines) => ({ type: 'doc', content: lines.map(text => ({ type: 'paragraph', content: [{ type: 'text', text }] })) })
// One object a row, so the reading order is the order they are made in.
let row = 0
const at = () => ({ x: 0, y: 200 * row++ })
const shape = (name, shapeType, props = {}, more = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType, ...at(), props, ...more })
const record = (name, type, props) => ({ type: 'put', record: {
  id: `shape:${name}`, typeName: 'shape', type, ...at(), rotation: 0, index: `a${row}`, parentId: 'page:page', isLocked: false, opacity: 1,
  meta: {}, props,
} })
const bookmark = (name, title, url) => [
  { type: 'put', record: {
    id: `asset:${name}`, typeName: 'asset', type: 'bookmark', meta: {}, props: { src: url, title, description: '', image: '', favicon: '' },
  } },
  record(name, 'bookmark', { w: 300, h: 46, url, assetId: `asset:${name}` }),
]
function board() {
  row = 0
  const commands = [
    shape('plain', 'geo', { w: 100, h: 80 }),
    shape('labelled', 'geo', { w: 100, h: 80, geo: 'cloud', richText: doc('Beta') }),
    shape('note', 'note', { richText: doc('Gamma') }),
    shape('text', 'text', { richText: doc('First line', 'Second line') }),
    shape('named', 'frame', { w: 300, h: 160, name: 'Epsilon' }),
    shape('unnamed', 'frame', { w: 160, h: 100 }),
    shape('picture', 'image', { w: 160, h: 100, altText: 'Delta' }),
    shape('clip', 'video', { w: 160, h: 90 }),
    shape('youtube', 'embed', { w: 200, h: 120, url: 'https://youtu.be/demo' }),
    shape('odd', 'embed', { w: 200, h: 120, url: 'https://example.invalid/odd' }),
    shape('page', 'embed', { w: 200, h: 120, url: 'data:text/html;base64,PGgxPkE8L2gxPg==' }),
    ...bookmark('titled', 'Theta', 'https://example.invalid/page'),
    ...bookmark('untitled', '', 'https://example.invalid/untitled'),
    record('draw', 'draw', strokeProps('draw')),
    record('highlight', 'highlight', strokeProps('highlight')),
    shape('line', 'line'),
    shape('arrow', 'arrow', { richText: doc('Zeta') }),
  ]
  const groupRow = at().y
  commands.push(
    { type: 'create_shape', id: 'shape:one', shapeType: 'geo', x: 0, y: groupRow, props: { w: 80, h: 60 } },
    { type: 'create_shape', id: 'shape:two', shapeType: 'geo', x: 200, y: groupRow, props: { w: 80, h: 60, geo: 'ellipse' } },
    { type: 'group_shapes', ids: ['shape:one', 'shape:two'], groupId: 'shape:group' },
    { type: 'create_shape', id: 'shape:inner', shapeType: 'geo', parentId: 'shape:named', x: 20, y: 20, props: { w: 60, h: 40 } },
  )
  return commands
}
const said = f => f.interaction.state.get().announcement
const repeat = (f, extra = {}) => f.key('r', { code: 'KeyR', altKey: true, ...extra })

test('选中变化时说出一个对象的种类、它自己的字和在 Tab 次序里的位置，或选中几个', async () => {
  const f = await creationFixture({ commands: board() })
  try {
    assert.equal(said(f), null, '还没选过东西，什么也不说')
    f.interaction.select('first')
    assert.deepEqual(said(f), { count: 1, kind: 'rectangle', label: '', position: 1, total: 18, repeats: 0 })
    assert.ok(Object.isFrozen(said(f)))
    const heard = [[said(f).kind, said(f).label, said(f).position]]
    for (let i = 1; i < 18; i++) { f.interaction.select('next'); heard.push([said(f).kind, said(f).label, said(f).position]) }
    assert.deepEqual(heard, [
      ['rectangle', '', 1], ['cloud', 'Beta', 2], ['note', 'Gamma', 3], ['text', 'First line\nSecond line', 4], ['frame', 'Epsilon', 5], ['frame', '', 6],
      ['image', 'Delta', 7], ['video', '', 8], ['embed', 'YouTube', 9], ['embed', 'https://example.invalid/odd', 10],
      ['embed', '', 11], ['bookmark', 'Theta', 12], ['bookmark', 'https://example.invalid/untitled', 13], ['draw', '', 14], ['highlight', '', 15],
      ['line', '', 16], ['arrow', 'Zeta', 17], ['group', '', 18],
    ], '网页的地址（整页源码）不当它的字')
    f.interaction.select('all')
    assert.deepEqual(said(f), { count: 18, repeats: 0 })
  } finally { f.close() }
})

test('组合里按组合内的位置说；画框里的对象不在 Tab 的次序里，不说位置', async () => {
  const f = await creationFixture({ commands: board() })
  try {
    f.interaction.select('first')
    while (f.interaction.state.get().selectedIds[0] !== 'shape:group') f.interaction.select('next')
    f.interaction.select('enter')
    assert.deepEqual(said(f), { count: 2, repeats: 0 })
    f.interaction.select('next')
    assert.deepEqual(said(f), { count: 1, kind: 'ellipse', label: '', position: 2, total: 2, repeats: 0 })
    f.interaction.select('next')
    assert.deepEqual(said(f), { count: 1, kind: 'rectangle', label: '', position: 1, total: 2, repeats: 0 })
    f.interaction.select('clear')
    assert.equal(said(f).kind, 'group', 'Esc 回到组合本身')
    f.interaction.select('first')
    while (f.interaction.state.get().selectedIds[0] !== 'shape:named') f.interaction.select('next')
    f.interaction.select('child')
    assert.deepEqual(said(f), { count: 1, kind: 'rectangle', label: '', position: null, total: null, repeats: 0 })
  } finally { f.close() }
})

test('选中不变就不再说：移动、改字、清空都留着上一条；⌥R 在选中时再说一次', async () => {
  const f = await creationFixture({ commands: board() })
  try {
    f.interaction.select('first')
    const first = said(f)
    await f.session.commitCommands([{ type: 'update', id: 'shape:plain', changes: { x: 900, y: 3000 } }])
    await f.session.commitCommands([{ type: 'update', id: 'shape:plain', changes: { props: { richText: doc('Changed') } } }])
    assert.equal(said(f), first, '移动或改字不重新说')
    assert.equal(repeat(f), true)
    assert.deepEqual(said(f), { ...first, repeats: 1 }, '⌥R：同样的话，再说一次')
    assert.equal(repeat(f, { shiftKey: true }), false, '⌥⇧R 不是它')
    f.interaction.select('clear')
    assert.deepEqual(said(f), { ...first, repeats: 1 }, '清空选择什么也不说，上一条留着')
    assert.equal(repeat(f), false, '没选中东西时 ⌥R 不管')
    assert.equal(said(f).repeats, 1)
  } finally { f.close() }
})

test('跳到画布内容：选中阅读次序第一个并带进视野，焦点回画板；空画板也把焦点给画板', async () => {
  const asked = []
  const f = await creationFixture({ commands: board(), onRequestFocus: target => asked.push(target) })
  try {
    assert.equal(f.interaction.skipToContent(), true)
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:plain'])
    assert.deepEqual(asked, ['canvas'])
    assert.equal(said(f).position, 1)
  } finally { f.close() }
  const empty = await creationFixture({ onRequestFocus: target => asked.push(target) })
  try {
    assert.equal(empty.interaction.skipToContent(), false)
    assert.deepEqual(asked, ['canvas', 'canvas'])
    assert.equal(said(empty), null)
  } finally { empty.close() }
})
