import { createElement as h } from 'react'
import { Tooltip as T } from 'radix-ui'
import { usePortalContainer } from './portal.js'
import { tooltipArrowHeight, tooltipArrowWidth, tooltipDelay, tooltipOffset, windowGap } from './tokens.js'

// The name of a button, after the old interface's wait (ui-tooltip-delay), in a dark bubble
// with a small point toward it (light on a dark board).
export function TooltipProvider({ children }) {
  return h(T.Provider, { delayDuration: tooltipDelay }, children)
}

export function Tooltip({ content, side = 'top', children }) {
  const container = usePortalContainer()
  if (!content) return children
  return h(T.Root, null,
    h(T.Trigger, { asChild: true }, children),
    h(T.Portal, { container },
      // The bubble stands ui-tooltip-offset off the button; Radix counts the point's height in.
      h(T.Content, { className: 'ui-tooltip', side, sideOffset: tooltipOffset - tooltipArrowHeight, collisionPadding: windowGap },
        content,
        h(T.Arrow, { className: 'ui-tooltip-arrow', width: tooltipArrowWidth, height: tooltipArrowHeight }))))
}
