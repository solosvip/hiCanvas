import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { colorPaint } from '../../renderer/geometry.js'

// What a board looks like, small (#957): its things as blocks in the colours they have there, its pictures drawn from
// small copies of them. `look` is the host's ({ things }), null until it is known; `hold(src, points)` gives a copy for
// what is that many points across; `size` is how wide the frame is.
// A stroke's block would be all it goes round.
const strokes = new Set(['arrow', 'line', 'draw', 'highlight'])

// Where a picture shown small is drawn from; null until its copy is there.
export function useSmallPicture(hold, src, size) {
  const [held, setHeld] = useState(null)
  useEffect(() => {
    if (!src) return undefined
    const one = hold(src, size)
    setHeld(one)
    return () => {
      setHeld(null)
      one.letGo()
    }
  }, [hold, src, size])
  return useValue('small picture', () => held?.file.get() || null, [held])
}

// Whether the element has been in sight: the copies of a board far down the window are not asked for yet.
export function useSeen() {
  const ref = useRef(null), [seen, setSeen] = useState(false)
  useEffect(() => {
    if (seen || !ref.current) return undefined
    const watch = new ref.current.ownerDocument.defaultView.IntersectionObserver(all => { if (all.some(one => one.isIntersecting)) setSeen(true) })
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [seen])
  return [ref, seen]
}

function paintOf({ type, color, fill }, theme) {
  const paint = colorPaint({ color }, theme)
  if (type === 'note') return { '--fill': paint.note }
  return type === 'geo' ? { '--paint': paint.stroke, '--fill': fill === 'none' ? undefined : (paint[fill] ?? paint.solid) } : {}
}
function Thing({ thing, place, points, theme, seen, hold }) {
  const file = useSmallPicture(hold, seen ? thing.src : null, points)
  return h('i', {
    'data-type': thing.type, 'data-round': thing.geo === 'ellipse' || undefined,
    style: { ...place, ...paintOf(thing, theme), ...(file && { backgroundImage: `url("${file}")` }) },
  })
}
const percent = share => `${share * 100}%`

export function Look({ look, size, theme, hold }) {
  const [ref, seen] = useSeen(), things = (look?.things ?? []).filter(thing => !strokes.has(thing.type))
  if (!things.length) return h('span', { ref, className: 'st-look', 'aria-hidden': true })
  const x = Math.min(...things.map(thing => thing.x)), y = Math.min(...things.map(thing => thing.y))
  const wide = Math.max(...things.map(thing => thing.x + thing.w)) - x || 1, tall = Math.max(...things.map(thing => thing.y + thing.h)) - y || 1
  const placeOf = thing => ({
    left: percent((thing.x - x) / wide), top: percent((thing.y - y) / tall), width: percent(thing.w / wide), height: percent(thing.h / tall),
  })
  const across = thing => Math.ceil(size * Math.max(thing.w / wide, thing.h / tall))
  // The things keep the shape they have together, whatever the frame's is: the style sheet fits it in.
  return h('span', { ref, className: 'st-look', 'aria-hidden': true },
    h('span', { className: 'st-look-all', style: { '--st-look-ratio': wide / tall } },
      things.map((thing, i) => h(Thing, { key: i, thing, place: placeOf(thing), points: across(thing), theme, seen, hold }))))
}
