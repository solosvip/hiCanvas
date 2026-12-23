import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Menu } from '../kit/index.js'
import { NameField, Row, Rows } from './parts.js'
import { words } from './words.js'

// A reference in a message: a mark on a picture, or a picture. The same block in the box one writes in (drawn
// there without React, by the box itself) and in what was said.
const near = ({ src, x, y }) => ({
  backgroundImage: `url("${src}")`,
  ...(x !== undefined && { backgroundSize: '420%', backgroundPosition: `${place(x)}% ${place(y)}%` }),
})
// Where a background four times its place must lie for a point of it to be in the middle.
const place = at => Math.round(Math.max(0, Math.min(1, (at * 4.2 - 0.5) / 3.2)) * 100)

export function drawChip(node, { kind, n, name, src, x, y }) {
  const document = node.ownerDocument,
    face = document.createElement('i'),
    label = document.createElement('span')
  Object.assign(face.style, near({ src, x, y }))
  label.textContent = name ?? ''
  node.toggleAttribute('data-reading', name === null)
  const number = kind === 'mark' ? document.createElement('b') : null
  if (number) number.textContent = n
  node.replaceChildren(face, ...(number ? [number] : []), label)
  node.setAttribute('aria-label', kind === 'mark' ? (name === null ? words.mark.reading : words.mark.of(n, name)) : `${words.agent.picture} ${name}`)
}
export function Chip({ block: { kind, n, name, src, x, y }, ghost, onClick, ...rest }) {
  return h(
    'span',
    {
      className: 'st-chip st-focus',
      'data-kind': kind,
      'data-ghost': ghost || undefined,
      role: 'button',
      tabIndex: 0,
      onClick,
      onKeyDown: event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onClick?.(event)
        }
      },
      ...rest,
    },
    src && h('i', { style: near({ src, x, y }) }),
    kind === 'mark' && h('b', null, n),
    h('span', null, name),
  )
}

// What a block refers to, shown beside it while it is pointed at.
export function Peek({ studio }) {
  const peek = useValue('studio peek', () => studio.ui.peek.get(), [studio]),
    card = useRef(null),
    [at, setAt] = useState(null)
  useLayoutEffect(() => {
    if (!peek) return setAt(null)
    const root = card.current.offsetParent.getBoundingClientRect(),
      { offsetWidth: w, offsetHeight: tall } = card.current,
      { near } = studio.sizes,
      chip = peek.box
    const left = Math.max(near, Math.min(root.width - w - near, chip.left - root.left + chip.width / 2 - w / 2)),
      over = chip.top - root.top - tall - near
    setAt({ left, top: over > near ? over : chip.bottom - root.top + near })
  }, [peek])
  if (!peek) return null
  const { src, n, name, picture, x, y, gone } = peek
  return h(
    'div',
    { ref: card, className: 'st-peek', role: 'tooltip', style: at ?? { visibility: 'hidden' } },
    h(
      'div',
      { className: 'st-peek-picture' },
      h('img', { src, alt: '', draggable: false, onLoad: () => studio.ui.peek.get() === peek && studio.ui.peek.set({ ...peek }) }),
      x !== undefined && h('span', { className: 'st-seal', style: { left: `${x * 100}%`, top: `${y * 100}%` } }, n),
    ),
    h(
      'p',
      null,
      h('b', { className: 'st-cut' }, x === undefined ? name : (name ?? words.mark.reading)),
      (x !== undefined || gone) && h('span', { className: 'st-cut' }, gone ? words.agent.gone : picture),
    ),
  )
}
// Shown after a moment, so that a pointer passing by brings nothing up.
export function peekAt(studio) {
  let timer = 0
  return {
    over(node, what) {
      clearTimeout(timer)
      timer = setTimeout(() => node.isConnected && studio.ui.peek.set({ ...what, box: node.getBoundingClientRect() }), 260)
    },
    out() {
      clearTimeout(timer)
      studio.ui.peek.set(null)
    },
  }
}

// What a mark is taken for, chosen again; found on the board; taken away. Opened from its block or its seal.
export function MarkMenu({ studio }) {
  const [open, setOpen] = useState(null),
    { marks, ui } = studio,
    trigger = useRef(null),
    back = useRef(null)
  useEffect(() => {
    studio.openMarkMenu = (id, box) => {
      back.current = document.activeElement
      ui.peek.set(null)
      setOpen({ id, box, others: marks.known(id)?.others ?? [] })
      void marks.lookup(id).then(found => setOpen(now => (now?.id === id ? { ...now, others: found?.others ?? [] } : now)))
    }
    studio.shutMarkMenu = () => setOpen(null)
  }, [studio])
  // Shut, the keys are back where they were: on the seal, in the message.
  useEffect(() => {
    if (open || !back.current) return
    const node = back.current
    back.current = null
    if (node.isConnected && node !== document.body) node.focus({ preventScroll: true })
    else studio.here()?.focus()
  }, [open])
  const mark = useValue('mark with its menu', () => open && marks.get(open.id), [open?.id, marks])
  if (!open || !mark) return null
  const names = [{ name: mark.name, part: mark.part }, ...open.others.filter(one => one.name !== mark.name)]
  const point = h('span', {
    ref: trigger,
    'aria-hidden': true,
    className: 'st-point',
    style: { left: open.box.left, top: open.box.top, width: open.box.width, height: open.box.height },
  })
  const done = name => {
    if (name) void marks.rename(mark.id, name)
    setOpen(null)
  }
  return h(
    Menu,
    {
      trigger: point,
      open: true,
      onOpenChange: next => {
        if (!next) setOpen(null)
      },
      side: 'top',
      align: 'start',
      className: 'st-mark-menu',
    },
    open.writing
      ? h(
          Rows,
          { title: `${words.mark.as}…` },
          h(
            'div',
            { className: 'st-menu-field' },
            h(NameField, { className: 'st-field', label: words.mark.other, hint: words.mark.yours, value: '', onDone: done }),
          ),
        )
      : [
          h(
            Rows,
            { key: 'names', title: `${words.mark.as}…` },
            names.map(one =>
              h(Row, {
                key: one.name,
                label: one.name ?? words.mark.reading,
                ticked: one.name === mark.name,
                onPick: () => one.name !== mark.name && marks.rename(mark.id, one.name, one.part),
              }),
            ),
            h(Row, { label: words.mark.other, stays: true, onPick: () => setOpen({ ...open, writing: true }) }),
          ),
          h(
            Rows,
            { key: 'more' },
            h(Row, {
              label: words.mark.find,
              onPick: () => {
                ui.active.set(mark.id)
                void studio.here().reveal([mark.shapeId])
              },
            }),
            h(Row, { label: words.mark.remove, danger: true, onPick: () => marks.remove([mark.id]) }),
          ),
        ],
  )
}
