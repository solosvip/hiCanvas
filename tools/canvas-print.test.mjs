import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { createCanvasExport } from '../engine/index.js'

const complete = () => ({ status: 'complete', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), mime: 'image/svg+xml', width: 224, height: 164, warnings: [] })
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
async function fixture({ render, print, commands, ...options } = {}) {
  let exporter
  const f = await creationFixture({ commands: commands || [{ type: 'create_shape', id: 'shape:a', shapeType: 'geo', props: { fill: 'solid' } }, { type: 'create_shape', id: 'shape:offscreen', shapeType: 'geo', x: 3000 }],
    output: { run: value => exporter.run(value), availability: value => exporter.availability(value) }, ...options })
  const renders = [], prints = []
  exporter = createCanvasExport({ session: f.session, interaction: f.interaction,
    render: async (snapshot, value) => { renders.push({ snapshot, value }); return render ? render(snapshot, value) : complete() },
    download: () => assert.fail('打印触发了下载'), copy: () => assert.fail('打印写了剪贴板'),
    ...(print !== null && { print: async (result, value) => { prints.push({ result, value }); return print?.(result, value) } }) })
  return { ...f, exporter, renders, prints, close() { exporter.dispose(); f.close() } }
}

test('有选择只打印选择，没有选择打印整页含屏幕外对象；同一份SVG交给宿主，不下载、不提交、不改选择', async () => {
  const f = await fixture()
  try {
    const before = f.current(), state = f.interaction.state.get()
    const result = await f.interaction.runAction('print')
    assert.equal(result.status, 'complete')
    assert.deepEqual([f.renders[0].value.format, f.renders[0].value.ids], ['svg', undefined])
    assert.equal(f.prints[0].result, result); assert.ok(f.prints[0].value.signal instanceof AbortSignal)
    assert.deepEqual(f.interaction.state.get(), state)
    f.interaction.select('all'); await f.click(10, 10)
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:a'])
    await f.interaction.runAction('print')
    assert.deepEqual(f.renders[1].value.ids, ['shape:a'])
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:a'])
    assert.equal(f.commits.length, 0); assert.deepEqual(f.current(), before)
  } finally { f.close() }
})

test('打印始终透明底：背景开关开或关，交给渲染的背景都是空，也不改动下载用的开关', async () => {
  const f = await fixture()
  try {
    for (const background of [true, false, true]) {
      f.exporter.setBackground(background)
      await f.interaction.runAction('print')
      assert.equal(f.renders.at(-1).value.background, null); assert.equal(f.exporter.state.get().background, background)
    }
  } finally { f.close() }
})

test('Cmd+P和Ctrl+P打印；加Shift或Alt、不按修饰键、按住重复、松开都不打印；连按两次打印两次', async () => {
  const f = await fixture()
  try {
    await f.key('P', { metaKey: true }); await f.key('p', { ctrlKey: true })
    assert.equal(f.prints.length, 2)
    await f.key('P', { metaKey: true, repeat: true }); await f.key('P', { metaKey: true }, 'key_up')
    await f.key('P', { metaKey: true, shiftKey: true }); await f.key('P', { metaKey: true, altKey: true, code: 'KeyP' }); await f.key('p')
    assert.equal(f.prints.length, 2); assert.equal(f.commits.length, 0)
  } finally { f.close() }
})

test('输入框、选择器、菜单、文字编辑和输入法组字期间Cmd+P不归画布', async () => {
  const f = await fixture()
  try {
    for (const context of [{ owner: 'form' }, { owner: 'select' }, { owner: 'menu' }, { owner: 'text-editing' }, { owner: 'canvas', isComposing: true }]) {
      f.interaction.setInputContext(context); await f.key('P', { metaKey: true })
    }
    assert.equal(f.prints.length, 0); assert.equal(f.renders.length, 0)
    f.interaction.setInputContext({ owner: 'canvas' }); await f.key('P', { metaKey: true })
    assert.equal(f.prints.length, 1)
  } finally { f.close() }
})

test('画笔工具下也能打印，打完仍是画笔', async () => {
  const f = await fixture()
  try {
    await f.key('d'); assert.equal(f.interaction.state.get().toolId, 'draw')
    await f.key('P', { metaKey: true })
    assert.equal(f.prints.length, 1); assert.equal(f.interaction.state.get().toolId, 'draw')
  } finally { f.close() }
})

test('锁定对象照常打印；空画板不可用且不准备画面', async () => {
  const f = await fixture()
  try {
    await f.remote([{ type: 'toggle_lock', ids: ['shape:a', 'shape:offscreen'] }])
    assert.equal((await f.interaction.runAction('print')).status, 'complete'); assert.equal(f.renders.at(-1).value.ids, undefined)
    await f.remote([{ type: 'unlock_all' }, { type: 'delete', ids: ['shape:a', 'shape:offscreen'] }])
    assert.equal(f.interaction.getActions().find(a => a.id === 'print').available, false)
    assert.equal((await f.interaction.runAction('print')).status, 'unavailable')
    assert.equal(f.prints.length, 1); assert.equal(f.renders.length, 1)
  } finally { f.close() }
})

test('拖动中途不打印，取消手势后恢复；拖动预览没有被提交或取消', async () => {
  const f = await fixture()
  try {
    f.pointer('down', 10, 10); f.pointer('move', 60, 10)
    assert.equal(f.session.state.get().isGestureActive, true)
    assert.equal((await f.exporter.run({ destination: 'print', format: 'svg' })).status, 'unavailable')
    assert.equal(f.session.state.get().isGestureActive, true); assert.equal(f.prints.length, 0); assert.equal(f.commits.length, 0)
    f.pointer('cancel', 60, 10)
    assert.equal((await f.interaction.runAction('print')).status, 'complete')
  } finally { f.close() }
})

test('画面固定在按下那一刻：准备期间别人改画板，打印的仍是原来的画面', async () => {
  const gate = deferred(), f = await fixture({ render: async () => { await gate.promise; return complete() } })
  try {
    const pending = f.interaction.runAction('print')
    await f.remote([{ type: 'delete', ids: ['shape:a'] }])
    assert.equal(f.session.store.get('shape:a'), undefined)
    gate.resolve(); assert.equal((await pending).status, 'complete')
    assert.ok(f.renders[0].snapshot.store['shape:a'])
  } finally { f.close() }
})

test('准备期间取消不调用打印；和下载共用忙状态；画面不完整、打印端口报错都如实失败，之后可重试', async () => {
  const gate = deferred(); let mode = 'wait'
  const f = await fixture({ render: async () => { if (mode === 'wait') await gate.promise; return mode === 'partial' ? { status: 'complete', bytes: new Uint8Array() } : complete() }, print: () => { if (mode === 'refuse') throw new Error('合成打印失败') } })
  try {
    const pending = f.interaction.runAction('print')
    assert.equal(f.exporter.state.get().busy, true); assert.equal((await f.exporter.run({ format: 'png' })).reason, 'exporting')
    f.exporter.cancel(); gate.resolve(); assert.equal((await pending).status, 'cancelled'); assert.equal(f.prints.length, 0)
    mode = 'partial'; await assert.rejects(f.interaction.runAction('print'), { detail: /incomplete/ }); assert.equal(f.prints.length, 0)
    mode = 'refuse'; await assert.rejects(f.interaction.runAction('print'), /合成打印失败/); assert.equal(f.prints.length, 1); assert.equal(f.exporter.state.get().busy, false)
    mode = 'ok'; assert.equal((await f.interaction.runAction('print')).status, 'complete'); assert.equal(f.prints.length, 2)
  } finally { f.close() }
})

test('宿主没有打印能力时不准备画面；端口必须是函数，格式只能是SVG，不接受单独指定的复制目标', async () => {
  const f = await fixture({ print: null })
  try {
    assert.equal(f.interaction.getActions().find(a => a.id === 'print').available, false)
    assert.equal((await f.exporter.run({ destination: 'print', format: 'svg' })).reason, 'print-unavailable'); assert.equal(f.renders.length, 0)
    const setup = { session: f.session, interaction: f.interaction, render: async () => complete(), download() {} }
    assert.throws(() => createCanvasExport({ ...setup, print: true }), { detail: /host port/ })
  } finally { f.close() }
  const g = await fixture()
  try {
    await assert.rejects(g.exporter.run({ destination: 'print', format: 'png' }), { detail: /format/ })
    assert.equal((await g.exporter.run({ destination: 'print', format: 'svg', targetId: 'shape:a' })).reason, 'output-target-unavailable')
    assert.equal(g.prints.length, 0)
  } finally { g.close() }
})
