import { createElement as h } from 'react'
import { iconFrame } from './icons.js'

// An icon of Lucide's form (DESIGN.md「图标」) as React SVG, drawn in the frame all icons
// share. Size, placement and paint come in props.
const reactName = name => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
const props = attributes => Object.fromEntries(Object.entries(attributes).map(([name, value]) => [reactName(name), value]))
const frame = { ...props(iconFrame), 'aria-hidden': true }
const part = ([tag, attributes], index) => h(tag, { key: index, ...props(attributes) })

// The caller's attributes come first, in their order; the frame fills in the rest.
export function Icon({ icon, ...given }) {
  const attributes = { ...given }
  for (const [name, value] of Object.entries(frame)) if (!(name in attributes)) attributes[name] = value
  return h('svg', attributes, icon.map(part))
}
