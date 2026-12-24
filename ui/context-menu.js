import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { canvasShortcutFor } from '../engine/index.js'
import { ContextMenu, MenuGroup } from './kit/index.js'
import { arrangeGroups, contextMenuState, reorderRows } from './context-menu-state.js'
import { useMenuRows } from './menu-rows.js'
import { useAfterContextMenu } from './after-close.js'
import { useUiText } from './language.js'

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
  const afterClose = useAfterContextMenu(interaction, onError)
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
    onOpenChange: afterClose.onOpenChange, onCloseAutoFocus: afterClose.onCloseAutoFocus,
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
