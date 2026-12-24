import { chosenRowsFor } from './chosen-rows.js'
import { viewRows } from './view-rows.js'

// What the menu shows and what can be pressed now, by name: the history ('undo', 'redo'), the
// actions on what is chosen, the moves of the view, whether there is anything on the board
// ('content') and anything chosen ('chosen'), the rows that fit only some chosen objects (chosen-rows.js,
// chosenRowsFor), and the row the chosen objects get next to 扁平化成图片 ('pair:…'): 解组
// for one group, as ⌘G would do it, 组合 for more than one object, 编辑链接 for one other object. As in the old menu, 粘贴 and the output rows are never greyed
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
  names.push('chosen', ...chosenRowsFor(interaction))
  if (interaction.getFlatten().status === 'ready') names.push('flatten')
  const pair = interaction.groupingAction() === 'ungroup' ? 'ungroup' : selectedIds.length > 1 ? 'group' : interaction.getLinks().target ? 'edit-link' : null
  if (pair) names.push(`pair:${pair}`)
  return names
}
