import { createElement as h, Fragment, useRef } from 'react'
import { useValue } from '@tldraw/state-react'
import { Blend } from 'lucide-react'
import { colorPaint } from '../../renderer/geometry.js'
import { ArrowheadTriangle, DashDotted, DashDraw, FillNone, FillSolid } from '../../renderer/icons.js'
import { Menu, Popover } from '../kit/index.js'
import { useAfterClose } from '../after-close.js'
import { styleIcons } from '../style-icons.js'
import { alignRow, orderedChoices } from '../style-panel-model.js'
import { orderedColours, styledParts } from './bar-model.js'
import { BarMenu, followed, line, LinkRow, More } from './bar-parts.js'
import { useStudioText } from './language.js'
import { Row, Rows, SubMenu } from './menu-parts.js'
import { Button } from './parts.js'
import { Swatches, Weights } from './swatches.js'

// The bar of drawn things and of words (#948): the styles what is chosen has, read and set as the
// style panel does, the chosen's own.

// The strokes drawn as strokes, as the approved prototype drew them.
const strokes = Object.freeze({
  solid: [['path', { d: 'M4 12h16' }]],
  dashed: [['path', { d: 'M3.5 12h4M10 12h4M16.5 12h4' }]],
  dotted: DashDotted,
  draw: DashDraw,
})
const splineIcons = Object.freeze({
  line: [['path', { d: 'M4 17 10 7l4 8 6-9' }]],
  cubic: [['path', { d: 'M4 17C7 5 10 6 12.5 11.5S18 16 20 6' }]],
})
const fillIcons = Object.freeze({ none: FillNone, solid: FillSolid })
const rainbow = ['red', 'yellow', 'green', 'blue', 'violet', 'red']

// Each style the chosen have, with its choices and the value they share (none where they differ).
function useStyles(interaction) {
  const shown = useValue('studio bar styles', () => {
    const { styles } = interaction.getStyles()
    const had = Object.entries(styles).filter(([, style]) => style.state !== 'unsupported')
    return JSON.stringify({
      theme: interaction.state.get().theme,
      styles: Object.fromEntries(had.map(([key, style]) => [key, { choices: orderedChoices(key, style.choices), value: style.value ?? null }])),
    })
  }, [interaction])
  return JSON.parse(shown)
}

export function Styled({ interaction, type, written, ids, run, onError }) {
  const text = useStudioText().bar
  const { styles, theme } = useStyles(interaction)
  const parts = styledParts(type, written)
  const set = patch => run(() => interaction.setStyles(patch))
  // Buttons side by side, one of them on: each choice of a style.
  const pick = (key, choices, icons, names) => choices.map(choice => h(Button, {
    key: choice, icon: icons[choice], label: names[choice], on: styles[key]?.value === choice, 'data-testid': `style.${key}.${choice}`,
    onClick: () => set({ [key]: choice }),
  }))
  const align = alignRow(styles)
  return h(Fragment, null,
    styles.color && h(Colour, { style: styles.color, theme, text, set }),
    parts.fill && styles.fill && pick('fill', ['none', 'solid'], fillIcons, text.fills),
    line('size'),
    parts.words && styles.font && h(Font, { style: styles.font, text, set }),
    styles.size && (parts.sizeMenu ? h(Sizes, { style: styles.size, text, set }) : h(Weights, {
      label: text.weight, choices: styles.size.choices, value: styles.size.value, names: text.weights, onPick: size => set({ size }),
    })),
    parts.align && align && h(Fragment, null, line('align'), align.choices.map(choice => h(Button, {
      key: choice, icon: styleIcons.align[choice], label: text.aligns[choice], on: align.value === choice, 'data-testid': `style.align.${choice}`,
      onClick: () => set(align.patch(choice)),
    }))),
    parts.dash && styles.dash && h(Fragment, null, line('dash'), pick('dash', ['solid', 'dashed', 'dotted', 'draw'], strokes, text.dashes)),
    parts.spline && styles.spline && h(Fragment, null, line('spline'), pick('spline', styles.spline.choices, splineIcons, text.splines)),
    parts.arrow && h(Fragment, null, line('arrows'), h(Arrows, { styles, text, set })),
    line('more'),
    h(Rest, { styles, parts, text, set, interaction, id: ids[0], onError }))
}

// The dot of the colour in use, every colour where they differ, and the palette it opens.
function Colour({ style, theme, text, set }) {
  const paint = color => colorPaint({ color }, theme).stroke
  return h(Popover, {
    side: 'top', className: 'st-colour-pop', updatePositionStrategy: 'always',
    trigger: h(Button, {
      label: text.colour, 'aria-label': text.named(text.colour, style.value ? text.colours[style.value] : text.mixed), 'data-testid': 'bar.colour',
    }, h('i', { className: 'st-dot', style: { '--paint': style.value ? paint(style.value) : `conic-gradient(${rainbow.map(paint).join(', ')})` } })),
  }, h(Swatches, {
    label: text.colour, choices: orderedColours(style.choices), value: style.value, theme, names: text.colours, onPick: color => set({ color }),
  }))
}

const Font = ({ style, text, set }) => h(BarMenu, {
  label: text.font, now: text.fonts[style.value] ?? text.font, testId: 'bar.font', said: text.named(text.font, text.fonts[style.value] ?? text.mixed),
}, style.choices.map(font => h(Row, {
  key: font, label: text.fonts[font], ticked: style.value === font, 'data-testid': `style.font.${font}`, onPick: () => set({ font }),
})))

const Sizes = ({ style, text, set }) => h(BarMenu, {
  label: text.size, now: text.sizes[style.value] ?? text.size, testId: 'bar.size', said: text.named(text.size, text.sizes[style.value] ?? text.mixed),
}, style.choices.map(size => h(Row, {
  key: size, label: text.sizes[size], ticked: style.value === size, 'data-testid': `style.size.${size}`, onPick: () => set({ size }),
})))

// Both ends of an arrow, and the way it goes.
function Arrows({ styles, text, set }) {
  const rows = (key, title, names) => styles[key] && h(SubMenu, { icon: styleIcons[key][styles[key].value] ?? ArrowheadTriangle, label: title },
    h(Rows, null, styles[key].choices.map(choice => h(Row, {
      key: choice, icon: styleIcons[key][choice], label: names[choice], ticked: styles[key].value === choice,
      'data-testid': `style.${key}.${choice}`, onPick: () => set({ [key]: choice }),
    }))))
  return h(Menu, { ...followed, align: 'start', trigger: h(Button, { icon: ArrowheadTriangle, label: text.arrows, 'data-testid': 'bar.arrows' }) },
    rows('arrowheadStart', text.from, text.heads), rows('arrowheadEnd', text.to, text.heads), rows('arrowKind', text.path, text.paths))
}

// What the bar has no room for: every filling, where words stand up and down, the shape, how solid, the link.
function Rest({ styles, parts, text, set, interaction, id, onError }) {
  const opener = useRef(null), after = useAfterClose(opener, onError)
  // A list of one style's choices, under the icon of the one in use.
  const sub = (key, title, name, face = styleIcons[key]?.[styles[key]?.value] ?? styleIcons[key]?.[styles[key]?.choices[0]]) => styles[key]
    && h(SubMenu, { icon: face, label: title }, h(Rows, null, styles[key].choices.map(choice => h(Row, {
      key: choice, icon: styleIcons[key]?.[choice], label: name(choice), ticked: styles[key].value === choice, 'data-testid': `style.${key}.${choice}`,
      onPick: () => set({ [key]: choice }),
    }))))
  return h(More, { label: text.more, opener, onCloseAutoFocus: after.onCloseAutoFocus },
    parts.fill && sub('fill', text.fill, choice => text.fills[choice]),
    parts.upDown && sub('verticalAlign', text.upDown, choice => text.upDowns[choice]),
    parts.shape && sub('geo', text.shape, choice => text.shapes[choice]),
    sub('opacity', text.opacity, value => `${value * 100}%`, Blend),
    h(LinkRow, { interaction, id, after }))
}
