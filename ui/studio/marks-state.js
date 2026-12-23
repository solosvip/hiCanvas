import { atom, computed } from '@tldraw/state'
import { words } from './words.js'

// Marks put on pictures: each a place in a picture, and what is there. They are kept with the picture in the
// board's own record, so that undo, redo and moving the picture take them along; until what a mark is on has
// been made out it is kept here. Sent with a message, they are taken off the pictures.
let made = 0
export function createMarks({ host, ui, toast }) {
  const making = atom('studio marks being made out', []),
    leaving = atom('studio marks on their way out', []),
    moving = atom('studio mark being moved', null)
  const found = new Map(),
    here = () => host.board.get()
  let queue = Promise.resolve()
  const inTurn = work => {
    queue = queue.then(work, work)
    return queue
  }

  const list = computed('studio marks to send', () => {
    const board = here()
    if (!board) return []
    const kept = board.marks.get(),
      ids = new Set(kept.map(one => one.id)),
      moved = moving.get()
    return [...kept, ...making.get().filter(one => !ids.has(one.id) && one.board === board.id)]
      .filter(one => !leaving.get().includes(one.id))
      .map(one => (one.id === moved?.id ? { ...one, ...moved } : one))
      .sort((a, b) => a.n - b.n)
  })
  const get = id => list.get().find(one => one.id === id) ?? null
  const isMaking = id => making.get().some(one => one.id === id)
  const drop = id => making.set(making.get().filter(one => one.id !== id))
  // The marks of every picture that has one of these, without them.
  const without = (board, ids) => {
    const changes = {}
    for (const mark of board.marks.get())
      if (ids.includes(mark.id)) changes[mark.shapeId] = board.marksOn(mark.shapeId).filter(one => !ids.includes(one.id))
    return changes
  }

  let flashing = 0
  function flash(shapeId, { outline, name }) {
    clearTimeout(flashing)
    ui.region.set({ key: ++made, shapeId, outline, name, how: 'flash' })
    flashing = setTimeout(() => {
      if (ui.region.get()?.how === 'flash') ui.region.set(null)
    }, 1100)
  }

  // `keyed`: put by a key, it has the keys from then on.
  async function add(point, { keyed = false } = {}) {
    const board = here(),
      hit = point && board.pictureAt(point)
    if (!hit) {
      toast({ text: words.mark.offPicture })
      return null
    }
    const picture = board.picture(hit.id),
      id = `mark-${Date.now().toString(36)}-${++made}`,
      n = Math.max(0, ...list.get().map(one => one.n)) + 1
    making.set([
      ...making.get(),
      {
        id,
        n,
        x: hit.x,
        y: hit.y,
        name: null,
        part: null,
        shapeId: hit.id,
        picture: picture.name,
        src: picture.src,
        board: board.id,
        fresh: true,
        keyed,
      },
    ])
    ui.active.set(id)
    ui.region.set(null)
    const seen = await board.at(hit.id, hit).catch(() => null)
    if (!isMaking(id)) return null
    found.set(id, seen)
    await inTurn(
      () =>
        isMaking(id) &&
        board.setMarks({
          [hit.id]: [...board.marksOn(hit.id), { id, n, x: hit.x, y: hit.y, name: seen?.name ?? words.mark.spot, part: seen?.part ?? null }],
        }),
    )
    drop(id)
    if (seen && here() === board && get(id)) flash(hit.id, seen)
    return id
  }
  // Where a key puts one: in the middle of the chosen picture as far as it is seen, else of the one nearest to the
  // middle of the view; beside the marks that are there.
  function middle() {
    const board = here(),
      { viewport, selectedIds } = board.interaction.state.get(),
      within = (n, from, to) => Math.max(from, Math.min(to, n)),
      far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
    const places = board.pictures().flatMap(({ id }) => {
      const mid = board.toScreen(id, { x: 0.5, y: 0.5 }),
        at = { x: within(mid.x, 24, viewport.w - 24), y: within(mid.y, 80, viewport.h - 120) }
      if (board.pictureAt(at)?.id !== id) return []
      return { id, at, far: selectedIds.includes(id) ? -1 : far(at, { x: viewport.w / 2, y: viewport.h / 2 }) }
    })
    const best = places.sort((a, b) => a.far - b.far)[0]
    if (!best) return null
    const taken = list.get().map(one => (one.loose ? board.onScreen(one.loose) : board.toScreen(one.shapeId, one)))
    let { at } = best
    while (taken.some(one => one && far(one, at) < 28)) {
      const next = { x: at.x + 32, y: at.y + 32 }
      if (board.pictureAt(next)?.id !== best.id) break
      at = next
    }
    return at
  }
  // Taken off the pictures in one step; gone from the interface at once. `sent`: they went with a message.
  function remove(ids, { sent = false } = {}) {
    if (!ids.length) return Promise.resolve()
    const board = here()
    leaving.set([...leaving.get(), ...ids])
    making.set(making.get().filter(one => !ids.includes(one.id)))
    if (ids.includes(ui.active.get())) ui.active.set(null)
    if (ids.includes(ui.lit.get())) ui.lit.set(null)
    return inTurn(() => {
      const changes = without(board, ids)
      return Object.keys(changes).length && board.setMarks(changes, { sent })
    }).finally(() => leaving.set(leaving.get().filter(id => !ids.includes(id))))
  }
  const rename = (id, name, part = null) => {
    const board = here(),
      mark = get(id)
    return (
      mark && inTurn(() => board.setMarks({ [mark.shapeId]: board.marksOn(mark.shapeId).map(one => (one.id === id ? { ...one, name, part } : one)) }))
    )
  }
  // Moved under the pointer, then let go: on a picture it is made out again there, off one it goes back.
  function carry(id, point) {
    const hit = here().pictureAt(point),
      at = here().toPage(point)
    if (ui.region.get()?.how === 'flash') ui.region.set(null)
    moving.set({ id, loose: hit ? null : at, ...(hit && { shapeId: hit.id, x: hit.x, y: hit.y }) })
    return hit
  }
  async function letGo(id) {
    const board = here(),
      to = moving.get(),
      old = board.marks.get().find(one => one.id === id)
    if (!to || to.loose || !old) {
      moving.set(null)
      return
    }
    const now = { ...to, name: null }
    moving.set(now)
    const seen = await board.at(to.shapeId, to).catch(() => null)
    // Moved on meanwhile, or put back.
    if (moving.get() !== now) return
    found.set(id, seen)
    const mark = { id, n: old.n, x: to.x, y: to.y, name: seen?.name ?? words.mark.spot, part: seen?.part ?? null }
    await inTurn(() => {
      const changes = without(board, [id])
      return board.setMarks({ ...changes, [to.shapeId]: [...(changes[to.shapeId] ?? board.marksOn(to.shapeId)), mark] })
    })
    if (moving.get() !== now) return
    moving.set(null)
    if (seen && here() === board) flash(to.shapeId, seen)
  }
  // Moved a little by its keys, within its picture; let go once they rest.
  let resting = 0
  function nudge(id, [x, y]) {
    const mark = get(id),
      at = mark && !isMaking(id) && here().toScreen(mark.shapeId, mark),
      to = at && { x: at.x + x, y: at.y + y }
    if (!to || here().pictureAt(to)?.id !== mark.shapeId) return
    carry(id, to)
    hint(to)
    clearTimeout(resting)
    resting = setTimeout(() => {
      ui.region.set(null)
      void letGo(id)
    }, 450)
  }
  // What a mark is on: its outline, and what else it may be meant to be on.
  async function lookup(id) {
    const mark = get(id)
    if (mark && !found.get(id))
      found.set(
        id,
        await here()
          .at(mark.shapeId, mark)
          .catch(() => null),
      )
    return found.get(id) ?? null
  }
  function hint(point) {
    if (ui.region.get()?.how === 'flash') return
    const at = point && here()?.regionAt(point),
      now = ui.region.get()
    if (!at) {
      if (now) ui.region.set(null)
      return
    }
    if (now?.shapeId !== at.shapeId || now.name !== at.name || now.outline !== at.outline) ui.region.set({ ...at, how: 'ghost' })
  }
  return {
    list,
    get,
    add,
    middle,
    nudge,
    remove,
    rename,
    carry,
    letGo,
    moving,
    lookup,
    flash,
    hint,
    known: id => found.get(id) ?? null,
    settled: () => Promise.all([queue, ...(making.get().length ? [waitForMaking()] : [])]),
  }

  function waitForMaking() {
    return new Promise(resolve => {
      const began = Date.now(),
        look = () => (!making.get().length || Date.now() - began > 2500 ? resolve() : setTimeout(look, 40))
      look()
    })
  }
}
