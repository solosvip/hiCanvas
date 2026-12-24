import { atom } from '@tldraw/state'
import { dropCopy, isStill, keptCopy } from './picture-store.js'

// Pictures on the board are drawn from copies not much larger than they show (#809). WebKit keeps a picture decoded
// at its own size however small it is drawn, 9 MB for one of 1536 × 1536, and its file besides, 6 MB: a board of
// thirty took close to half a gigabyte more than an empty one. A copy is made in a worker (./picture-worker.js) when
// a picture is to be drawn at a size, and kept as a file, of which WebKit decodes what is on the screen. It is kept
// for the next time the board is opened as well (./picture-store.js). Until there is one the picture itself is drawn,
// as it was before there were copies: nobody waits for one.
//
// The browser draws a copy smaller once more, and must have points to spare for it: with 1.7 for every one of the
// screen nothing can be told from the picture itself, with 1.4 small words are softer beside it. Sizes, the longer
// side in points, go up by half doublings, so that a little zoom needs no new copy. A picture not much larger than
// what is wanted is drawn from its own file.
const spare = 1.7, least = 128, enough = .75
export const canCopy = () => ['Worker', 'OffscreenCanvas', 'IntersectionObserver'].every(name => typeof globalThis[name] === 'function')
// Of the board's own files only: one from another site can be shown, not read, and would only be asked for once more.
const readable = src => /^(\/(?!\/)|data:)/.test(src ?? '')
export const worthCopies = props => Math.max(props?.w || 0, props?.h || 0) >= least * 3 && readable(props.src)
  && !props.isAnimated && props.mimeType !== 'image/svg+xml'
export const sizeFor = points => Math.round(2 ** (Math.ceil(Math.log2(Math.max(least, points * spare)) * 2 - 1e-9) / 2))

// By address: how long a picture's longer side is, once that is known, 0 where there is no copy to make; and its
// copies by their size.
const pictures = new Map()
const pictureAt = source => pictures.get(source) ?? pictures.set(source, { own: null, copies: new Map() }).get(source)
export const ownSize = source => pictures.get(source)?.own ?? null
// Whether a picture is to be drawn from its own file at that size; until its size is known, as the board says it is.
export const isOwnFile = (source, size, said) => size > enough * (ownSize(source) ?? said)
// The address of a copy that is there already, null for any other.
export const madeCopy = (source, size) => pictures.get(source)?.copies.get(size)?.file.get() || null

// The worker makes one copy at a time: nothing on the screen waits for it. Those wanted go before those that are only
// likely to be, of pictures out of the window, and of these none is made while all there are take `room` already. It
// goes when nothing is left to do.
const quiet = 2000, room = 50e6, line = []
let worker = null, job = null, resting, taken = 0, drawing = 0
function work() {
  if (job || drawing) return
  const wanted = line.findIndex(one => !one.ahead), next = wanted < 0 && taken > room ? -1 : Math.max(wanted, 0)
  if (!line[next]) return
  globalThis.clearTimeout(resting)
  job = line.splice(next, 1)[0]
  worker ??= new Worker(new URL('./picture-worker.js', import.meta.url), { type: 'module' })
  const finish = made => {
    const { done } = job
    job = null
    done(made)
    work()
    if (!job) resting = globalThis.setTimeout(() => { worker.terminate(); worker = null }, quiet)
  }
  worker.onmessage = ({ data }) => finish(data)
  worker.onerror = () => finish({ own: 0 })
  worker.postMessage({ source: new URL(job.source, globalThis.location.href).href, size: job.size })
}
// A picture is being read to be drawn from its own file: it goes first, and what is returned says that it is there.
export function drawingOwn() {
  let over = false
  drawing++
  return () => {
    if (over) return
    over = true
    drawing--
    work()
  }
}

// The copy of a picture at a size, asked for. `file` holds null while it is looked for among those kept, `making` when
// none was and the worker is to make it, then its address, that of the picture itself where there is no copy to make.
// Shared by all that draw it, and let go a minute after the last of them has gone: back at the last zoom, or drawn in
// another place, it is still there. One no longer wanted before its turn has come is not made. `ahead`: not wanted
// yet, only likely to be.
export const making = ''
const keep = 60000
export function holdCopy(source, size, ahead = false) {
  const picture = pictureAt(source), { copies } = picture
  let copy = copies.get(size)
  if (!copy) {
    copies.set(size, copy = { file: atom('picture copy', null), users: 0, bytes: 0 })
    copy.job = { source, size, ahead: true, done: ({ own, copy: made }) => {
      picture.own = own
      taken += copy.bytes = made?.size ?? 0
      copy.file.set(made ? URL.createObjectURL(made) : source)
      if (copies.get(size) !== copy) forget(copy)
    } }
    if (ahead) line.push(copy.job)
  }
  globalThis.clearTimeout(copy.timer)
  copy.users++
  if (!ahead && copy.job.ahead) want(copy, copies)
  work()
  return { file: copy.file, letGo() {
    if (--copy.users) return
    const waiting = line.indexOf(copy.job)
    if (waiting >= 0) { line.splice(waiting, 1); copies.delete(size) }
    else copy.timer = globalThis.setTimeout(() => { copies.delete(size); forget(copy) }, keep)
  } }
}
// A picture shown small in the interface, `points` across on the screen: a board among the others, a result (#947). Its
// own file where there can be no copy.
export function holdSmallPicture(source, points) {
  if (!canCopy() || !readable(source)) return { file: atom('small picture', source), letGo() {} }
  return holdCopy(source, sizeFor(points * globalThis.devicePixelRatio))
}
// Wanted now: looked for here, past the line, and only when there is none has the worker to make it. While the cache
// is late to say so the worker is asked, and the picture drawn from its own file; what then comes is still used, as
// long as the worker has not begun.
function want(copy, copies) {
  const { job: own } = copy, { source, size } = own, waiting = line.indexOf(own)
  own.ahead = false
  if (waiting >= 0) line.splice(waiting, 1)
  else if (copy.file.get() !== null) return
  if (own === job) { copy.file.set(making); return }
  let late = false
  const none = () => {
    if (copies.get(size) !== copy) return
    if (copy.users) return make(copy)
    globalThis.clearTimeout(copy.timer)
    copies.delete(size)
  }
  keptCopy(source, size, () => { late = true; none() }).then(kept => {
    const place = line.indexOf(own)
    if (!kept) { if (!late) none(); return }
    if (late && place < 0) return
    if (late) line.splice(place, 1)
    own.done(kept)
    askLater(copy, kept.file)
  })
}
function make(copy) {
  copy.file.set(making)
  line.push(copy.job)
  work()
}
function forget(copy) {
  taken -= copy.bytes
  copy.bytes = 0
  if (copy.file.get()?.startsWith('blob:')) URL.revokeObjectURL(copy.file.get())
}

// A copy kept is drawn at once, and only then is it asked, of one after another, whether the picture is still the one
// it was made of: asked first, the thousand pictures of a board all came seconds later.
let asking = Promise.resolve()
function askLater(copy, file) {
  const { source, size } = copy.job, isThere = () => pictures.get(source).copies.get(size) === copy
  asking = asking.then(async () => {
    if (isThere() && !await isStill(source, file) && isThere()) spoiltCopy(source, size)
  })
}

// A copy that cannot be read, or is of another file, is made again; one that cannot be read then either gives way to
// the picture itself.
export function spoiltCopy(source, size) {
  const copy = pictures.get(source)?.copies.get(size)
  if (!copy?.file.get()?.startsWith('blob:')) return
  forget(copy)
  if (copy.again) { copy.file.set(source); return }
  copy.again = true
  copy.file.set(making)
  dropCopy(source, size).then(() => make(copy))
}
