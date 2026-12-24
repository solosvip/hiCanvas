import { useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { useSliderSteps } from './slider-steps.js'

// The view's zoom while cropping, 0 to 100 (#443). It draws nothing: each interface draws its slider.
// One step to undo for each drag of it or each key (the old one lets the first change after cropping
// starts go by: here each one counts); Enter there ends cropping, and so does Esc, the keys then going
// back to the board (the old one also lets the picture go: here Esc ends one thing). `run` runs a change,
// telling what fails. Returns the value to show, the handlers of a slider and of its thumb's keys, and `step(by)` for a
// button either side of it.
export function useCropZoom(interaction, run) {
  const zoom = useValue('crop zoom', () => interaction.state.get().cropZoom, [interaction])
  const [moving, setMoving] = useState(null)
  const zooming = useRef(false)
  // Each change is shown at once; settled (a key's change, or a drag let go) it is one step to undo.
  const move = ([value]) => {
    if (!zooming.current) { zooming.current = true; interaction.cropImage({ type: 'zoom_begin' }) }
    setMoving(value)
    interaction.cropImage({ type: 'zoom', value })
  }
  const stop = type => {
    zooming.current = false
    setMoving(null)
    return interaction.cropImage({ type })
  }
  // Let go where it started, the zoom it opened is put away (cancel, with one open, ends only that).
  const slide = useSliderSteps(value => run(() => move(value)), value => run(() => { move(value); return stop('zoom_end') }),
    () => zooming.current && run(() => stop('cancel')))
  const keys = event => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    run(() => interaction.cropImage({ type: 'finish', toBoard: event.key === 'Escape' }))
  }
  // One step to undo, by so much from where it is.
  const step = by => run(() => { move([Math.max(0, Math.min(100, Math.round(zoom) + by))]); return stop('zoom_end') })
  return { value: moving ?? zoom, slide, keys, step }
}
