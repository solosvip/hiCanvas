import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { keepPreferences, readKeptLanguage, readKeptPreferences } from '../src/new-editor/preferences.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #458, #587: the editor keeps its preferences in a record under hiCanvas's own key, in the form the old
// interface wrote under its key (read off the old app on a synthetic board, 2026-12-05).
const key = 'hicanvas:preferences', oldKey = 'TLDRAW_USER_DATA_v3'
function memory(initial, at = key) {
  const items = new Map(initial === undefined ? [] : [[at, JSON.stringify(initial)]])
  return {
    getItem: name => items.get(name) ?? null, setItem: (name, value) => { items.set(name, String(value)) },
    saved: (name = key) => JSON.parse(items.get(name) ?? 'null'),
  }
}
const old = {
  version: 13,
  user: {
    id: 'old-id', color: '#E34BA9', locale: 'zh-cn', isSnapMode: true, isWrapMode: true, edgeScrollSpeed: 0, isDynamicSizeMode: true,
    isPasteAtCursorMode: true, animationSpeed: 0, enhancedA11yMode: true, inputMode: 'mouse', isZoomDirectionInverted: true, colorScheme: 'dark',
    areKeyboardShortcutsEnabled: false,
  },
}

test('记下的偏好打开就用上；工具锁定、网格、专注模式旧版不记，照默认', async () => {
  const storage = memory(old), f = await creationFixture({ edgeScrolling: true })
  const stop = keepPreferences({ interaction: f.interaction, storage })
  try {
    assert.deepEqual(f.interaction.getPreferences(), {
      snapMode: true, toolLock: false, grid: false, wrapMode: true, focusMode: false, edgeScrolling: false, dynamicSize: true, pasteAtCursor: true,
      reduceMotion: true, shortcuts: false, enhancedAccessibility: true, inputDevice: 'mouse', invertZoom: true, theme: 'dark', language: 'zh-cn',
    })
    assert.deepEqual(storage.saved(), old, '只是读，没有改写')
  } finally { stop(); f.close() }
})

test('改了就写回那一条记录的对应字段，记录里的身份、颜色、语言原样留着；不记的三项不写', async () => {
  const storage = memory(old), f = await creationFixture()
  const stop = keepPreferences({ interaction: f.interaction, storage })
  try {
    f.interaction.setPreferences({ snapMode: false, edgeScrolling: true, reduceMotion: false, inputDevice: null, theme: 'system' })
    f.interaction.setPreferences({ toolLock: true, grid: true, focusMode: true })
    assert.deepEqual(storage.saved(), {
      version: 13,
      user: { ...old.user, isSnapMode: false, edgeScrollSpeed: 1, animationSpeed: 1, inputMode: null, colorScheme: 'system' },
    })
  } finally { stop(); f.close() }
})

test('这台电脑上还没有记录：主题照旧版是浅色；第一次改时新建一条带身份的记录，只写改了的', async () => {
  const storage = memory(), f = await creationFixture({ theme: { preference: 'system', system: 'dark' } })
  const stop = keepPreferences({ interaction: f.interaction, storage, newId: () => 'new-id' })
  try {
    assert.equal(f.interaction.getPreferences().theme, 'light')
    assert.equal(f.interaction.state.get().theme, 'light')
    assert.equal(storage.saved(), null, '没改就不写')
    f.interaction.setPreferences({ wrapMode: true })
    assert.deepEqual(storage.saved(), { version: 13, user: { id: 'new-id', isWrapMode: true } })
  } finally { stop(); f.close() }
})

test('没有身份的记录旧版会扔掉，这里也不认；认不得的值只那一项照默认', async () => {
  assert.deepEqual(readKeptPreferences(memory({ version: 13, user: { isSnapMode: true } })), { theme: 'light' })
  assert.deepEqual(readKeptPreferences({ getItem: () => '{不是 JSON' }), { theme: 'light' })
  assert.deepEqual(readKeptPreferences(null), { theme: 'light' })
  const storage = memory({ version: 13, user: { id: 'x', inputMode: 'pen', isSnapMode: true, colorScheme: 'blue' } }), f = await creationFixture()
  const stop = keepPreferences({ interaction: f.interaction, storage })
  try {
    const now = f.interaction.getPreferences()
    assert.deepEqual([now.inputDevice, now.snapMode, now.theme], [null, true, 'light'])
  } finally { stop(); f.close() }
})

test('停下以后不再写；存不进去时不出错，这次打开里照样生效', async () => {
  const storage = memory(old), f = await creationFixture()
  const stop = keepPreferences({ interaction: f.interaction, storage })
  stop()
  try {
    f.interaction.setPreferences({ snapMode: false })
    assert.equal(storage.saved().user.isSnapMode, true)
  } finally { f.close() }
  const full = { getItem: () => null, setItem: () => { throw new Error('满了') } }, g = await creationFixture()
  const stopFull = keepPreferences({ interaction: g.interaction, storage: full, newId: () => 'id' })
  try {
    g.interaction.setPreferences({ grid: true, snapMode: true })
    assert.equal(g.interaction.getPreferences().snapMode, true)
  } finally { stopFull(); g.close() }
})

test('第一次打开时旧键的记录复制到自己的键，旧键原样再留一个版本；之后只写自己的键（#587）', async () => {
  assert.equal(readKeptLanguage(memory(old, oldKey)), 'zh-cn', '开场读语言时也从旧键接过来')
  const storage = memory(old, oldKey), f = await creationFixture({ edgeScrolling: true })
  const stop = keepPreferences({ interaction: f.interaction, storage })
  try {
    const now = f.interaction.getPreferences()
    assert.deepEqual([now.snapMode, now.theme, now.shortcuts, now.reduceMotion], [true, 'dark', false, true])
    assert.deepEqual([storage.saved(), storage.saved(oldKey)], [old, old], '复制过去，旧的不动')
    f.interaction.setPreferences({ snapMode: false })
    assert.equal(storage.saved().user.isSnapMode, false)
    assert.deepEqual(storage.saved(oldKey), old, '旧键不再写')
  } finally { stop(); f.close() }
})

test('自己的键已有记录就不看旧键；自己的键坏了才从旧键接', () => {
  const mine = { version: 13, user: { id: 'mine', isSnapMode: false } }
  const both = memory(mine)
  both.setItem(oldKey, JSON.stringify(old))
  assert.equal(readKeptPreferences(both).snapMode, false)
  assert.deepEqual([both.saved(), both.saved(oldKey)], [mine, old])
  const broken = memory({ version: 13, user: {} })
  broken.setItem(oldKey, JSON.stringify(old))
  assert.equal(readKeptPreferences(broken).snapMode, true)
  assert.deepEqual(broken.saved(), old)
})
