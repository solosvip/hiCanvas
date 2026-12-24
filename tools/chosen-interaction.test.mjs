import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { toRichText } from '@tldraw/tlschema'
import { canvasFontFaces } from '../renderer/fonts/manifest.js'
import { prepareTextLayout } from '../renderer/geometry.js'
import { creationFixture } from './creation-test-fixture.mjs'

await prepareTextLayout(await Promise.all(canvasFontFaces.map(async face => ({ ...face, bytes: new Uint8Array(await readFile(face.url)) }))))

// #948: what the toolbar over the chosen is told by the editing layer (getChosen).
const geo = (name, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 100, h: 80, ...props } })
const shapes = [geo('words', 100, 100, { richText: toRichText('字') }), geo('blank', 300, 100),
  { type: 'create_shape', id: 'shape:deck', shapeType: 'frame', x: 500, y: 300, props: { w: 300, h: 200 }, meta: { cowartAiSlides: true } }]
let time = 0
const press = (f, x, y, extra = {}) => {
  const button = extra.button ?? 0, held = { pointerId: 1, pointerType: 'mouse', button, ...extra }
  f.interaction.dispatch({ time: time += 16, type: 'pointer_down', point: { x, y }, buttons: button === 2 ? 2 : 1, ...held })
  return f.interaction.dispatch({ time: time += 16, type: 'pointer_up', point: { x, y }, buttons: 0, ...held })
}
const chosen = f => f.interaction.getChosen()

test('选中的每一样是哪一种、里面有没有字、能不能改；幻灯片另算一种', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    assert.equal(chosen(f), null, '什么都没选')
    press(f, 150, 140)
    assert.deepEqual(chosen(f), [{ id: 'shape:words', type: 'geo', written: true, editable: true }])
    assert.ok(Object.isFrozen(chosen(f)) && Object.isFrozen(chosen(f)[0]))
    press(f, 350, 140, { shiftKey: true })
    assert.deepEqual(chosen(f).map(one => [one.id, one.written]), [['shape:words', true], ['shape:blank', false]])
    press(f, 900, 90)
    assert.equal(chosen(f), null, '点空处放掉')
    press(f, 500, 400)
    assert.deepEqual(chosen(f).map(one => one.type), ['slides'], '按画框的边选中它')
  } finally { f.close() }
})

test('拿着别的工具、正在写字时没有；锁着的照实说不能改', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    press(f, 150, 140)
    f.interaction.setTool('hand')
    assert.equal(chosen(f), null)
    f.interaction.setTool('select')
    f.interaction.editText({ type: 'begin', id: 'shape:words' })
    assert.equal(chosen(f), null)
    await f.interaction.editText({ type: 'finish' })
    // Chosen afresh: a second press on what is chosen would open its words again.
    press(f, 900, 90)
    press(f, 150, 140)
    await f.interaction.runAction('toggle-lock')
    press(f, 150, 140, { button: 2 })
    assert.deepEqual(chosen(f), [{ id: 'shape:words', type: 'geo', written: true, editable: false }])
  } finally { f.close() }
})

test('画板只是挪动时给的还是同一份；选中的东西变了重新说', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    press(f, 350, 140)
    const first = chosen(f)
    f.interaction.navigate('zoom-in')
    assert.equal(chosen(f), first)
    f.interaction.editText({ type: 'begin', id: 'shape:blank' })
    f.interaction.editText({ type: 'update', content: toRichText('新写的') })
    await f.interaction.editText({ type: 'finish' })
    assert.deepEqual(chosen(f).map(one => [one.id, one.written]), [['shape:blank', true]])
  } finally { f.close() }
})

test('锁住的东西自己没有框：问得到它在画板上占哪里；能改的、没选的问不到', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    assert.equal(f.interaction.getLockedFrame(), null)
    press(f, 150, 140)
    assert.equal(f.interaction.getLockedFrame(), null, '能改的自己有框')
    await f.interaction.runAction('toggle-lock')
    press(f, 150, 140, { button: 2 })
    assert.deepEqual(f.interaction.getLockedFrame(), { bounds: { x: 100, y: 100, w: 100, h: 80 }, rotation: 0 })
    f.interaction.navigate('zoom-in')
    assert.equal(f.interaction.getLockedFrame().bounds.w, 100, '量的是画板上的')
  } finally { f.close() }
})
