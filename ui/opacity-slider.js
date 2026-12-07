import { createElement as h, useState } from 'react'
import { Slider as S } from 'radix-ui'
import { Tooltip } from './kit/index.js'
import { useUiText } from './language.js'
import { useSliderSteps } from './slider-steps.js'

const nearest = (choices, value) => choices.reduce((best, choice, i) => Math.abs(choice - value) < Math.abs(choices[best] - value) ? i : best, 0)

// The opacity slider in the style panel (#441), as the old one: its choices spread evenly along a
// track of 0 to 100, the range up to the one in use filled, a round thumb on it; none while the
// chosen differ. Moved by the pointer or the keys it shows where it goes, and changes the style once,
// where it is let go (`onChoose`), so that a drag is one step to undo. The thumb's name shows in a
// hint below it, as the old one's does (#490).
const thumb = name => h(Tooltip, { content: name, side: 'bottom', unseen: false }, h(S.Thumb, { className: 'ui-slider-thumb', 'aria-label': name }))

export function OpacitySlider({ choices, value, onChoose }) {
  const text = useUiText().stylePanel
  const step = 100 / (choices.length - 1)
  const [moving, setMoving] = useState(null)
  const at = moving ?? (value == null ? null : nearest(choices, value) * step)
  const choice = at == null ? null : choices[Math.round(at / step)]
  const slide = useSliderSteps(([next]) => setMoving(next), ([next]) => { setMoving(null); onChoose(choices[Math.round(next / step)]) }, () => setMoving(null))
  return h('div', { className: 'ui-slider-box' },
    h(S.Root, {
      className: 'ui-slider', 'data-testid': 'style.opacity', min: 0, max: 100, step, value: at == null ? [] : [at],
      ...slide,
    },
    h(S.Track, { className: 'ui-slider-track' }, at != null && h(S.Range, { className: 'ui-slider-range' })),
    at != null && thumb(`${text.opacity} — ${Math.round(choice * 100)}%`)))
}
