import { createElement as h, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Menu as MenuIcon } from 'lucide-react'
import { canvasShortcutFor } from '../engine/index.js'
import { IconButton, Menu, MenuCheckItem, MenuGroup, MenuItem, MenuSub } from './kit/index.js'
import { press } from './row-button.js'
import { uiText } from './text.js'

const text = uiText.mainMenu
const views = Object.freeze(['zoom-in', 'zoom-out', 'reset-zoom', 'fit-all', 'fit-selection'])
// The old app's test ids for the view's rows, which the new one keeps (the navigation's too).
const viewIds = Object.freeze({
  'zoom-in': 'zoom-in', 'zoom-out': 'zoom-out', 'reset-zoom': 'zoom-to-100', 'fit-all': 'zoom-to-fit', 'fit-selection': 'zoom-to-selection',
})

// What the menu shows and what can be pressed now, by name: the history, the actions on what is
// chosen, the moves of the view, whether objects are chosen ('chosen', for the rows that only they
// get) and which of 编辑链接, 组合 and 解组 they get: one group chosen is taken apart, more than one
// object grouped, one other object's link edited. As in the old menu, 粘贴, 全部解锁, 全选 and the
// output rows are never greyed (the outputs could not tell while the menu holds the keys whether
// they will run once it closes; with nothing to do a row does nothing). Read as one string, so
// that the menu draws again only when one of them changes.
export function mainMenuState(interaction) {
  const names = []
  if (interaction.canUndo()) names.push('undo')
  if (interaction.canRedo()) names.push('redo')
  for (const action of ['cut', 'copy', 'duplicate', 'delete', 'toggle-lock', 'group']) if (interaction.canRunAction(action)) names.push(action)
  for (const action of views) if (interaction.canNavigate(action)) names.push(action)
  const chosen = interaction.state.get().selectedIds.length
  if (!chosen) return names
  names.push('chosen')
  if (interaction.getFlatten().status === 'ready') names.push('flatten')
  if (interaction.groupingAction() === 'ungroup') names.push('ungroup-row')
  else if (chosen > 1) names.push('group-row')
  else if (interaction.getLinks().target) names.push('link-row')
  return names
}

// The main menu at the start of the row at the top left (#457), as the old one on 2026-12-05: 编辑
// (history, clipboard, 复制为 and 导出为, what fits the chosen objects, locks, 全选), 视图 (the moves of
// the view), 全部导出为, 插入嵌入 and 插入媒体, each row with its keys, greyed where it would do
// nothing. Its button says its name as its title. A row chosen closes the menu first, and runs
// once the focus is back on its button: the editing layer takes no action while a menu holds the
// focus. 透明 leaves the menu open. `output` is the editing layer's canvas output, whose 透明 switch
// the three output menus share; `navigate` moves the view.
export function MainMenu({ interaction, navigate, output, onError }) {
  const [open, setOpen] = useState(false)
  const opener = useRef(null), pending = useRef(null)
  const can = new Set(useValue('main menu', () => (open ? mainMenuState(interaction) : []).join(' '), [interaction, open]).split(' '))
  const transparent = useValue('main menu background', () => output ? !output.state.get().background : false, [output])
  const later = act => () => { pending.current = act }
  // A row greyed when `lit` is false, else left as the old menu leaves it.
  const row = (id, label, shortcut, act, lit = true) => h(MenuItem, {
    key: id, testId: `main-menu.${id}`, label, shortcut, disabled: !lit, onSelect: later(act),
  })
  const runRow = (id, label = text[id], lit = true) => row(id, label, canvasShortcutFor(`action-${id}`), () => interaction.runAction(id), lit)
  const checked = id => runRow(id, text[id], can.has(id))
  // An output menu: SVG, PNG, then 透明, which stays as chosen for all three.
  const formats = (name, label) => h(MenuSub, { key: name, label, testId: `main-menu-sub.${name}-button` },
    h(MenuGroup, null, ['svg', 'png'].map(format => runRow(`${name}-${format}`, format.toUpperCase()))),
    h(MenuGroup, null, h(MenuCheckItem, {
      label: text.transparent, checked: transparent, disabled: !output, onSelect: event => event.preventDefault(),
      onCheckedChange: value => { try { output.setBackground(!value) } catch (error) { onError(error) } },
    })))
  const chosen = can.has('chosen')
  const pair = can.has('link-row') ? row('edit-link', text.link, null, () => interaction.link({ type: 'open' }))
    : can.has('group-row') ? checked('group')
      : can.has('ungroup-row') ? row('ungroup', text.ungroup, canvasShortcutFor('action-ungroup'), () => interaction.runAction('group'), can.has('group'))
        : null
  const edit = h(MenuSub, { key: 'edit', label: text.edit, testId: 'main-menu-sub.edit-button' },
    h(MenuGroup, null,
      row('undo', text.undo, canvasShortcutFor({ history: 'undo' }), () => interaction.undo(), can.has('undo')),
      row('redo', text.redo, canvasShortcutFor({ history: 'redo' }), () => interaction.redo(), can.has('redo'))),
    h(MenuGroup, null, checked('cut'), checked('copy'), runRow('paste'), chosen && checked('duplicate'), checked('delete')),
    h(MenuGroup, null, formats('copy-as', text.copyAs), formats('export-as', text.exportAs)),
    // What fits the chosen objects; nothing chosen, the group is left out, its line with it.
    chosen && h(MenuGroup, null, pair,
      row('flatten-to-image', text.flatten, canvasShortcutFor('flatten'), () => interaction.flatten({ type: 'start' }), can.has('flatten'))),
    h(MenuGroup, null, chosen && checked('toggle-lock'), runRow('unlock-all')),
    h(MenuGroup, null, row('select-all', text.selectAll, canvasShortcutFor('selection-all'), () => interaction.select('all'))))
  const view = h(MenuSub, { key: 'view', label: text.view, testId: 'main-menu-sub.view-button' },
    h(MenuGroup, null, views.map(name => row(viewIds[name], uiText.navigation.actions[name], canvasShortcutFor({ navigate: name }), () => navigate(name),
      can.has(name)))))
  const trigger = h(IconButton, { icon: MenuIcon, label: text.name, tooltip: false, ref: opener, 'data-testid': 'main-menu.button' })
  return h(Menu, {
    trigger, open, onOpenChange: setOpen, className: 'ui-main-menu',
    onCloseAutoFocus: event => {
      const act = pending.current
      if (!act) return
      pending.current = null
      event.preventDefault()
      opener.current?.focus()
      press(act, onError)
    },
  },
  h(MenuGroup, null, edit, view, formats('export-all-as', text.exportAll),
    row('insert-embed', text.embed, canvasShortcutFor('embed-open'), () => interaction.embed({ type: 'open' })),
    row('insert-media', text.media, canvasShortcutFor({ media: true }), () => interaction.pressToolbarButton({ media: true }))))
}
