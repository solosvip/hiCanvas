// The same actions, done with every reply at once and done while one is held back, leave the same
// board, the same selection and the same tool (#819). The first run also makes the actions up:
// after some of its own, an undo, a redo or a paste, then whatever a hand might do at once.
// A press of the select tool on a box is made where the box is seen, which in the second run is
// where it was before the reply; it is made only where the box is on top both then and now. What a
// press means on a thing moved away or gone is said by the tests in held-input.test.mjs.
// HELD_SEEDS=4000 runs more; a failure names its seed, HELD_SEED=<n> runs that one alone.
import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

const box = (id, x) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y: 100, props: { w: 80, h: 60, fill: 'solid' } })
const BOXES = ['a', 'b', 'c']
const turn = () => new Promise(done => setTimeout(done, 0))

function random(seed) {
  let value = seed >>> 0
  const next = () => {
    value = value + 0x6D2B79F5 >>> 0
    let mixed = Math.imul(value ^ value >>> 15, value | 1)
    mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61)
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296
  }
  const int = (low, high) => low + Math.floor(next() * (high - low + 1))
  return { int, one: list => list[int(0, list.length - 1)] }
}

async function world() {
  let held = null, copied
  const gate = () => held?.promise
  const clipboard = { write: async value => { copied = value }, read: async () => copied }
  const f = await creationFixture({ commands: [box('a', 100), box('b', 300), box('c', 500)], beforeCommit: gate, beforeStep: gate, clipboard })
  const state = () => f.interaction.state.get()
  const busy = () => f.session.state.get().isBlocked || f.session.state.get().isSubmitting || state().clipboardBusy || f.interaction.isHolding()
  const settle = async () => {
    for (let n = 0; n < 200; n++) {
      await turn()
      await f.session.whenIdle()
      if (!busy()) return
    }
    const at = f.session.state.get()
    const { clipboardBusy, textEditing, temporaryTool, toolId, mode } = state()
    const stuck = {
      blocked: at.isBlocked, submitting: at.isSubmitting, holding: f.interaction.isHolding(),
      clipboardBusy, editing: textEditing?.id, temporaryTool, toolId, mode,
    }
    assert.fail(`一直没停下来：${JSON.stringify(stuck)}`)
  }
  const quiet = value => { Promise.resolve(value).catch(() => {}) }
  const press = (key, extra) => {
    quiet(f.key(key, extra))
    quiet(f.key(key, extra, 'key_up'))
  }
  const pull = ([x, y], [toX, toY]) => {
    f.wait()
    quiet(f.pointer('down', x, y))
    quiet(f.pointer('move', (x + toX) / 2, (y + toY) / 2))
    quiet(f.pointer('move', toX, toY))
    quiet(f.pointer('up', toX, toY))
  }
  // Where each shape is, for telling whether a box is on top at a point of it.
  const places = () => new Map(f.shapes().map(shape => [shape.id.slice(6), { x: shape.x, y: shape.y, w: shape.props.w ?? 0, h: shape.props.h ?? 0 }]))
  return {
    f, state, settle, press, pull, places,
    hold() {
      let open
      held = { promise: new Promise(done => { open = done }) }
      held.open = open
    },
    async open() {
      await turn()
      const last = held
      held = null
      last.open()
      await settle()
    },
  }
}

// The point of box `id` to press at, as an offset from its corner: one no other shape is at.
function freePoint(places, id) {
  const own = places.get(id)
  if (!own) return null
  return [[40, 30], [20, 20], [60, 40], [20, 40], [60, 20]].find(([dx, dy]) => [...places].every(([other, at]) => other === id
    || own.x + dx < at.x - 2 || own.x + dx > at.x + at.w + 2 || own.y + dy < at.y - 2 || own.y + dy > at.y + at.h + 2)) || null
}

// One action as the first run makes it up: what to do, given the board as it is then. `seen` is
// the board the second run shows while it waits, null before there is any waiting.
function makeUp(w, rng, seen) {
  const tool = w.state().toolId, places = w.places()
  const roll = rng.int(0, 99)
  if (roll < 14) return { do: 'key', key: rng.one(['v', 'd', 'r', 'e']) }
  if (roll < 24) return { do: 'key', key: 'z', extra: { metaKey: true } }
  if (roll < 30) return { do: 'key', key: 'z', extra: { metaKey: true, shiftKey: true } }
  if (roll < 36) return { do: 'key', key: 'Delete' }
  if (tool === 'draw' || tool === 'geo') {
    const from = [rng.int(100, 600), rng.int(430, 600)]
    return { do: 'pull', from, to: [from[0] + rng.int(30, 90), from[1] + rng.int(30, 80)] }
  }
  if (tool === 'eraser') {
    const y = rng.one([rng.int(105, 155), rng.int(435, 660)])
    return { do: 'pull', from: [80, y], to: [rng.int(200, 700), y] }
  }
  if (roll < 44) return { do: 'pull', from: [rng.int(900, 1100), rng.int(40, 80)], to: [rng.int(90, 700), rng.int(120, 320)] }
  if (roll < 48) return { do: 'key', key: 'c', extra: { metaKey: true }, copies: w.state().selectedIds.length > 0 }
  if (roll < 54 && w.copied) return { do: 'key', key: 'v', extra: { metaKey: true } }
  const id = rng.one(BOXES), offset = freePoint(places, id)
  if (!offset || seen && (!seen.has(id) || !freePoint(new Map([...seen]), id))) return { do: 'key', key: 'v' }
  const before = seen && freePoint(seen, id)
  if (before && (before[0] !== offset[0] || before[1] !== offset[1])) return { do: 'key', key: 'v' }
  // Where it may be dragged to: everything that goes with it stays in the upper part.
  const chosen = w.state().selectedIds.map(one => one.slice(6))
  const carried = (chosen.includes(id) ? chosen : [id]).map(one => places.get(one)).filter(Boolean)
  const low = Math.max(...carried.map(at => 100 - at.y)), high = Math.min(...carried.map(at => 260 - at.y))
  const dy = rng.int(0, 2) && low <= high ? rng.int(low, high) : 0
  return { do: 'box', id, offset, dy }
}

function perform(w, action, seen) {
  if (action.do === 'key') return w.press(action.key, action.extra)
  if (action.do === 'pull') return w.pull(action.from, action.to)
  const at = (seen || w.places()).get(action.id)
  const from = [at.x + action.offset[0], at.y + action.offset[1]]
  return w.pull(from, [from[0], from[1] + action.dy])
}

const picture = w => {
  const shape = one => {
    const size = [one.x, one.y, one.props.w ?? 0, one.props.h ?? 0].map(Math.round)
    return JSON.stringify([one.type, ...size, one.props.segments ?? null])
  }
  return {
    shapes: w.f.shapes().map(shape).sort(),
    chosen: w.state().selectedIds.map(id => shape(w.f.session.store.get(id))).sort(),
    tool: w.state().toolId,
  }
}

// What leads up to the step whose reply is held, and that step.
function opening(rng) {
  const act = () => rng.one([
    [{ do: 'box', id: rng.one(BOXES), offset: [40, 30], dy: rng.int(20, 150) }],
    [{ do: 'key', key: 'd' }, { do: 'pull', from: [200, 500], to: [260, 540] }],
    [{ do: 'key', key: 'r' }, { do: 'pull', from: [400, 500], to: [470, 560] }],
    [{ do: 'key', key: 'e' }, { do: 'pull', from: [80, 130], to: [rng.int(150, 600), 130] }, { do: 'key', key: 'v' }],
    [{ do: 'box', id: rng.one(BOXES), offset: [40, 30], dy: 0 }, { do: 'key', key: 'Delete' }],
  ])
  const undo = { do: 'key', key: 'z', extra: { metaKey: true } }, redo = { do: 'key', key: 'z', extra: { metaKey: true, shiftKey: true } }
  const kind = rng.int(0, 2)
  if (kind === 0) return { before: act(), step: undo }
  if (kind === 1) return { before: [...act(), undo], step: redo }
  const id = rng.one(BOXES)
  const copy = { do: 'key', key: 'c', extra: { metaKey: true }, copies: true }
  return { before: [{ do: 'box', id, offset: [40, 30], dy: 0 }, copy], step: { do: 'key', key: 'v', extra: { metaKey: true } } }
}

async function same(seed) {
  const rng = random(seed), first = await world(), second = await world()
  const script = []
  try {
    const { before, step } = opening(rng)
    for (const action of before) {
      perform(first, action)
      await first.settle()
      if (action.copies) first.copied = true
    }
    const seen = first.places()
    perform(first, step)
    await first.settle()
    for (let n = rng.int(3, 9); n > 0; n--) {
      const action = makeUp(first, rng, seen)
      script.push(action)
      perform(first, action, null)
      await first.settle()
      if (action.copies) first.copied = true
    }

    for (const action of before) {
      perform(second, action)
      await second.settle()
    }
    const frozen = second.places()
    second.hold()
    perform(second, step)
    for (const action of script) perform(second, action, frozen)
    await second.open()

    assert.deepEqual(picture(second), picture(first), `种子 ${seed}：${JSON.stringify({ before, step, script })}`)
  } finally {
    first.f.close()
    second.f.close()
  }
}

const count = Number(process.env.HELD_SEEDS) || 40
const seeds = process.env.HELD_SEED ? [Number(process.env.HELD_SEED)] : Array.from({ length: count }, (_, n) => n + 1)
// In four parts, so that each stays short on a busy machine.
for (let part = 0; part < 4; part++) test(`随机对照 ${part + 1}/4：按住答复做出来的画板和马上答复的一样`, async () => {
  for (const seed of seeds.filter(seed => seed % 4 === part)) await same(seed).catch(error => {
    throw new Error(`种子 ${seed}：${error.message}`, { cause: error })
  })
})
