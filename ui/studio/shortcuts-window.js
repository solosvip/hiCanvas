import { createElement as h } from 'react'
import { shortcutKeys } from '../kit/index.js'
import { useUiText } from '../language.js'
import { shortcutGroups } from '../shortcut-groups.js'
import { useStudioText } from './language.js'
import { Window } from './window.js'

// Every key there is, in groups (#947): the default dialog's rows, under what the studio calls them, and the key of the
// settings, which is the studio's own (windows.js).
export function Shortcuts({ interaction, onClose }) {
  const table = useUiText(), studio = useStudioText()
  const named = {
    ...table, tools: { ...table.tools, ...studio.tools }, navigation: { ...table.navigation, actions: studio.zoomRows },
    actions: { ...table.actions, duplicate: studio.menu.duplicate },
    mainMenu: { ...table.mainMenu, media: studio.tools.asset, selectAll: studio.menu.all },
  }
  const groups = shortcutGroups(interaction.tools, named).map(([id, rows]) =>
    [id, id === 'preferences' ? [...rows, [studio.menu.settings, { mod: true, keys: [','] }]] : rows])
  return h(Window, { title: studio.menu.shortcuts, className: 'st-shortcuts', onClose },
    h('div', { className: 'st-shortcut-groups' }, groups.map(([id, rows]) => h('section', { key: id },
      h('h3', null, table.shortcuts.groups[id]),
      rows.map(([name, shortcut]) => h('div', { key: name }, name,
        h('span', { className: 'st-cap' }, shortcutKeys(shortcut).map(key => h('kbd', { key }, key)))))))))
}
