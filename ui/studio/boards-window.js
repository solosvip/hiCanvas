import { createElement as h, Fragment, useEffect, useState } from 'react'
import { PenLine, Plus, Trash2 } from 'lucide-react'
import { useDescribe } from '../language.js'
import { ago } from './ago.js'
import { NameField } from './form-parts.js'
import { useStudioText } from './language.js'
import { Look } from './look.js'
import { Button, glyph } from './parts.js'
import { Window } from './window.js'

// How wide a board's picture is (DESIGN.md, ui-studio-card-board).
const wide = 232

// All the boards on this computer (#947), each with what it looks like, to open, rename or delete. Deleting asks first,
// in a window in place of this one: a deleted board cannot be brought back here, and one changed since it was asked
// about is not deleted (the service compares the revision read then).
export function AllBoards({ boards, known, theme, hold, onClose }) {
  const studio = useStudioText(), text = studio.boards, say = useDescribe()
  const [naming, setNaming] = useState(null), [asking, setAsking] = useState(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState(null)
  useEffect(() => { void boards.refresh({ looks: Infinity }) }, [boards])
  const run = async act => {
    setBusy(true)
    setError(null)
    try { await act() } catch (reason) { if (!reason?.stayed) setError(reason) } finally { setBusy(false) }
  }
  const wrong = error ?? known.error, alert = wrong && h('p', { className: 'st-wrong', role: 'alert' }, say(wrong))
  if (asking) {
    const back = () => {
      setAsking(null)
      setError(null)
    }
    const leave = busy ? () => {} : back
    return h(Window, { key: 'ask', title: text.removeTitle(asking.title), className: 'st-small-dialog', first: '[data-first]', onClose: leave },
      h('p', { className: 'st-read' }, text.removeHint), alert,
      h('div', { className: 'st-dialog-foot' },
        h(Button, { label: text.cancel, tip: false, tone: 'line', disabled: busy, 'data-first': true, onClick: back }, text.cancel),
        h(Button, {
          label: text.remove, tip: false, tone: 'danger', busy, disabled: busy,
          onClick: () => run(async () => {
            await boards.remove(asking.id, asking.revision)
            back()
          }),
        }, text.remove)))
  }
  const card = one => {
    const here = one.id === boards.currentId, when = here ? text.here : ago(one.changedAt, studio.ago)
    return h('div', { key: one.id, className: 'st-board-card', 'data-on': here || undefined },
      h('button', {
        type: 'button', className: 'st-board-open', 'aria-label': one.title, disabled: busy, onClick: here ? onClose : () => run(() => boards.open(one.id)),
      }, h(Look, { look: one.look, size: wide, theme, hold })),
      h('div', { className: 'st-board-words' },
        naming === one.id
          ? h(NameField, {
            className: 'st-field', label: text.rename, value: one.title,
            onDone: title => {
              setNaming(null)
              if (title) void run(() => boards.rename(one.id, title))
            },
          })
          : h('div', null, h('b', { className: 'st-cut' }, one.title), h('small', null, one.look ? `${when} · ${text.count(one.look.count)}` : when)),
        h(Button, { icon: PenLine, label: text.renameShort, size: 'small', quiet: true, disabled: busy, onClick: () => setNaming(one.id) }),
        h(Button, {
          icon: Trash2, label: text.remove, size: 'small', quiet: true, disabled: busy,
          onClick: () => run(async () => setAsking({ id: one.id, title: one.title, revision: await boards.revision(one.id) })),
        })))
  }
  return h(Window, { key: 'all', title: text.title, className: 'st-all-boards', onClose }, alert,
    h('div', { className: 'st-board-grid' },
      h('div', null, h('button', { type: 'button', className: 'st-board-new st-focus', disabled: busy, onClick: () => run(boards.create) },
        glyph(Plus, 22), text.create)),
      known.boards.map(card)))
}
