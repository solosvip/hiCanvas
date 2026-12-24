// Stacked saves against one at a time, and against a service that refuses, stays silent, loses receipts
// or takes someone else's write in between: random sequences of actions (#805).
import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEditorSession } from '../engine/index.js'
import { shape } from './fixtures/editor-session-fixture.mjs'
import { ME, board, stackingHost } from './fixtures/stacking-fixture.mjs'
import { blocks, random } from './fixtures/stacking-random.mjs'

// Random actions against a slow or failing service (#805). Each action stamps the record it
// writes, so that what the service took can be told apart afterwards.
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
