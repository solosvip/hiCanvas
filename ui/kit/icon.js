import { createElement as h } from 'react'
import { iconFrame, iconMarkup, svgAddress } from '../../renderer/icons.js'

// An icon's parts, [tag, attributes]: one of hiCanvas's own is the list itself; a lucide-react
// icon hands the same list, lucide's data (tools/ui-kit.test.mjs checks), to the element it makes.
export const partsOf = icon => {
  if (Array.isArray(icon)) return icon
  const parts = icon?.render?.({}, null)?.props?.iconNode
  if (!Array.isArray(parts)) throw new Error('An icon is Lucide\'s, or one drawn to its rules in renderer/icons.js.')
  return parts.map(([tag, { key, ...values }]) => [tag, values])
}
const masks = new WeakMap()
const maskOf = icon => {
  if (!masks.has(icon)) masks.set(icon, `url("${svgAddress(iconMarkup(partsOf(icon)))}")`)
  return masks.get(icon)
}

// React's names for the SVG attributes written with hyphens in an icon's list.
const camelCased = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]))
const frame = camelCased(iconFrame)

// An icon drawn as SVG itself rather than cut out as a mask: the old interface draws the product's
// own tools (标注 and the AI ones on the toolbar) so, and their edges are smoothed differently.
export const unmasked = icon => Object.freeze({ unmasked: icon })

// An icon (DESIGN.md「图标」) at the interface's two sizes: 18 on buttons, 15 in menus. It is a
// Lucide icon, or one of hiCanvas's own drawn to Lucide's rules (renderer/icons.js). It is drawn
// as the old interface draws its icons, the text's colour cut out by the icon as a mask, so that
// its edges are smoothed the same way: drawn as SVG itself, small rounds came out up to 22
// colour levels off the old ones (#439). One given through unmasked() is drawn as SVG.
export function Icon({ icon, small = false, strokeWidth }) {
  const className = small ? 'ui-icon ui-icon-small' : 'ui-icon'
  // No icon: its place kept empty, as the old menus keep a tick's on a row that is off (#458).
  if (icon == null) return h('span', { className: `${className} ui-icon-empty`, 'aria-hidden': true })
  if (icon?.unmasked) return svgIcon(icon.unmasked, className, strokeWidth)
  return h('span', { className, 'aria-hidden': true, style: { '--ui-icon-mask': maskOf(icon) } })
}

// `strokeWidth` thickens a Lucide icon's lines (the old 导出's tick, #443).
function svgIcon(icon, className, strokeWidth) {
  const props = { className: `${className} ui-icon-unmasked`, 'aria-hidden': true, focusable: false, ...(strokeWidth && { strokeWidth }) }
  if (!Array.isArray(icon)) return h(icon, props)
  return h('svg', { ...frame, xmlns: 'http://www.w3.org/2000/svg', width: 24, height: 24, ...props },
    icon.map(([tag, values], i) => h(tag, { key: i, ...camelCased(values) })))
}
