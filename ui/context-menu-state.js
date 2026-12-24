import { chosenRowsFor } from './chosen-rows.js'

// 排列's rows in its groups, each by the old menu's test id and the action it runs: lining up,
// spreading, stretching, turning over, then packing and stacking. Then 层级's.
export const arrangeGroups = Object.freeze([
  [['align-left', 'align-left'], ['align-center-horizontal', 'align-center-horizontal'], ['align-right', 'align-right'],
    ['align-top', 'align-top'], ['align-center-vertical', 'align-center-vertical'], ['align-bottom', 'align-bottom']],
  [['distribute-horizontal', 'distribute-x'], ['distribute-vertical', 'distribute-y']],
  [['stretch-horizontal', 'stretch-x'], ['stretch-vertical', 'stretch-y']],
  [['flip-horizontal', 'flip-x'], ['flip-vertical', 'flip-y']],
  [['pack', 'pack'], ['stack-horizontal', 'stack-x'], ['stack-vertical', 'stack-y']],
])
export const reorderRows = Object.freeze([['bring-to-front', 'reorder-front'], ['bring-forward', 'reorder-forward'], ['send-backward', 'reorder-backward'],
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
