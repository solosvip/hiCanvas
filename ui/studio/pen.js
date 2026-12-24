import { createElement as h, Fragment } from 'react'
import { useValue } from '@tldraw/state-react'
import { colorPaint } from '../../renderer/geometry.js'
import { FillNone, FillSolid } from '../../renderer/icons.js'
import { panelStyles } from '../style-panel-model.js'
import { penChoices } from './dock-model.js'
import { useStudioText } from './language.js'
import { Button, useRow } from './parts.js'

const fillIcons = Object.freeze({ none: FillNone, solid: FillSolid })

// The colour, the weight and, for a shape, the filling of what the tool in hand will draw, over the
// dock. Read and set as the style panel does (the next shape's).
export function Pen({ interaction, onError }) {
  const text = useStudioText()
  const shown = useValue('studio pen', () => {
    const { toolId, theme } = interaction.state.get()
    const choices = penChoices(panelStyles(interaction.getStyles(), toolId), toolId)
    return choices && JSON.stringify({ theme, toolId, ...choices })
  }, [interaction])
  if (!shown) return null
  const { theme, toolId, color, size, fill } = JSON.parse(shown)
  const names = ['text', 'note'].includes(toolId) ? text.sizes : text.weights
  const set = patch => () => { try { interaction.setNextStyles(patch) } catch (error) { onError(error) } }
  return h('div', { className: 'st-pen', role: 'group', 'aria-label': text.color },
    color && h(Row, { label: text.color }, color.choices.map(choice => h('button', {
      key: choice, type: 'button', role: 'radio', 'aria-checked': color.value === choice, 'aria-label': text.colors[choice],
      title: text.colors[choice], className: 'st-swatch st-focus', 'data-testid': `style.color.${choice}`,
      style: { '--paint': colorPaint({ color: choice }, theme).stroke }, onClick: set({ color: choice }),
    }, h('i')))),
    size && h(Fragment, null, line('weights'), h(Row, { label: text.weight }, size.choices.map(choice => h(Button, {
      key: choice, role: 'radio', 'aria-checked': size.value === choice, label: names[choice], size: 'small', className: 'st-weight',
      on: size.value === choice, 'data-testid': `style.size.${choice}`, onClick: set({ size: choice }),
    }, h('i', { 'data-weight': choice }))))),
    fill && h(Fragment, null, line('fills'), fill.choices.map(choice => h(Button, {
      key: choice, icon: fillIcons[choice], label: text.fills[choice], size: 'small', on: fill.value === choice,
      'data-testid': `style.fill.${choice}`, onClick: set({ fill: choice }),
    }))))
}
const line = key => h('i', { key, className: 'st-line-y' })

// Its own stop for Tab, the arrows along it.
function Row({ label, children }) {
  return h('div', { ...useRow(), className: 'st-row', role: 'radiogroup', 'aria-label': label }, children)
}
