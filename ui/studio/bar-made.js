import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ArrowDownToLine, Pause, Play, Type } from 'lucide-react'
import { Popover } from '../kit/index.js'
import { line } from './bar-parts.js'
import { Spark } from './icons.js'
import { Button } from './parts.js'
import { words } from './words.js'

const said = words.bar

// A frame to be filled by the agent: one line to say what with. Filled, its words can be changed, a film
// played, slides shown.
export function Made({ studio, board, id, ai }) {
  const [text, setText] = useState(''),
    field = useRef(null),
    { agent } = studio,
    { kids, words: written } = useValue('filled', () => board.kind(id) ?? {}, [board, id]),
    full = kids > 0
  const film = useValue('film', () => (ai === 'film' ? board.filmOf(id) : null), [board, id, ai]),
    pages = useValue('pages', () => (ai === 'slides' ? board.pagesOf(id).length : 0), [board, id, ai])
  const busy = useValue('making', () => agent.state.get().pending.some(one => one.frame === id && !one.done), [agent, id])
  // Empty it is there to be written in; filled it is one more thing on the board, and the board keeps the keys.
  useEffect(() => {
    if (full) return undefined
    const timer = setTimeout(() => field.current?.focus(), 60)
    return () => clearTimeout(timer)
  }, [])
  const go = event => {
    event.preventDefault()
    if (text.trim() && !busy) {
      agent.fill(id, ai, text.trim())
      setText('')
    }
  }
  return h(
    'form',
    {
      className: 'st-made',
      onSubmit: go,
      onKeyDown: event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          board.focus()
        }
      },
    },
    h('input', {
      ref: field,
      className: 'st-field',
      value: text,
      disabled: busy,
      maxLength: 80,
      placeholder: busy ? said.making : full ? said.change : words.create.hints[ai],
      'aria-label': said.pageHint,
      onChange: event => setText(event.target.value),
    }),
    h(
      Button,
      { type: 'submit', icon: Spark, tone: 'brand', label: full ? said.remake : said.make, tip: false, busy, disabled: !text.trim() && !busy },
      full ? said.remake : said.make,
    ),
    full &&
      h(
        Fragment,
        null,
        line('a'),
        written && h(Written, { studio, id, ai, written, busy }),
        film && h(PlayFilm, { board, id, film }),
        pages > 0 &&
          h(Button, { icon: Play, label: words.show.play, tip: false, disabled: busy, onClick: () => studio.ui.show.set(id) }, words.show.play),
        h(Button, {
          icon: ArrowDownToLine,
          label: said.export,
          disabled: busy,
          onClick: () => studio.ui.dialog.set({ name: 'export', what: 'chosen' }),
        }),
      ),
  )
}
const PlayFilm = ({ board, id, film }) =>
  h(
    Button,
    {
      icon: film.playing ? Pause : Play,
      label: film.playing ? words.film.pause : words.film.play,
      tip: false,
      onClick: () => board.playFilm(id, !film.playing),
    },
    film.playing ? words.film.pause : words.film.play,
  )
export function Film({ studio, board, id }) {
  const film = useValue('film', () => board.filmOf(id), [board, id])
  return (
    film &&
    h(
      Fragment,
      null,
      h(PlayFilm, { board, id, film }),
      h(Button, { icon: ArrowDownToLine, label: words.film.save, onClick: () => studio.save(film.src, film.name) }),
    )
  )
}
// What is written in a page, a film or slides, line by line.
function Written({ studio, id, ai, written, busy }) {
  const [open, setOpen] = useState(false),
    [lines, setLines] = useState({}),
    now = key => lines[key] ?? written.find(([one]) => one === key)[2],
    changed = written.some(([key, , value]) => now(key).trim() && now(key).trim() !== value)
  const turn = next => {
    setLines({})
    setOpen(next)
  }
  const use = event => {
    event.preventDefault()
    event.stopPropagation()
    if (!changed) return
    turn(false)
    void studio.agent
      .rewrite(id, ai, Object.fromEntries(written.map(([key, , value]) => [key, now(key).trim() || value])))
      .then(
        () => studio.toast({ tone: 'good', text: said.rewritten, label: words.undo, action: () => studio.here().interaction.undo() }),
        studio.failed,
      )
  }
  return h(
    Popover,
    {
      trigger: h(Button, { icon: Type, label: said.rewrite, disabled: busy }),
      open,
      onOpenChange: turn,
      side: 'bottom',
      align: 'end',
      className: 'st-written',
    },
    h(
      'form',
      { onSubmit: use },
      written.map(([key, name, , most]) =>
        h(
          'label',
          { key },
          h('span', null, name),
          h('input', {
            className: 'st-field',
            value: now(key),
            maxLength: most,
            spellCheck: false,
            onChange: event => setLines({ ...lines, [key]: event.target.value }),
          }),
        ),
      ),
      h(
        'div',
        { className: 'st-tune-foot' },
        h(Button, { type: 'submit', label: said.use, tip: false, size: 'small', tone: 'brand', disabled: !changed }, said.use),
      ),
    ),
  )
}
