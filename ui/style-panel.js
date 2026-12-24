import { createElement as h, useMemo, useRef } from 'react'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import { ColorSwatch } from '../renderer/icons.js'
import { canvasFontStyle, colorPaint } from '../renderer/geometry.js'
import { Icon, IconButton } from './kit/index.js'
import { AiFrameSize } from './ai-frame-size.js'
import { OpacitySlider } from './opacity-slider.js'
import { alignRow, panelStyles } from './style-panel-model.js'
import { styleIcons as icons } from './style-icons.js'
import { StylePicker } from './style-picker.js'
import { press } from './after-close.js'
import { useUiText } from './language.js'

// The fills in the row; the others are in the menu of more fills, whose button shows the one in use,
// or else the first of them.
const rowFills = ['none', 'semi', 'solid']
const moreFills = ['pattern', 'lined-fill', 'fill']
// A press with the pointer leaves the focus where it was, with the board, as the old panel's does.
const keepFocus = event => event.preventDefault()
const iconFace = key => choice => h(Icon, { icon: icons[key][choice] })
// A font's button shows a sample (`sample`) in that font, as the board draws it.
const fontFace = sample => font => h('span', { className: 'ui-style-font', style: canvasFontStyle(font) }, sample)

// The panel's words in the 界面语言: each group's name (`text`), and a control's by its group and its
// choice, as 「颜色 — 蓝色」 (`name`); the shapes not on the toolbar by their own, the others as there.
function useStyleWords() {
  const all = useUiText()
  if (!styleWords.has(all)) styleWords.set(all, wordsOfStyles(all))
  return styleWords.get(all)
}
// Each table's, made once.
const styleWords = new WeakMap()
function wordsOfStyles(all) {
  const text = all.stylePanel
  const words = {
    color: text.colors, fill: text.fills, dash: text.dashes, size: text.sizes, font: text.fonts, align: text.aligns, verticalAlign: text.verticalAligns,
    geo: { ...all.tools, ...text.geos }, arrowKind: text.arrowKinds, arrowheadStart: text.heads, arrowheadEnd: text.heads,
    spline: text.splines,
  }
  return { text, name: (key, choice) => text.chosen(text[key], words[key][choice]) }
}

// A row of choices for one style, one stop for Tab with the arrows moving along it, the one in use
// on and none while the chosen differ; `face` draws a choice in its button, `paint` gives its colour
// (a swatch's), `extra` follows them in the row.
function Choices({ styleKey, choices, value, onChoose, className = 'ui-style-row', face = iconFace(styleKey), paint = () => null, extra = null }) {
  const { text, name } = useStyleWords()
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
  const { text, name } = useStyleWords()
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

// A picker for one style whose button names it: the width of the panel, its name at the left, the
// icon of the one in use at the right (the first while the chosen differ), in a row of its own.
// Its test id is the old one's.
function Wide({ styleKey, id = styleKey, style, panel, set, grid = false }) {
  const { text, name } = useStyleWords()
  const shown = style.value ?? style.choices[0]
  return h(T.Root, { className: 'ui-style-row', orientation: 'horizontal', 'aria-label': text[styleKey] }, h(StylePicker, {
    panel, id: `style.${id}`, label: name(styleKey, shown), group: text[styleKey], words: text[styleKey], choices: style.choices, shown,
    marked: style.value, icon: choice => icons[styleKey][choice], name: choice => name(styleKey, choice), onChoose: set(styleKey),
    flush: true, grid,
  }))
}

// The arrow's two ends: their name, then a small button each opening the eight ends, the start's
// mirrored; none is marked, as in the old panel.
function Heads({ styles, panel, set }) {
  const { text, name } = useStyleWords()
  const end = key => styles[key] && h(StylePicker, {
    key, panel, id: `style.${key}`, label: name(key, styles[key].value ?? 'none'), group: text[key], choices: styles[key].choices,
    shown: styles[key].value ?? 'none', marked: null, icon: choice => icons[key][choice], name: choice => name(key, choice), onChoose: set(key),
    grid: true, small: true, flip: key === 'arrowheadStart',
  })
  return h('div', { className: 'ui-style-heads' }, h('span', { className: 'ui-button-label ui-style-words' }, text.arrowheads),
    h(T.Root, { className: 'ui-style-row', orientation: 'horizontal', 'aria-label': text.arrowheads }, end('arrowheadStart'), end('arrowheadEnd')))
}

// The style panel at the top right (#441), as the old one: shown while the tool in hand makes shapes
// with styles, hidden under the select tool (#435). The colours in a grid of four and the opacity
// slider; the fill, the dash and the size; the font and the alignment; the shape, or the arrow's path
// and ends, or the line's kind: a section each, a line between them, with those rows that apply;
// with one AI frame chosen, its size and proportion below them, the panel wider. Each choice changes
// the styles the next shape is made with, never the chosen; `theme` paints the colours. In 增强辅助功能
// 模式 (H25) each row of the first three sections has its name above it and the choices in use a
// ring, as in the old one; the last section's buttons already say theirs.
export function StylePanel({ interaction, theme, onError }) {
  const { text, name } = useStyleWords()
  const shown = useValue('style panel', () => JSON.stringify(panelStyles(interaction.getStyles(), interaction.state.get().toolId)), [interaction])
  const enhanced = useValue('enhanced accessibility', () => interaction.getPreferences().enhancedAccessibility, [interaction])
  const styles = useMemo(() => JSON.parse(shown), [shown])
  const panel = useRef(null)
  if (!Object.keys(styles).length) return null
  const titled = (key, row) => !row ? [] : enhanced ? [h('h3', { key: `${key}.heading`, className: 'ui-style-heading' }, text[key]), row] : [row]
  const change = patch => press(() => interaction.setNextStyles(patch), onError)
  const set = key => value => change({ [key]: value })
  const choices = (key, more = {}) => styles[key] && h(Choices, {
    key, styleKey: key, choices: styles[key].choices, value: styles[key].value, onChoose: set(key), ...more,
  })
  const align = alignRow(styles)
  const sections = [
    [
      ...titled('color', choices('color', { className: 'ui-style-swatches', face: () => h(Icon, { icon: ColorSwatch }),
        paint: color => ({ color: colorPaint({ color }, theme).stroke }) })),
      ...titled('opacity', styles.opacity
        && h(OpacitySlider, { key: 'opacity', choices: styles.opacity.choices, value: styles.opacity.value, onChoose: set('opacity') })),
    ],
    [
      ...titled('fill', choices('fill', { choices: rowFills, extra: h(StylePicker, {
        panel, id: 'style.fill-extra', label: text.moreFills, choices: moreFills,
        shown: moreFills.includes(styles.fill?.value) ? styles.fill.value : moreFills[0],
        icon: fill => icons.fill[fill], name: fill => name('fill', fill), onChoose: set('fill'),
      }) })),
      ...titled('dash', choices('dash')),
      ...titled('size', choices('size')),
    ],
    [
      ...titled('font', choices('font', { face: fontFace(text.fontSample) })),
      ...titled('align', align && h(Choices, {
        key: 'align', styleKey: 'align', choices: align.choices, value: align.value, onChoose: value => change(align.patch(value)),
        extra: h(VerticalAlign, { styles, panel, set }),
      })),
    ],
    [
      styles.geo && h(Wide, { key: 'geo', styleKey: 'geo', style: styles.geo, panel, set, grid: true }),
      styles.arrowKind && h(Wide, { key: 'arrowKind', styleKey: 'arrowKind', id: 'arrow-kind', style: styles.arrowKind, panel, set }),
      (styles.arrowheadStart || styles.arrowheadEnd) && h(Heads, { key: 'heads', styles, panel, set }),
      styles.spline && h(Wide, { key: 'spline', styleKey: 'spline', style: styles.spline, panel, set }),
    ],
  ].map(parts => parts.filter(Boolean)).filter(parts => parts.length)
  return h('div', {
    className: 'ui-style-panel', ref: panel, 'data-testid': 'style.panel', role: 'region', 'aria-label': text.name, 'data-enhanced': enhanced || undefined,
  },
    sections.map((parts, i) => h('div', { key: i, className: 'ui-style-section' }, parts)), h(AiFrameSize, { interaction, onError }))
}
