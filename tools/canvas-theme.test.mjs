import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { createCanvasAnnotationCapture, createCanvasExport } from '../engine/index.js'
import { preflightCanvasExport } from '../renderer/index.js'

const command = { metaKey: true }
const shown = f => { const { theme, themePreference } = f.interaction.state.get(); return [themePreference, theme] }
const box = { type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 100, y: 100, props: { w: 200, h: 120, fill: 'solid' } }

test('没有给偏好时跟随系统；给定浅色或深色不看系统', async () => {
  for (const [theme, expected] of [[undefined, ['system', 'light']], [{ system: 'dark' }, ['system', 'dark']], [{ preference: 'system', system: 'light' }, ['system', 'light']], [{ preference: 'light', system: 'dark' }, ['light', 'light']], [{ preference: 'dark' }, ['dark', 'dark']]]) {
    const f = await creationFixture({ theme })
    try { assert.deepEqual(shown(f), expected) } finally { f.close() }
  }
})

test('系统深浅变化：跟随系统时画面跟着变，明确选过之后不再变，改回跟随系统立即取当前系统的', async () => {
  const f = await creationFixture()
  try {
    f.interaction.setTheme({ system: 'dark' }); assert.deepEqual(shown(f), ['system', 'dark'])
    f.interaction.setTheme({ preference: 'light' }); assert.deepEqual(shown(f), ['light', 'light'])
    f.interaction.setTheme({ system: 'light' }); f.interaction.setTheme({ system: 'dark' }); assert.deepEqual(shown(f), ['light', 'light'])
    f.interaction.setTheme({ preference: 'system' }); assert.deepEqual(shown(f), ['system', 'dark'])
  } finally { f.close() }
})

test('Cmd+/ 和 Ctrl+/ 把正在显示的换成另一个，并记成明确选择，之后不再跟随系统', async () => {
  for (const modifier of [command, { ctrlKey: true }]) for (const system of ['light', 'dark']) {
    const f = await creationFixture({ theme: { system } }), other = system === 'light' ? 'dark' : 'light'
    try {
      assert.equal(f.key('/', modifier), true); assert.deepEqual(shown(f), [other, other])
      f.interaction.setTheme({ system: other }); f.interaction.setTheme({ system }); assert.deepEqual(shown(f), [other, other])
      f.key('/', modifier); assert.deepEqual(shown(f), [system, system])
    } finally { f.close() }
  }
})

test('单独的斜杠、加 Shift 或 Alt、按住重复、松开都不切换；关掉快捷键后也不切换', async () => {
  const f = await creationFixture()
  try {
    f.key('/'); f.key('/', { ...command, shiftKey: true }); f.key('/', { ...command, altKey: true, code: 'Slash' }); f.key('/', { ...command, repeat: true }); f.key('/', command, 'key_up')
    assert.deepEqual(shown(f), ['system', 'light'])
    f.interaction.setShortcutsEnabled(false); f.key('/', command); assert.deepEqual(shown(f), ['system', 'light'])
  } finally { f.close() }
})

test('焦点在画布按钮上照常切换；在输入框、文字编辑、菜单里或输入法组字时不切换', async () => {
  const f = await creationFixture()
  try {
    for (const context of [{ owner: 'form' }, { owner: 'text-editing' }, { owner: 'text-tools' }, { owner: 'menu' }, { owner: 'canvas', isComposing: true }]) {
      f.interaction.setInputContext(context); f.key('/', command)
      assert.deepEqual(shown(f), ['system', 'light'], JSON.stringify(context))
    }
    for (const [owner, theme] of [['canvas', 'dark'], ['button', 'light'], ['toolbar-button', 'dark']]) {
      f.interaction.setInputContext({ owner }); f.key('/', command); assert.equal(f.interaction.state.get().theme, theme, owner)
    }
  } finally { f.close() }
})

test('切换只改会话：不提交、不进撤销、不动选择、视角和工具，画板记录一字不变', async () => {
  const f = await creationFixture({ commands: [box] })
  try {
    f.interaction.select('all')
    const before = structuredClone(f.current()), { theme, themePreference, ...state } = f.interaction.state.get()
    f.key('/', command); f.interaction.setTheme({ preference: 'system', system: 'dark' })
    const { theme: next, themePreference: preference, ...after } = f.interaction.state.get()
    assert.deepEqual([theme, themePreference, next, preference], ['light', 'system', 'dark', 'system'])
    assert.deepEqual(after, state); assert.deepEqual(f.current(), before); assert.equal(f.commits.length, 0)
    // Nothing to undo: nothing happens and no error line (#415).
    assert.equal(await f.key('z', command), null)
    assert.equal(f.interaction.state.get().lastError, null)
    assert.equal(f.interaction.state.get().theme, 'dark')
    assert.deepEqual(f.current(), before)
  } finally { f.close() }
})

test('拖动到一半、保存还没回来时也能切换，手势照常完成，只提交一次', async () => {
  let release
  const held = new Promise(resolve => { release = resolve }), f = await creationFixture({ commands: [box], beforeCommit: () => held })
  try {
    f.pointer('down', 150, 150); f.pointer('move', 200, 150)
    f.key('/', command); assert.equal(f.interaction.state.get().theme, 'dark')
    f.pointer('move', 250, 150); const done = f.pointer('up', 250, 150)
    assert.equal(f.session.state.get().isSubmitting, true)
    assert.equal(f.key('/', command), true); assert.equal(f.interaction.state.get().theme, 'light')
    release(); await done
    assert.equal(f.commits.length, 1); assert.equal(f.shapes()[0].x, 200)
  } finally { f.close() }
})

test('非法的主题、偏好和多余的项都被拒绝，原来的不变；关闭后不可再设', async () => {
  const f = await creationFixture({ theme: { preference: 'dark' } })
  try {
    for (const value of [null, 'dark', { theme: 'dark' }, { preference: 'auto' }, { system: 'system' }, { preference: 'light', system: '' }]) {
      assert.throws(() => f.interaction.setTheme(value), { detail: /theme|preference|system/ }, JSON.stringify(value))
    }
    assert.deepEqual(shown(f), ['dark', 'dark'])
    for (const theme of [{ preference: 'auto' }, { system: 'system' }]) await assert.rejects(creationFixture({ theme }), { detail: /theme|preference|system/ })
  } finally { f.close() }
  assert.throws(() => f.interaction.setTheme({ preference: 'light' }), /已关闭/)
})

test('下载和复制用画面上的主题和它的底色，中途切换不影响这一次；打印永远是浅色透明', async () => {
  const f = await creationFixture({ commands: [box] }), renders = []
  let hold = null
  const exporter = createCanvasExport({ session: f.session, interaction: f.interaction, copy() {}, download() {}, print() {},
    render: async (_snapshot, options) => { renders.push([options.theme, options.background]); await hold; return { status: 'complete', bytes: new Uint8Array([1]), mime: 'image/svg+xml' } } })
  try {
    await exporter.run(); f.key('/', command); await exporter.run(); await exporter.run({ destination: 'clipboard' })
    exporter.setBackground(false); await exporter.run(); exporter.setBackground(true)
    await exporter.run({ destination: 'print', format: 'svg' })
    assert.deepEqual(renders, [['light', 'board'], ['dark', 'board'], ['dark', 'board'], ['dark', null], ['light', null]])
    let release; hold = new Promise(resolve => { release = resolve })
    const pending = exporter.run(); f.key('/', command); release(); await pending
    assert.deepEqual(renders.at(-1), ['dark', 'board']); assert.equal(f.interaction.state.get().theme, 'light')
    assert.equal(f.commits.length, 0)
  } finally { exporter.dispose(); f.close() }
})

test('给 AI 的标注截图不论画面深浅都是浅色白底', async () => {
  const f = await creationFixture({ theme: { preference: 'dark' }, commands: [{ type: 'create_shape', id: 'shape:target', shapeType: 'image', x: 200, y: 200, props: { w: 200, h: 140 } }] })
  let options
  const capture = createCanvasAnnotationCapture({ session: f.session, interaction: f.interaction, preflight: preflightCanvasExport,
    render: (snapshot, value) => { options = value; return { ...preflightCanvasExport(snapshot, value), status: 'complete', mime: 'image/png', bytes: new Uint8Array([1]) } } })
  try {
    assert.equal((await capture.run({ targetId: 'shape:target' })).status, 'complete')
    assert.deepEqual([options.theme, options.background], ['light', 'white'])
  } finally { capture.dispose(); f.close() }
})

test('扁平化从头到尾用同一个主题，透明底，中途切换不影响这一次', async () => {
  const seen = [], bounds = { x: 99, y: 99, w: 202, h: 122 }, done = { status: 'complete', bounds, width: 404, height: 244, scale: 2, mime: 'image/png', bytes: new Uint8Array([1]) }
  const note = (kind, { theme, background }) => { seen.push([kind, theme, background]); f.interaction.setTheme({ preference: theme === 'dark' ? 'light' : 'dark' }) }
  const f = await creationFixture({ commands: [box], theme: { preference: 'dark' }, flatten: { format: 'png',
    preflight: (_snapshot, options) => { note('preflight', options); return { status: 'ready', bounds, width: 404, height: 244, scale: 2 } },
    render: async (_snapshot, options) => { note('render', options); return done },
    begin: () => ({ upload: async () => ({ src: '/c/11111111-1111-4111-8111-111111111111/assets/synthetic-media-import-flat.png', w: 404, h: 244, mimeType: 'image/png', isAnimated: false }), abort: async () => ({ remaining: 0 }) }) } })
  try {
    f.interaction.select('all'); await f.interaction.flatten({ type: 'start' })
    assert.deepEqual(seen, [['preflight', 'dark', null], ['render', 'dark', null]]); assert.equal(f.commits.length, 1)
  } finally { f.close() }
})
