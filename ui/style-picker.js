import { createElement as h, useRef, useState } from 'react'
import { Toolbar as T } from 'radix-ui'
import { Icon, IconButton, Popover, ToolButton, panelOffset } from './kit/index.js'

const classes = (...names) => names.filter(Boolean).join(' ')

// A button in the style panel that opens a row of choices to its left, as the old panel's pickers
// (more fills, the vertical alignment, the shapes, the arrow's path and ends, the line's kind): the
// row level with the button, ui-panel-offset off the panel (`flush` against it), its cells those of
// the toolbar's more panel, four to a line if `grid`. The button shows `shown`, the cell
// `marked` has a tile; choosing one closes the row. `id` is the button's test id, each cell's is
// `${id}.${choice}`; `name` gives a cell's name, `icon` its icon; `group` names the row.
// The button is one of three: an icon (`small` for a small one), or, with `words`, the width of the
// panel with the words at its left and the icon at its right. `flip` mirrors the icons (an arrow's
// start).
export function StylePicker({
  panel, id, label, group = label, words, choices, shown, marked = shown, icon, name, onChoose, flush = false, grid = false, small = false, flip = false,
}) {
  const [open, setOpen] = useState(false)
  const [offset, setOffset] = useState(panelOffset)
  const button = useRef(null)
  const opened = next => {
    if (next && panel.current && button.current) {
      setOffset(button.current.getBoundingClientRect().left - panel.current.getBoundingClientRect().left + (flush ? 0 : panelOffset))
    }
    setOpen(next)
  }
  const look = { ref: button, label, 'data-testid': id, className: classes(words && 'ui-style-wide', flip && 'ui-style-flip') }
  const face = words ? [h('span', { key: 'words', className: 'ui-button-label ui-style-words' }, words), h(Icon, { key: 'icon', icon: icon(shown) })]
    : small ? null : h(Icon, { icon: icon(shown) })
  const trigger = h(T.Button, { asChild: true }, h(IconButton, { ...look, icon: small ? icon(shown) : undefined }, face))
  return h(Popover, {
    trigger, open, onOpenChange: opened, side: 'left', sideOffset: offset, className: classes('ui-style-more', flip && 'ui-style-flip'),
  }, h(T.Root, { className: classes('ui-style-more-row', grid && 'ui-style-more-grid'), orientation: 'horizontal', 'aria-label': group },
    choices.map(choice => h(T.Button, { key: choice, asChild: true }, h(ToolButton, {
      icon: icon(choice), label: name(choice), selected: null, tooltipSide: 'bottom', className: 'ui-tool-panel',
      'data-testid': `${id}.${choice}`, 'data-on': choice === marked || undefined, onClick: () => { setOpen(false); onChoose(choice) },
    })))))
}
