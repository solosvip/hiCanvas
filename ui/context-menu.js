import { createElement as h, useRef } from 'react'
import { useValue } from '@tldraw/state-react'
import { canvasShortcutFor } from '../engine/index.js'
import { ContextMenu, MenuGroup } from './kit/index.js'
import { chosenRowsFor, useMenuRows } from './menu-rows.js'
import { press } from './after-close.js'
import { useUiText } from './language.js'

// 排列's rows in its groups, each by the old menu's test id and the action it runs: lining up,
// spreading, stretching, turning over, then packing and stacking. Then 层级's.
const arrangeGroups = Object.freeze([
  [['align-left', 'align-left'], ['align-center-horizontal', 'align-center-horizontal'], ['align-right', 'align-right'],
    ['align-top', 'align-top'], ['align-center-vertical', 'align-center-vertical'], ['align-bottom', 'align-bottom']],
  [['distribute-horizontal', 'distribute-x'], ['distribute-vertical', 'distribute-y']],
  [['stretch-horizontal', 'stretch-x'], ['stretch-vertical', 'stretch-y']],
  [['flip-horizontal', 'flip-x'], ['flip-vertical', 'flip-y']],
  [['pack', 'pack'], ['stack-horizontal', 'stack-x'], ['stack-vertical', 'stack-y']],
])
const reorderRows = Object.freeze([['bring-to-front', 'reorder-front'], ['bring-forward', 'reorder-forward'], ['send-backward', 'reorder-backward'],
  ['send-to-back', 'reorder-back']])
// The actions whose rows show only while they can run, as the old menu's.
const offered = ['cut', 'copy', 'duplicate', 'delete', 'group', 'toggle-lock',
  ...arrangeGroups.flat().map(([, action]) => action), ...reorderRows.map(([, action]) => action)]

// The right-click menu as it is now (#440), or null while it is shut: where it opens, whether by the
// keys, and by name what it shows: 'chosen' while something is, 'arrange' where it offers 排列
// (the editing layer says), each action that can run, 'ungroup' where ⌘G takes a group apart,
// 'flatten', 'link' while an object's link can be edited, 'bookmark' and 'embed' while the chosen
// one can be turned into that, 'download' while a picture or video with a file of its own is chosen
// (its `files`), and 'content' while the board has anything on it.
export function contextMenuState(interaction) {
  const menu = interaction.getContextMenu()
  if (!menu) return null
  const { hasContent, selectedIds } = interaction.state.get()
  const names = offered.filter(action => interaction.canRunAction(action))
  if (selectedIds.length) names.push('chosen')
  if (menu.arrange) names.push('arrange')
  if (interaction.groupingAction() === 'ungroup') names.push('ungroup')
  if (selectedIds.length && interaction.getFlatten().status === 'ready') names.push('flatten')
  if (interaction.getLinks().target) names.push('link')
  names.push(...chosenRowsFor(interaction))
  if (menu.files.length) names.push('download')
  if (hasContent) names.push('content')
  return { at: menu.point, keys: menu.keys, names, files: menu.files }
}

// The menu the board opens on a right press or ⌘⇧Enter (#440), as the old one on 2026-12-05: 编辑
// (what fits the chosen objects: 组合 or 解组, 扁平化成图片, 编辑链接, 自动大小 for one text of fixed
// width (#549), the frame's two rows, turning an embed into a bookmark or back, 锁定/解锁), 排列 and 层级 while something is chosen; 剪切, 复制,
// 粘贴, 复制副本, 删除; 复制为 and 导出为, then 下载原图 while a picture or video is chosen (each
// one's file saved by the host's `media.download`, #506), and 选中全部 while the board has anything.
// A row shows only where it does something, and a group without rows is left out with its line. A
// row chosen runs once the menu has closed and the focus is back on the board. On what is locked,
// chosen by the right press, only reading it (下载原图 too) and its lock are offered (#482).
export function CanvasContextMenu({ interaction, media, onError }) {
  const all = useUiText()
  const text = all.contextMenu
  const words = all.actions
  const panel = all.quickActions.panel
  const shown = JSON.parse(useValue('context menu', () => JSON.stringify(contextMenuState(interaction)), [interaction]))
  const pending = useRef(null), afterClose = { later: act => { pending.current = act } }
  const { row, action, sub, formats, chosenRows } = useMenuRows({ prefix: 'context-menu', interaction, afterClose, onError })
  const has = new Set(shown?.names), group = (...rows) => (rows = rows.filter(Boolean)).length ? h(MenuGroup, null, ...rows) : null
  const lines = (...groups) => groups.filter(Boolean)
  const edit = () => sub('edit', all.mainMenu.edit, group(
    has.has('group') && (has.has('ungroup')
      ? row('ungroup', words.ungroup, canvasShortcutFor('action-ungroup'), () => interaction.runAction('group'))
      : action('group', true)),
    has.has('flatten') && row('flatten-to-image', words.flatten, canvasShortcutFor('flatten'), () => interaction.flatten({ type: 'start' })),
    has.has('link') && row('edit-link', words.link, null, () => interaction.link({ type: 'open' })),
    ...['auto-size', 'fit-frame', 'remove-frame', 'bookmark', 'embed'].map(name => has.has(name) && chosenRows[name]()),
    has.has('toggle-lock') && action('toggle-lock', true)))
  // 排列's and 层级's rows, by the 操作 panel's names (#439) and the actions' own.
  const offeredRow = ([id, act]) => has.has(act) && row(id, panel[act] ?? words[act], canvasShortcutFor(`action-${act}`), () => interaction.runAction(act))
  const arrange = () => sub('arrange', text.arrange, ...lines(...arrangeGroups.map(rows => group(...rows.map(offeredRow)))))
  const reorder = () => sub('reorder', text.reorder, group(...reorderRows.map(offeredRow)))
  return h(ContextMenu, {
    at: shown?.at ?? null, keys: Boolean(shown?.keys), className: 'ui-context-menu', 'data-testid': 'context-menu',
    // Shut to run a row, what is locked stays chosen for it and is let go once it has run (#482).
    onOpenChange: open => { if (!open) interaction.closeContextMenu({ running: Boolean(pending.current) }) },
    onCloseAutoFocus: () => {
      const act = pending.current; pending.current = null
      if (!act) return
      try { press(act, onError) } finally { interaction.closeContextMenu() }
    },
  }, ...lines(
    group(has.has('chosen') && edit(), has.has('arrange') && arrange(), has.has('reorder-front') && reorder()),
    group(has.has('cut') && action('cut', true), has.has('copy') && action('copy', true), action('paste', true),
      has.has('duplicate') && action('duplicate', true), has.has('delete') && action('delete', true)),
    has.has('content') && group(formats('copy-as', all.mainMenu.copyAs), formats('export-as', all.mainMenu.exportAs, true),
      has.has('download') && row('download-original', all.imageToolbar.download, null, async () => {
        for (const file of shown.files) await media.download(file)
      })),
    has.has('content') && group(row('select-all', all.mainMenu.selectAll, canvasShortcutFor('selection-all'), () => interaction.select('all'))),
  ))
}
