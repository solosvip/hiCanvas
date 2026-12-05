import { createElement as h, forwardRef } from 'react'
import { Icon } from './icon.js'
import { formatShortcut } from './kbd.js'
import { Tooltip } from './tooltip.js'

const named = (label, shortcut) => shortcut ? `${label} — ${formatShortcut(shortcut)}` : label
const classes = (...names) => names.filter(Boolean).join(' ')

// A tool on a toolbar: 48 square, a tile of 40 behind its icon that shows faintly while it is
// hovered or pressed and turns the selection blue, with a white icon, while it is the tool.
export const ToolButton = forwardRef(function ToolButton({ icon, label, shortcut, selected = false, tooltipSide = 'top', className, ...rest }, ref) {
  const name = named(label, shortcut)
  return h(Tooltip, { content: name, side: tooltipSide },
    h('button', {
      ...rest, ref, type: 'button', draggable: false, className: classes('ui-tool', className),
      'aria-label': name, 'aria-pressed': selected, 'data-selected': selected || undefined,
    }, h(Icon, { icon })))
})

// A button of 40 with a tile of 32 and a small icon, as in the row at the top left; disabled it is
// greyed and shows no tile.
export const IconButton = forwardRef(function IconButton({ icon, label, shortcut, tooltipSide = 'bottom', className, children, ...rest }, ref) {
  const name = named(label, shortcut)
  return h(Tooltip, { content: rest.disabled ? null : name, side: tooltipSide },
    h('button', { ...rest, ref, type: 'button', draggable: false, className: classes('ui-button', className), 'aria-label': name },
      icon && h(Icon, { icon, small: true }), children))
})
