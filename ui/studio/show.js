import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from './parts.js'
import { words } from './words.js'

const said = words.show

// A slide set over the whole window: → or a press goes on, ← back, Esc leaves. The buttons go away while the
// pointer rests.
export function Show({ studio }) {
  const id = useValue('slides shown', () => studio.ui.show.get(), [studio])
  return id ? h(Slides, { key: id, studio, id }) : null
}
function Slides({ studio, id }) {
  const board = studio.here(),
    pages = useRef(null),
    root = useRef(null),
    timer = useRef(0),
    [at, setAt] = useState(0),
    [still, setStill] = useState(false)
  pages.current ??= board.pagesOf(id)
  const count = pages.current.length,
    go = by => setAt(now => Math.max(0, Math.min(count - 1, now + by))),
    leave = () => studio.ui.show.set(null)
  const wake = () => {
    setStill(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStill(true), 2200)
  }
  useLayoutEffect(() => {
    root.current.focus()
    wake()
    return () => {
      clearTimeout(timer.current)
      board.focus()
    }
  }, [])
  useEffect(() => {
    if (!count) leave()
  }, [count])
  const key = event => {
    event.stopPropagation()
    if (event.key === 'Tab') {
      wake()
      const all = [...root.current.querySelectorAll('button:not(:disabled)')],
        now = all.indexOf(document.activeElement)
      event.preventDefault()
      all[(now + (event.shiftKey ? -1 : 1) + all.length) % all.length].focus()
      return
    }
    const onButton = event.target.closest('button'),
      run = {
        ArrowRight: () => go(1),
        ArrowDown: () => go(1),
        PageDown: () => go(1),
        ArrowLeft: () => go(-1),
        ArrowUp: () => go(-1),
        PageUp: () => go(-1),
        Home: () => setAt(0),
        End: () => setAt(count - 1),
        Escape: leave,
        ...(!onButton && { ' ': () => go(1), Enter: () => go(1) }),
      }[event.key]
    if (run) {
      event.preventDefault()
      run()
    }
  }
  return h(
    'div',
    {
      ref: root,
      className: 'st-show',
      role: 'dialog',
      'aria-modal': true,
      'aria-label': said.label,
      tabIndex: -1,
      'data-still': still || undefined,
      onKeyDown: key,
      onPointerMove: wake,
    },
    pages.current.map((page, i) =>
      h('img', {
        key: page.id,
        src: page.src,
        alt: page.name,
        draggable: false,
        'data-on': i === at ? '' : undefined,
        'data-past': i < at ? '' : undefined,
        onClick: () => go(1),
      }),
    ),
    h(
      'div',
      { className: 'st-show-bar' },
      h(Button, { icon: ChevronLeft, label: said.back, keys: '←', disabled: !at, onClick: () => go(-1) }),
      h('span', { 'aria-live': 'polite' }, `${at + 1} / ${count}`),
      h(Button, { icon: ChevronRight, label: said.on, keys: '→', disabled: at === count - 1, onClick: () => go(1) }),
      h('i', { className: 'st-line-y' }),
      h(Button, { icon: X, label: said.leave, keys: 'Esc', onClick: leave }),
    ),
  )
}
