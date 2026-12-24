import { createElement as h, useLayoutEffect, useMemo, useRef } from 'react'
import { react } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { press } from '../after-close.js'
import { chosenBox, screenBox } from '../context-toolbar-place.js'
import { barKind } from './bar-model.js'
import { Page, Slides, Video } from './bar-made.js'
import { Cropping, Describing, Picture } from './bar-picture.js'
import { barPlace } from './bar-place.js'
import { Styled } from './bar-styles.js'
import { Framed, Grouped, Locked, Many, Other } from './bar-things.js'
import { useStudioText } from './language.js'
import { Make, useMake } from './make-bar.js'
import { useRow } from './parts.js'

// The bar over what is chosen (#948): which one there is by what is chosen, and where it stands.

const inners = Object.freeze({
  styled: Styled, image: Picture, crop: Cropping, alt: Describing, video: Video, page: Page, slides: Slides,
  many: Many, frame: Framed, group: Grouped, locked: Locked, other: Other, ai: Make,
})

// While these, a locked choice stays where it is.
const still = new Set(['idle', 'pointing', 'panning'])

// The box on the screen that the bar stands on: the chosen's, or a locked choice's.
function boxOf(interaction) {
  const state = interaction.state.get(), box = chosenBox(state)
  if (box) return box
  const frame = still.has(state.mode) && interaction.getLockedFrame()
  return frame ? screenBox(frame.bounds, frame.rotation, state.camera) : null
}

// `generation` is what an AI frame is filled with (generation-request.js; without it such a frame has no
// bar), `onSettings` opens the models' settings, `onLeave` gives the keys back to the board.
export function Bars({ interaction, media, generation, onPresent, onSettings, onLeave, onError }) {
  const make = useMake({ interaction, generation })
  // What is said of one choosing is worked out once: the board's steps ask at every one of them, and
  // thousands may be chosen.
  const known = useMemo(() => new WeakMap(), [interaction])
  const shown = useValue('studio bar', () => {
    // Gone while what is chosen is dragged, resized or written in, back when it is let go.
    if (!boxOf(interaction)) return null
    const chosen = interaction.getChosen(), toolbar = interaction.getMediaToolbar()
    const kind = barKind(chosen, toolbar, interaction.getGenerationPanel())
    if (!kind) return null
    if (!known.has(chosen)) {
      known.set(chosen, JSON.stringify({ ids: chosen.map(one => one.id), type: chosen[0].type, written: chosen.some(one => one.written) }))
    }
    return JSON.stringify({ kind, about: known.get(chosen), toolbar })
  }, [interaction, known])
  if (!shown) return null
  const { kind, about, toolbar } = JSON.parse(shown)
  const { ids, type, written } = JSON.parse(about)
  const Inner = inners[kind]
  if (!Inner || (kind === 'ai' && !make.panel)) return null
  const run = act => press(act, onError)
  // A frame and a slide set have their names over them.
  return h(Bar, { key: `${kind} ${ids.join(' ')}`, interaction, framed: type === 'frame' || type === 'slides' },
    h(Inner, {
      interaction, media, ids, type, written, chosen: toolbar, run, onPresent, onError,
      ...(kind === 'ai' && { make, generation, onSettings, onLeave }),
    }))
}

// The look's own distances, as the sheet has them.
const distance = (styles, name) => Number.parseFloat(styles.getPropertyValue(`--spacing-ui-studio-${name}`))

// It follows the board as it is moved and zoomed by moving itself alone: its buttons are not drawn
// again for that. What is in it may grow wider or taller, and it is measured again. `framed`: a
// frame's name stands over what is chosen.
function Bar({ interaction, framed, children }) {
  const text = useStudioText().bar
  const node = useRef(null), held = useRef(null), row = useRow(node)
  useLayoutEffect(() => {
    const element = node.current, inside = held.current, view = element.ownerDocument.defaultView
    const styles = view.getComputedStyle(element)
    const edge = distance(styles, 'edge'), gap = distance(styles, 'gap-card'), top = distance(styles, 'head')
    const foot = edge + distance(styles, 'dock') + edge, name = framed ? distance(styles, 'name-tag') : 0
    let size = null
    const place = () => {
      const box = boxOf(interaction)
      const at = box && size && barPlace(box, size, interaction.state.get().viewport, { edge, gap, top, foot, name })
      element.toggleAttribute('data-away', !at)
      if (!at) return
      element.style.setProperty('--st-bar-x', `${at.x}px`)
      element.style.setProperty('--st-bar-y', `${at.y}px`)
    }
    // Words make it some fraction of a pixel wide: up to a whole one, so that its right side falls on
    // whole pixels as its left side does.
    const sides = Number.parseFloat(styles.paddingLeft) + Number.parseFloat(styles.paddingRight)
    const measure = () => {
      element.style.setProperty('--st-bar-wide', `${Math.ceil(inside.offsetWidth + sides)}px`)
      size = { w: element.offsetWidth, h: element.offsetHeight }
      place()
    }
    measure()
    const watched = new view.ResizeObserver(measure)
    watched.observe(inside)
    const stop = react('studio bar place', place)
    return () => {
      stop()
      watched.disconnect()
    }
  }, [interaction, framed])
  return h('div', { ...row, className: 'st-bar', role: 'toolbar', 'aria-label': text.name, 'data-testid': 'studio.bar' },
    h('div', { ref: held, className: 'st-bar-in' }, children))
}
