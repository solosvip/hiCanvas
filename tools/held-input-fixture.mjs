// A board whose replies are held until the test lets them go, for the held input tests (#819).
import { creationFixture } from './creation-test-fixture.mjs'

export const box = (id, x, y, extra = {}) => ({
  type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 80, h: 60, fill: 'solid' }, ...extra,
})
const boxes = [box('a', 100, 100), box('b', 300, 100), box('c', 200, 260)]
export const turn = () => new Promise(done => setTimeout(done, 0))

// Replies held one by one once `hold()` is called: `open()` lets them all go, `refuse()` fails them.
export async function board(t, { commands = boxes, ...options } = {}) {
  let held = null
  const gate = () => held?.promise
  const f = await creationFixture({ commands, beforeCommit: gate, beforeStep: gate, ...options })
  const hold = () => {
    let open, refuse
    const promise = new Promise((ok, fail) => { open = ok; refuse = () => fail(new Error('拒收')) })
    promise.catch(() => {})
    held = { promise, open, refuse }
  }
  // Until nothing is kept and nothing is on its way, or for `most` turns: what is kept while a key or a button is
  // down stays so until it is let go.
  const done = async (most = 2000) => {
    for (let n = 0; n < 20 || f.interaction.isHolding() && n < most; n++) { await f.session.whenIdle(); await turn() }
  }
  // What was sent gets to the gate first: a step is handed to the service a moment after it is asked.
  const release = async (how, most) => { await turn(); const last = held; held = null; last[how](); await done(most) }
  const open = most => release('open', most), refuse = () => release('refuse')
  // The held reply let go without waiting for what follows.
  const letGo = async () => { await turn(); const last = held; held = null; last.open() }
  t.after(() => { held?.open(); f.close() })
  const at = id => f.session.store.get(`shape:${id}`)
  const chosen = () => f.interaction.state.get().selectedIds.map(id => id.slice(6))
  const drag = (x, y, dx, dy) => {
    f.wait()
    f.pointer('down', x, y)
    f.pointer('move', x + dx, y + dy)
    const up = f.pointer('up', x + dx, y + dy)
    Promise.resolve(up).catch(() => {})
  }
  const click = (x, y) => drag(x, y, 0, 0)
  const press = (key, extra) => {
    const result = f.key(key, extra)
    Promise.resolve(result).catch(() => {})
    f.key(key, extra, 'key_up')
    return result
  }
  const undo = () => press('z', { metaKey: true })
  // A box dragged and saved, then taken back with the reply held.
  const undoing = async () => {
    drag(140, 130, 30, 0)
    await done()
    hold()
    undo()
  }
  return { f, at, chosen, drag, click, press, undo, undoing, hold, open, refuse, letGo, done }
}
