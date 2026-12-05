import { createElement as h } from 'react'
import { Popover as P } from 'radix-ui'
import { usePortalContainer } from './portal.js'
import { panelOffset, windowGap } from './tokens.js'

// A panel opened from `trigger` (one element), above it and centred on it by default, in the
// menus' look (#438: the toolbar's more tools). `onCloseAutoFocus` may keep the focus where a
// choice in the panel put it rather than back on the trigger.
export function Popover({ trigger, children, open, onOpenChange, side = 'top', align = 'center', className, ...props }) {
  const container = usePortalContainer()
  return h(P.Root, { open, onOpenChange },
    h(P.Trigger, { asChild: true }, trigger),
    h(P.Portal, { container },
      h(P.Content, { side, align, sideOffset: panelOffset, collisionPadding: windowGap, ...props, className: className ? `ui-menu ${className}` : 'ui-menu' },
        children)))
}
