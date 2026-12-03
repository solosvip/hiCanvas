import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands, recordCanvasTransaction, undoCanvasTransaction, redoCanvasTransaction } from '../engine/index.js'
import { shapeToPagePoint } from '../renderer/geometry.js'
import { getIndicesBetween } from '@tldraw/utils'
import { creationFixture } from './creation-test-fixture.mjs'
import { geo, frame, arrow, bind, both, reparent, reorder, run, layers } from './layer-order-fixture.mjs'

// Which layer a bound arrow is in and where in it, as the isolated legacy app has it
// (#295; 2026-12-01, K01, K03, N16-N20). Read as "parent: children from the bottom".
// F at the bottom, then B, Y, C, Z, D from the bottom up; B and C side by side.
const start = (...more) => run(createCanvasSnapshot(), frame('F', 650, 100), geo('B', 100, 300), geo('Y', 100, 500), geo('C', 400, 300), geo('Z', 250, 250), geo('D', 400, 550), ...more)
const drawn = (...more) => run(start(...more), arrow('A'), both('A', 'B', 'C'))

test('连上两头：箭头紧贴在两个对象里上面那个的正上方，不管原来在哪', () => {
  assert.equal(layers(drawn()), 'page: F B Y C A Z D')
  const bottom = run(start(), arrow('A'), { type: 'update', id: 'shape:A', changes: { index: 'a0' } })
  assert.equal(layers(bottom), 'page: A F B Y C Z D')
  assert.equal(layers(run(bottom, both('A', 'B', 'C'))), 'page: F B Y C A Z D')
  assert.equal(layers(run(start(), arrow('A'), bind('A', 'start', 'Z'))), 'page: F B Y C Z A D')
  assert.equal(layers(run(drawn(), arrow('A2'), both('A2', 'B', 'C'))), 'page: F B Y C A2 A Z D')
})

test('连上两头：放进两个对象所在层共同的那一层；连到画框本身算画框外面', () => {
  const inF = [geo('K', 100, 100, { parentId: 'shape:F' }), geo('M', 300, 100, { parentId: 'shape:F' })]
  assert.equal(layers(run(start(...inF), arrow('A'), both('A', 'K', 'M'))), 'page: F B Y C Z D | F: K M A')
  assert.equal(layers(run(start(...inF), arrow('A'), both('A', 'K', 'C'))), 'page: F B Y C A Z D | F: K M')
  assert.equal(layers(run(start(...inF), arrow('A'), both('A', 'K', 'F'))), 'page: F A B Y C Z D | F: K M')
  assert.equal(layers(run(start(...inF), arrow('A', 50, 50, { parentId: 'shape:F' }), both('A', 'K', 'M'))), 'page: F B Y C Z D | F: K M A')
  const grouped = run(start(), { type: 'group_shapes', ids: ['shape:B', 'shape:C'], groupId: 'shape:g' }, arrow('A'), both('A', 'B', 'C'))
  assert.equal(layers(grouped), 'page: F Y g Z D | g: B C A')
  assert.equal(layers(run(start(), { type: 'group_shapes', ids: ['shape:B', 'shape:Y'], groupId: 'shape:g' }, arrow('A'), both('A', 'B', 'C'))), 'page: F g C A Z D | g: B Y')
  assert.equal(layers(run(start(), arrow('A'), both('A', 'B', 'B'))), 'page: F B A Y C Z D')
})

test('只连一头：放进箭头和那个对象共同的那一层', () => {
  const inF = geo('K', 100, 100, { parentId: 'shape:F' })
  assert.equal(layers(run(start(inF), arrow('A', 50, 300, { parentId: 'shape:F' }), bind('A', 'end', 'K'))), 'page: F B Y C Z D | F: K A')
  assert.equal(layers(run(start(inF), arrow('A', 50, 300, { parentId: 'shape:F' }), bind('A', 'end', 'C'))), 'page: F B Y C A Z D | F: K')
  assert.equal(layers(run(start(inF), arrow('A', 50, 300, { parentId: 'shape:F' }), bind('A', 'end', 'F'))), 'page: F A B Y C Z D | F: K')
  assert.equal(layers(run(start(inF), arrow('A'), bind('A', 'end', 'K'))), 'page: F A B Y C Z D | F: K')
})

test('连着的对象进出画框、编组、解组，箭头跟着换层', () => {
  let s = run(drawn(), reparent(['B'], 'F'))
  assert.equal(layers(s), 'page: F Y C A Z D | F: B')
  s = run(s, reparent(['C'], 'F'))
  assert.equal(layers(s), 'page: F Y Z D | F: B C A')
  s = run(s, reparent(['B'], 'page'))
  assert.equal(layers(s), 'page: F Y Z D B A | F: C')
  s = run(drawn(), { type: 'group_shapes', ids: ['shape:B', 'shape:C'], groupId: 'shape:g' })
  assert.equal(layers(s), 'page: F Y g Z D | g: B C A')
  assert.equal(layers(run(s, { type: 'ungroup_shapes', ids: ['shape:g'] })), 'page: F Y B C A Z D')
  assert.equal(layers(run(drawn(), { type: 'group_shapes', ids: ['shape:B', 'shape:Z'], groupId: 'shape:g' })), 'page: F Y C g A D | g: B Z')
  // The group that has B goes into the frame that has C, and out again (legacy N20).
  const inGroup = run(createCanvasSnapshot(), frame('F', 650, 100), geo('B', 100, 300), geo('Y', 100, 500), geo('Z', 250, 250), geo('D', 400, 550), geo('C', 400, 100, { parentId: 'shape:F' }), { type: 'group_shapes', ids: ['shape:B', 'shape:Y'], groupId: 'shape:g' }, arrow('A'), both('A', 'B', 'C'))
  assert.equal(layers(inGroup), 'page: F g A Z D | F: C | g: B Y')
  s = run(inGroup, reparent(['g'], 'F'))
  assert.equal(layers(s), 'page: F Z D | F: C g A | g: B Y')
  assert.equal(layers(run(s, reparent(['g'], 'page'))), 'page: F Z D g A | F: C | g: B Y')
  // Two groups deep, the same.
  const deeper = run(inGroup, { type: 'group_shapes', ids: ['shape:g', 'shape:Z'], groupId: 'shape:h' })
  assert.equal(layers(deeper), 'page: F h A D | F: C | h: g Z | g: B Y')
  assert.equal(layers(run(deeper, reparent(['h'], 'F'))), 'page: F D | F: C h A | h: g Z | g: B Y')
})

test('改前后次序：连着的对象换位置，箭头跟到上面那个的正上方；箭头自己挪不动', () => {
  assert.equal(layers(run(drawn(), reorder(['B'], 'front'))), 'page: F Y C Z D B A')
  assert.equal(layers(run(drawn(), reorder(['C'], 'back'))), 'page: C F B A Y Z D')
  for (const operation of ['front', 'forward', 'backward', 'back']) assert.equal(layers(run(drawn(), reorder(['A'], operation))), 'page: F B Y C A Z D', operation)
  assert.equal(layers(run(drawn(), reorder(['Y'], 'front'))), 'page: F B C A Z D Y')
  // Each its own edit, as in legacy; the two keep their order above B.
  assert.equal(layers(run(run(drawn(), arrow('A2'), both('A2', 'B', 'C')), reorder(['C'], 'back'))), 'page: C F B A2 A Y Z D')
  // Both put in one go keep their order, whichever was bound first.
  const two = run(start(), arrow('P'), arrow('Q'))
  const twice = { ...two, store: { ...two.store, ...Object.fromEntries([...both('P', 'B', 'C'), ...both('Q', 'B', 'C')].map(({ record }) => [record.id, record])) } }
  assert.equal(layers(run(twice, reorder(['C'], 'back'))), 'page: C F B P Q Y Z D')
  // The group or frame that has B only put in front or behind: the arrow stays (legacy N19).
  const grouped = run(start(), { type: 'group_shapes', ids: ['shape:B', 'shape:Y'], groupId: 'shape:g' }, arrow('A'), both('A', 'B', 'C'))
  assert.equal(layers(grouped), 'page: F g C A Z D | g: B Y')
  assert.equal(layers(run(grouped, reorder(['g'], 'front'))), 'page: F C A Z D g | g: B Y')
  // Forward as the menu has it: past the next sibling it touches, here the arrow.
  assert.equal(layers(run(grouped, { ...reorder(['g'], 'forward'), mode: 'overlapping' })), 'page: F C A g Z D | g: B Y')
  const framed = run(start(geo('K', 100, 100, { parentId: 'shape:F' })), arrow('A'), both('A', 'K', 'C'))
  assert.equal(layers(run(framed, reorder(['F'], 'front'))), 'page: B Y C A Z D F | F: K')
  // A free arrow goes where it is put.
  assert.equal(layers(run(start(), arrow('A'), reorder(['A'], 'back'))), 'page: A F B Y C Z D')
})

test('只改样子、只挪位置、断开一头：箭头不动；连接点换位置或换对象：重新摆', () => {
  const drawnOnce = drawn(), [between] = getIndicesBetween(drawnOnce.store['shape:C'].index, drawnOnce.store['shape:A'].index, 1)
  const apart = run(drawnOnce, { type: 'update', id: 'shape:D', changes: { index: between } })
  assert.equal(layers(apart), 'page: F B Y C D A Z')
  assert.equal(layers(run(apart, { type: 'update', id: 'shape:A', changes: { props: { color: 'red' } } })), 'page: F B Y C D A Z')
  assert.equal(layers(run(apart, { type: 'update', id: 'shape:C', changes: { x: 420 } })), 'page: F B Y C D A Z')
  assert.equal(layers(run(apart, { type: 'delete', ids: ['binding:A-end'] })), 'page: F B Y C D A Z')
  assert.equal(layers(run(apart, { type: 'put', record: { ...apart.store['binding:A-end'], toId: 'shape:Y' } })), 'page: F B Y A C D Z')
  // The end moved on C (legacy N18): put again just above C.
  assert.equal(layers(run(apart, { type: 'put', record: { ...apart.store['binding:A-end'], props: { ...apart.store['binding:A-end'].props, normalizedAnchor: { x: .2, y: .7 } } } })), 'page: F B Y C A D Z')
  // A board as it was opened is not put right by an edit that does not touch the arrow.
  const misplaced = run(start(), arrow('A'), { type: 'update', id: 'shape:A', changes: { index: 'a0' } })
  const opened = { ...misplaced, store: { ...misplaced.store, 'binding:A-start': bind('A', 'start', 'B').record, 'binding:A-end': bind('A', 'end', 'C').record } }
  assert.equal(layers(run(opened, { type: 'update', id: 'shape:Z', changes: { props: { color: 'red' } } })), 'page: A F B Y C Z D')
  assert.equal(layers(run(opened, { type: 'update', id: 'shape:C', changes: { x: 420 } })), 'page: A F B Y C Z D')
  // Only what the batch changes in the end counts: an end moved and put back is not moved.
  const end = opened.store['binding:A-end'], at = (x, y) => ({ type: 'put', record: { ...end, props: { ...end.props, normalizedAnchor: { x, y } } } })
  assert.equal(layers(run(opened, at(.2, .7), at(.5, .5))), 'page: A F B Y C Z D')
  assert.equal(layers(run(opened, { type: 'update', id: 'shape:C', changes: { index: 'a0' } }, { type: 'update', id: 'shape:C', changes: { index: opened.store['shape:C'].index } })), 'page: A F B Y C Z D')
  // Already just above, the arrow is not touched at all.
  const touched = executeCanvasCommands(drawnOnce, [{ type: 'put', record: { ...drawnOnce.store['binding:A-end'], props: { ...drawnOnce.store['binding:A-end'].props, normalizedAnchor: { x: .2, y: .7 } } } }])
  assert.equal(layers(touched.snapshot), 'page: F B Y C A Z D')
  assert.equal('shape:A' in touched.changes.updated, false)
})

test('换层时箭头在画布上一点不动，转过的画框、画框里的组、回到画板都一样', () => {
  const base = run(createCanvasSnapshot(), frame('F', 400, 100, { rotation: .5 }), geo('K', 100, 100, { parentId: 'shape:F' }), geo('M', 300, 160, { parentId: 'shape:F', rotation: .3 }), geo('C', 100, 500), arrow('A', 220, 330, { rotation: .2 }))
  const turn = (s, id) => { let sum = 0; for (let r = s.store[id]; r?.typeName === 'shape'; r = s.store[r.parentId]) sum += r.rotation; return sum }
  const still = (s, what) => {
    const p = shapeToPagePoint(s, 'shape:A', { x: 0, y: 0 })
    assert.ok(Math.abs(p.x - 220) < 1e-6 && Math.abs(p.y - 330) < 1e-6 && Math.abs(turn(s, 'shape:A') - .2) < 1e-9, what)
  }
  const inside = run(base, both('A', 'K', 'M'))
  assert.equal(inside.store['shape:A'].parentId, 'shape:F'); still(inside, 'into the frame')
  const grouped = run(base, { type: 'group_shapes', ids: ['shape:K', 'shape:M'], groupId: 'shape:g' }, both('A', 'K', 'M'))
  assert.equal(grouped.store['shape:A'].parentId, 'shape:g'); still(grouped, 'into a group in the frame')
  const out = run(inside, { type: 'put', record: { ...inside.store['binding:A-end'], toId: 'shape:C' } })
  assert.equal(out.store['shape:A'].parentId, 'page:page'); still(out, 'back on the page')
})

test('连上和换层是同一次改动：一次撤销全部回去，重做全部回来', () => {
  const before = start(geo('K', 100, 100, { parentId: 'shape:F' }), geo('M', 300, 100, { parentId: 'shape:F' }))
  const result = executeCanvasCommands(before, [arrow('A'), ...both('A', 'K', 'M')])
  assert.equal(layers(result.snapshot), 'page: F B Y C Z D | F: K M A')
  const history = recordCanvasTransaction(undefined, 'me', result.changes)
  const undone = undoCanvasTransaction(result.snapshot, history, 'me')
  assert.equal(layers(undone.snapshot), layers(before))
  assert.equal(layers(redoCanvasTransaction(undone.snapshot, undone.history, 'me').snapshot), 'page: F B Y C Z D | F: K M A')
})

test('锁住的不动：箭头锁着、要进的画框锁着都留在原处', () => {
  const inF = [geo('K', 100, 100, { parentId: 'shape:F' }), geo('M', 300, 100, { parentId: 'shape:F' })]
  assert.equal(layers(run(start(...inF), arrow('A'), { type: 'update', id: 'shape:A', changes: { isLocked: true } }, both('A', 'K', 'M'))), 'page: F B Y C Z D A | F: K M')
  const locked = run(start(...inF), arrow('A'), { type: 'update', id: 'shape:F', changes: { isLocked: true } })
  assert.equal(layers(run(locked, both('A', 'K', 'M'))), 'page: F B Y C Z D A | F: K M')
})

test('把连着别处的箭头和别的对象编组：箭头回原层，组里只剩一个就不成组（旧版 N18）', () => {
  const group = ids => ({ type: 'group_shapes', ids: ids.map(id => `shape:${id}`), groupId: 'shape:g' })
  assert.equal(layers(run(drawn(), group(['A', 'Z']))), 'page: F B Y C A Z D')
  assert.equal(layers(run(drawn(), group(['A', 'D']))), 'page: F B Y C A Z D')
  // Legacy has B where the group was (F Y C B A Z D); here the group undone puts B
  // back where it was before, as ungrouping does (#308). The arrow is just above C.
  assert.equal(layers(run(drawn(), group(['A', 'B']))), 'page: F B Y C A Z D')
  assert.equal(layers(run(drawn(), group(['A', 'B', 'Y']))), 'page: F C g A Z D | g: B Y')
  const oneEnd = run(start(), arrow('A'), bind('A', 'start', 'B'))
  assert.equal(layers(oneEnd), 'page: F B A Y C Z D')
  assert.equal(layers(run(oneEnd, group(['A', 'Y']))), 'page: F B A Y C Z D')
  assert.equal(layers(run(start(), arrow('A'), group(['A', 'Z']))), 'page: F B Y C D g | g: Z A')
  assert.equal(layers(run(drawn(), group(['B', 'C', 'Y']))), 'page: F g Z D | g: B Y C A')
})

test('组只剩一个自动解散后，连着的对象换了位置，箭头再摆一次', () => {
  const s = run(createCanvasSnapshot(), geo('C', 400, 300), geo('B', 100, 300), geo('Y', 100, 500), geo('Z', 250, 250), { type: 'group_shapes', ids: ['shape:B', 'shape:Z'], groupId: 'shape:g' }, arrow('A'), both('A', 'B', 'C'))
  assert.equal(layers(s), 'page: C Y g A | g: B Z')
  assert.equal(layers(run(s, { type: 'delete', ids: ['shape:Z'] })), 'page: C B A Y')
})

test('拖着时的预览和松手保存的一样：组自动解散后箭头也马上摆好', async () => {
  const f = await creationFixture({ commands: [geo('C', 400, 300), geo('B', 100, 300), geo('Y', 100, 500), geo('Z', 250, 250), { type: 'group_shapes', ids: ['shape:B', 'shape:Z'], groupId: 'shape:g' }, arrow('A'), ...both('A', 'B', 'C')] })
  try {
    f.session.beginGesture(); f.session.preview([{ type: 'delete', ids: ['shape:Z'] }])
    assert.equal(layers({ store: Object.fromEntries(f.session.store.allRecords().map(record => [record.id, record])) }), 'page: C B A Y')
    await f.session.commitGesture()
    assert.equal(layers(f.current()), 'page: C B A Y')
  } finally { f.close() }
})

test('拖着连接点一路滑：中途有对象插到箭头和连着的对象之间，下一步就重新摆', async () => {
  const f = await creationFixture({ commands: [frame('F', 650, 100), geo('B', 100, 300), geo('Y', 100, 500), geo('C', 400, 300), geo('Z', 250, 250), geo('D', 400, 550), geo('K', 100, 100, { parentId: 'shape:F' }), arrow('A'), ...both('A', 'B', 'C')] })
  try {
    const shown = () => layers({ store: Object.fromEntries(f.session.store.allRecords().map(record => [record.id, record])) })
    const end = f.current().store['binding:A-end'], slide = x => f.session.preview([{ type: 'put', record: { ...end, props: { ...end.props, normalizedAnchor: { x, y: .5 } } } }])
    f.session.beginGesture(); slide(.3); slide(.4)
    assert.equal(shown(), 'page: F B Y C A Z D | F: K')
    const [between] = getIndicesBetween(f.current().store['shape:C'].index, f.current().store['shape:A'].index, 1)
    f.session.preview([{ type: 'update', id: 'shape:D', changes: { index: between } }])
    assert.equal(shown(), 'page: F B Y C D A Z | F: K')
    slide(.5)
    assert.equal(shown(), 'page: F B Y C A D Z | F: K')
    // Come out of the frame at the place it had there, between C and the arrow.
    const [inF] = getIndicesBetween(f.session.store.get('shape:C').index, f.session.store.get('shape:A').index, 1)
    f.session.preview([{ type: 'update', id: 'shape:K', changes: { index: inF } }]); slide(.6)
    assert.equal(shown(), 'page: F B Y C A D Z | F: K')
    f.session.preview([{ type: 'update', id: 'shape:K', changes: { parentId: 'page:page' } }])
    assert.equal(shown(), 'page: F B Y C K A D Z')
    slide(.7)
    assert.equal(shown(), 'page: F B Y C A K D Z')
    f.session.cancelGesture()
  } finally { f.close() }
})

test('用箭头工具画：按下在组里的对象上就进了组，拖到同组的另一个上还在组里，松手一次保存，一次撤销连箭头一起回去', async () => {
  const f = await creationFixture({ commands: [geo('Y', 100, 600), geo('B', 100, 300), geo('C', 400, 300), geo('Z', 250, 250), { type: 'group_shapes', ids: ['shape:B', 'shape:C'], groupId: 'shape:g' }] })
  try {
    const made = () => f.previewShapes().find(record => record.type === 'arrow'), kids = (snapshot, parent) => Object.values(snapshot.store).filter(r => r.parentId === parent).sort((a, b) => a.index < b.index ? -1 : 1).map(r => r.type === 'arrow' ? 'A' : r.id.replace('shape:', '')).join(' ')
    f.interaction.setTool('arrow'); f.pointer('move', 150, 350, { buttons: 0 }); f.pointer('down', 150, 350); f.pointer('move', 160, 354)
    // Both ends still on B, which is in g (legacy K03: an arrow from an object to itself).
    assert.equal(made().parentId, 'shape:g')
    f.pointer('move', 300, 700); assert.equal(made().parentId, 'shape:g')
    f.pointer('move', 440, 350); f.pointer('move', 450, 350)
    assert.equal(made().parentId, 'shape:g')
    await f.pointer('up', 450, 350)
    assert.equal(f.commits.length, 1)
    assert.equal(kids(f.current(), 'shape:g'), 'B C A')
    assert.equal(kids(f.current(), 'page:page'), 'Y g Z')
    await f.session.undo()
    assert.equal(kids(f.current(), 'shape:g'), 'B C')
  } finally { f.close() }
})

// Already above what it is bound to with only arrows between, an arrow stays; a line or
// any other shape between, it goes just above (#309; isolated legacy 2026-12-03, AL13,
// AL14, AL20, AL21). C at the top here.
const onTop = (...more) => run(createCanvasSnapshot(), geo('B', 100, 300), geo('Y', 100, 500), geo('Z', 250, 250), geo('D', 400, 550), geo('C', 400, 300), ...more)
test('已经在连着的对象上面、中间只隔着箭头（连没连都算）：原地不动；隔着别的对象或线条：挪到紧贴', () => {
  const first = onTop(arrow('A1'), both('A1', 'B', 'C'))
  assert.equal(layers(first), 'page: B Y Z D C A1')
  assert.equal(layers(run(first, arrow('A2', 900, 700), bind('A2', 'end', 'C'))), 'page: B Y Z D C A1 A2')
  assert.equal(layers(run(first, geo('X', 900, 100), arrow('A2', 900, 700), bind('A2', 'end', 'C'))), 'page: B Y Z D C A2 A1 X')
  assert.equal(layers(run(onTop(arrow('A1', 900, 700), arrow('A2', 900, 600)), bind('A2', 'end', 'C'))), 'page: B Y Z D C A1 A2')
  const line = { type: 'create_shape', id: 'shape:L', shapeType: 'line', x: 900, y: 500 }
  assert.equal(layers(run(onTop(line, arrow('A1', 900, 700)), bind('A1', 'end', 'C'))), 'page: B Y Z D C A1 L')
})

// Drawn, an arrow is bound at its start first and at its end when let go: each time it
// is put as above (legacy AL1, AL16-AL19).
test('画箭头：先连起点、松手连终点，两次各按上面的规则摆', async () => {
  const draw = async (f, from, to) => { f.interaction.setTool('arrow'); f.pointer('down', ...from); for (let i = 1; i <= 8; i++) f.pointer('move', from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await f.pointer('up', ...to) }
  const madeLast = f => Object.values(f.current().store).filter(r => r.typeName === 'shape' && r.type === 'arrow' && r.id !== 'shape:A1')[0].id
  const cTop = [geo('B', 100, 300), geo('Y', 100, 500), geo('Z', 250, 250), geo('D', 400, 550), geo('C', 400, 300)]
  const bTop = [geo('Y', 100, 500), geo('Z', 250, 250), geo('D', 400, 550), geo('C', 400, 300), geo('B', 100, 300)]
  for (const [what, board, on, from, to, expected] of [
    ['C 在最上，已有 B 到 C，再画 B 到 C', cTop, both('A1', 'B', 'C'), [130, 320], [470, 380], 'page: B Y Z D C A2 A1'],
    ['B 在最上、上面有连着 B 的箭头，画 B 到 C', bTop, [bind('A1', 'end', 'B')], [160, 370], [450, 350], 'page: Y Z D C B A1 A2'],
    ['B 在最上、上面有连着 B 的箭头，画 C 到 B', bTop, [bind('A1', 'end', 'B')], [450, 350], [160, 370], 'page: Y Z D C B A2 A1'],
    ['C 在最上、上面有连着 C 的箭头，画 B 到 C', cTop, [bind('A1', 'end', 'C')], [150, 350], [460, 370], 'page: B Y Z D C A2 A1'],
    ['C 在最上、上面有连着 C 的箭头，画 C 到 B', cTop, [bind('A1', 'end', 'C')], [460, 370], [150, 350], 'page: B Y Z D C A1 A2'],
  ]) {
    const f = await creationFixture({ commands: [...board, arrow('A1', 900, 700), ...on] })
    try {
      await draw(f, from, to)
      const id = madeLast(f), names = new Map([[id, 'A2']])
      assert.equal(layers(f.current(), names), expected, what)
      assert.equal(Object.values(f.current().store).filter(r => r.typeName === 'binding' && r.fromId === id).length, 2, `${what} 两头都连上`)
    } finally { f.close() }
  }
})
