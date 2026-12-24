import { createElement as h } from 'react'
import { colorPaint } from '../../renderer/geometry.js'
import { Button, useRow } from './parts.js'

// The rows of colours and of weights the pen and the bar over what is chosen share. Each is a stop of
// Tab of its own, the arrows along it; `value` is the one in use (none where the chosen differ) and
// `names` what each is called.
function Choices({ label, children }) {
  return h('div', { ...useRow(), className: 'st-row', role: 'radiogroup', 'aria-label': label }, children)
}

export const Swatches = ({ label, choices, value, theme, names, onPick }) => h(Choices, { label }, choices.map(choice => h('button', {
  key: choice, type: 'button', role: 'radio', 'aria-checked': value === choice, 'aria-label': names[choice], title: names[choice],
  className: 'st-swatch st-focus', 'data-testid': `style.color.${choice}`, style: { '--paint': colorPaint({ color: choice }, theme).stroke },
  onClick: () => onPick(choice),
}, h('i'))))

export const Weights = ({ label, choices, value, names, onPick }) => h(Choices, { label }, choices.map(choice => h(Button, {
  key: choice, role: 'radio', 'aria-checked': value === choice, label: names[choice], size: 'small', className: 'st-weight', on: value === choice,
  'data-testid': `style.size.${choice}`, onClick: () => onPick(choice),
}, h('i', { 'data-weight': choice }))))
