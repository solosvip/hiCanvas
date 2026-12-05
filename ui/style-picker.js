import { createElement as h, useRef, useState } from 'react'
import { Toolbar as T } from 'radix-ui'
import { Icon, IconButton, Popover, ToolButton, panelOffset } from './kit/index.js'

// A button in the style panel that opens a row of choices to its left, as the old panel's pickers
// (more fills, the vertical alignment): the row ui-panel-offset off the panel, level with the
// button, its cells those of the toolbar's more panel. The button and the cell `shown` show the
// choice in use (or a stand-in); choosing one closes the row. `id` is the button's test id, each
// cell's is `${id}.${choice}`; `name` gives a cell's name, `icon` its icon; `group` names the row.
export function StylePicker({ panel, id, label, group = label, choices, shown, icon, name, onChoose }) {
  const [open, setOpen] = useState(false)
  const [offset, setOffset] = useState(panelOffset)
  const button = useRef(null)
  const opened = next => {
    if (next && panel.current && button.current) {
      setOffset(button.current.getBoundingClientRect().left - panel.current.getBoundingClientRect().left + panelOffset)
    }
    setOpen(next)
  }
  const trigger = h(T.Button, { asChild: true },
    h(IconButton, { ref: button, label, 'data-testid': id }, h(Icon, { icon: icon(shown) })))
  return h(Popover, { trigger, open, onOpenChange: opened, side: 'left', sideOffset: offset, className: 'ui-style-more' },
    h(T.Root, { className: 'ui-style-more-row', orientation: 'horizontal', 'aria-label': group },
      choices.map(choice => h(T.Button, { key: choice, asChild: true }, h(ToolButton, {
        icon: icon(choice), label: name(choice), selected: null, tooltipSide: 'bottom', className: 'ui-tool-panel',
        'data-testid': `${id}.${choice}`, 'data-on': choice === shown || undefined, onClick: () => { setOpen(false); onChoose(choice) },
      })))))
}
