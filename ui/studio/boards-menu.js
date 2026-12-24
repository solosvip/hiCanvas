import { createElement as h, useRef, useState } from 'react'
import { ChevronDown, LayoutGrid, Plus } from 'lucide-react'
import { Menu } from '../kit/index.js'
import { useDescribe } from '../language.js'
import { press, useAfterClose } from '../after-close.js'
import { ago } from './ago.js'
import { NameField } from './form-parts.js'
import { useStudioText } from './language.js'
import { Look } from './look.js'
import { Row, Rows } from './menu-parts.js'
import { Button } from './parts.js'

// As many as the menu lists: the rest are in the window of all of them. How wide each one's picture is there (DESIGN.md,
// ui-studio-look-wide).
const recent = 5, wide = 52

// The open board's name, beside the mark (#947): pressed, it is written anew in its place.
export function BoardTitle({ boards, known, focusBoard, onError }) {
  const text = useStudioText().boards, [editing, setEditing] = useState(false), name = known.name ?? text.unnamed
  if (!editing) {
    return h(Button, { className: 'st-title', label: text.rename, side: 'bottom', disabled: known.name === null, onClick: () => setEditing(true) },
      h('span', { className: 'st-cut' }, name))
  }
  const done = (next, byKey) => {
    setEditing(false)
    if (next) press(() => boards.rename(boards.currentId, next), onError)
    if (byKey) focusBoard()
  }
  // As wide as what is written: the same words, unseen, hold the place open.
  return h('span', { className: 'st-title-edit' }, h('span', { 'aria-hidden': true }, `${name}    `),
    h(NameField, { className: 'st-title-input', label: text.rename, value: name, onDone: done }))
}

// The way to the other boards: those changed last with what each looks like, a new one, and all of them.
export function BoardsMenu({ boards, known, theme, hold, onOpen, onCreate, onLeave, focusBoard, onError }) {
  const studio = useStudioText(), text = studio.boards, say = useDescribe()
  const board = useRef({ focus: focusBoard }), afterClose = useAfterClose(board, onError)
  const later = act => () => afterClose.later(act)
  return h(Menu, {
    className: 'st-boards', align: 'start', onOpenChange: open => { if (open) void boards.refresh({ looks: recent }) },
    onCloseAutoFocus: afterClose.onCloseAutoFocus,
    trigger: h(Button, { icon: ChevronDown, label: text.switch, side: 'bottom', size: 'small', quiet: true, 'data-testid': 'studio.boards' }),
  },
  h(Rows, { title: text.recent },
    known.error && h('p', { className: 'st-menu-title', role: 'alert' }, say(known.error)),
    known.boards.slice(0, recent).map(one => {
      const here = one.id === boards.currentId
      return h(Row, {
        key: one.id, className: 'st-board-row', picture: h(Look, { look: one.look, size: wide, theme, hold }), label: one.title,
        note: here ? text.here : ago(one.changedAt, studio.ago), ticked: here || undefined,
        onPick: here ? () => {} : later(() => onLeave(() => boards.open(one.id))),
      })
    })),
  h(Rows, null,
    h(Row, { icon: Plus, label: text.create, onPick: later(onCreate) }),
    h(Row, { icon: LayoutGrid, label: text.all, onPick: later(() => onOpen({ name: 'boards' })) })))
}
