import { createElement as h, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { drawingOwn, holdCopy, isOwnFile, madeCopy, making, sizeFor, spoiltCopy } from './picture-copies.js'

// Whether a picture is in the window, or near enough to be soon; null until that is known. One watch for all of them.
// The margin has to be given for what clips on the way as well (scrollMargin): the board's own boxes end where the
// window does, and a margin round the window alone reaches nothing past them.
const margin = 200, around = `${margin}px`
let watch = null
const watched = new WeakMap(), hear = seen => { for (const { target, isIntersecting } of seen) watched.get(target)?.(isIntersecting) }
function useNear(drawnBefore) {
  const place = useRef(null), [near, setNear] = useState(null)
  // One never drawn is measured as it goes into the page. The browser, busy with the board it opens, says it half a
  // second later, and all that time the picture's file was not even asked for (#809).
  useLayoutEffect(() => {
    if (drawnBefore) return
    const { left, right, top, bottom, width } = place.current.getBoundingClientRect()
    if (!width) return
    setNear(right > -margin && left < globalThis.innerWidth + margin && bottom > -margin && top < globalThis.innerHeight + margin)
  }, [])
  useEffect(() => {
    const node = place.current
    watch ||= new IntersectionObserver(hear, { rootMargin: around, scrollMargin: around })
    watched.set(node, setNear)
    watch.observe(node)
    return () => { watch.unobserve(node); watched.delete(node) }
  }, [])
  return [place, near]
}

// The size of the copy a picture is to be drawn from, `ownFile` for the picture itself, null for none yet. While the
// camera zooms in what is drawn stays as long as it has a point for every one of the screen; past that the picture's
// own file takes over, which is there sooner than a new copy. While it zooms out what is drawn stays: the pictures
// that come into the window are many, and all read from their own files they held the zoom up for a second. Once the
// camera rests it is the copy that fits. Out of the window a picture keeps the copy it has. One without any, or drawn
// from its own file, the most it can take, gets a small one, so that there is something to see at once when the board
// is moved or zoomed out.
export const ownFile = Infinity
const small = sizeFor(200)
export function sizeWanted({ long, moving, near, last, isOwn }) {
  const at = size => isOwn(size) ? ownFile : size
  if (near === false) return last && (moving || !isOwn(last)) ? last : at(Math.min(sizeFor(long), small))
  if (moving && last) return moving === 'out' || last >= long ? last : ownFile
  return at(sizeFor(long))
}

// The address to draw a picture from at that size; null or `making` while there is no copy (./picture-copies.js).
function useCopy(source, size, ahead) {
  const [held, setHeld] = useState(null), copied = size !== null && size !== ownFile
  useEffect(() => {
    if (!copied) return undefined
    const { file, letGo } = holdCopy(source, size, ahead)
    setHeld({ source, size, file })
    return letGo
  }, [source, size, ahead])
  const file = held?.source === source && held.size === size ? held.file : null
  const copy = useValue('picture copy', () => copied ? file ? file.get() : madeCopy(source, size) : null, [source, size, file])
  return size === ownFile ? source : copy
}

// The pictures that have been drawn from their own files; and what each was last drawn from, in this place or another,
// as long as that is there.
const seen = new Set(), drawnFrom = new Map()
const lastDrawn = source => {
  const one = drawnFrom.get(source)
  return one && (one.url === source || madeCopy(source, one.size) === one.url) ? one : null
}
// A picture drawn from a copy that fits how large it shows (./picture-copies.js); from its own file until there is
// one, if what is drawn has not a point for every one of the screen. The first is drawn as it comes in, as any picture
// of a page is. Another one goes into the page unseen and takes the place of the one shown once it is decoded: an
// <img> given another address shows nothing until then. `scale` says how many points of the screen a unit of the board
// covers (./picture-scale.js), `own` how long the board says the picture's longer side is by itself, `long` how long
// it is on the board, where it is not laid out as large as that.
export function FittedPicture({ scale, source, own, width, height, long = Math.max(width, height), alt, style, onError }) {
  const last = useRef({}), first = useRef(null), shown = useRef(null), next = useRef(null)
  // Put in another place (another band of the board, ./paint-bands.js) it is there as it was, with its pixels. One not
  // drawn yet has to know first whether it is near.
  const [ready, setReady] = useState(null), begun = useMemo(() => lastDrawn(source), [source]), [place, near] = useNear(begun)
  const was = ready?.source === source ? ready : begun
  const size = useValue('picture size', () => {
    const { points, moving } = scale.get(), before = (last.current.source === source ? last.current : begun)?.size ?? null
    return sizeWanted({ long: long * points, moving, near, last: before, isOwn: size => isOwnFile(source, size, own) })
  }, [scale, source, own, long, near])
  const wanted = near === null && !was ? null : size, copy = useCopy(source, wanted, near === false)
  const { points, moving } = scale.get(), enough = was && (moving === 'out' || was.size >= long * points)
  const url = copy || (near !== false && !enough && copy === making ? source : null)
  if (first.current?.source !== source) first.current = url === source ? { source, url } : null
  const drawn = was ?? first.current
  useEffect(() => { last.current = { source, size: wanted } }, [source, wanted])
  useEffect(() => {
    if (!url || url === was?.url) return undefined
    const its = url === source, over = its ? drawingOwn() : null
    let live = true
    const show = () => {
      over?.()
      if (!live) return
      if (its) seen.add(source)
      const now = { source, url, size: its ? ownFile : wanted }
      drawnFrom.set(source, now)
      setReady(now)
    }
    // A picture that cannot be read is said by its onError.
    const fail = () => {
      if (its || !live) return show()
      first.current = null
      spoiltCopy(source, wanted)
    }
    ;(next.current ?? shown.current).decode().then(show, fail)
    return () => { live = false; over?.() }
  }, [url])
  const image = (address, more) => h('img', { key: address, src: address, alt, width, height, draggable: false,
    decoding: address === source && !seen.has(source) ? 'async' : 'sync', ...(address === source && { onError }), ...more })
  return h('span', { ref: place, style: { display: 'block', width, height }, ...(!drawn && alt && { role: 'img', 'aria-label': alt }) },
    drawn && image(drawn.url, { ref: shown, style }),
    url && url !== drawn?.url && image(url, { ref: next, 'aria-hidden': true, style: { ...style, display: 'none' } }))
}
