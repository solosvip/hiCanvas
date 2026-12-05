import { createElement as h, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Menu as MenuIcon } from 'lucide-react'
import { canvasShortcutFor } from '../engine/index.js'
import { IconButton, Menu, MenuCheckItem, MenuGroup, MenuItem, MenuSub } from './kit/index.js'
import { useAfterClose } from './row-button.js'
import { uiText } from './text.js'
import { viewRows } from './view-rows.js'
import { PreferencesMenu } from './preferences-menu.js'

const text = uiText.mainMenu, words = uiText.actions

// What the menu shows and what can be pressed now, by name: the history ('undo', 'redo'), the
// actions on what is chosen, the moves of the view, whether there is anything on the board
// ('content') and anything chosen ('chosen'), and the row the chosen objects get next to
// 扁平化成图片 ('pair:…'): 解组 for one group, as ⌘G would do it, 组合 for more than one object,
// 编辑链接 for one other object. As in the old menu, 粘贴 and the output rows are never greyed
// (the outputs could not tell while the menu holds the keys whether they will run once it
// closes; with nothing to do a row does nothing), 全部解锁 and 选中全部 only on an empty board.
// Read as one string, so that the menu draws again only when one of them changes.
export function mainMenuState(interaction) {
  const names = []
  if (interaction.canUndo()) names.push('undo')
  if (interaction.canRedo()) names.push('redo')
  for (const action of ['cut', 'copy', 'duplicate', 'delete', 'toggle-lock', 'group']) if (interaction.canRunAction(action)) names.push(action)
  for (const [action] of viewRows) if (interaction.canNavigate(action)) names.push(action)
  const { hasContent, selectedIds } = interaction.state.get()
  if (hasContent) names.push('content')
  if (!selectedIds.length) return names
  names.push('chosen')
  if (interaction.getFlatten().status === 'ready') names.push('flatten')
  const pair = interaction.groupingAction() === 'ungroup' ? 'ungroup' : selectedIds.length > 1 ? 'group' : interaction.getLinks().target ? 'edit-link' : null
  if (pair) names.push(`pair:${pair}`)
  return names
}

// The main menu at the start of the row at the top left (#457), as the old one on 2026-12-05: 编辑
// (history, clipboard, 复制为 and 导出为, what fits the chosen objects, locks, 选中全部), 视图 (the
// moves of the view), 全部导出为, 创建嵌入 and 上传媒体文件, each row with its keys, greyed where it
// would do nothing; then 偏好 (preferences-menu.js) and 键盘快捷方式. Its button says its name as its title. A row
// chosen runs once the menu has closed (useAfterClose); 透明 and the preferences leave it open.
// `navigate` moves the view.
export function MainMenu({ interaction, navigate, onError }) {
  const [open, setOpen] = useState(false)
  const opener = useRef(null), afterClose = useAfterClose(opener, onError)
  const state = new Set(useValue('main menu', () => (open ? mainMenuState(interaction) : []).join(' '), [interaction, open]).split(' '))
  // On or off, or null with no output to switch.
  const background = useValue('main menu background', () => interaction.getOutputBackground(), [interaction])
  // A row by the old app's test id; greyed while `lit` is false.
  const row = (id, label, shortcut, act, lit = true) => h(MenuItem, {
    key: id, testId: `main-menu.${id}`, label, shortcut, disabled: !lit, onSelect: () => afterClose.later(act),
  })
  // An action's row, greyed while the editing layer says it cannot run, or as `lit` says.
  const action = (id, lit = state.has(id)) => row(id, words[id], canvasShortcutFor(`action-${id}`), () => interaction.runAction(id), lit)
  // An output menu: SVG, PNG, then 透明, which stays as chosen for all three and leaves the menu open;
  // the two that download are wide, as the old ones.
  const formats = (name, label) => h(MenuSub, { key: name, label, testId: `main-menu-sub.${name}-button` },
    h(MenuGroup, { wide: name !== 'copy-as' }, ['svg', 'png'].map(format => row(`${name}-${format}`, format.toUpperCase(),
      canvasShortcutFor(`action-${name}-${format}`), () => interaction.runAction(`${name}-${format}`)))),
    h(MenuGroup, { wide: name !== 'copy-as' }, h(MenuCheckItem, {
      label: text.transparent, checked: background === false, disabled: background == null, onSelect: event => event.preventDefault(),
      onCheckedChange: on => { try { interaction.setOutputBackground(!on) } catch (error) { onError(error) } },
    })))
  const chosen = state.has('chosen'), content = state.has('content')
  const pair = [...state].find(name => name.startsWith('pair:'))?.slice('pair:'.length)
  const pairRows = {
    'edit-link': () => row('edit-link', words.link, null, () => interaction.link({ type: 'open' })),
    group: () => action('group'),
    // ⌘G takes a single group apart, under ⌘⇧G's keys as the old one shows it.
    ungroup: () => row('ungroup', words.ungroup, canvasShortcutFor('action-ungroup'), () => interaction.runAction('group'), state.has('group')),
  }
  const edit = h(MenuSub, { key: 'edit', label: text.edit, testId: 'main-menu-sub.edit-button' },
    h(MenuGroup, null,
      row('undo', words.undo, canvasShortcutFor({ history: 'undo' }), () => interaction.undo(), state.has('undo')),
      row('redo', words.redo, canvasShortcutFor({ history: 'redo' }), () => interaction.redo(), state.has('redo'))),
    h(MenuGroup, null, action('cut'), action('copy'), action('paste', true), chosen && action('duplicate'), action('delete')),
    // An empty board has nothing to copy or export as a picture; 全部导出为 stays, as the old one's.
    content && h(MenuGroup, null, formats('copy-as', text.copyAs), formats('export-as', text.exportAs)),
    // What fits the chosen objects; nothing chosen, the group is left out, its line with it.
    chosen && h(MenuGroup, null, pair && pairRows[pair](),
      row('flatten-to-image', words.flatten, canvasShortcutFor('flatten'), () => interaction.flatten({ type: 'start' }), state.has('flatten'))),
    h(MenuGroup, null, chosen && action('toggle-lock'), action('unlock-all', content)),
    h(MenuGroup, null, row('select-all', text.selectAll, canvasShortcutFor('selection-all'), () => interaction.select('all'), content)))
  const view = h(MenuSub, { key: 'view', label: text.view, testId: 'main-menu-sub.view-button' },
    h(MenuGroup, null, viewRows.map(([name, id]) => row(id, uiText.navigation.actions[name], canvasShortcutFor({ navigate: name }), () => navigate(name),
      state.has(name)))))
  const trigger = h(IconButton, { icon: MenuIcon, label: text.name, tooltip: false, ref: opener, 'data-testid': 'main-menu.button' })
  return h(Menu, { trigger, open, onOpenChange: setOpen, className: 'ui-main-menu', onCloseAutoFocus: afterClose.onCloseAutoFocus },
    h(MenuGroup, null, edit, view, formats('export-all-as', text.exportAll),
      row('insert-embed', text.embed, canvasShortcutFor('embed-open'), () => interaction.embed({ type: 'open' })),
      row('insert-media', text.media, canvasShortcutFor({ media: true }), () => interaction.pressToolbarButton({ media: true }))),
    // 偏好, then the row that opens 键盘快捷方式 (#459), which shows no keys, as the old one's.
    h(MenuGroup, null, h(PreferencesMenu, { interaction, onError }),
      row('keyboard-shortcuts-button', uiText.shortcuts.name, null, () => interaction.setDialog('shortcuts'))))
}
