import { createElement as h, useEffect, useState } from 'react'
import { PortalContainer } from './portal.js'
import { TooltipProvider } from './tooltip.js'

// Whether a key down brings the focus rings back, as the old interface's on 2026-12-05 (#459):
// Tab anywhere, ↑ and ↓ only with the focus in the interface (on the board they move shapes),
// and ⌘Enter (the old one's key for the focus in the style panel, I05, which in it moves nothing).
export const showsFocusRings = (event, root) => event.key === 'Tab' || ['ArrowUp', 'ArrowDown'].includes(event.key) && root.contains(event.target)
  || event.key === 'Enter' && Boolean(event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey

// Keys that move nothing by themselves: held with a press, or the start of a shortcut.
const modifiers = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])

// Which the page had last, a press or a key, kept on the document for every window of it, those
// outside the root too (#763): after a press the page draws no ring at all (kit.css). WebKit rings
// what a window focuses as it opens, though the mouse opened it; Chromium, as the old app, does not.
// ⌘, ⌃ and ⌥ with a key leave it, as Chromium does, but ⌘Enter, which rings (showsFocusRings).
// Returns what stops watching.
export function watchPresses(document) {
  const press = () => document.documentElement.setAttribute('data-hc-pressed', '')
  const key = event => {
    if (modifiers.has(event.key) || (event.metaKey || event.ctrlKey || event.altKey) && event.key !== 'Enter') return
    document.documentElement.removeAttribute('data-hc-pressed')
  }
  const first = { capture: true }
  document.addEventListener('pointerdown', press, first); document.addEventListener('keydown', key, first)
  return () => { document.removeEventListener('pointerdown', press, first); document.removeEventListener('keydown', key, first) }
}

// The interface's own root (#437): it carries the board's theme, so the parts and everything
// they open (menus, hints, dialogs) take the dark tokens on a dark board. What they open is
// placed inside it rather than at the end of the page, which has no theme of its own; the
// hints of all its buttons share one wait. The parts' focus rings show only while the keys are
// moving the focus (ui-focus-rings): none at first, none after a press, back with
// showsFocusRings, so a dialog that puts the focus on its close button rings it only then.
export function UiRoot({ theme = 'light', className, children, ...rest }) {
  const [element, setElement] = useState(null), [rings, setRings] = useState(false)
  useEffect(() => {
    const document = element?.ownerDocument
    if (!document) return undefined
    const press = () => setRings(false), key = event => { if (showsFocusRings(event, element)) setRings(true) }
    const stop = watchPresses(document)
    document.addEventListener('pointerdown', press, true); document.addEventListener('keydown', key, true)
    return () => { stop(); document.removeEventListener('pointerdown', press, true); document.removeEventListener('keydown', key, true) }
  }, [element])
  const classes = ['ui-root', className, rings && 'ui-focus-rings'].filter(Boolean).join(' ')
  return h('div', { ...rest, ref: setElement, className: classes, 'data-canvas-theme': theme },
    h(PortalContainer.Provider, { value: element }, h(TooltipProvider, null, children)))
}
