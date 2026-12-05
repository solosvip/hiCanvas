import { createElement as h } from 'react'
import { Tooltip as T } from 'radix-ui'
import { usePortalContainer } from './portal.js'
import { tooltipArrowHeight, tooltipArrowWidth, tooltipDelay, tooltipEdge, tooltipOffset } from './tokens.js'

// The name of a button, after the old interface's wait (ui-tooltip-delay), in a dark bubble
// with a small point toward it (light on a dark board). It goes as the pointer leaves the
// button, as the old one does, rather than waiting for the pointer to reach it.
export function TooltipProvider({ children }) {
  return h(T.Provider, { delayDuration: tooltipDelay, disableHoverableContent: true }, children)
}

export function Tooltip({ content, side = 'top', children }) {
  const container = usePortalContainer()
  if (!content) return children
  return h(T.Root, null,
    // Focus the keyboard did not bring (a panel focusing its first part after a click) shows no hint.
    h(T.Trigger, { asChild: true, onFocus: event => { if (!event.currentTarget.matches?.(':focus-visible')) event.preventDefault() } }, children),
    h(T.Portal, { container },
      // The bubble stands ui-tooltip-offset off the button, and ui-tooltip-edge in from the window's
      // edge (the old one's beside the zoom at the bottom left, #442); Radix counts the point's height in.
      h(T.Content, { className: 'ui-tooltip', side, sideOffset: tooltipOffset - tooltipArrowHeight, collisionPadding: tooltipEdge },
        content,
        h(T.Arrow, { className: 'ui-tooltip-arrow', width: tooltipArrowWidth, height: tooltipArrowHeight }))))
}
