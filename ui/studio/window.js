import { createContext, createElement as h, useContext } from 'react'
import { Dialog } from '../kit/index.js'
import { useStudioText } from './language.js'

// Marks a place that scrolls where there is more above or below than it shows: its edge fades there (windows.css).
function watchEdges(mark) {
  const place = mark.parentElement, { ResizeObserver, MutationObserver } = place.ownerDocument.defaultView
  const look = () => {
    const { scrollTop, scrollHeight, clientHeight } = place
    place.toggleAttribute('data-above', scrollTop > 2)
    place.toggleAttribute('data-below', scrollHeight - scrollTop - clientHeight > 2)
  }
  const sizes = new ResizeObserver(look), rows = new MutationObserver(look)
  place.addEventListener('scroll', look, { passive: true })
  place.addEventListener('load', look, true)
  sizes.observe(place)
  rows.observe(place, { childList: true, subtree: true, characterData: true })
  return () => {
    place.removeEventListener('scroll', look)
    place.removeEventListener('load', look, true)
    sizes.disconnect()
    rows.disconnect()
  }
}

// Who gives the keys back once the last window has closed: the board (corner.js).
export const AfterWindow = createContext(() => {})

// A window over everything (#947). What it holds scrolls and has the keys to begin with, so that the arrows move it;
// `first` picks something in it instead. Esc shuts it, unless something in it has an Esc of its own (`data-own-escape`:
// a name being written, a form) or the letters being written do. `onClosed` hears that it has shut and the keys are
// back, for what the editing layer does not do while a window has them.
export function Window({ title, className, onClose, onClosed, first = '.st-scroll', children }) {
  const text = useStudioText(), giveBack = useContext(AfterWindow)
  const begin = event => {
    const node = event.target.querySelector(first)
    if (!node) return
    event.preventDefault()
    if (node.matches('.st-scroll')) node.tabIndex = -1
    node.focus({ preventScroll: true })
  }
  // Another window may have come in its place, and has them then.
  const end = event => {
    event.preventDefault()
    const { activeElement, body } = event.target.ownerDocument
    if (!activeElement || activeElement === body) giveBack()
    onClosed?.()
  }
  const escape = event => {
    if (event.isComposing || event.keyCode === 229 || event.target.closest?.('[data-own-escape]')) event.preventDefault()
  }
  return h(Dialog, {
    open: true, onOpenChange: next => { if (!next) onClose() }, title, closeLabel: text.close, className, bodyClassName: 'st-scroll',
    onOpenAutoFocus: begin, onCloseAutoFocus: end, onEscapeKeyDown: escape,
  }, children, h('i', { ref: watchEdges, hidden: true }))
}
