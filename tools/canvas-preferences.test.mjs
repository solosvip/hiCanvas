import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { createEditorSession, createCanvasInteraction, executeCanvasCommands, canvasShortcutFor } from '../engine/index.js'

// #458: every preference read and changed by name through the interaction, at any time; each acts
// where it did when it could only be given once (camera, keyboard, snapping, creation, theme), and
// none goes into the board or its history.
async function fixture(options = {}) {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [
    { type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 100, y: 100, props: { w: 200, h: 100, fill: 'solid' } },
  ]).snapshot
  const commits = []
  const session = await createEditorSession({ actor: 'preferences-test', transport: {
    read: async () => ({ snapshot, revision: '0' }), subscribe: () => () => {},
    commit: async body => { commits.push(body); return { ...executeCanvasCommands(snapshot, body.commands), revision: String(commits.length) } },
    undo: async () => ({ snapshot, revision: 'undo' }), redo: async () => ({ snapshot, revision: 'redo' }),
  } })
  const interaction = createCanvasInteraction({ session, viewport: { w: 1280, h: 800 }, toolIds: ['select', 'hand', 'geo'], ...options })
  let time = 0
  const send = (type, extra = {}) => interaction.dispatch({ type, time: time += 16, ...extra })
  const key = (key, extra = {}) => send('key_down', { key, ...extra })
  const close = () => { interaction.dispose(); session.dispose() }
  return { session, interaction, send, key, close, commits, camera: () => interaction.state.get().camera }
}
const defaults = {
  snapMode: false, toolLock: false, grid: false, wrapMode: false, focusMode: false, edgeScrolling: true, dynamicSize: false, pasteAtCursor: false,
  reduceMotion: false, shortcuts: true, enhancedAccessibility: false, inputDevice: null, invertZoom: false, theme: 'system', language: 'zh-cn',
}

test('偏好一次读全，默认同旧版：边缘滚动、快捷键开着，其余关，输入设备自动，主题跟随系统；没变时是同一个对象', async () => {
  const f = await fixture()
  try {
    assert.deepEqual(f.interaction.getPreferences(), defaults)
    assert.ok(Object.isFrozen(f.interaction.getPreferences()))
    const before = f.interaction.getPreferences()
    f.send('pointer_move', { point: { x: 500, y: 500 }, pointerId: 1 })
    assert.equal(f.interaction.getPreferences(), before, '别的状态变了，偏好还是同一个对象')
    f.interaction.setPreferences({ grid: true })
    assert.notEqual(f.interaction.getPreferences(), before)
  } finally { f.close() }
})

test('改一项就在它起作用的地方生效，其余不动；不进画板、不进撤销', async () => {
  const f = await fixture()
  try {
    const each = {
      snapMode: true, toolLock: true, grid: true, wrapMode: true, focusMode: true, edgeScrolling: false, dynamicSize: true, pasteAtCursor: true,
      reduceMotion: true, shortcuts: false, enhancedAccessibility: true, inputDevice: 'mouse', invertZoom: true, theme: 'dark', language: 'en',
    }
    for (const [name, value] of Object.entries(each)) {
      f.interaction.setPreferences({ [name]: value })
      assert.equal(f.interaction.getPreferences()[name], value, name)
    }
    assert.deepEqual(f.interaction.getPreferences(), each)
    const state = f.interaction.state.get()
    assert.deepEqual(f.interaction.getSnappingPreferences(), { enabled: true, grid: true, controlPoints: false })
    const kept = [state.creation.toolLocked, state.creation.dynamicSize, state.isWrapMode, state.pasteAtCursor, state.edgeScrolling]
    assert.deepEqual(kept, [true, true, true, true, false])
    assert.deepEqual([state.theme, state.themePreference, state.shortcutsEnabled], ['dark', 'dark', false])
    assert.equal(f.commits.length, 0); assert.equal(f.interaction.canUndo(), false)
  } finally { f.close() }
})

test('输入设备、反转缩放、减少动画打开以后也能随时改：滚轮和缩放跟着变', async () => {
  const f = await fixture()
  try {
    f.send('wheel', { point: { x: 300, y: 200 }, delta: { x: 0, y: 5 } })
    assert.equal(f.camera().z, 1, '自动时滚轮平移')
    f.interaction.setPreferences({ inputDevice: 'mouse' })
    f.send('wheel', { point: { x: 300, y: 200 }, delta: { x: 0, y: 5 } })
    assert.ok(f.camera().z < 1, '鼠标时滚轮缩放')
    f.interaction.setCamera({ x: 0, y: 0, z: 1 })
    f.interaction.setPreferences({ invertZoom: true })
    f.send('wheel', { point: { x: 300, y: 200 }, delta: { x: 0, y: 5 } })
    assert.ok(f.camera().z > 1, '反转以后反过来')
    f.interaction.setCamera({ x: 0, y: 0, z: 1 })
    f.key('=')
    assert.equal(f.interaction.state.get().needsFrame, true, '没减少动画时慢慢放大')
    f.interaction.setPreferences({ reduceMotion: true })
    f.interaction.setCamera({ x: 0, y: 0, z: 1 })
    f.key('=')
    assert.equal(f.camera().z, 2); assert.equal(f.interaction.state.get().needsFrame, false, '减少动画时一下到位')
  } finally { f.close() }
})

test('关掉快捷键以后字母不换工具，打开又能换', async () => {
  const f = await fixture()
  try {
    f.interaction.setPreferences({ shortcuts: false })
    f.key('r'); assert.equal(f.interaction.state.get().toolId, 'select')
    f.interaction.setPreferences({ shortcuts: true })
    f.key('r'); assert.equal(f.interaction.state.get().toolId, 'geo')
  } finally { f.close() }
})

test('⌘\' 开关网格、⌘. 开关专注模式；关掉快捷键时不响应', async () => {
  const f = await fixture()
  try {
    assert.deepEqual(canvasShortcutFor('grid-toggle'), { keys: ["'"], mod: true, alt: false, shift: false })
    assert.deepEqual(canvasShortcutFor('focus-toggle'), { keys: ['.'], mod: true, alt: false, shift: false })
    f.key("'", { metaKey: true }); f.key('.', { metaKey: true })
    assert.deepEqual([f.interaction.getPreferences().grid, f.interaction.getPreferences().focusMode], [true, true])
    f.key("'", { metaKey: true }); f.key('.', { metaKey: true })
    assert.deepEqual([f.interaction.getPreferences().grid, f.interaction.getPreferences().focusMode], [false, false])
    f.interaction.setPreferences({ shortcuts: false })
    f.key("'", { metaKey: true }); f.key('.', { metaKey: true })
    assert.deepEqual([f.interaction.getPreferences().grid, f.interaction.getPreferences().focusMode], [false, false])
  } finally { f.close() }
})

test('不认识的名字、不合的值整次不改，说清哪一项要什么', async () => {
  const f = await fixture()
  try {
    assert.throws(() => f.interaction.setPreferences({ grid: true, debugMode: true }), { detail: /no preference "debugMode"/ })
    assert.throws(() => f.interaction.setPreferences({ grid: true, inputDevice: 'pen' }), { detail: /"inputDevice" must be one of null, trackpad, mouse/ })
    assert.throws(() => f.interaction.setPreferences({ theme: 'blue' }), { detail: /one of light, dark, system/ })
    assert.throws(() => f.interaction.setPreferences({ language: 'ja' }), { detail: /one of zh-cn, en/ }, '界面语言只有简体中文和英文（#537）')
    assert.throws(() => f.interaction.setPreferences({ snapMode: 1 }), { detail: /"snapMode" must be true or false/ })
    assert.throws(() => f.interaction.setPreferences(null), { detail: /name: value/ })
    assert.deepEqual(f.interaction.getPreferences(), defaults)
    assert.throws(() => createCanvasInteraction({ session: f.session, inputDevice: 'pen' }), { detail: /inputDevice/ })
  } finally { f.close() }
})
