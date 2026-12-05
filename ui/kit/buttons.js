import { createElement as h, forwardRef } from 'react'
import { Icon } from './icon.js'
import { formatShortcut } from './kbd.js'
import { Tooltip } from './tooltip.js'

const withShortcut = (label, shortcut) => shortcut ? `${label} — ${formatShortcut(shortcut)}` : label
const classes = (...names) => names.filter(Boolean).join(' ')

// A tool on a toolbar: 48 square, a tile of 40 behind its icon that shows faintly while it is
// hovered or pressed and turns the selection blue, with a white icon, while it is the tool.
// Words after the icon (`children`) widen it; such a tool says its name as the button's own
// title rather than in a hint (`tooltip: false`), as the old one does. One that is not a tool to
// choose (it opens a panel) is `selected: null`, neither chosen nor not.
export const ToolButton = forwardRef(function ToolButton({
  icon, label, shortcut, selected = false, tooltip = true, tooltipSide = 'top', className, children, ...rest
}, ref) {
  const name = withShortcut(label, shortcut)
  const button = h('button', {
    ...rest, ref, type: 'button', draggable: false, className: classes('ui-tool', children != null && 'ui-tool-labelled', className),
    'aria-label': name, 'aria-pressed': selected ?? undefined, 'data-selected': selected || undefined, title: tooltip ? undefined : name,
  }, h(Icon, { icon }), children != null && h('span', { className: 'ui-tool-label' }, children))
  return tooltip ? h(Tooltip, { content: name, side: tooltipSide }, button) : button
})

// A button of 40 with a tile of 32 and a small icon, as in the row at the top left; disabled it is
// greyed and shows no tile. One that says its name as its own title rather than in a hint is
// `tooltip: false`, as the old main menu's button does.
export const IconButton = forwardRef(function IconButton({
  icon, label, shortcut, tooltip = true, tooltipSide = 'bottom', className, children, ...rest
}, ref) {
  const name = withShortcut(label, shortcut)
  const button = h('button', {
    ...rest, ref, type: 'button', draggable: false, className: classes('ui-button', className), 'aria-label': name, title: tooltip ? undefined : name,
  }, icon && h(Icon, { icon, small: true }), children)
  return tooltip ? h(Tooltip, { content: rest.disabled ? null : name, side: tooltipSide }, button) : button
})
