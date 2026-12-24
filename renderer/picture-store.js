// The copies of pictures (./picture-copies.js) kept from one opening of the app to the next, in the browser's own
// cache: made anew each time, a board's pictures came later than they did from their own files (#809). It holds
// nothing that is not on a board, and may lose it: what the browser has cleared, cannot read or has no room for is
// made again. `recipe` goes up when copies are made another way (./picture-worker.js).
const recipe = 1
// A copy goes after so many days, used or not (the picture may have left the board long ago; one still there is only
// made again), and the oldest go while all of them together take more than there is room for, or are too many.
export const days = 30, room = 300e6, most = 3000
const today = () => Math.floor(Date.now() / 864e5)

// The browser goes through all that is in the cache to open it, a thousand copies in a third of a second and six
// thousand in more than two, and closes it when nobody holds it. So it is opened once, as the app starts, and stands
// open by the time a board's pictures are looked for.
let opened = null
const open = () => opened ??= caches.open('hicanvas-picture-copies')
if (globalThis.caches) open().catch(() => { /* Then none are kept. */ })

// Only what has an address here has a place: a picture written out in the board itself (data:) has none. How long a
// copy is and the day it was made stand behind the question mark, where they are read without opening it.
const place = (source, size) => {
  const { pathname, search, origin } = new URL(source, globalThis.location.href)
  return `${origin}/picture-copies/${recipe}/${size}/${encodeURIComponent(pathname + search)}`
}
const hasPlace = source => Boolean(globalThis.caches) && !source.startsWith('data:')

// The copy kept of a picture at a size, with how long the picture's own longer side is and how long its file was;
// null for none.
async function look(source, size) {
  try {
    const kept = await (await open()).match(place(source, size), { ignoreSearch: true })
    return kept ? { own: Number(kept.headers.get('x-own')), file: Number(kept.headers.get('x-file')), copy: await kept.blob() } : null
  } catch { return null }
}
// The cache can be slow, or stuck, and a picture would wait for it for ever: when for a second no answer at all has
// come, `late` is called for each that is being looked for; its answer may come after that. Not each by itself: a
// board's pictures are looked for at once, and the last of a thousand comes later than that. And counted in turns,
// between which the answers have their chance: a page that was busy for a second has not waited for the cache.
const turns = 10, turn = 100, asked = new Set()
let left = 0, timer
function waited() {
  if (!asked.size) return
  if (--left) { timer = globalThis.setTimeout(waited, turn); return }
  const all = [...asked]
  asked.clear()
  for (const late of all) late()
}
export async function keptCopy(source, size, late) {
  if (!hasPlace(source)) return null
  if (!asked.size) {
    left = turns
    globalThis.clearTimeout(timer)
    timer = globalThis.setTimeout(waited, turn)
  }
  asked.add(late)
  const kept = await look(source, size)
  if (asked.delete(late)) left = turns
  return kept
}

// Whether the picture's own file is still the one a copy was made of, `file` long. Another can come to stand at the
// same address, a picture of the same name saved to the page: its length tells. As long as the service cannot say, it is.
export async function isStill(source, file) {
  const now = await fetch(source, { method: 'HEAD', cache: 'no-store' }).catch(() => null)
  return now?.ok ? Number(now.headers.get('content-length')) === file : now?.status !== 404
}

export async function dropCopy(source, size) {
  if (!hasPlace(source)) return
  try { await (await open()).delete(place(source, size), { ignoreSearch: true }) } catch { /* There is none to be had. */ }
}

// `file` is how long the picture's own file is.
export async function keepCopy(source, size, { own, copy, file }) {
  if (!hasPlace(source)) return
  await dropCopy(source, size)
  try {
    const headers = { 'content-type': copy.type, 'x-own': String(own), 'x-file': String(file) }
    await (await open()).put(`${place(source, size)}?bytes=${copy.size}&day=${today()}`, new Response(copy, { headers }))
  } catch { /* No room for it: it is made again the next time. */ }
}

// The newest stand last in the cache.
export async function tidyCopies() {
  if (!globalThis.caches) return
  try {
    const cache = await open()
    let taken = 0, count = 0
    for (const request of (await cache.keys()).reverse()) {
      const about = new URL(request.url).searchParams
      taken += Number(about.get('bytes'))
      if (taken > room || ++count > most || today() - Number(about.get('day')) >= days) await cache.delete(request)
    }
  } catch { /* As it was. */ }
}
