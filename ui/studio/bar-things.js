import { createElement as h, Fragment } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  Combine,
  Group,
  LayoutGrid,
  LockOpen,
  Shrink,
  SquareDashedMousePointer,
  Ungroup,
} from 'lucide-react'
import { Popover } from '../kit/index.js'
import { Ask, act, line, useBusy } from './bar-parts.js'
import { Button } from './parts.js'
import { words } from './words.js'

const said = words.bar

// The bars of several things, a frame, a group, and what is locked or has none of its own.
const sides = [
  ['align-left', AlignStartVertical],
  ['align-center-horizontal', AlignCenterVertical],
  ['align-right', AlignEndVertical],
  ['align-top', AlignStartHorizontal],
  ['align-center-vertical', AlignCenterHorizontal],
  ['align-bottom', AlignEndHorizontal],
]
const spread = [
  ['distribute-x', AlignHorizontalDistributeCenter],
  ['distribute-y', AlignVerticalDistributeCenter],
]
export function Many({ studio, board, ids }) {
  const pictures = ids.filter(id => board.picture(id)),
    can = useValue('can run', () => ['align-left', 'distribute-x', 'pack', 'group'].filter(id => board.interaction.canRunAction(id)).join(), [board]),
    busy = useBusy(studio, ids[0])
  return h(
    Fragment,
    null,
    h('span', { className: 'st-bar-size' }, said.count(ids.length)),
    pictures.length > 0 && h(Ask, { studio, ids: pictures }),
    line('a'),
    h(
      Popover,
      {
        trigger: h(Button, { icon: AlignStartVertical, label: said.align, disabled: !can.includes('align-left') }),
        side: 'top',
        className: 'st-align',
      },
      h(
        'div',
        { className: 'st-align-grid' },
        sides.map(([id, icon]) => h(Button, { key: id, icon, label: said.aligns[id], onClick: act(studio, id) })),
      ),
      h(
        'div',
        { className: 'st-align-grid' },
        spread.map(([id, icon]) =>
          h(Button, { key: id, icon, label: said.aligns[id], disabled: !can.includes('distribute-x'), onClick: act(studio, id) }),
        ),
      ),
    ),
    h(Button, { icon: LayoutGrid, label: said.tidy, disabled: !can.includes('pack'), onClick: () => board.tidy(ids) }),
    h(Button, { icon: Group, label: said.group, keys: '⌘G', disabled: !can.includes('group'), onClick: act(studio, 'group') }),
    h(Button, { icon: Combine, label: said.merge, busy: Boolean(busy), onClick: () => studio.work(ids[0], said.merge, () => board.merge(ids)) }),
    line('b'),
    h(Button, { icon: ArrowDownToLine, label: said.export, onClick: () => studio.ui.dialog.set({ name: 'export', what: 'chosen' }) }),
  )
}
export const Framed = ({ studio, board, id, ids }) =>
  h(
    Fragment,
    null,
    h(Ask, { studio, ids: board.picturesIn(id) }),
    line('a'),
    h(Button, { icon: Shrink, label: said.fit, onClick: act(studio, 'fit-frame') }),
    h(Button, { icon: SquareDashedMousePointer, label: said.ungroup, onClick: act(studio, 'remove-frame') }),
    h(Button, { icon: Combine, label: said.merge, onClick: () => studio.work(id, said.merge, () => board.merge(ids)) }),
    h(Button, { icon: ArrowDownToLine, label: said.export, onClick: () => studio.ui.dialog.set({ name: 'export', what: 'chosen' }) }),
  )
export const Grouped = ({ studio, board, ids }) =>
  h(
    Fragment,
    null,
    h(Button, { icon: Ungroup, label: said.ungroup, keys: '⌘⇧G', onClick: act(studio, 'ungroup') }, said.ungroup),
    line('a'),
    h(Button, { icon: Combine, label: said.merge, onClick: () => studio.work(ids[0], said.merge, () => board.merge(ids)) }),
    h(Button, { icon: ArrowDownToLine, label: said.export, onClick: () => studio.ui.dialog.set({ name: 'export', what: 'chosen' }) }),
  )
export const Locked = ({ board, id }) =>
  h(
    Fragment,
    null,
    h('span', { className: 'st-bar-size' }, said.locked),
    h(Button, { icon: LockOpen, label: said.unlock, tip: false, onClick: () => board.toggleLock(id) }, said.unlock),
  )
export const Other = ({ studio }) =>
  h(Button, { icon: ArrowDownToLine, label: said.export, onClick: () => studio.ui.dialog.set({ name: 'export', what: 'chosen' }) })
