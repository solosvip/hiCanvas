import { createElement as h } from 'react'

// A Lucide icon (DESIGN.md「图标」) at the interface's two sizes: 18 on buttons, 15 in menus.
export function Icon({ icon, small = false }) {
  return h(icon, { className: small ? 'ui-icon ui-icon-small' : 'ui-icon', 'aria-hidden': true, focusable: false })
}
