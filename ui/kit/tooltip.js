import { createElement as h, useState } from 'react'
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
  const [quiet, setQuiet] = useState(false)
  if (!content) return children
  const showOnPointer = () => { if (quiet) setQuiet(false) }
  return h(T.Root, { onOpenChange: open => { if (!open) setQuiet(false) } },
    // Focus the keyboard did not bring (a panel focusing its first part after a click) opens the
    // hint unseen, as the old interface's does: nothing shows, but the next hint the pointer finds
    // shows at once (#439). The pointer on this one shows it.
    h(T.Trigger, { asChild: true, onFocus: event => { if (!event.currentTarget.matches?.(':focus-visible')) setQuiet(true) },
      onPointerEnter: showOnPointer, onPointerMove: showOnPointer }, children),
    h(T.Portal, { container },
      // The bubble stands ui-tooltip-offset off the button, and ui-tooltip-edge in from the window's
      // edge (the old one's beside the zoom at the bottom left, #442); Radix counts the point's height in.
      h(T.Content, {
        className: 'ui-tooltip', side, sideOffset: tooltipOffset - tooltipArrowHeight, collisionPadding: tooltipEdge, 'data-quiet': quiet || undefined,
      },
        content,
        h(T.Arrow, { className: 'ui-tooltip-arrow', width: tooltipArrowWidth, height: tooltipArrowHeight }))))
}
