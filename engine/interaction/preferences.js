import { matchesCanvasShortcut } from './shortcuts.js'
import { editFault } from '../words.js'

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
//   language               界面语言 (#537): 'zh-cn' (简体中文) or 'en' (English), the words the interface and
//                          what it shows are in; the editor itself does nothing with it
const flag = 'boolean'
// Each in one row: what it may be (a boolean, or one of a list), where it is kept and under what
// name there, and how it is read back from the interaction's state. The places are the
// snapping's, the creation's or the theme's own preferences, the keyboard's switch, the view's
// edge, or (when none is given) this interaction's state, read under the same name. None goes into
// the board or its history; the host keeps them between visits and gives them back.
const table = Object.freeze({
  snapMode: { kind: flag, place: 'snapping', key: 'enabled', read: s => s.snappingPreferences.enabled },
  toolLock: { kind: flag, place: 'creation', key: 'toolLocked', read: s => s.creation.toolLocked },
  grid: { kind: flag, place: 'snapping', key: 'grid', read: s => s.snappingPreferences.grid },
  wrapMode: { kind: flag, key: 'isWrapMode' },
  focusMode: { kind: flag, key: 'focusMode' },
  edgeScrolling: { kind: flag, place: 'edge', key: 'enabled', read: s => s.edgeScrolling },
  dynamicSize: { kind: flag, place: 'creation', key: 'dynamicSize', read: s => s.creation.dynamicSize },
  pasteAtCursor: { kind: flag, key: 'pasteAtCursor' },
  reduceMotion: { kind: flag, key: 'reduceMotion' },
  shortcuts: { kind: flag, place: 'keyboard', key: 'enabled', read: s => s.shortcutsEnabled },
  enhancedAccessibility: { kind: flag, key: 'enhancedAccessibility' },
  inputDevice: { kind: Object.freeze([null, 'trackpad', 'mouse']), key: 'inputDevice' },
  invertZoom: { kind: flag, key: 'invertZoom' },
  theme: { kind: Object.freeze(['light', 'dark', 'system']), place: 'theme', key: 'preference', read: s => s.themePreference },
  language: { kind: Object.freeze(['zh-cn', 'en']), key: 'language' },
})
export const preferenceNames = Object.freeze(Object.keys(table))
const placeOf = name => table[name].place ?? 'state'
const readOf = name => table[name].read ?? (s => s[table[name].key])

function checked(name, value) {
  const kind = table[name]?.kind
  if (!kind) throw editFault(`There is no preference "${name}".`, 'interaction')
  const fits = Array.isArray(kind) ? kind.includes(value) : typeof value === kind
  const needs = Array.isArray(kind) ? `one of ${kind.map(String).join(', ')}` : 'true or false'
  if (!fits) throw editFault(`The preference "${name}" must be ${needs}.`, 'interaction')
  return value
}

// `keep` changes each place but the state by a patch under the names above: { snapping, creation,
// theme, keyboard, edge }. The camera reads the input device, 反转缩放 and 减少动画 from the state.
export function createPreferences({ read, change, keep }, { inputDevice = null, invertZoom = false, reduceMotion = false } = {}) {
  change({
    inputDevice: checked('inputDevice', inputDevice), invertZoom: checked('invertZoom', invertZoom), reduceMotion: checked('reduceMotion', reduceMotion),
    focusMode: false, enhancedAccessibility: false, language: 'zh-cn',
  })
  // The same object while none of them changes, so that what shows or keeps them can tell at a glance.
  let last = null
  function get() {
    const s = read()
    const now = Object.freeze(Object.fromEntries(preferenceNames.map(name => [name, readOf(name)(s)])))
    if (!last || preferenceNames.some(name => now[name] !== last[name])) last = now
    return last
  }
  // Every value is checked before any is changed, so a patch with a wrong one changes nothing.
  function set(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw editFault('Preferences come as a set of name: value.', 'interaction')
    const patches = {}
    for (const [name, value] of Object.entries(patch)) {
      checked(name, value)
      const place = placeOf(name)
      patches[place] = { ...patches[place], [table[name].key]: value }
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
