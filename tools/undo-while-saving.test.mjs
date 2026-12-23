import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { unreachable } from '../server/fixtures/editor-session-fixture.mjs'

// #804: undo and redo pressed while a save is still under way wait for it, and then do what they
// say. They used to be refused, the press lost.
const shape = { type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 100, y: 100, props: { w: 160, h: 110 } }

// A board with one shape whose saves can be held back: `held()` keeps the next one from being
// answered until `answer()`, which lets it through or, with an error, fails it.
async function slow() {
  let gate = null, release
  const f = await creationFixture({ commands: [shape], beforeCommit: async () => {
    const waiting = gate
    gate = null
    const failure = await waiting
    if (failure) throw failure
  } })
  const held = () => { gate = new Promise(resolve => { release = resolve }) }
  const x = () => f.current().store['shape:a']?.x
  const nudge = () => f.interaction.runAction('nudge-right')
  const undo = () => f.key('z', { metaKey: true }), redo = () => f.key('z', { metaKey: true, shiftKey: true })
  // Everything queued is done.
  const settled = () => new Promise(done => setImmediate(done))
  f.interaction.select('first')
  return { f, held, answer: failure => release(failure), x, nudge, undo, redo, settled }
}

test('拖动松手、还没存完就按 ⌘Z：存完接着撤掉这一笔（#804）', async () => {
  const t = await slow()
  try {
    t.f.pointer('down', 180, 155); t.f.pointer('move', 280, 155)
    t.held()
    const dragged = t.f.pointer('up', 280, 155), undone = t.undo()
    t.answer()
    await dragged; await undone
    assert.equal(t.x(), 100)
    assert.equal(t.f.session.store.get('shape:a').x, 100)
    assert.equal(t.f.session.state.get().lastError, null)
    assert.equal(t.f.session.state.get().isSubmitting, false)
  } finally { t.f.close() }
})

test('方向键、改颜色、删除之后马上撤销也一样（#804）', async () => {
  const t = await slow()
  try {
    t.held()
    const moved = t.nudge(), undone = t.undo()
    t.answer()
    await moved; await undone
    assert.equal(t.x(), 100)

    const color = () => t.f.current().store['shape:a'].props.color
    t.held()
    const painted = t.f.interaction.setStyles({ color: 'red' }), unpainted = t.undo()
    t.answer()
    await painted; await unpainted
    assert.equal(color(), 'black')

    t.held()
    const removed = t.f.interaction.runAction('delete'), back = t.undo()
    t.answer()
    await removed; await back
    assert.equal(t.x(), 100)
  } finally { t.f.close() }
})

test('连按两次退两步，撤销后马上重做做回来，一步不多一步不少（#804）', async () => {
  const t = await slow()
  try {
    await t.nudge()
    t.held()
    const second = t.nudge(), undos = [t.undo(), t.undo()]
    assert.equal(t.f.session.state.get().isSubmitting, true)
    t.answer()
    await second; await Promise.all(undos)
    assert.equal(t.x(), 100)

    const redos = [t.redo(), t.redo()]
    const back = t.undo()
    await Promise.all([...redos, back])
    assert.equal(t.x(), 101)
    // Nothing further to undo does not stop the redo queued behind it.
    const all = [t.undo(), t.undo(), t.redo()]
    await Promise.all(all)
    await t.settled()
    assert.equal(t.x(), 101)
    assert.equal(t.f.session.state.get().isSubmitting, false)
  } finally { t.f.close() }
})

test('排在后面的撤销、重做：前一笔被拒收时什么也不做，不往前多退一步（#804）', async () => {
  const t = await slow()
  try {
    await t.nudge()
    t.held()
    const refused = t.nudge(), undos = [t.undo(), t.undo(), t.redo()]
    t.answer(new Error('拒收'))
    await assert.rejects(refused, /拒收/)
    await Promise.all(undos)
    assert.equal(t.x(), 101, '上一步还在')
    // Pressed again on what is now shown, it undoes as ever.
    await t.undo()
    assert.equal(t.x(), 100)
  } finally { t.f.close() }
})

test('前一笔没得到答复、留着没保存时：先补存上，再撤掉它（#804，ADR 0018）', async () => {
  const t = await slow()
  try {
    t.held()
    const moved = t.nudge(), undone = t.undo()
    t.answer(unreachable())
    await moved; await undone
    assert.equal(t.x(), 100)
    assert.equal(t.f.session.state.get().pending, null)
  } finally { t.f.close() }
})
