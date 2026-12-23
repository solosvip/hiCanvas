import { createContext, createElement as h, useContext, useEffect, useRef, useState } from 'react'
import { Tooltip as T } from 'radix-ui'
import { usePortalContainer } from './portal.js'
import { keysLast } from './presses.js'
import { tooltipArrowHeight, tooltipArrowWidth, tooltipDelay, tooltipEdge, tooltipOffset } from './tokens.js'

// How long after a hint goes the next one shows at once rather than after the wait: Radix's own
// for the pointer, given here so that the keys follow the same rule.
const skipDelay = 300
const Shown = createContext(null)

// Whether the hint the keys bring should wait (#490): not while another is open or has just gone,
// as the pointer's. `shown` is the provider's record: { open, at }, `now` the clock's time.
export function hintWaits(shown, now) {
  return !shown.open && now - shown.at >= skipDelay
}

// Whether the keys brought the focus to `target`: a key came after the last press. Not
// :focus-visible: the system's WebKit withholds it from a focus the arrows move along a panel the
// pointer opened (#776), and gives it to the one a script puts in a panel a click opened (the narrow
// window's slider, which then took an Esc of its own).
export const broughtByKeys = target => keysLast(target.ownerDocument)

// The name of a button, after the old interface's wait (ui-tooltip-delay), in a dark bubble
// with a small point toward it (light on a dark board). It goes as the pointer leaves the
// button, as the old one does, rather than waiting for the pointer to reach it.
export function TooltipProvider({ children }) {
  const shown = useRef({ open: false, at: -Infinity })
  return h(Shown.Provider, { value: shown },
    h(T.Provider, { delayDuration: tooltipDelay, skipDelayDuration: skipDelay, disableHoverableContent: true }, children))
}

export function Tooltip({ content, side = 'top', unseen = true, children }) {
  const container = usePortalContainer()
  const shown = useContext(Shown)
  const [open, setOpen] = useState(false), [quiet, setQuiet] = useState(false)
  const timer = useRef(0), isOpen = useRef(false)
  useEffect(() => () => clearTimeout(timer.current), [])
  if (!content) return children
  const change = next => {
    clearTimeout(timer.current)
    if (next === isOpen.current) return
    isOpen.current = next
    if (shown) shown.current = { open: next, at: next ? shown.current.at : performance.now() }
    if (!next) setQuiet(false)
    setOpen(next)
  }
  const showOnPointer = () => { if (quiet) setQuiet(false) }
  // The keys bring the hint as the pointer does, after the wait unless another hint is open or has
  // just gone (an arrow moving along a row), as the old interface's (#490); Radix's own shows it
  // at once. Focus the keyboard did not bring (a panel focusing its first part after a click)
  // opens it unseen, as the old interface's does: nothing shows, but the next hint the pointer
  // finds shows at once (#439). The pointer on this one shows it, and so do the keys when they bring
  // the focus back (Esc closing the panel it opened with a click, #461). A part that is not a
  // button (the slider's thumb, `unseen: false`) opens nothing then, as the old one's, so that Esc
  // closes the panel it is in rather than its unseen hint (#451).
  const onFocus = event => {
    if (!broughtByKeys(event.currentTarget)) {
      if (unseen) setQuiet(true)
      else event.preventDefault()
      return
    }
    event.preventDefault()
    setQuiet(false)
    if (!shown || !hintWaits(shown.current, performance.now())) { change(true); return }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => change(true), tooltipDelay)
  }
  return h(T.Root, { open, onOpenChange: change },
    h(T.Trigger, { asChild: true, onFocus, onBlur: () => clearTimeout(timer.current), onPointerEnter: showOnPointer, onPointerMove: showOnPointer },
      children),
    h(T.Portal, { container },
      // The bubble stands ui-tooltip-offset off the button, and ui-tooltip-edge in from the window's
      // edge (the old one's beside the zoom at the bottom left, #442); Radix counts the point's height in.
      h(T.Content, {
        className: 'ui-tooltip', side, sideOffset: tooltipOffset - tooltipArrowHeight, collisionPadding: tooltipEdge, 'data-quiet': quiet || undefined,
      },
        content,
        h(T.Arrow, { className: 'ui-tooltip-arrow', width: tooltipArrowWidth, height: tooltipArrowHeight }))))
}
