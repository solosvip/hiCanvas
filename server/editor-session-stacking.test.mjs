import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEditorSession } from '../engine/index.js'
import { MAX_WAITING } from '../engine/runtime/index.js'
import { shape, update } from './fixtures/editor-session-fixture.mjs'
import { ME, board, settle, stackingHost } from './fixtures/stacking-fixture.mjs'

async function open(t, names = ['a', 'b', 'c'], options) {
  const host = stackingHost(board(names), options)
  const session = await createEditorSession({ transport: host.transport, actor: ME })
  t.after(() => session.dispose())
  const gesture = commands => {
    session.beginGesture()
    session.preview(commands)
    const saved = session.commitGesture()
    saved.catch(() => {})
    return saved
  }
  const at = name => session.store.get(`shape:${name}`)
  const stored = name => host.current().store[`shape:${name}`]
  const all = async () => { while (await host.release()) { /* until nothing is held */ } await session.whenIdle() }
  return { host, session, gesture, at, stored, all }
}

test('上一笔没存完就能接着做：画面马上是新的，按先后一笔一笔存，各占一步撤销（#805）', async t => {
  const { host, session, gesture, at, stored, all } = await open(t)
  gesture([update('a', { x: 10 })])
  gesture([{ type: 'delete', ids: ['shape:b'] }])
  gesture([update('a', { y: 20 })])
  assert.deepEqual([at('a').x, at('a').y, at('b')], [10, 20, undefined])
  const { queued, isSubmitting, isBlocked, isGestureActive } = session.state.get()
  assert.deepEqual([queued, isSubmitting, isBlocked, isGestureActive, host.held], [3, true, false, false, 0])
  await settle()
  assert.equal(host.held, 1, '一次只发一笔')
  await all()
  assert.deepEqual([stored('a').x, stored('a').y, stored('b'), host.depth()], [10, 20, undefined, 3])
  assert.deepEqual([session.state.get().queued, session.state.get().isSubmitting, session.state.get().lastError], [0, false, null])
})

test('连着做十下，一下不丢', async t => {
  const { host, session, gesture, at, stored, all } = await open(t)
  for (let i = 1; i <= 10; i++) gesture([update('a', { x: i * 5 })])
  assert.equal(at('a').x, 50)
  await all()
  assert.deepEqual([stored('a').x, host.depth(), host.accepted.length], [50, 10, 10])
})

test('撤销排在排着的手势后面，撤的是最后一笔', async t => {
  const { host, session, gesture, stored, all } = await open(t)
  gesture([update('a', { x: 10 })])
  gesture([update('a', { x: 20 })])
  const undone = session.undo()
  assert.equal(session.state.get().isBlocked, true, '撤销的结果还看不见')
  assert.throws(() => session.beginGesture(), error => error.code === 'busy')
  await all()
  await undone
  assert.deepEqual([stored('a').x, session.state.get().isBlocked], [10, false])
})

test('排到上限就先不接新手势，发出去一笔又能接', async t => {
  const { host, session, gesture, all } = await open(t)
  for (let i = 1; i <= MAX_WAITING; i++) gesture([update('a', { x: i })])
  assert.deepEqual([session.state.get().queued, session.state.get().isBlocked], [MAX_WAITING, true])
  assert.throws(() => session.beginGesture(), error => error.code === 'busy')
  await host.release()
  assert.deepEqual([session.state.get().queued, session.state.get().isBlocked], [MAX_WAITING - 1, false])
  await all()
  assert.equal(host.accepted.length, MAX_WAITING)
})

test('服务端整理过的结果不算别人的改动：后面排着的和手上的照样放得上', async t => {
  let stamp = 0
  const normalise = record => { if (record.typeName === 'shape') record.meta = { ...record.meta, stamp: ++stamp } }
  const { host, session, gesture, at, stored, all } = await open(t, ['a', 'b'], { normalise })
  gesture([update('a', { x: 10 })])
  gesture([update('a', { y: 20 })])
  session.beginGesture()
  session.preview([update('a', { x: 30 })])
  await host.release()
  const { lastError, isGestureActive } = session.state.get()
  assert.deepEqual([at('a').x, at('a').y, at('a').meta.stamp >= 1, lastError, isGestureActive], [30, 20, true, null, true])
  await host.release()
  const held = session.commitGesture()
  await all()
  await held
  assert.deepEqual([stored('a').x, stored('a').y, host.depth(), session.state.get().lastError], [30, 20, 3, null])
})

test('前一笔被拒：建在它上面的一起退回，只说一次；不相干的照存', async t => {
  const { host, session, gesture, at, stored } = await open(t)
  const first = gesture([update('a', { x: 10 })])
  const onTop = gesture([update('a', { y: 20 })])
  const apart = gesture([update('b', { x: 99 })])
  await host.release('refused')
  const errors = await Promise.all([first, onTop].map(saved => saved.then(() => null, error => error)))
  assert.equal(errors[0], errors[1], '同一句话')
  assert.match(errors[0].message, /2 步.*1 个元素.*服务端拒收/)
  assert.equal(session.state.get().lastError.message, errors[0].message)
  assert.deepEqual([at('a').x, at('a').y, at('b').x], [0, 0, 99])
  await host.release()
  await apart
  assert.deepEqual([stored('a').x, stored('a').y, stored('b').x, host.depth()], [0, 0, 99, 1])
})

test('别人改了同一个元素：那一笔和建在它上面的放弃，别人的改动原样留着', async t => {
  const { host, session, gesture, at, stored } = await open(t)
  const first = gesture([update('a', { x: 10 })])
  const onTop = gesture([update('a', { y: 20 })])
  const apart = gesture([update('b', { x: 99 })])
  await settle()
  await host.remote([update('a', { x: 500 })])
  await host.release()
  await assert.rejects(first, error => error.code === 'conflict')
  await assert.rejects(onTop, error => error.code === 'conflict')
  await host.release()
  await apart
  assert.deepEqual([at('a').x, stored('a').x, stored('a').y, stored('b').x, host.depth()], [500, 500, 0, 99, 1])
})

test('服务没答复：这一笔记为没保存，后面的一笔一笔带着它发，和慢慢做一样', async t => {
  const { host, session, gesture, at, stored, all } = await open(t)
  const first = gesture([update('a', { x: 10 })])
  const second = gesture([update('b', { x: 99 })])
  await host.release('unanswered')
  assert.equal((await first).unsaved.code, 'unreachable')
  assert.deepEqual([session.state.get().pending.records, at('a').x, at('b').x], [1, 10, 99])
  await all()
  await second
  assert.deepEqual([stored('a').x, stored('b').x, session.state.get().pending, host.depth()], [10, 99, null, 1])
})

test('命令排在手势后面发；中间别人插了一手照旧拒；前一笔被放弃时命令不做', async t => {
  const { host, session, gesture, stored, all } = await open(t)
  gesture([update('a', { x: 10 })])
  const pasted = session.commitCommands([shape('pasted', { x: 900 })])
  assert.equal(session.state.get().isBlocked, true)
  await all()
  await pasted
  assert.equal(stored('pasted').x, 900)

  gesture([update('a', { x: 20 })])
  const late = session.commitCommands([shape('late')])
  late.catch(() => {})
  await settle()
  await host.remote([update('c', { x: 7 })])
  await all()
  await assert.rejects(late, error => error.code === 'conflict')
  assert.equal(stored('late'), undefined)

  const refused = gesture([update('a', { x: 30 })])
  const onTop = session.commitCommands([update('a', { y: 5 })])
  onTop.catch(() => {})
  await host.release('refused')
  await assert.rejects(refused)
  await assert.rejects(onTop, error => error.code === 'conflict')
  assert.equal(host.held, 0)

  // Not only the latest: any gesture on screen when the command was written.
  const early = gesture([update('b', { x: 3 })])
  gesture([update('c', { x: 4 })])
  const built = session.commitCommands([update('b', { y: 8 })])
  built.catch(() => {})
  await host.release('refused')
  await assert.rejects(early)
  await all()
  await assert.rejects(built, error => error.code === 'conflict')
  assert.deepEqual([stored('b').x, stored('b').y, stored('c').x], [200, 0, 4])
})

// How many sequences each comparison runs, in eight tests so that none takes long on a busy machine.
// STACK_SEEDS widens it for a longer hunt (4000 take about two minutes each).
const SEEDS = Number(process.env.STACK_SEEDS) || 160
const blocks = Array.from({ length: 8 }, (_, part) => [Math.floor(SEEDS * part / 8) + 1, Math.floor(SEEDS * (part + 1) / 8)])
// Random actions against a slow or failing service (#805). Each action stamps the record it
// writes, so that what the service took can be told apart afterwards.
function random(seed) {
  let value = seed >>> 0
  const next = () => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 2 ** 32
  return { next, pick: list => list[Math.floor(next() * list.length)], under: chance => next() < chance }
}
const names = ['a', 'b', 'c']
function actionsFor(rng, length) {
  const kinds = ['move', 'move', 'move', 'colour', 'type', 'delete', 'create', 'undo', 'redo', 'command', 'cancel']
  return Array.from({ length }, (_, n) => ({ n, kind: rng.pick(kinds), which: rng.next(), by: 1 + Math.floor(rng.next() * 40) }))
}
function commandsFor(session, action) {
  const shapes = session.store.allRecords().filter(record => record.typeName === 'shape').sort((a, b) => a.id < b.id ? -1 : 1)
  if (action.kind === 'create') return [shape(`new${action.n}`, { x: action.by, y: 300, meta: { [`op${action.n}`]: true } })]
  const target = shapes[Math.floor(action.which * shapes.length)]
  if (!target) return null
  if (action.kind === 'delete') return [{ type: 'delete', ids: [target.id] }]
  const meta = { ...target.meta, [`op${action.n}`]: true }
  const changes = action.kind === 'colour' ? { props: { color: 'red' } }
    : action.kind === 'type' ? { props: { richText: words(`t${action.n}`) } } : { x: target.x + action.by }
  return [{ type: 'update', id: target.id, changes: { ...changes, meta } }]
}
// As the real service tidies what it is sent: in fields no action reads, so that slow and fast still
// ask for the same things.
const tidy = record => {
  if (record.typeName !== 'shape') return
  record.y = Math.ceil(record.y / 10) * 10
  record.meta = { ...record.meta, tidied: true }
}
const words = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
// Issues one action if it can be taken now; the promise of its save, boxed, or nothing. A gesture
// stays in the hand while `meanwhile` lets replies arrive.
async function issue(session, action, meanwhile) {
  if (action.kind === 'undo' || action.kind === 'redo') {
    const left = session.state.get().history[action.kind] || session.state.get().isSubmitting
    return left ? { saved: session[action.kind]() } : null
  }
  const commands = commandsFor(session, action)
  if (!commands) return null
  if (action.kind === 'command') return { saved: session.commitCommands(commands) }
  const [command] = commands
  session.beginGesture()
  // Dragged half way and let go of with Esc: nothing of it is saved, and what waits stays.
  if (action.kind === 'cancel') {
    session.preview([{ type: 'update', id: command.id, changes: { x: command.changes.x + 1 } }])
    await meanwhile()
    if (session.state.get().isGestureActive) session.cancelGesture()
    return null
  }
  // Half way there first: a drag under way, a word half typed.
  if (action.kind === 'move') session.preview([{ type: 'update', id: command.id, changes: { x: command.changes.x + 1 } }])
  else if (action.kind === 'type') session.preview([{ type: 'update', id: command.id, changes: { props: { richText: words('t') } } }])
  else session.preview(commands)
  await meanwhile()
  // Given up with what it was drawn on while it was still in the hand.
  if (!session.state.get().isGestureActive) return null
  if (action.kind === 'move' || action.kind === 'type') session.preview(commands)
  return { saved: session.commitGesture() }
}
// The shapes of a store by id, with what the actions can change.
const shapesOf = store => Object.values(store).filter(record => record.typeName === 'shape').sort((a, b) => a.id < b.id ? -1 : 1)
const looks = r => [r.id, r.x, r.y, r.props.color, JSON.stringify(r.props.richText), Object.keys(r.meta).sort().join()]
const shown = store => shapesOf(store).map(looks)

async function run(seed, { stacked }) {
  const rng = random(seed), pace = random(seed + 1)
  const host = stackingHost(board(names), { normalise: seed % 2 ? tidy : undefined })
  const session = await createEditorSession({ transport: host.transport, actor: ME })
  for (const action of actionsFor(rng, 8)) {
    // What the editing layer does: nothing new while a result is still to be seen.
    while (session.state.get().isBlocked) await host.release()
    const meanwhile = async () => { if (stacked && pace.under(0.4)) await host.release() }
    const issued = await issue(session, action, meanwhile)
    issued?.saved.catch(() => {})
    if (!stacked) while (await host.release()) { /* one at a time */ }
    else while (pace.under(0.3) && await host.release()) { /* at any pace */ }
  }
  while (await host.release()) { /* drain */ }
  await session.whenIdle()
  const screen = shown(session.store.getStoreSnapshot().store)
  const result = { board: shown(host.current().store), screen, depth: host.depth(), error: session.state.get().lastError }
  session.dispose()
  return result
}

for (const [from, to] of blocks) {
  test(`随机对照 ${from}–${to}：服务快慢随意时，和一笔一笔慢慢做结果一样、撤销步数一样（#805）`, async () => {
    for (let seed = from; seed <= to; seed++) {
      const slow = await run(seed, { stacked: false }), fast = await run(seed, { stacked: true })
      const note = `seed ${seed}`
      assert.deepEqual(fast.board, slow.board, note)
      assert.equal(fast.depth, slow.depth, note)
      assert.deepEqual(fast.screen, fast.board, note)
    }
  })
}

async function chaos(seed) {
  const rng = random(seed), pace = random(seed + 1)
  const normalise = seed % 2 ? tidy : undefined
  const host = stackingHost(board(names), { normalise })
  const session = await createEditorSession({ transport: host.transport, actor: ME })
  const note = `seed ${seed}`, outcomes = [], foreign = []
  // A tidied save whose reply is lost is still told as not saved (#821, from before this change).
  const fate = () => pace.pick(['ok', 'ok', 'ok', 'ok', 'refused', 'unanswered', normalise ? 'ok' : 'lost'])
  for (const action of actionsFor(rng, 10)) {
    while (session.state.get().isBlocked) await host.release(fate())
    if (pace.under(0.2)) {
      const [target] = shapesOf(host.current().store)
      if (target) {
        foreign.push({ from: host.accepted.length, id: target.id, mark: `by${action.n}` })
        await host.remote([{ type: 'update', id: target.id, changes: { y: target.y + 1, meta: { ...target.meta, [`by${action.n}`]: true } } }])
      }
    }
    // Stuck work is the host's to back up and give up.
    const stuck = () => session.state.get().pending && session.state.get().pending.reason !== 'unsaved'
    if (stuck()) { while (await host.release()) { /* drain */ } await session.whenIdle(); if (stuck()) session.discardPending() }
    let saved
    const meanwhile = async () => { if (pace.under(0.3)) await host.release(fate()) }
    try { saved = (await issue(session, action, meanwhile))?.saved } catch (error) {
      assert.ok(['pending', 'busy', 'conflict'].includes(error.code), `${note}: ${error.message}`)
    }
    if (saved && !['undo', 'redo'].includes(action.kind)) {
      outcomes.push({ n: action.n, kind: action.kind, outcome: saved.then(reply => reply.unsaved ? 'unsaved' : 'saved', () => 'given up') })
    } else saved?.catch(() => {})
    while (pace.under(0.4) && await host.release(fate())) { /* at any pace */ }
  }
  while (await host.release()) { /* the service is well again */ }
  await session.whenIdle()
  if (session.state.get().pending) {
    const again = session.state.get().pending.reason === 'unsaved' ? session.retry() : null
    while (await host.release()) { /* drain */ }
    await again?.catch(() => {})
    await session.whenIdle()
    if (session.state.get().pending) session.discardPending()
  }
  await session.whenIdle()
  assert.deepEqual(shown(session.store.getStoreSnapshot().store), shown(host.current().store), `${note}: screen`)
  // Each stamp the service took once, and the ones given up never.
  const marks = new Map()
  host.accepted.forEach((entry, index) => {
    if (entry.actor !== ME) return
    for (const record of entry.records) {
      for (const key of Object.keys(record.meta ?? {})) if (key.startsWith('op') && !marks.has(key)) marks.set(key, index)
    }
  })
  for (const { n, kind, outcome } of outcomes) {
    const result = await outcome
    // A command whose reply was lost may well have been saved: it is reported and never sent again.
    if (result === 'given up' && !['delete', 'command'].includes(kind)) assert.equal(marks.has(`op${n}`), false, `${note}: op${n} was given up yet saved`)
    if (result === 'saved' && kind !== 'delete') assert.equal(marks.has(`op${n}`), true, `${note}: op${n} was saved yet is missing`)
  }
  // Nothing of someone else's is written over.
  for (const { from, id, mark } of foreign) {
    for (const entry of host.accepted.slice(from + 1)) {
      if (entry.actor !== ME) continue
      for (const record of entry.records) if (record.id === id) assert.ok(record.meta[mark], `${note}: ${mark} written over`)
    }
  }
  session.dispose()
}

for (const [from, to] of blocks) {
  test(`随机对照 ${from}–${to}：服务拒收、没答复、回执丢失、别人插手时，不丢不重、不盖别人的（#805）`, async () => {
    for (let seed = from; seed <= to; seed++) await chaos(seed)
  })
}

test('命令带的版本号已经旧了：就算前面还排着自己的几笔，也照旧按冲突处理（#805）', async t => {
  const { host, session, gesture, stored, all } = await open(t)
  const before = session.state.get().revision
  gesture([update('a', { x: 10 })])
  gesture([update('b', { x: 20 })])
  await host.release()
  const late = session.commitCommands([update('c', { x: 5 })], { expectedRevision: before })
  late.catch(() => {})
  await all()
  await assert.rejects(late, error => error.code === 'conflict')
  assert.deepEqual([stored('a').x, stored('b').x, stored('c').x], [10, 20, 400])
})

// A save far enough back that no press below can mean it.
async function savedFirst(t) {
  const opened = await open(t)
  const first = opened.gesture([update('c', { x: 777 })])
  await opened.all()
  await first
  return opened
}
for (const [fate, what] of [['refused', '前一笔被拒、后一笔存上'], ['unanswered', '前一笔没得到答复、和后一笔合成一笔存上']]) {
  test(`连按两下撤销：${what}，不会多退到更早存好的那一笔（#805）`, async t => {
    const { host, session, gesture, stored, all } = await savedFirst(t)
    gesture([update('a', { x: 10 })])
    gesture([update('b', { x: 20 })])
    const presses = [session.undo(), session.undo()]
    await host.release(fate)
    await all()
    await Promise.all(presses)
    assert.deepEqual([stored('a').x, stored('b').x, stored('c').x], [0, 200, 777])
  })
}

test('几笔合成一笔存上、都停下以后连按两下撤销，第二下不会撤到更早那一笔（#805）', async t => {
  const { host, session, gesture, stored, all } = await savedFirst(t)
  const merged = [gesture([update('a', { x: 10 })]), gesture([update('b', { x: 20 })])]
  await host.release('unanswered')
  await all()
  await Promise.all(merged)
  const presses = [session.undo(), session.undo()]
  await all()
  await Promise.all(presses)
  assert.deepEqual([stored('a').x, stored('b').x, stored('c').x], [0, 200, 777])
  // Seen taken back, the next press means the one before.
  const again = session.undo()
  await all()
  await again
  assert.equal(stored('c').x, 400)
})

test('排着的一笔什么也没改到、不占撤销步数：连按两下撤销不会多退（#805）', async t => {
  const { session, gesture, stored, all } = await savedFirst(t)
  gesture([update('a', { x: 10 })])
  const same = session.commitCommands([update('b', { x: 200 })])
  const presses = [session.undo(), session.undo()]
  await all()
  await Promise.all([same, ...presses])
  assert.deepEqual([stored('a').x, stored('c').x], [0, 777])
})

test('连按两下撤销再连按两下重做：两笔合成一笔时，回到按之前的样子（#805）', async t => {
  const { host, session, gesture, stored, all } = await savedFirst(t)
  gesture([update('a', { x: 10 })])
  gesture([update('b', { x: 20 })])
  const presses = [session.undo(), session.undo(), session.redo(), session.redo()]
  await host.release('unanswered')
  await all()
  await Promise.all(presses)
  assert.deepEqual([stored('a').x, stored('b').x, stored('c').x], [10, 20, 777])
})

// Every gesture draws a shape of its own, so what each press did can be read off the board. A press
// of undo means the newest drawing that is on the board, or on its way there, once the presses
// before it are through. What no press means, and was not saved together with something one means,
// must still be there at the end.
async function presses(seed) {
  const rng = random(seed), pace = random(seed + 1)
  const host = stackingHost(board(['base']))
  const session = await createEditorSession({ transport: host.transport, actor: ME })
  const fate = () => pace.pick(['ok', 'ok', 'ok', 'refused', 'unanswered', 'lost'])
  const has = (store, name) => Boolean(store[`shape:${name}`])
  const everSaved = name => host.accepted.some(entry => entry.records.some(record => record.id === `shape:${name}`))
  let pending = [], undone = []
  const drawn = [], meant = new Set()
  const draw = name => {
    session.beginGesture()
    session.preview([shape(name)])
    session.commitGesture().catch(() => {})
    drawn.push(name)
    undone = []
  }
  const staying = name => {
    const onScreen = Boolean(session.store.get(`shape:${name}`))
    const last = pending.findLast(press => press.name === name)
    // A redo still on its way cannot bring back a drawing that was never saved.
    return last ? last.direction === 'redo' && (onScreen || everSaved(name)) : onScreen
  }
  const press = direction => {
    const name = direction === 'undo' ? drawn.findLast(staying) : undone.pop()
    if (name && direction === 'undo') {
      undone.push(name)
      meant.add(name)
    }
    const mine = { direction, name }
    pending.push(mine)
    const through = () => { pending = pending.filter(other => other !== mine) }
    session[direction]().then(through, through)
  }
  draw('first')
  while (await host.release()) { /* saved */ }
  for (let step = 0; step < 14; step++) {
    const stuck = () => session.state.get().pending && session.state.get().pending.reason !== 'unsaved'
    if (stuck()) { while (await host.release()) { /* drain */ } await session.whenIdle(); if (stuck()) session.discardPending() }
    const kind = rng.pick(['draw', 'draw', 'undo', 'undo', 'redo', 'reply', 'reply'])
    if (kind === 'draw' && !session.state.get().isBlocked) draw(`d${step}`)
    else if (kind === 'undo' || kind === 'redo') press(kind)
    else await host.release(fate())
  }
  while (await host.release()) { /* drain */ }
  await session.whenIdle()
  // One step holds what the service first saw in the same write.
  const together = name => {
    const write = host.accepted.find(entry => entry.records.some(record => record.id === `shape:${name}`))
    return drawn.filter(other => write?.records.some(record => record.id === `shape:${other}`))
  }
  for (const name of drawn.filter(everSaved)) {
    if (together(name).some(other => meant.has(other))) continue
    assert.ok(has(host.current().store, name), `seed ${seed}: ${name} was taken back by a press that did not mean it`)
  }
  session.dispose()
}

for (const [from, to] of blocks) {
  test(`随机对照 ${from}–${to}：连着撤销重做、前面的被拒或没答复时，撤销不越过按下时认准的那一笔（#805）`, async () => {
    for (let seed = from; seed <= to; seed++) await presses(seed)
  })
}
