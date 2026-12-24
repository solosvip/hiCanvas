import { createElement as h, useRef, useState } from 'react'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter,
  AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, AlignVerticalSpaceAround,
  ArrowDown, ArrowUp, BringToFront, EllipsisVertical, Group, Link, RotateCcw, RotateCw, SendToBack, StretchHorizontal,
  StretchVertical, Ungroup,
} from 'lucide-react'
import { canvasShortcutFor } from '../engine/index.js'
import { Popover, menuOffset } from './kit/index.js'
import { press, useAfterClose } from './after-close.js'
import { rowButton } from './row-button.js'
import { useUiText } from './language.js'

// The panel's buttons in the old one's order, four to a row, each by the old app's test id (which
// the new one keeps, so that the same steps find the same parts), the action it runs and its icon
// (the ones the old interface showed).
const buttons = Object.freeze([
  ['align-left', 'align-left', AlignStartVertical], ['align-center-horizontal', 'align-center-horizontal', AlignCenterVertical],
  ['align-right', 'align-right', AlignEndVertical], ['stretch-horizontal', 'stretch-x', StretchHorizontal],
  ['align-top', 'align-top', AlignStartHorizontal], ['align-center-vertical', 'align-center-vertical', AlignCenterHorizontal],
  ['align-bottom', 'align-bottom', AlignEndHorizontal], ['stretch-vertical', 'stretch-y', StretchVertical],
  ['distribute-horizontal', 'distribute-x', AlignHorizontalDistributeCenter], ['distribute-vertical', 'distribute-y', AlignVerticalDistributeCenter],
  ['stack-horizontal', 'stack-x', AlignHorizontalSpaceAround], ['stack-vertical', 'stack-y', AlignVerticalSpaceAround],
  ['send-to-back', 'reorder-back', SendToBack], ['send-backward', 'reorder-backward', ArrowDown],
  ['bring-forward', 'reorder-forward', ArrowUp], ['bring-to-front', 'reorder-front', BringToFront],
  ['rotate-ccw', 'rotate-counterclockwise', RotateCcw], ['rotate-cw', 'rotate-clockwise', RotateCw],
])

// The panel's buttons that can be pressed now, by name: each action's, 'link' while an object's
// link can be edited, and 'group' while ⌘G would group what is chosen or take a group apart.
export function actionsAvailable(interaction) {
  const names = buttons.map(([, action]) => action).filter(action => interaction.canRunAction(action))
  if (interaction.getLinks().target) names.push('link')
  if (interaction.canRunAction('group')) names.push('group')
  return names
}

// The 操作 button at the end of the row and its panel below it (#439), or above it (`opens`, #451),
// as the old one: what does
// not fit the selection greyed, the keyboard's arrows moving along the buttons (round from end to
// start) and Home and End to either end, a choice leaving the panel open on it. 编辑链接 closes
// the panel first: the link is edited from where the focus goes back to (the editing layer will
// not open it from inside an open panel).
// With nothing in it to press, the panel takes the focus itself as it opens, as the old one does
// (#451), rather than its row of greyed buttons.
const nothingToPress = panel => !panel.querySelector('button:not(:disabled)')
const focusPanelItself = event => {
  const panel = event.target
  if (!nothingToPress(panel)) return
  event.preventDefault()
  panel.focus()
}
// Tab from such a panel closes it and goes on from its button, as in the old one (#764), rather
// than stopping on the greyed row: the button takes the focus, the browser's own Tab moves on from
// there, and the panel closes as the focus leaves it.
export const tabFromEmptyPanel = opener => event => {
  if (event.key !== 'Tab' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
  if (nothingToPress(event.currentTarget)) opener.current?.focus()
}

export function ActionsMenu({ interaction, opens = 'below', onError }) {
  const text = useUiText().quickActions
  const [open, setOpen] = useState(false)
  const opener = useRef(null), afterClose = useAfterClose(opener, onError)
  // Read as one string, so that the panel draws again only when one of them changes.
  const available = new Set(useValue('actions panel', () => actionsAvailable(interaction).join(' '), [interaction]).split(' '))
  // The last button shows what ⌘G would do: group, or take a single group apart.
  const grouping = useValue('actions grouping', () => interaction.groupingAction(), [interaction])
  const run = action => press(() => interaction.runAction(action), onError)
  const button = (id, props) => rowButton(`actions-menu.${id}`, props)
  const trigger = button('button', { icon: EllipsisVertical, label: text.actions, ref: opener, 'data-opens': opens })
  return h(Popover, {
    trigger, open, onOpenChange: setOpen, side: opens === 'below' ? 'bottom' : 'top', sideOffset: menuOffset, className: 'ui-actions-panel',
    'data-testid': 'actions-menu.content', onCloseAutoFocus: afterClose.onCloseAutoFocus, onOpenAutoFocus: focusPanelItself,
    onKeyDown: tabFromEmptyPanel(opener),
  }, h(T.Root, { className: 'ui-actions-grid', 'aria-label': text.actions, loop: true },
    buttons.map(([id, action, icon]) => button(id, {
      icon, label: text.panel[action], shortcut: canvasShortcutFor(`action-${action}`), disabled: !available.has(action), onClick: () => run(action),
    })),
    button('edit-link', {
      icon: Link, label: text.panel.link, disabled: !available.has('link'),
      onClick: () => { afterClose.later(() => interaction.link({ type: 'open' })); setOpen(false) },
    }),
    button(grouping, {
      icon: grouping === 'ungroup' ? Ungroup : Group, label: text.panel[grouping], shortcut: canvasShortcutFor(`action-${grouping}`),
      disabled: !available.has('group'), onClick: () => run('group'),
    })))
}
