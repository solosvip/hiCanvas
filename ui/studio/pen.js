import { createElement as h, Fragment } from 'react'
import { useValue } from '@tldraw/state-react'
import { FillNone, FillSolid } from '../../renderer/icons.js'
import { panelStyles } from '../style-panel-model.js'
import { penChoices } from './dock-model.js'
import { useStudioText } from './language.js'
import { Button } from './parts.js'
import { Swatches, Weights } from './swatches.js'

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
    color && h(Swatches, {
      label: text.color, choices: color.choices, value: color.value, theme, names: text.colors, onPick: choice => set({ color: choice })(),
    }),
    size && h(Fragment, null, line('weights'),
      h(Weights, { label: text.weight, choices: size.choices, value: size.value, names, onPick: choice => set({ size: choice })() })),
    fill && h(Fragment, null, line('fills'), fill.choices.map(choice => h(Button, {
      key: choice, icon: fillIcons[choice], label: text.fills[choice], size: 'small', on: fill.value === choice,
      'data-testid': `style.fill.${choice}`, onClick: set({ fill: choice }),
    }))))
}
const line = key => h('i', { key, className: 'st-line-y' })
