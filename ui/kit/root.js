import { createElement as h, useState } from 'react'
import { PortalContainer } from './portal.js'
import { TooltipProvider } from './tooltip.js'

// The interface's own root (#437): it carries the board's theme, so the parts and everything
// they open (menus, hints, dialogs) take the dark tokens on a dark board. What they open is
// placed inside it rather than at the end of the page, which has no theme of its own; the
// hints of all its buttons share one wait.
export function UiRoot({ theme = 'light', className, children, ...rest }) {
  const [element, setElement] = useState(null)
  return h('div', { ...rest, ref: setElement, className: className ? `ui-root ${className}` : 'ui-root', 'data-canvas-theme': theme },
    h(PortalContainer.Provider, { value: element }, h(TooltipProvider, null, children)))
}
