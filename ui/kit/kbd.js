import { createElement as h } from 'react'

// A shortcut as the editing layer describes it ({ keys, mod, ctrl, alt, shift }), written the
// way the old interface wrote it: modifiers first, each key its own mark (⌘ ⇧ H).
const names = Object.freeze({
  delete: '⌫', backspace: '⌫', enter: 'Enter', escape: 'Esc', ' ': 'Space', space: 'Space', tab: 'Tab',
  arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
})
export function shortcutKeys(shortcut) {
  if (!shortcut) return []
  const marks = []
  if (shortcut.mod) marks.push('⌘')
  if (shortcut.ctrl) marks.push('⌃')
  if (shortcut.alt) marks.push('⌥')
  if (shortcut.shift) marks.push('⇧')
  for (const key of shortcut.keys ?? []) marks.push(names[String(key).toLowerCase()] ?? (key.length === 1 ? key.toUpperCase() : key))
  return marks
}
// In a name the marks stand a thin space apart, as in the old interface's (媒体 — ⌘ U).
export const formatShortcut = shortcut => shortcutKeys(shortcut).join('\u2009')

export function Kbd({ shortcut }) {
  const marks = shortcutKeys(shortcut)
  return marks.length ? h('kbd', { className: 'ui-kbd' }, marks.map((mark, i) => h('span', { key: i }, mark))) : null
}
