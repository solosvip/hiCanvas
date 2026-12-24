import { createElement as h, Fragment, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignStartHorizontal,
  AlignStartVertical, AlignVerticalDistributeCenter, Combine, Group, ImageDown, LayoutDashboard, Shrink, Ungroup,
} from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { Popover } from '../kit/index.js'
import { useUiText } from '../language.js'
import { line } from './bar-parts.js'
import { useStudioText } from './language.js'
import { Button, keyText } from './parts.js'

// The bars of several things, a frame, a group, and what has nothing of its own (#948).

const sides = [
  ['align-left', AlignStartVertical], ['align-center-horizontal', AlignCenterVertical], ['align-right', AlignEndVertical],
  ['align-top', AlignStartHorizontal], ['align-center-vertical', AlignCenterHorizontal], ['align-bottom', AlignEndHorizontal],
]
const spread = [['distribute-x', AlignHorizontalDistributeCenter], ['distribute-y', AlignVerticalDistributeCenter]]

const keys = id => {
  const shortcut = canvasShortcutFor(`action-${id}`)
  return shortcut ? keyText(shortcut) : undefined
}
// A button that does one of the editing layer's actions, greyed while it cannot.
function Act({ interaction, id, icon, label, worded, run }) {
  const can = useValue(`studio can ${id}`, () => interaction.canRunAction(id), [interaction, id])
  return h(Button, {
    icon, label, keys: keys(id), tip: !worded, disabled: !can, 'data-testid': `bar.${id}`,
    onClick: () => run(() => interaction.runAction(id)),
  }, worded ? label : undefined)
}

// Made one picture, where the chosen can be; its button turns while that is being drawn.
function Merge({ interaction, run }) {
  const text = useStudioText().bar
  const [busy, setBusy] = useState(false)
  if (!busy && interaction.getFlatten().status !== 'ready') return null
  const merge = async () => {
    setBusy(true)
    try { await interaction.flatten({ type: 'start' }) } finally { setBusy(false) }
  }
  return h(Button, { icon: Combine, label: text.merge, busy, disabled: busy, 'data-testid': 'bar.merge', onClick: () => run(merge) })
}

// 导出 opens the window it is made in (export-window.js), at what is chosen.
function Save({ onExport }) {
  const label = useStudioText().bar.export
  return onExport && h(Button, { icon: ImageDown, label, 'data-testid': 'bar.export', onClick: onExport })
}

export function Many({ interaction, ids, run, onExport }) {
  const text = useStudioText().bar, names = useUiText().actions
  const can = useValue('studio bar arrange', () => [...sides, ...spread].filter(([id]) => interaction.canRunAction(id)).map(([id]) => id).join(' '),
    [interaction]).split(' ')
  const grid = rows => h('div', { className: 'st-align-grid' }, rows.map(([id, icon]) => h(Button, {
    key: id, icon, label: names[id], keys: keys(id), disabled: !can.includes(id), 'data-testid': `bar.${id}`,
    onClick: () => run(() => interaction.runAction(id)),
  })))
  return h(Fragment, null,
    h('span', { className: 'st-bar-note' }, text.count(ids.length)),
    line('arrange'),
    h(Popover, {
      side: 'top', className: 'st-align', updatePositionStrategy: 'always',
      trigger: h(Button, { icon: AlignStartVertical, label: text.arrange, disabled: !can.includes('align-left'), 'data-testid': 'bar.arrange' }),
    }, grid(sides), grid(spread)),
    h(Act, { interaction, id: 'pack', icon: LayoutDashboard, label: text.tidy, run }),
    h(Act, { interaction, id: 'group', icon: Group, label: text.group, run }),
    h(Merge, { interaction, run }),
    line('export'),
    h(Save, { onExport }))
}

export const Framed = ({ interaction, run, onExport }) => {
  const text = useStudioText().bar
  return h(Fragment, null,
    h(Act, { interaction, id: 'fit-frame', icon: Shrink, label: text.fit, run }),
    h(Act, { interaction, id: 'remove-frame', icon: Ungroup, label: text.unframe, run }),
    h(Merge, { interaction, run }),
    h(Save, { onExport }))
}

export function Grouped({ interaction, run, onExport }) {
  const text = useStudioText().bar
  return h(Fragment, null,
    h(Button, {
      icon: Ungroup, label: text.ungroup, keys: keys('ungroup'), tip: false, 'data-testid': 'bar.ungroup',
      onClick: () => run(() => interaction.runAction('group')),
    }, text.ungroup),
    line('merge'),
    h(Merge, { interaction, run }),
    h(Save, { onExport }))
}

export const Other = ({ onExport }) => h(Save, { onExport })
