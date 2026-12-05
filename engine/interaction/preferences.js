import { matchesCanvasShortcut } from './shortcuts.js'

// What a person chooses for how the editor behaves (#458, feature list H13–H25), by name, and what
// each may be:
//   snapMode               始终吸附: things snap without the snapping key held
//   toolLock               工具锁定 (Q): a creation tool stays after it has made something
//   grid                   显示网格 (⌘'): the grid shows and things snap to it
//   wrapMode               环绕选择: a brush chooses only what it covers whole
//   focusMode              专注模式 (⌘.): for the interface to hide itself; the editor does nothing else
//   edgeScrolling          边缘滚动: dragging at the window's edge moves the view
//   dynamicSize            动态尺寸: new things keep their size on the screen at any zoom
//   pasteAtCursor          粘贴至光标处: pasting puts things at the pointer, not the middle of the view
//   reduceMotion           减少动画: the view jumps where it would glide
//   shortcuts              快捷键: the keys work (Escape and the hand's keys always do)
//   enhancedAccessibility  增强无障碍模式: for the interface to say more; the editor does nothing with it
//   inputDevice            输入设备: null (自动), 'trackpad' or 'mouse': how the wheel moves the view
//   invertZoom             反转缩放: with a mouse, the wheel zooms the other way
//   theme                  主题: 'light', 'dark' or 'system'
const kinds = Object.freeze({
  snapMode: 'boolean', toolLock: 'boolean', grid: 'boolean', wrapMode: 'boolean', focusMode: 'boolean', edgeScrolling: 'boolean',
  dynamicSize: 'boolean', pasteAtCursor: 'boolean', reduceMotion: 'boolean', shortcuts: 'boolean', enhancedAccessibility: 'boolean',
  inputDevice: Object.freeze([null, 'trackpad', 'mouse']), invertZoom: 'boolean', theme: Object.freeze(['light', 'dark', 'system']),
})
export const preferenceNames = Object.freeze(Object.keys(kinds))

function checked(name, value) {
  const kind = kinds[name]
  if (!kind) throw new Error(`没有「${name}」这个偏好。`)
  const fits = Array.isArray(kind) ? kind.includes(value) : typeof value === kind
  if (!fits) throw new Error(`偏好「${name}」需要${Array.isArray(kind) ? ` ${kind.map(String).join('、')} 之一` : '布尔值'}。`)
  return value
}

// Where each is kept, under what name: the snapping's, the creation's or the theme's own
// preferences, the keyboard's switch, the view's edge, or this interaction's state. None goes into
// the board or its history; the host keeps them between visits and gives them back.
const places = Object.freeze({
  snapMode: ['snapping', 'enabled'], grid: ['snapping', 'grid'], toolLock: ['creation', 'toolLocked'], dynamicSize: ['creation', 'dynamicSize'],
  theme: ['theme', 'preference'], shortcuts: ['keyboard', 'enabled'], edgeScrolling: ['edge', 'enabled'], wrapMode: ['state', 'isWrapMode'],
  pasteAtCursor: ['state', 'pasteAtCursor'], focusMode: ['state', 'focusMode'], enhancedAccessibility: ['state', 'enhancedAccessibility'],
  reduceMotion: ['state', 'reduceMotion'], inputDevice: ['state', 'inputDevice'], invertZoom: ['state', 'invertZoom'],
})

// `keep` changes each place but the state by a patch under the names above: { snapping, creation,
// theme, keyboard, edge }. The camera reads the input device, 反转缩放 and 减少动画 from the state.
export function createPreferences({ read, change, keep }, { inputDevice = null, invertZoom = false, reduceMotion = false } = {}) {
  change({
    inputDevice: checked('inputDevice', inputDevice), invertZoom: checked('invertZoom', invertZoom), reduceMotion: checked('reduceMotion', reduceMotion),
    focusMode: false, enhancedAccessibility: false,
  })
  // The same object while none of them changes, so that what shows or keeps them can tell at a glance.
  let last = null
  function get() {
    const s = read()
    const now = Object.freeze({
      snapMode: s.snappingPreferences.enabled, toolLock: s.creation.toolLocked, grid: s.snappingPreferences.grid, wrapMode: s.isWrapMode,
      focusMode: s.focusMode, edgeScrolling: s.edgeScrolling, dynamicSize: s.creation.dynamicSize, pasteAtCursor: s.pasteAtCursor,
      reduceMotion: s.reduceMotion, shortcuts: s.shortcutsEnabled, enhancedAccessibility: s.enhancedAccessibility, inputDevice: s.inputDevice,
      invertZoom: s.invertZoom, theme: s.themePreference,
    })
    if (!last || preferenceNames.some(name => now[name] !== last[name])) last = now
    return last
  }
  // Every value is checked before any is changed, so a patch with a wrong one changes nothing.
  function set(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('偏好需要一组「名字: 值」。')
    const patches = {}
    for (const [name, value] of Object.entries(patch)) {
      checked(name, value)
      const [place, key] = places[name]
      patches[place] = { ...patches[place], [key]: value }
    }
    for (const [place, values] of Object.entries(patches)) place === 'state' ? change(values) : keep[place](values)
  }
  return {
    get, set,
    // ⌘' shows or hides the grid, ⌘. turns 专注模式 on or off; like the theme's key, neither waits
    // for a gesture or a save.
    handle(input) {
      if (matchesCanvasShortcut('grid-toggle', input)) { set({ grid: !get().grid }); return true }
      if (matchesCanvasShortcut('focus-toggle', input)) { set({ focusMode: !get().focusMode }); return true }
      return false
    },
  }
}
