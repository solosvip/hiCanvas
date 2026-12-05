import { createElement as h } from 'react'
import { iconFrame } from '../../renderer/icons.js'

// React's names for the SVG attributes written with hyphens in an icon's list.
const camelCased = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]))
const frame = camelCased(iconFrame)

// An icon (DESIGN.md「图标」) at the interface's two sizes: 18 on buttons, 15 in menus. It is a
// Lucide icon, or one of hiCanvas's own drawn to Lucide's rules (renderer/icons.js), a list of
// [tag, attributes] in the same frame.
export function Icon({ icon, small = false }) {
  const className = small ? 'ui-icon ui-icon-small' : 'ui-icon'
  if (!Array.isArray(icon)) return h(icon, { className, 'aria-hidden': true, focusable: false })
  return h('svg', { ...frame, xmlns: 'http://www.w3.org/2000/svg', width: 24, height: 24, className, 'aria-hidden': true, focusable: false },
    icon.map(([tag, values], i) => h(tag, { key: i, ...camelCased(values) })))
}
