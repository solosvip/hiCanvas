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
import { IconButton, Popover, menuOffset } from './kit/index.js'
import { uiText } from './text.js'

const text = uiText.quickActions
// The panel's buttons in the old one's order, four to a row, each by the old app's test id (which
// the new one keeps, so that the same steps find the same parts), the action it runs and its icon
// (the ones the old interface shows, src/editor/interface-icons.js).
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

// What can be done now, as one string, so that the panel draws again only when some of it changes:
// each action's 1 or 0 in the panel's order, then whether the object's link can be edited, whether
// the last button can be pressed and whether it groups (g) or, a group alone chosen, ungroups (u).
export function actionsAvailable(interaction) {
  const flags = buttons.map(([, action]) => interaction.canRunAction(action) ? 1 : 0).join('')
  const ungroups = interaction.state.get().selectedIds.length === 1 && interaction.canRunAction('ungroup')
  const grouping = ungroups || interaction.canRunAction('group')
  return `${flags}${interaction.getLinks().target ? 1 : 0}${grouping ? 1 : 0}${ungroups ? 'u' : 'g'}`
}

// The 操作 button at the end of the row and its panel below it (#439), as the old one: what does
// not fit the selection greyed, the keyboard's arrows moving along the buttons (round from end to
// start) and Home and End to either end, a choice leaving the panel open on it. 编辑链接 closes
// the panel first: the link is edited from where the focus goes back to (the editing layer will
// not open it from inside an open panel).
export function ActionsMenu({ interaction, onError }) {
  const [open, setOpen] = useState(false)
  const linking = useRef(false), opener = useRef(null)
  const available = useValue('actions panel', () => actionsAvailable(interaction), [interaction])
  const run = action => {
    try { Promise.resolve(interaction.runAction(action)).catch(onError) } catch (error) { onError(error) }
  }
  const button = (id, props) => h(T.Button, { asChild: true, key: id }, h(IconButton, { ...props, 'data-testid': `actions-menu.${id}` }))
  const ungroups = available.at(-1) === 'u'
  const group = ungroups ? ['ungroup', 'ungroup', Ungroup] : ['group', 'group', Group]
  const trigger = button('button', { icon: EllipsisVertical, label: text.actions, ref: opener, 'data-opens': 'below' })
  return h(Popover, {
    trigger, open, onOpenChange: setOpen, side: 'bottom', sideOffset: menuOffset, className: 'ui-actions-panel', 'data-testid': 'actions-menu.content',
    onCloseAutoFocus: event => {
      if (!linking.current) return
      linking.current = false
      event.preventDefault()
      opener.current?.focus()
      try { interaction.link({ type: 'open' }) } catch (error) { onError(error) }
    },
  }, h(T.Root, { className: 'ui-actions-grid', 'aria-label': text.actions, loop: true },
    buttons.map(([id, action, icon], i) => button(id, {
      icon, label: text.panel[action], shortcut: canvasShortcutFor(`action-${action}`), disabled: available[i] !== '1', onClick: () => run(action),
    })),
    button('edit-link', {
      icon: Link, label: text.panel.link, disabled: available.at(-3) !== '1', onClick: () => { linking.current = true; setOpen(false) },
    }),
    button(group[0], {
      icon: group[2], label: text.panel[group[1]], shortcut: canvasShortcutFor(`action-${group[1]}`), disabled: available.at(-2) !== '1',
      onClick: () => run(group[1]),
    })))
}
