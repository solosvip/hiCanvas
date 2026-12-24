import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ChevronLeft, ChevronRight, Maximize, Minimize, X } from 'lucide-react'
import { useUiText } from '../language.js'
import { useSlideFit } from '../slide-fit.js'
import { useStudioText } from './language.js'
import { Button } from './parts.js'

// How long the pointer rests before the bar goes, and which way each key turns, as the prototype has them.
const restMs = 2200
const turns = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }

// What a key does in the show: the page to turn to, 'leave', or null for a key it has no use for. Space and Enter go
// on, unless a button has the keys and they are its own.
export function showKey(key, at, total, onButton = false) {
  if (key === 'Escape') return 'leave'
  const last = Math.max(0, total - 1)
  if (key === 'Home') return 0
  if (key === 'End') return last
  const step = turns[key] ?? (!onButton && (key === ' ' || key === 'Enter') ? 1 : 0)
  return step ? Math.max(0, Math.min(last, at + step)) : null
}

// 演示 (#949): a slide set over the whole window, what the default interface's show does (#447) as the prototype has
// it. → or a press goes on, ← back, Esc leaves; the bar goes away while the pointer rests. 全屏 asks for the whole
// screen; which page of how many, pressed, shows all the pages to go to. The pages are the board's own, drawn by the
// host (`media.slidePage`), and what the set holds is read as it changes. It holds the keys while it is up (a dialog,
// so the board takes none), and `onClose` closes it.
export function Show({ interaction, id, media, onClose }) {
  const text = useStudioText().show, said = useUiText().slidesShow
  const shown = useValue('studio show', () => JSON.stringify(interaction.getSlidesShow(id)), [interaction, id])
  const set = JSON.parse(shown)
  const [index, setIndex] = useState(0), [still, setStill] = useState(false)
  const [all, setAll] = useState(false), [full, setFull] = useState(false)
  const root = useRef(null), rest = useRef(0)
  const pages = set?.pages ?? [], total = pages.length, at = Math.max(0, Math.min(index, total - 1))
  const doc = () => root.current.ownerDocument
  const wake = () => {
    setStill(false)
    const view = doc().defaultView
    view.clearTimeout(rest.current)
    rest.current = view.setTimeout(() => setStill(true), restMs)
  }
  const go = step => setIndex(now => Math.max(0, Math.min(total - 1, Math.min(now, total - 1) + step)))
  const jump = to => { setIndex(to); setAll(false) }
  const whole = async () => {
    try {
      if (doc().fullscreenElement) await doc().exitFullscreen()
      else await root.current.requestFullscreen({ navigationUI: 'hide' })
    } catch { /* it stays in the window */ }
  }
  const leave = async () => {
    if (doc().fullscreenElement === root.current) { try { await doc().exitFullscreen() } catch { /* already leaving */ } }
    onClose()
  }
  useEffect(() => {
    const document = doc()
    root.current.focus({ preventScroll: true })
    wake()
    const changed = () => setFull(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', changed)
    return () => { document.removeEventListener('fullscreenchange', changed); document.defaultView.clearTimeout(rest.current) }
  }, [])
  // It closes when the set is gone, and the keys stay in while buttons come and go.
  useEffect(() => { if (!set) onClose() }, [Boolean(set)])
  useEffect(() => { if (root.current && !root.current.contains(doc().activeElement)) root.current.focus({ preventScroll: true }) })
  // The keys, heard on the window so that they work whatever in it has them; Tab goes round inside.
  useEffect(() => {
    if (!root.current) return undefined
    const view = doc().defaultView
    const keydown = event => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Tab') return around(event)
      const next = event.key === 'Escape' && all ? 'close-all' : showKey(event.key, at, total, Boolean(event.target.closest?.('button')))
      if (next === null) return
      event.preventDefault()
      event.stopPropagation()
      wake()
      if (next === 'close-all') setAll(false)
      else if (next === 'leave') void leave()
      else setIndex(next)
    }
    view.addEventListener('keydown', keydown, { capture: true })
    return () => view.removeEventListener('keydown', keydown, { capture: true })
  })
  const around = event => {
    const parts = [...root.current.querySelectorAll('button:not(:disabled)')]
    const now = parts.indexOf(doc().activeElement), step = event.shiftKey ? -1 : 1
    const next = now < 0 ? (step > 0 ? 0 : parts.length - 1) : (now + step + parts.length) % parts.length
    event.preventDefault()
    wake()
    parts[next]?.focus()
  }
  if (!set) return null
  // A press anywhere but the bar and the pages' list goes on; a web page says so itself when nothing on it took it.
  const press = event => { if (!event.target.closest('.st-show-bar, .st-show-all')) go(1) }
  const turn = direction => {
    const step = direction === 'previous' ? -1 : 1
    if (at + step < 0 || at + step >= total) return false
    go(step)
    return true
  }
  return h('div', {
    ref: root, className: 'st-show', role: 'dialog', 'aria-modal': true, 'aria-label': said.name, tabIndex: -1,
    'data-still': still && !all || undefined, 'data-testid': 'show', onClick: press, onPointerMove: wake,
  },
  total
    ? pages.map((page, i) => Math.abs(i - at) < 2 && h(Page, {
      key: page.id, media, page, title: said.page(i + 1), on: i === at, past: i < at, onUnhandledClick: turn,
    }))
    : h('p', { className: 'st-show-none' }, said.empty),
  all && h('div', { className: 'st-show-all', role: 'group', 'aria-label': said.list }, pages.map((page, i) =>
    h(Thumb, { key: page.id, media, page, label: said.jump(i + 1), title: said.preview(i + 1), on: i === at, onPick: () => jump(i) }))),
  h('div', { className: 'st-show-bar' },
    h(Button, { icon: ChevronLeft, label: said.previous, keys: '←', disabled: !at, onClick: () => go(-1) }),
    h(Button, {
      label: said.list, 'aria-expanded': all, disabled: !total, 'data-testid': 'show.count', onClick: () => setAll(!all),
    }, h('span', { 'aria-live': 'polite' }, `${total ? at + 1 : 0} / ${total}`)),
    h(Button, { icon: ChevronRight, label: said.next, keys: '→', disabled: at >= total - 1, onClick: () => go(1) }),
    h('i', { className: 'st-line-y' }),
    h(Button, { icon: full ? Minimize : Maximize, label: full ? text.unfull : text.full, 'data-testid': 'show.full', onClick: whole }),
    h(Button, { icon: X, label: text.leave, keys: 'Esc', 'data-testid': 'show.leave', onClick: leave })))
}

// One page, fitted to the window; the one shown, and its neighbours kept ready beside it.
function Page({ media, page, title, on, past, onUnhandledClick }) {
  const loading = useUiText().slidesShow.loading
  const { box, place, style } = useSlideFit({ media, id: page.id, w: page.w, h: page.h, title, loading, onUnhandledClick })
  return h('div', { ref: box, className: 'st-show-page', 'data-on': on || undefined, 'data-past': past || undefined, 'aria-hidden': !on },
    style && h('div', { ref: place, className: 'st-show-canvas', style }))
}

// A page in the list, small, in its own shape.
function Thumb({ media, page, label, title, on, onPick }) {
  const loading = useUiText().slidesShow.loading
  const { box, place, style } = useSlideFit({ media, id: page.id, w: page.w, h: page.h, title, loading })
  return h('button', {
    type: 'button', className: 'st-show-thumb st-focus', 'aria-label': label, 'aria-current': on || undefined, onClick: onPick,
  }, h('span', { ref: box, className: 'st-show-thumb-box', style: { aspectRatio: `${page.w} / ${page.h}` } },
    style && h('span', { ref: place, className: 'st-show-canvas', style })))
}
