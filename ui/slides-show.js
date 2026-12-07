import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react'
import { Icon, showBreakpoint, unmasked } from './kit/index.js'
import { SlidePage } from './slide-page.js'
import { useUiText } from './language.js'

// Drawn as SVG, as the old show draws its icons.
const icons = { close: unmasked(X), previous: unmasked(ChevronLeft), next: unmasked(ChevronRight), play: unmasked(Play) }

// A slide set's show (#447, the old one's 演示幻灯片), over the whole board, as the old one on 2026-12-06:
// at the top its name, 上一页 and 下一页 around which page of how many, and 播放; on the left its pages
// in their order, the one shown marked, a press showing it; the page shown as large as it fits. ← and →
// turn the pages, Space the next, Esc closes it. 播放 asks for the whole screen and shows the page alone,
// a press on it (one nothing on a web page takes too) turning to the next, the controls at the top;
// Esc or 退出播放 back, as the browser leaving the whole screen. What the set holds is read from the
// board as it changes (`interaction.getSlidesShow(id)`); it closes when the set is gone. Unlike the old
// one it holds the keys while it is open (a dialog, so the board takes none), keeps them inside it, Tab
// going round, and gives them back to where they were when it closes. `media.slidePage` draws a page;
// `width` is the window's; `onClose` closes it.
export function SlidesShow({ interaction, id, media, width, onClose }) {
  const text = useUiText().slidesShow
  const shown = useValue('slides show', () => JSON.stringify(interaction.getSlidesShow(id)), [interaction, id])
  const show = JSON.parse(shown)
  const section = useRef(null), before = useRef(null)
  const [index, setIndex] = useState(0), [playing, setPlaying] = useState(false)
  const total = show?.pages.length ?? 0, at = Math.max(0, Math.min(index, total - 1)), page = show?.pages[at] ?? null
  const go = step => setIndex(now => Math.max(0, Math.min(total - 1, Math.min(now, total - 1) + step)))
  const doc = () => section.current?.ownerDocument
  async function leave() {
    setPlaying(false)
    if (doc()?.fullscreenElement === section.current) { try { await doc().exitFullscreen() } catch { /* already leaving */ } }
  }
  function close() { void leave(); onClose() }
  async function play() {
    if (!page) return
    setPlaying(true)
    if (!doc().fullscreenElement) { try { await section.current.requestFullscreen({ navigationUI: 'hide' }) } catch { /* shown in the window */ } }
  }
  // The keys while it is open; Tab kept inside it.
  useEffect(() => {
    const view = doc()?.defaultView
    const keydown = event => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName)) return
      const act = { Escape: () => (playing ? leave() : close()), ArrowLeft: () => go(-1), ArrowRight: () => go(1), ' ': () => go(1) }[event.key]
      if (event.key === 'Tab') return around(event)
      if (!act) return
      event.preventDefault(); event.stopPropagation(); act()
    }
    view?.addEventListener('keydown', keydown, { capture: true })
    return () => view?.removeEventListener('keydown', keydown, { capture: true })
  })
  const around = event => {
    const parts = [...section.current.querySelectorAll('button:not(:disabled)')]
    const now = doc().activeElement, first = parts[0], last = parts.at(-1)
    if (!first || (event.shiftKey ? now !== first && now !== section.current : now !== last)) return
    event.preventDefault(); (event.shiftKey ? last : first).focus()
  }
  // Leaving the whole screen another way (the browser's own key) ends playing too.
  useEffect(() => {
    const document = doc()
    const changed = () => { if (document.fullscreenElement !== section.current) setPlaying(false) }
    document?.addEventListener('fullscreenchange', changed)
    return () => document?.removeEventListener('fullscreenchange', changed)
  }, [])
  // The keys come in when it opens, stay in while buttons come and go, and go back when it closes.
  useEffect(() => {
    before.current = doc()?.activeElement
    return () => { const back = before.current; if (back?.isConnected) back.focus({ preventScroll: true }) }
  }, [])
  useEffect(() => { if (section.current && !section.current.contains(doc().activeElement)) section.current.focus({ preventScroll: true }) })
  useEffect(() => { if (!show) onClose() }, [Boolean(show)])
  if (!show) return null
  const props = { ref: section, role: 'dialog', 'aria-modal': true, 'aria-label': text.name, tabIndex: -1 }
  if (playing && page) {
    const stage = event => { if (!event.target.closest('[data-slides-controls]')) go(1) }
    const turn = direction => { const step = direction === 'previous' ? -1 : 1; if (at + step < 0 || at + step >= total) return false; go(step); return true }
    return h('section', { ...props, className: 'ui-show ui-show-playing' },
      h('div', { className: 'ui-show-present', 'data-slides-present': '', onClick: stage },
      h('div', { className: 'ui-show-present-slide' },
        h(SlidePage, { key: page.id, media, id: page.id, w: page.w, h: page.h, title: text.page(at + 1), onUnhandledClick: turn })),
      h('div', { className: 'ui-show-controls', 'data-slides-controls': '' },
        button({ label: text.previous, icon: icons.previous, small: true, disabled: at === 0, onClick: () => go(-1) }),
        h('span', null, text.counter(at + 1, total)),
        button({ label: text.next, icon: icons.next, small: true, disabled: at >= total - 1, onClick: () => go(1) }),
        button({ label: text.leave, icon: icons.close, small: true, onClick: leave }))))
  }
  return h('section', { ...props, className: width > 0 && width <= showBreakpoint ? 'ui-show ui-show-narrow' : 'ui-show' },
    h('header', { className: 'ui-show-header' },
      h('div', { className: 'ui-show-identity' },
        button({ label: text.close, icon: icons.close, onClick: close }),
        h('span', { className: 'ui-show-divider', 'aria-hidden': true }),
        h('div', { className: 'ui-show-deck' }, text.deck(show.name))),
      h('nav', { className: 'ui-show-nav', 'aria-label': text.pages },
        button({ label: text.previous, icon: icons.previous, disabled: at === 0 || !total, onClick: () => go(-1) }),
        h('span', null, total ? text.counter(at + 1, total) : text.counter(0, 0)),
        button({ label: text.next, icon: icons.next, disabled: at >= total - 1 || !total, onClick: () => go(1) })),
      h('div', { className: 'ui-show-actions' },
        h('button', { type: 'button', className: 'ui-show-button ui-show-play', disabled: !page, onClick: play },
          h(Icon, { icon: icons.play, small: true }), text.play))),
    h('div', { className: 'ui-show-body' },
      h('aside', { className: 'ui-show-list', 'aria-label': text.list }, show.pages.map((one, i) => h('button', {
        key: one.id, type: 'button', className: i === at ? 'ui-show-thumb ui-show-thumb-on' : 'ui-show-thumb', 'aria-label': text.jump(i + 1),
        onClick: () => setIndex(i),
      }, h('span', { className: 'ui-show-number' }, i + 1), h('span', { className: 'ui-show-shell', style: { aspectRatio: `${one.w} / ${one.h}` } },
        h(SlidePage, { media, id: one.id, w: one.w, h: one.h, title: text.preview(i + 1), className: 'ui-show-thumb-page' }))))),
      h('main', { className: 'ui-show-stage' }, page
        ? h('div', { className: 'ui-show-current' },
          h(SlidePage, { key: page.id, media, id: page.id, w: page.w, h: page.h, title: text.page(at + 1), className: 'ui-show-current-page' }))
        : h('div', { className: 'ui-show-empty' }, text.empty))))
}

// An icon button of the show, named for a screen reader (the old one's have no hint).
function button({ label, icon, small = false, disabled = false, onClick }) {
  return h('button', { type: 'button', className: 'ui-show-button', 'aria-label': label, disabled, onClick }, h(Icon, { icon, small }))
}
