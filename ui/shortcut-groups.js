import { canvasShortcutFor } from '../engine/index.js'
import { allowedItems, toolbarItems } from './toolbar-items.js'

// What a row writes, read from the editing layer's tables (canvasShortcutFor): `all` every key
// that does it, `join` the keys of several written as one, under the first one's modifiers.
const key = target => canvasShortcutFor(target)
const all = target => canvasShortcutFor(target, { every: true })
const join = (...parts) => parts.every(Boolean) ? { ...parts[0], keys: parts.flatMap(part => part.keys) } : null
const nudge = join(...['up', 'right', 'down', 'left'].map(direction => key(`action-nudge-${direction}`)))
// Of a turn's keys, the one typed with Shift (> rather than .), as written on the key.
const typed = shortcut => shortcut && { ...shortcut, keys: [shortcut.keys.at(-1)] }

// The groups and their rows, as the old dialog's on 2026-12-05 (#459), each row by its words and
// its keys. 工具 has the product's own tools with a key, in the toolbar's order. A row whose keys
// the editing layer does not have is left out, so the dialog never tells of a key that does
// nothing: the old one's 快速缩放 (not in the old app either, H10). `tools` are the editor's
// (`interaction.tools`), `table` the interface's words in its language (language.js).
export function shortcutGroups(tools, table) {
  const text = table.shortcuts
  const toolRows = allowedItems(toolbarItems, tools).filter(item => !item.separator && !item.button.media)
    .map(item => [table.tools[item.id], key(item.button)])
  return [
    ['tools', [[table.toolbar.lock, key('creation-lock')], [table.mainMenu.media, key({ media: true })], ...toolRows,
      [text.pointerDown, key('comma')]]],
    ['preferences', [[text.darkMode, key('theme-toggle')], [table.preferences.leaveFocus, key('focus-toggle')], [text.grid, key('grid-toggle')]]],
    ['edit', [
      [table.actions.undo, key({ history: 'undo' })], [table.actions.redo, key({ history: 'redo' })],
      ...['cut', 'copy', 'paste'].map(id => [table.actions[id], key(`action-${id}`)]), [table.mainMenu.selectAll, key('selection-all')],
      [table.actions.delete, key('action-delete')], [table.actions.duplicate, key('action-duplicate')],
    ]],
    ['view', [[text.zoomTool, key('zoom-hold')],
      ...Object.entries(table.navigation.actions).map(([action, words]) => [words, key({ navigate: action })])]],
    ['transform', [
      ...['front', 'forward', 'backward', 'back'].map(order => [table.quickActions.panel[`reorder-${order}`], key(`action-reorder-${order}`)]),
      [table.actions.group, key('action-group')], [table.actions.ungroup, key('action-ungroup')],
      [table.actions['flip-x'], key('action-flip-x')], [table.actions['flip-y'], key('action-flip-y')],
      ...['top', 'center-vertical', 'bottom', 'left', 'center-horizontal', 'right']
        .map(side => [table.quickActions.panel[`align-${side}`], key(`action-align-${side}`)]),
    ]],
    ['text', Object.entries(text.formats).map(([format, words]) => [words, key({ text: format })])],
    ['accessibility', [
      [text.selectNext, key('selection-cycle')], [text.selectToward, all('selection-neighbor')],
      [text.enterLeave, join(key('selection-parent'), key('selection-child'))], [text.pan, join(key('space'), all('pan-direction'))],
      [text.stylePanel, key('style-panel')], [text.contextMenu, key('context-menu')],
      [text.nudge, nudge], [text.nudgeFar, nudge && { ...nudge, shift: true }],
      ...['clockwise', 'clockwise-fine', 'counterclockwise', 'counterclockwise-fine'].map(turn => [text.rotate[turn], typed(all(`action-rotate-${turn}`))]),
      [text.enlarge, key('action-enlarge')], [text.shrink, key('action-shrink')], [text.repeat, key('announce-repeat')], [text.name, key('shortcuts-dialog')],
    ]],
  ].map(([id, rows]) => [id, rows.filter(([, shortcut]) => shortcut)])
}
