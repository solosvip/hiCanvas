import { createElement as h, useMemo, useRef } from 'react'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import {
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Circle, CircleDashed, Copy, TextAlignCenter, TextAlignEnd,
  TextAlignStart,
} from 'lucide-react'
import {
  ColorSwatch, DashDotted, DashDraw, FillFill, FillLinedFill, FillNone, FillPattern, FillSolid, SizeExtraLarge, SizeLarge, SizeMedium, SizeSmall,
} from '../renderer/icons.js'
import { canvasFontStyle, colorPaint } from '../renderer/geometry.js'
import { Icon, IconButton } from './kit/index.js'
import { OpacitySlider } from './opacity-slider.js'
import { alignRow, panelStyles } from './style-panel-model.js'
import { StylePicker } from './style-picker.js'
import { press } from './row-button.js'
import { uiText } from './text.js'

const text = uiText.stylePanel
const icons = Object.freeze({
  fill: { none: FillNone, semi: Copy, solid: FillSolid, pattern: FillPattern, 'lined-fill': FillLinedFill, fill: FillFill },
  dash: { draw: DashDraw, dashed: CircleDashed, dotted: DashDotted, solid: Circle },
  size: { s: SizeSmall, m: SizeMedium, l: SizeLarge, xl: SizeExtraLarge },
  align: { start: TextAlignStart, middle: TextAlignCenter, end: TextAlignEnd },
  verticalAlign: { start: AlignVerticalJustifyStart, middle: AlignVerticalJustifyCenter, end: AlignVerticalJustifyEnd },
})
const words = Object.freeze({
  color: text.colors, fill: text.fills, dash: text.dashes, size: text.sizes, font: text.fonts, align: text.aligns, verticalAlign: text.verticalAligns,
})
// The fills in the row; the others are in the menu of more fills, whose button shows the one in use,
// or else the first of them.
const rowFills = ['none', 'semi', 'solid']
const moreFills = ['pattern', 'lined-fill', 'fill']
const name = (key, choice) => `${text[key]} — ${words[key][choice]}`
// A press with the pointer leaves the focus where it was, with the board, as the old panel's does.
const keepFocus = event => event.preventDefault()
const iconFace = key => choice => h(Icon, { icon: icons[key][choice] })
// A font's button shows a sample in that font, as the board draws it.
const fontFace = font => h('span', { className: 'ui-style-font', style: canvasFontStyle(font) }, text.fontSample)

// A row of choices for one style, one stop for Tab with the arrows moving along it, the one in use
// on and none while the chosen differ; `face` draws a choice in its button, `paint` gives its colour
// (a swatch's), `extra` follows them in the row.
function Choices({ styleKey, choices, value, onChoose, className = 'ui-style-row', face = iconFace(styleKey), paint = () => null, extra = null }) {
  return h(T.Root, { className, orientation: 'horizontal', 'aria-label': text[styleKey] },
    h(T.ToggleGroup, { type: 'single', className: 'ui-style-choices', value: value ?? '', onValueChange: next => { if (next) onChoose(next) } },
      choices.map(choice => h(T.ToggleItem, { key: choice, value: choice, asChild: true },
        h(IconButton, {
          label: name(styleKey, choice), 'data-testid': `style.${styleKey}.${choice}`, onMouseDown: keepFocus, style: paint(choice) ?? undefined,
        }, face(choice))))),
    extra)
}

// The last of the alignment row: the vertical alignment's picker where the chosen have one, else
// (plain text only) its button greyed, as the old panel keeps it.
function VerticalAlign({ styles, panel, set }) {
  const style = styles.verticalAlign
  if (!style) {
    return h(T.Button, { asChild: true, disabled: true },
      h(IconButton, { label: text.verticalAlign, 'data-testid': 'vertical-align', disabled: true }, h(Icon, { icon: icons.verticalAlign.middle })))
  }
  const shown = style.value ?? 'middle'
  return h(StylePicker, {
    panel, id: 'style.verticalAlign', label: name('verticalAlign', shown), group: text.verticalAlign, choices: style.choices, shown,
    icon: choice => icons.verticalAlign[choice], name: choice => name('verticalAlign', choice), onChoose: set('verticalAlign'),
  })
}

// The style panel at the top right (#441), as the old one: shown while something chosen has styles
// or the tool in hand makes a shape with them. The colours in a grid of four and the opacity slider;
// the fill, the dash and the size; the font and the alignment: a section each, a line between them,
// with those rows that apply. Each choice changes the chosen, or else the styles the next shape is
// made with; `theme` paints the colours.
export function StylePanel({ interaction, theme, onError }) {
  const shown = useValue('style panel', () => JSON.stringify(panelStyles(interaction.getStyles(), interaction.state.get().toolId)), [interaction])
  const styles = useMemo(() => JSON.parse(shown), [shown])
  const panel = useRef(null)
  if (!Object.keys(styles).length) return null
  const change = patch => press(() => interaction.setStyles(patch), onError)
  const set = key => value => change({ [key]: value })
  const choices = (key, more = {}) => styles[key] && h(Choices, {
    key, styleKey: key, choices: styles[key].choices, value: styles[key].value, onChoose: set(key), ...more,
  })
  const align = alignRow(styles)
  const sections = [
    [
      choices('color', { className: 'ui-style-swatches', face: () => h(Icon, { icon: ColorSwatch }),
        paint: color => ({ color: colorPaint({ color }, theme).stroke }) }),
      styles.opacity && h(OpacitySlider, { key: 'opacity', choices: styles.opacity.choices, value: styles.opacity.value, onChoose: set('opacity') }),
    ],
    [
      choices('fill', { choices: rowFills, extra: h(StylePicker, {
        panel, id: 'style.fill-extra', label: text.moreFills, choices: moreFills,
        shown: moreFills.includes(styles.fill?.value) ? styles.fill.value : moreFills[0],
        icon: fill => icons.fill[fill], name: fill => name('fill', fill), onChoose: set('fill'),
      }) }),
      choices('dash'),
      choices('size'),
    ],
    [
      choices('font', { face: fontFace }),
      align && h(Choices, {
        key: 'align', styleKey: 'align', choices: align.choices, value: align.value, onChoose: value => change(align.patch(value)),
        extra: h(VerticalAlign, { styles, panel, set }),
      }),
    ],
  ].map(parts => parts.filter(Boolean)).filter(parts => parts.length)
  return h('div', { className: 'ui-style-panel', ref: panel, 'data-testid': 'style.panel', role: 'region', 'aria-label': text.name },
    sections.map((parts, i) => h('div', { key: i, className: 'ui-style-section' }, parts)))
}
