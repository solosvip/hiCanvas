import { createElement as h, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Ellipsis } from 'lucide-react'
import { colorPaint } from '../renderer/geometry.js'
import { Icon, Popover } from './kit/index.js'
import { StylePanel } from './style-panel.js'
import { useUiText } from './language.js'


// The colour the button shows: under the select tool the chosen's, or 'mixed' while they differ;
// with nothing chosen that has a colour, or another tool in hand, the one the next shape is drawn
// with, as the panel it opens shows (#435, as the old one's).
export function shownColor(styles, toolId) {
  const color = toolId === 'select' ? styles.styles.color : null
  return color?.state === 'mixed' ? 'mixed' : color?.value ?? styles.next.color
}

// As the panel opens the focus goes to its opacity slider, or to the panel itself while it shows
// nothing, as the old one's does.
const focusSlider = event => {
  event.preventDefault()
  const target = event.target.querySelector('[role="slider"]') ?? event.target
  target.focus()
}

// In a narrow window (#451) the style panel opens from a button on a card of its own beside the
// toolbar, as the old one's: the button is drawn in the colour in use, a square of it, or … while
// the chosen differ (in the colour the next shape takes), and opens the same panel above it, flush
// with its right edge; it says its name as its own title, not in a hint. `theme` paints the colour.
export function StyleButton({ interaction, theme, onError }) {
  const text = useUiText().stylePanel
  const shown = useValue('style button colour', () => {
    const styles = interaction.getStyles()
    return JSON.stringify([shownColor(styles, interaction.state.get().toolId), styles.next.color])
  }, [interaction])
  const [color, next] = JSON.parse(shown)
  const [open, setOpen] = useState(false)
  const face = color === 'mixed' ? h(Icon, { icon: Ellipsis }) : h('span', { className: 'ui-style-card-swatch' })
  const trigger = h('button', {
    type: 'button', className: 'ui-tool ui-style-card-button', title: text.name, 'aria-label': text.name, 'data-testid': 'mobile-styles.button',
    style: { color: colorPaint({ color: color === 'mixed' ? next : color }, theme).stroke },
  }, face)
  return h('div', { className: 'ui-style-card' },
    h(Popover, { trigger, open, onOpenChange: setOpen, align: 'end', bare: true, className: 'ui-style-popover', onOpenAutoFocus: focusSlider },
      h(StylePanel, { interaction, theme, onError })))
}
