import { createElement as h, Fragment, useLayoutEffect, useRef } from 'react'
import { react } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { ImageUp, Images } from 'lucide-react'
import { useStudioText } from './language.js'
import { Button, glyph } from './parts.js'

// What is said over a board with nothing in view (#949), with the select tool in hand: nothing on it yet, or all of
// it out of the view and nothing under way.
export const emptiness = ({ hasContent, contentOffscreen, mode, toolId }) => {
  if (toolId !== 'select') return ''
  if (!hasContent) return 'empty'
  return contentOffscreen && mode === 'idle' ? 'away' : ''
}

// The names of the frames whose tops have gone under the bar at the top while one is inside them, four at most: each
// at its frame's left side or the window's edge (--spacing-ui-studio-edge), with the room of the frame in view. A
// frame with less than a name's room of it in view goes without.
const gone = { above: 34, below: 130, aside: 60 }, edge = 12, room = 70, most = 4
export function frameNames(frames, { camera, viewport }) {
  const named = []
  for (const { id, name, box } of frames) {
    const left = (box.x + camera.x) * camera.z, top = (box.y + camera.y) * camera.z
    const right = left + box.w * camera.z, bottom = top + box.h * camera.z
    if (top >= gone.above || bottom <= gone.below || left >= viewport.w - gone.aside || right <= gone.aside) continue
    const x = Math.round(Math.max(edge, left)), space = Math.round(Math.min(viewport.w, right) - Math.max(edge, left))
    if (space > room) named.push({ id, name, x, room: space })
    if (named.length === most) break
  }
  return named
}

export function OverBoard({ interaction, navigate, app, onOpen, onError }) {
  return h(Fragment, null,
    h(Emptiness, { interaction, navigate, app, onOpen, onError }),
    h(FrameNames, { interaction, app, onError }))
}

function Emptiness({ interaction, navigate, app, onOpen, onError }) {
  const text = useStudioText().hints
  const what = useValue('studio emptiness', () => emptiness(interaction.state.get()), [interaction])
  const run = action => () => { try { action() } catch (error) { onError(error) } }
  if (what === 'away') {
    const back = run(() => { navigate('return-content'); app?.focusBoard?.() })
    return h('div', { className: 'st-away', role: 'status', 'data-testid': 'hint.away' },
      text.away, h(Button, { label: text.back, tip: false, size: 'small', onClick: back }, text.back))
  }
  if (what !== 'empty') return null
  const way = (id, icon, name, note, action) =>
    h('button', { key: id, type: 'button', className: 'st-way st-focus', 'data-testid': `hint.${id}`, onClick: run(action) },
      glyph(icon, 22), h('b', null, name), h('small', null, note))
  return h('div', { className: 'st-empty', 'data-testid': 'hint.empty' },
    h('h2', null, text.title), h('p', null, text.text),
    h('div', { className: 'st-empty-ways' },
      way('picture', ImageUp, text.upload, text.uploadNote, () => interaction.pressToolbarButton({ media: true })),
      app && way('library', Images, text.library, text.libraryNote, () => onOpen({ name: 'library' }))))
}

// Which names there are is React's; where each stands is written on it as the board moves, so that dragging and
// zooming draw nothing again. A frame with no name is called as the board titles it.
function FrameNames({ interaction, app, onError }) {
  const read = () => frameNames(interaction.getFrames(), interaction.state.get())
  const listed = useValue('studio frame names', () => JSON.stringify(read().map(({ id, name }) => [id, name])), [interaction])
  const places = useRef(new Map())
  useLayoutEffect(() => react('studio frame name places', () => {
    for (const { id, x, room: space } of read()) {
      const place = places.current.get(id)
      place?.style.setProperty('--st-x', `${x}px`)
      place?.style.setProperty('--st-room', `${space}px`)
    }
  }), [interaction, listed])
  const choose = id => {
    try {
      interaction.setTool('select')
      interaction.select({ ids: [id] })
      app?.focusBoard?.()
    } catch (error) { onError(error) }
  }
  return JSON.parse(listed).map(([id, name]) => h('button', {
    key: id, type: 'button', className: 'st-frame-name', tabIndex: -1, 'data-testid': 'hint.frame', onClick: () => choose(id),
    ref: element => { if (element) places.current.set(id, element); else places.current.delete(id) },
  }, name || 'Frame'))
}
