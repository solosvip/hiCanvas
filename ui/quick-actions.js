import { createElement as h } from 'react'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import { Copy, Redo2, Trash2, Undo2 } from 'lucide-react'
import { canvasShortcutFor } from '../engine/index.js'
import { ActionsMenu } from './actions-menu.js'
import { press } from './after-close.js'
import { rowButton } from './row-button.js'
import { useUiText } from './language.js'

// The quick buttons in the row at the top left (#439), as the old ones: undo, redo, delete and
// duplicate, greyed when there is nothing for them, their names with their keys, then the 操作
// button and its panel, which `opens` below it, or above it in the tab over the toolbar (#451). One
// stop for the Tab key, the arrows moving along it.
export function QuickActions({ interaction, opens = 'below', onError }) {
  const text = useUiText().quickActions
  const [undo, redo, remove, duplicate] = useValue('quick actions', () => [
    interaction.canUndo(), interaction.canRedo(), interaction.canRunAction('delete'), interaction.canRunAction('duplicate'),
  ].map(Number).join(''), [interaction])
  const attempt = act => press(act, onError)
  const button = (id, props) => rowButton(`quick-actions.${id}`, props)
  return h(T.Root, { className: 'ui-quick-actions', 'aria-label': text.name },
    button('undo', { icon: Undo2, label: text.undo, shortcut: canvasShortcutFor({ history: 'undo' }), disabled: undo !== '1',
      onClick: () => attempt(() => interaction.undo()) }),
    button('redo', { icon: Redo2, label: text.redo, shortcut: canvasShortcutFor({ history: 'redo' }), disabled: redo !== '1',
      onClick: () => attempt(() => interaction.redo()) }),
    button('delete', { icon: Trash2, label: text.delete, shortcut: canvasShortcutFor('action-delete'), disabled: remove !== '1',
      onClick: () => attempt(() => interaction.runAction('delete')) }),
    button('duplicate', { icon: Copy, label: text.duplicate, shortcut: canvasShortcutFor('action-duplicate'), disabled: duplicate !== '1',
      onClick: () => attempt(() => interaction.runAction('duplicate')) }),
    h(ActionsMenu, { interaction, opens, onError }))
}
