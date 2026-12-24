import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { Dialog, Kbd, shortcutsBreakpoint } from './kit/index.js'
import { useUiText } from './language.js'
import { shortcutGroups } from './shortcut-groups.js'

// 键盘快捷方式 (#459), as the old one on 2026-12-05: a dialog with seven groups in three columns that
// scroll, two in a window narrower than the breakpoint (`width`, the interface's). It opens by ⌘⌥/
// or the main menu's row; the editing layer keeps whether it is open.
export function ShortcutsDialog({ interaction, width }) {
  const table = useUiText()
  const text = table.shortcuts
  const open = useValue('shortcuts dialog', () => interaction.getDialog() === 'shortcuts', [interaction])
  if (!open) return null
  return h(Dialog, {
    open, onOpenChange: next => { if (!next) interaction.setDialog(null) }, title: text.name, closeLabel: text.close,
    className: 'ui-shortcuts', scrolls: true, bodyClassName: width < shortcutsBreakpoint ? 'ui-shortcuts-body ui-shortcuts-narrow' : 'ui-shortcuts-body',
  }, shortcutGroups(interaction.tools, table).map(([id, rows]) => h('section', { key: id, className: 'ui-shortcuts-group' },
    h('h2', { className: 'ui-shortcuts-heading' }, text.groups[id]),
    rows.map(([words, shortcut]) => h('div', { key: words, className: 'ui-shortcuts-row' },
      h('span', { className: 'ui-shortcuts-words' }, words), h(Kbd, { shortcut }))))))
}
