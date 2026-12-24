import { createElement as h, useLayoutEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Film, Made } from './bar-made.js'
import { Cropping, Picture } from './bar-picture.js'
import { Styled } from './bar-styles.js'
import { Framed, Grouped, Locked, Many, Other } from './bar-things.js'
import { useRow } from './parts.js'
import { words } from './words.js'

const said = words.bar,
  calm = ['idle', 'cropping', 'pointing', 'panning']
const inners = {
  image: Picture,
  crop: Cropping,
  many: Many,
  frame: Framed,
  group: Grouped,
  locked: Locked,
  ai: Made,
  video: Film,
  text: props => h(Styled, { ...props, type: 'text', font: true, align: true }),
  note: props => h(Styled, { ...props, type: 'note', font: true, align: true }),
  geo: props => h(Styled, { ...props, type: 'geo', fill: true, dash: true }),
  arrow: props => h(Styled, { ...props, type: 'arrow', dash: true, heads: true }),
  line: props => h(Styled, { ...props, type: 'line', dash: true, spline: true }),
  draw: props => h(Styled, { ...props, type: 'draw', fill: true, dash: true }),
  highlight: props => h(Styled, { ...props, type: 'highlight' }),
}

// What is chosen, as its bar needs it: of which kind, and where it lies in the view.
function chosenNow(studio, board) {
  const { ui } = studio,
    state = board.interaction.state.get(),
    { selectedIds: ids, mode, toolId, textEditing, overlays, camera, croppingId, focusMode } = state
  if (!ids.length || toolId !== 'select' || !calm.includes(mode) || textEditing || focusMode || ui.marking.get() || ui.quick.get() || ui.active.get())
    return null
  const frame = overlays.find(one => ['selection', 'crop'].includes(one.kind))
  if (!frame) return null
  const { x, y, w, h: tall } = frame.bounds,
    turn = frame.rotation ?? 0,
    corners = [
      [0, 0],
      [w, 0],
      [w, tall],
      [0, tall],
    ].map(([a, b]) => ({
      x: (x + a * Math.cos(turn) - b * Math.sin(turn) + camera.x) * camera.z,
      y: (y + a * Math.sin(turn) + b * Math.cos(turn) + camera.y) * camera.z,
    }))
  const xs = corners.map(p => p.x),
    ys = corners.map(p => p.y),
    box = { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
  const kinds = ids.map(id => board.kind(id)),
    one = ids.length === 1 ? kinds[0] : null
  const kind = croppingId
    ? 'crop'
    : !one
      ? 'many'
      : one.locked
        ? 'locked'
        : one.ai
          ? 'ai'
          : ['image', 'frame', 'text', 'note', 'geo', 'arrow', 'line', 'draw', 'highlight', 'group', 'video'].includes(one.type)
            ? one.type
            : 'other'
  return JSON.stringify({ ids, kind, box, ai: one?.ai ?? null, unsized: one?.type === 'image' && !board.picture(ids[0]) })
}

export function Bars({ studio, board }) {
  const text = useValue('chosen', () => chosenNow(studio, board), [studio, board]),
    bar = useRef(null),
    [at, setAt] = useState(null)
  const now = text && JSON.parse(text),
    key = now && `${now.kind} ${now.ids.join(' ')}`
  const view = useValue('view', () => board.interaction.state.get().viewport, [board]),
    [changed, setChanged] = useState(0)
  // What a bar holds may arrive after it has been measured (a film's player, a moment late): measured again then.
  useLayoutEffect(() => {
    if (!bar.current) return
    const watch = new MutationObserver(() => setChanged(times => times + 1))
    watch.observe(bar.current, { childList: true, characterData: true, subtree: true })
    return () => watch.disconnect()
  }, [key])
  // Over what is chosen; under it where there is no room; on it, near the top of the view, when it fills the view.
  useLayoutEffect(() => {
    if (!now || !bar.current) {
      setAt(null)
      return
    }
    // Words make it some fraction of a pixel wide: up to a whole one, so that its right side, and what hangs from
    // there, fall on whole pixels as its left side does.
    bar.current.style.width = ''
    const wide = `${Math.ceil(parseFloat(getComputedStyle(bar.current).width))}px`
    bar.current.style.width = wide
    const { offsetWidth: w, offsetHeight: tall } = bar.current,
      { box } = now,
      { edge, apart: gap, head: top, foot, tag } = studio.sizes,
      name = ['frame', 'ai'].includes(now.kind) ? tag : 0,
      low = view.h - foot
    const x = Math.max(edge, Math.min(view.w - w - edge, (box.left + box.right) / 2 - w / 2)),
      above = box.top - gap - name - tall,
      below = box.bottom + gap
    const y =
      above >= top ? above : below + tall <= low ? below : box.top < top && box.bottom > low ? top : Math.max(top, Math.min(low - tall, above))
    const away = box.right < 0 || box.left > view.w || box.bottom < 0 || box.top > view.h
    setAt({ width: wide, transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, ...(away && { visibility: 'hidden' }) })
  }, [text, view, key, changed])
  const row = useRow('.st-btn:not(:disabled)', bar)
  if (!now) return null
  const Inner = inners[now.kind] ?? Other
  return h(
    'div',
    {
      key,
      ...row,
      className: 'st-bar',
      role: 'toolbar',
      'aria-label': said.label,
      'data-measuring': at ? undefined : '',
      style: at ?? undefined,
      onPointerDown: event => event.stopPropagation(),
    },
    h(Inner, { studio, board, ids: now.ids, id: now.ids[0], ai: now.ai }),
  )
}
