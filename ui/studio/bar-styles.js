import { createElement as h, Fragment } from 'react'
import { useValue } from '@tldraw/state-react'
import { TextAlignCenter, TextAlignEnd, TextAlignStart } from 'lucide-react'
import { colorPaint } from '../../renderer/geometry.js'
import { ArrowheadTriangle, DashDotted, DashDraw, FillNone, FillSolid } from '../../renderer/icons.js'
import { Menu, Popover } from '../kit/index.js'
import { line } from './bar-parts.js'
import { Swatches, Weights } from './dock.js'
import { Button, Row } from './parts.js'
import { words } from './words.js'

const said = words.bar
const solidLine = [['path', { d: 'M4 12h16' }]],
  dashedLine = [['path', { d: 'M3.5 12h4M10 12h4M16.5 12h4' }]],
  bentLine = [['path', { d: 'M4 17 10 7l4 8 6-9' }]],
  curvedLine = [['path', { d: 'M4 17C7 5 10 6 12.5 11.5S18 16 20 6' }]]

// The styles of drawn things and words, each shown where what is chosen has it.
function useStyles(board, ids) {
  const text = useValue(
    'styles',
    () => {
      const { styles } = board.interaction.getStyles()
      return JSON.stringify([
        Object.fromEntries(Object.entries(styles).map(([key, one]) => [key, one.state === 'unsupported' ? undefined : (one.value ?? null)])),
        board.theme(),
      ])
    },
    [board, ids.join()],
  )
  const [styles, theme] = JSON.parse(text)
  return { styles, theme, set: patch => board.interaction.setStyles(patch) }
}
const Colour = ({ styles, theme, set }) =>
  h(
    Popover,
    {
      trigger: h(
        Button,
        { label: said.colour },
        h('i', {
          className: 'st-dot',
          style: {
            '--paint': styles.color
              ? colorPaint({ color: styles.color }, theme).stroke
              : 'conic-gradient(#d8432f, #f2c230, #2f8f5b, #2f6fdb, #7a54c7, #d8432f)',
          },
        }),
      ),
      side: 'top',
      className: 'st-colour-pop',
    },
    h(Swatches, { value: styles.color, theme, onPick: color => set({ color }) }),
    h(Swatches, { value: styles.color, theme, colours: ['light-red', 'light-green', 'light-blue', 'light-violet'], onPick: color => set({ color }) }),
  )
export function Styled({ board, ids, studio, type, fill, dash, spline, heads, font, align }) {
  const { styles, theme, set } = useStyles(board, ids),
    pick = (key, options, label) =>
      options.map(([id, icon, name]) =>
        h(Button, { key: id, icon, label: name ?? label, on: styles[key] === id, onClick: () => set({ [key]: id }) }),
      ),
    alignKey = type === 'text' ? 'textAlign' : 'align'
  return h(
    Fragment,
    null,
    h(Colour, { styles, theme, set }),
    fill &&
      pick('fill', [
        ['none', FillNone, words.tool.fills.none],
        ['solid', FillSolid, words.tool.fills.solid],
      ]),
    line('a'),
    font &&
      h(
        Fragment,
        null,
        h(
          Menu,
          { trigger: h(Button, { label: said.font, caret: true, tip: false }, said.fonts[styles.font] ?? said.font) },
          Object.entries(said.fonts).map(([id, name]) =>
            h(Row, { key: id, label: name, ticked: styles.font === id, onPick: () => set({ font: id }) }),
          ),
        ),
        h(
          Menu,
          { trigger: h(Button, { label: said.size, caret: true, tip: false }, said.sizes[styles.size] ?? said.size) },
          Object.entries(said.sizes).map(([id, name]) =>
            h(Row, { key: id, label: name, ticked: styles.size === id, onPick: () => set({ size: id }) }),
          ),
        ),
      ),
    !font && h(Weights, { value: styles.size, onPick: size => set({ size }) }),
    align &&
      h(
        Fragment,
        null,
        line('b'),
        pick(alignKey, [
          ['start', TextAlignStart, said.left],
          ['middle', TextAlignCenter, said.centre],
          ['end', TextAlignEnd, said.right],
        ]),
      ),
    dash &&
      h(
        Fragment,
        null,
        line('c'),
        pick('dash', [
          ['solid', solidLine, said.dashes.solid],
          ['dashed', dashedLine, said.dashes.dashed],
          ['dotted', DashDotted, said.dashes.dotted],
          ['draw', DashDraw, said.dashes.draw],
        ]),
      ),
    spline &&
      h(
        Fragment,
        null,
        line('d'),
        pick('spline', [
          ['line', bentLine, said.splines.line],
          ['cubic', curvedLine, said.splines.cubic],
        ]),
      ),
    heads &&
      h(
        Fragment,
        null,
        line('e'),
        h(Button, {
          icon: [...ArrowheadTriangle],
          label: said.arrows,
          on: styles.arrowheadEnd !== 'none',
          onClick: () => set({ arrowheadEnd: styles.arrowheadEnd === 'none' ? 'arrow' : 'none' }),
        }),
      ),
  )
}
