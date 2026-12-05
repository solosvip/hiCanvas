import { createElement as h, useMemo, useRef, useState } from 'react'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import { Circle, CircleDashed, Copy } from 'lucide-react'
import {
  ColorSwatch, DashDotted, DashDraw, FillFill, FillLinedFill, FillNone, FillPattern, FillSolid, SizeExtraLarge, SizeLarge, SizeMedium, SizeSmall,
} from '../renderer/icons.js'
import { colorPaint } from '../renderer/geometry.js'
import { Icon, IconButton, Popover, ToolButton, panelOffset } from './kit/index.js'
import { OpacitySlider } from './opacity-slider.js'
import { panelStyles } from './style-panel-model.js'
import { press } from './row-button.js'
import { uiText } from './text.js'

const text = uiText.stylePanel
const icons = Object.freeze({
  fill: { none: FillNone, semi: Copy, solid: FillSolid, pattern: FillPattern, 'lined-fill': FillLinedFill, fill: FillFill },
  dash: { draw: DashDraw, dashed: CircleDashed, dotted: DashDotted, solid: Circle },
  size: { s: SizeSmall, m: SizeMedium, l: SizeLarge, xl: SizeExtraLarge },
})
const words = Object.freeze({ color: text.colors, fill: text.fills, dash: text.dashes, size: text.sizes })
// The fills in the row; the others are in the menu of more fills, whose button shows the one in use,
// or else the first of them.
const rowFills = ['none', 'semi', 'solid']
const moreFills = ['pattern', 'lined-fill', 'fill']
const name = (key, choice) => `${text[key]} — ${words[key][choice]}`
// A press with the pointer leaves the focus where it was, with the board, as the old panel's does.
const keepFocus = event => event.preventDefault()

// A row of choices for one style, one stop for Tab with the arrows moving along it, the one in use
// on and none while the chosen differ; `paint` gives a choice's colour (a swatch's), `extra` follows
// them in the row.
function Choices({
  styleKey, choices, value, onChoose, className = 'ui-style-row', icon = choice => icons[styleKey][choice], paint = () => null, extra = null,
}) {
  return h(T.Root, { className, orientation: 'horizontal', 'aria-label': text[styleKey] },
    h(T.ToggleGroup, { type: 'single', className: 'ui-style-choices', value: value ?? '', onValueChange: next => { if (next) onChoose(next) } },
      choices.map(choice => h(T.ToggleItem, { key: choice, value: choice, asChild: true },
        h(IconButton, {
          label: name(styleKey, choice), 'data-testid': `style.${styleKey}.${choice}`, onMouseDown: keepFocus, style: paint(choice) ?? undefined,
        }, h(Icon, { icon: icon(choice) }))))),
    extra)
}

// The button for the fills not in the row, showing the one in use or the first, and its menu: a row
// of them to the left of the panel, ui-panel-offset off it, level with the button.
function MoreFills({ value, panel, onChoose }) {
  const [open, setOpen] = useState(false)
  const [offset, setOffset] = useState(panelOffset)
  const button = useRef(null)
  const shown = moreFills.includes(value) ? value : moreFills[0]
  const opened = next => {
    if (next && panel.current && button.current) {
      setOffset(button.current.getBoundingClientRect().left - panel.current.getBoundingClientRect().left + panelOffset)
    }
    setOpen(next)
  }
  const trigger = h(T.Button, { asChild: true },
    h(IconButton, { ref: button, label: text.moreFills, 'data-testid': 'style.fill-extra' }, h(Icon, { icon: icons.fill[shown] })))
  return h(Popover, { trigger, open, onOpenChange: opened, side: 'left', sideOffset: offset, className: 'ui-style-more' },
    h(T.Root, { className: 'ui-style-more-row', orientation: 'horizontal', 'aria-label': text.moreFills },
      moreFills.map(fill => h(T.Button, { key: fill, asChild: true }, h(ToolButton, {
        icon: icons.fill[fill], label: name('fill', fill), selected: null, tooltipSide: 'bottom', className: 'ui-tool-panel',
        'data-testid': `style.fill-extra.${fill}`, 'data-on': fill === shown || undefined, onClick: () => { setOpen(false); onChoose(fill) },
      })))))
}

// The style panel at the top right (#441), as the old one: shown while something chosen has styles
// or the tool in hand makes a shape with them. The colours in a grid of four and the opacity slider,
// a line, then a row each for the fill, the dash and the size, those that apply. Each choice changes
// the chosen, or else the styles the next shape is made with; `theme` paints the colours.
export function StylePanel({ interaction, theme, onError }) {
  const shown = useValue('style panel', () => JSON.stringify(panelStyles(interaction.getStyles(), interaction.state.get().toolId)), [interaction])
  const styles = useMemo(() => JSON.parse(shown), [shown])
  const panel = useRef(null)
  if (!Object.keys(styles).length) return null
  const set = key => value => press(() => interaction.setStyles({ [key]: value }), onError)
  const choices = key => styles[key] && h(Choices, { key, styleKey: key, choices: styles[key].choices, value: styles[key].value, onChoose: set(key) })
  const fill = styles.fill && h(Choices, {
    key: 'fill', styleKey: 'fill', choices: rowFills, value: styles.fill.value, onChoose: set('fill'),
    extra: h(MoreFills, { value: styles.fill.value, panel, onChoose: set('fill') }),
  })
  const first = [
    styles.color && h(Choices, {
      key: 'color', styleKey: 'color', choices: styles.color.choices, value: styles.color.value, onChoose: set('color'), className: 'ui-style-swatches',
      icon: () => ColorSwatch, paint: color => ({ color: colorPaint({ color }, theme).stroke }),
    }),
    styles.opacity && h(OpacitySlider, { key: 'opacity', choices: styles.opacity.choices, value: styles.opacity.value, onChoose: set('opacity') }),
  ].filter(Boolean)
  const rows = [fill, choices('dash'), choices('size')].filter(Boolean)
  return h('div', { className: 'ui-style-panel', ref: panel, 'data-testid': 'style.panel', role: 'region', 'aria-label': text.name },
    first.length > 0 && h('div', { className: 'ui-style-section' }, first),
    rows.length > 0 && h('div', { className: 'ui-style-section' }, rows))
}
