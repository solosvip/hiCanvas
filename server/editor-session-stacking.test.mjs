import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEditorSession } from '../engine/index.js'
import { MAX_WAITING } from '../engine/runtime/index.js'
import { shape, update } from './fixtures/editor-session-fixture.mjs'
import { ME, board, settle, stackingHost } from './fixtures/stacking-fixture.mjs'
import { blocks, random } from './fixtures/stacking-random.mjs'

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
