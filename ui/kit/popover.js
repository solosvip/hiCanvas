import { createElement as h } from 'react'
import { Popover as P } from 'radix-ui'
import { usePortalContainer } from './portal.js'
import { panelOffset, windowGap } from './tokens.js'

// A panel opened from `trigger` (one element), above it and centred on it by default, in the
// menus' look (#438: the toolbar's more tools), or `bare` for one whose content has its own look.
// `onCloseAutoFocus` may keep the focus where a choice in the panel put it rather than back on the
// trigger.
export function Popover({ trigger, children, open, onOpenChange, side = 'top', align = 'center', bare = false, className, ...props }) {
  const container = usePortalContainer()
  const look = [!bare && 'ui-menu', className].filter(Boolean).join(' ') || undefined
  return h(P.Root, { open, onOpenChange },
    h(P.Trigger, { asChild: true }, trigger),
    h(P.Portal, { container },
      h(P.Content, { side, align, sideOffset: panelOffset, collisionPadding: windowGap, ...props, className: look }, children)))
}
