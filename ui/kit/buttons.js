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
// `tooltip: false`, as the old main menu's button does; `title` then gives a shorter one than the
// name, as the old 图片结果 (本画板的图片结果) has (#446).
export const IconButton = forwardRef(function IconButton({
  icon, label, shortcut, tooltip = true, tooltipSide = 'bottom', title, className, children, ...rest
}, ref) {
  const name = withShortcut(label, shortcut)
  const button = h('button', {
    ...rest, ref, type: 'button', draggable: false, className: classes('ui-button', className), 'aria-label': name, title: tooltip ? undefined : title ?? name,
  }, icon && h(Icon, { icon, small: true }), children)
  return tooltip ? h(Tooltip, { content: rest.disabled ? null : name, side: tooltipSide }, button) : button
})

// A button of words, ui-button high and as wide as they need with md either side, the tile behind
// them as an IconButton's; `tone` 'primary' (the selection blue) or 'danger' (red) colours them, as
// the old dialogs' 继续 and 清除. Disabled it is greyed and shows no tile. Several side by side
// overlap by their tiles' inset, as the old footer's.
export const TextButton = forwardRef(function TextButton({ tone, className, children, ...rest }, ref) {
  return h('button', { ...rest, ref, type: 'button', draggable: false, className: classes('ui-button', 'ui-text-button', className), 'data-tone': tone },
    h('span', { className: 'ui-text-button-words' }, children))
})

// A field to type in: ui-field high, the faint tile its ground, ui-field corners, md in from either
// side, the dialog's words (as the old 编辑链接's URL field).
export const TextField = forwardRef(function TextField({ className, ...rest }, ref) {
  return h('input', { type: 'text', ...rest, ref, className: classes('ui-field', className) })
})
