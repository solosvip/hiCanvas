import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GeoShapeGeoStyle } from '@tldraw/tlschema'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { SelectionAnnouncer, SkipToContent } from '../ui/screen-reader.js'
import { uiText } from '../ui/text.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #498: the skip button and the status region a screen reader hears, as the interface draws them. Where
// they stand, how they look and what is said on a real board are held to the old one's readings by the
// native check screen-reader; what the editing layer tells them is announcements.test.mjs's.
const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
async function setup() {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [
    { type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 0, y: 0, props: { w: 100, h: 80 } },
    { type: 'create_shape', id: 'shape:b', shapeType: 'geo', x: 0, y: 200, props: { w: 100, h: 80, geo: 'cloud', richText: doc('Beta') } },
  ]).snapshot
  const session = await createEditorSession({ actor: 'ui-screen-reader', transport: memoryTransport(snapshot) })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  return { interaction, close() { interaction.dispose(); session.dispose() } }
}
const region = words => `<div class="ui-announcer" role="status" aria-live="assertive" aria-label="状态" aria-hidden="false">${words}</div>`

test('「将焦点移至画布」是一个普通按钮，字同旧版', async () => {
  const f = await setup()
  try {
    assert.equal(renderToStaticMarkup(h(SkipToContent, { interaction: f.interaction, onError() {} })),
      '<button type="button" draggable="false" class="ui-button ui-text-button ui-skip">将焦点移至画布</button>')
  } finally { f.close() }
})

test('状态区：选过东西才有；一个说「字, 名字. 第几 / 共几」，几个说「已选择 N 个形状」', async () => {
  const f = await setup()
  const draw = () => renderToStaticMarkup(h(SelectionAnnouncer, { interaction: f.interaction }))
  try {
    assert.equal(draw(), '', '还没选过东西，没有状态区（同旧版）')
    f.interaction.select('first')
    assert.equal(draw(), region('矩形. 1 / 2'))
    f.interaction.select('next')
    assert.equal(draw(), region('Beta, 云. 2 / 2'))
    f.interaction.select('all')
    assert.equal(draw(), region('已选择 2 个形状'))
    f.interaction.select('clear')
    assert.equal(draw(), region('已选择 2 个形状'), '清空不说，上一条留着')
  } finally { f.close() }
})

test('每种几何形状和每种对象都有名字；不在 Tab 次序里的不说位置', () => {
  const { kinds, one } = uiText.screenReader
  for (const geo of GeoShapeGeoStyle.values) assert.ok(kinds[geo], geo)
  const types = ['frame', 'note', 'text', 'arrow', 'line', 'draw', 'highlight', 'image', 'video', 'embed', 'bookmark', 'group']
  for (const type of types) assert.ok(kinds[type], type)
  assert.equal(one({ label: '', name: '矩形', position: null, total: null }), '矩形')
  assert.equal(one({ label: 'First\nSecond', name: '文本', position: 3, total: 9 }), 'First\nSecond, 文本. 3 / 9')
})

test('界面语言是英文时，读屏听到的都是英文：按钮、状态区和每种形状的名字（#538）', async () => {
  const f = await setup()
  const draw = node => drawInEnglish(f.interaction, node)
  try {
    assert.match(draw(h(SkipToContent, { interaction: f.interaction, onError() {} })), />Move Focus to Canvas<\/button>$/)
    f.interaction.select('first')
    const said = draw(h(SelectionAnnouncer, { interaction: f.interaction }))
    noChinese(said)
    assert.match(said, /aria-label="Status"[^>]*>Rectangle\. 1 of 2<\/div>/)
    f.interaction.select('next')
    assert.match(draw(h(SelectionAnnouncer, { interaction: f.interaction })), />Beta, Cloud\. 2 of 2</)
    f.interaction.select('all')
    assert.match(draw(h(SelectionAnnouncer, { interaction: f.interaction })), />2 shapes selected</)
  } finally { f.close() }
})
