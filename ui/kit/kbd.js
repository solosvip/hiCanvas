import { createElement as h } from 'react'

// A shortcut as the editing layer describes it ({ keys, mod, ctrl, alt, shift }), written the
// way the old interface wrote it: modifiers first, each key its own mark (⌘ ⇧ H), but the arrows
// together as one, going round (↑→↓←), and > and < in their small forms (﹥ ﹤), as its 键盘快捷方式
// wrote them on 2026-12-05 (#459).
const names = Object.freeze({
  delete: '⌫', backspace: '⌫', enter: 'Enter', escape: 'Esc', ' ': 'Space', space: 'Space', tab: 'Tab', '>': '﹥', '<': '﹤',
})
const arrows = Object.freeze({ arrowup: '↑', arrowright: '→', arrowdown: '↓', arrowleft: '←' }), round = Object.keys(arrows)
export function shortcutKeys(shortcut) {
  if (!shortcut) return []
  const marks = []
  if (shortcut.mod) marks.push('⌘')
  if (shortcut.ctrl) marks.push('⌃')
  if (shortcut.alt) marks.push('⌥')
  if (shortcut.shift) marks.push('⇧')
  const keys = (shortcut.keys ?? []).map(key => String(key).length === 1 ? String(key) : String(key).toLowerCase())
  const turns = keys.filter(key => arrows[key]).sort((a, b) => round.indexOf(a) - round.indexOf(b))
  for (const key of keys) {
    if (!arrows[key]) marks.push(names[key.toLowerCase()] ?? (key.length === 1 ? key.toUpperCase() : key))
    else if (key === keys.find(other => arrows[other])) marks.push(turns.map(turn => arrows[turn]).join(''))
  }
  return marks
}
// In a name the marks stand a thin space apart, as in the old interface's (媒体 — ⌘ U).
export const formatShortcut = shortcut => shortcutKeys(shortcut).join('\u2009')

export function Kbd({ shortcut }) {
  const marks = shortcutKeys(shortcut)
  return marks.length ? h('kbd', { className: 'ui-kbd' }, marks.map((mark, i) => h('span', { key: i }, mark))) : null
}
