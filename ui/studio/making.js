import { createElement as h, useLayoutEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Spark } from '../../renderer/icons.js'
import { useStudioText } from './language.js'
import { cutOut } from './making-cut.js'
import { glyph } from './parts.js'

// Over each AI frame that is being filled (#963): light passing over the place it holds, and at its foot
// what it is and how far it has got. What was asked for having come, it is uncovered from the top.
// The words are left out where the frame is too narrow on the screen for them. It is a layer over the whole
// board, so that light moving over it draws nothing of the board anew: what stands over the frame there, and
// the frame's own handles while it is the one chosen, are cut out of it.
const narrow = 96

export function Making({ interaction }) {
  const text = useStudioText().make
  const shown = useValue('studio being made', () => JSON.stringify(interaction.getBeingMade()), [interaction])
  const now = JSON.parse(shown), last = useRef([]), [come, setCome] = useState([])
  useLayoutEffect(() => {
    const gone = last.current.filter(one => !now.some(other => other.id === one.id) && interaction.hasCome(one))
    last.current = now
    if (gone.length) setCome(before => [...before.filter(one => !gone.some(other => other.id === one.id)), ...gone])
  }, [shown])
  const uncovered = id => setCome(before => before.filter(one => one.id !== id))
  const left = come.filter(one => !now.some(other => other.id === one.id))
  const some = now.length + left.length > 0
  const camera = useValue('studio being made camera', () => some ? interaction.state.get().camera : null, [interaction, some])
  const alone = useValue('studio being made chosen', () => {
    const { selectedIds } = interaction.state.get()
    return some && selectedIds.length === 1 ? selectedIds[0] : null
  }, [interaction, some])
  if (!camera) return null
  const cover = (one, done) => {
    const { x, y, w, h: tall } = one.bounds, wide = w * camera.z
    return h('div', {
      key: one.id, className: 'st-making', 'data-done': done || undefined, 'data-status': one.status, 'data-testid': 'making',
      ...(done ? { 'aria-hidden': true, onAnimationEnd: () => uncovered(one.id) } : { role: 'status' }),
      style: {
        clipPath: cutOut(one, camera.z, one.id === alone), width: `${wide}px`, height: `${tall * camera.z}px`,
        transform: `translate(${(x + camera.x) * camera.z}px, ${(y + camera.y) * camera.z}px) rotate(${one.rotation}rad)`,
      },
    }, !done && wide >= narrow && h('div', { className: 'st-making-words' },
      glyph(Spark, 14), h('span', { className: 'st-cut' }, one.name), h('span', null, text.states[one.status])))
  }
  return [...now.map(one => cover(one, false)), ...left.map(one => cover(one, true))]
}
