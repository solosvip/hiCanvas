import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { arrow, board, create, doc, geo } from './words-fixture.mjs'

// Option held as an arrow's or line's point, or a note's dot, is pressed: the whole
// thing is copied and the copy is moved; Option pressed once the point is dragged
// changes nothing. Every expectation was read from the isolated legacy editor with
// native input, 2026-12-01 (N21, N22).
const B = geo('B', 400, 200, 200, 160), X = arrow('X', 100, 230, 200, 0, { richText: doc('') }), labelled = arrow('X', 100, 230, 200, 0)
const bound = [B, arrow('X', 100, 230, 330, 0, { richText: doc('') }), { type: 'put', record: { id: 'binding:X', typeName: 'binding', type: 'arrow', fromId: 'shape:X', toId: 'shape:B', meta: {}, props: { terminal: 'end', normalizedAnchor: { x: .15, y: .1875 }, isPrecise: true, isExact: false, snap: 'none' } } }]
const L = create('L', 'line', 100, 500, { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 100, y: -60 }, a3: { id: 'a3', index: 'a3', x: 200, y: 0 } } })
const note = create('a', 'note', 300, 200), alt = { altKey: true }
const short = id => id.replace('shape:', '')
const bindings = f => Object.values(f.current().store).filter(r => r.typeName === 'binding').map(b => `${short(b.fromId)}.${b.props.terminal}>${short(b.toId)}`)
const ends = ({ props: p }) => p.points ? Object.values(p.points).sort((a, b) => a.index < b.index ? -1 : 1).map(q => [Math.round(q.x), Math.round(q.y)]) : [[p.start.x, p.start.y], [p.end.x, p.end.y], p.bend].map(v => Array.isArray(v) ? v.map(Math.round) : Math.round(v))

async function holding(commands, chosen, run) {
  await board(commands, async found => {
    const { f } = found, state = () => f.interaction.state.get()
    if (chosen) { f.wait(); await found.click(...{ X: [150, 230], L: [125, 485], a: [350, 250] }[chosen]) }
    if (chosen) assert.deepEqual(state().selectedIds, [`shape:${chosen}`])
    const before = structuredClone(f.current().store)
    // Pressed, past the drag distance, then on to where it is let go.
    const pull = (from, to, held = {}, during = {}) => { f.wait(); f.pointer('move', ...from, { buttons: 0, ...held }); f.pointer('down', ...from, held); f.pointer('move', from[0] + 6, from[1] + 3, held); if (during.altKey) f.key('Alt', alt); f.pointer('move', ...to, { ...held, ...during }) }
    const others = id => f.shapes().filter(shape => !['shape:B', `shape:${id}`].includes(shape.id))
    await run({ ...found, state, pull, others, unchanged: () => isDeepStrictEqual(f.current().store, before), selected: () => state().selectedIds.map(short) })
  })
}

test('按着 Option 按在选着的箭头、线条的点上拖：复制整条，移动复制出来的；原来的不动，不连到下面的对象；一次保存，一次撤销', async () => {
  for (const [what, commands, id, from, to, at] of [
    ['箭头终点', [B, X], 'X', [300, 230], [440, 240], [240, 240]],
    ['箭头起点', [B, X], 'X', [100, 230], [60, 300], [60, 300]],
    ['箭头中点', [B, X], 'X', [200, 230], [200, 290], [100, 290]],
    ['折角箭头的终点', [B, arrow('X', 100, 230, 200, 120, { richText: doc(''), kind: 'elbow' })], 'X', [300, 350], [360, 420], [160, 300]],
    ['线条的终点', [L], 'L', [300, 500], [360, 550], [160, 550]],
    ['线条中间的点', [L], 'L', [200, 440], [220, 400], [120, 460]],
    ['线条能加点的地方', [L], 'L', [150, 470], [150, 420], [100, 450]],
  ]) {
    await holding(commands, id, async ({ f, pull, others, unchanged, selected, shape }) => {
      const original = ends(shape(id)); pull(from, to, alt); await f.pointer('up', ...to, alt)
      const [copy, ...more] = others(id)
      assert.deepEqual([more.length, Math.round(copy.x), Math.round(copy.y), ends(copy), ends(shape(id)), selected(), bindings(f), f.commits.length], [0, ...at, original, original, [short(copy.id)], [], 1], what)
      f.key('Alt', {}, 'key_up'); await f.key('z', { metaKey: true }); assert.deepEqual([unchanged(), selected()], [true, [id]], `${what} 撤销`)
    })
  }
  await holding([B, X], null, async ({ f, pull, others }) => { pull([300, 230], [440, 240], alt); await f.pointer('up', 440, 240, alt); assert.deepEqual(others('X').map(copy => [copy.x, copy.y]), [[240, 240]], '没选中的箭头') })
  await holding([L], null, async ({ f, pull, others }) => { pull([300, 500], [360, 550], alt); await f.pointer('up', 360, 550, alt); assert.deepEqual(others('L').map(copy => [copy.x, copy.y]), [[160, 550]], '没选中的线条') })
})

test('连着对象的箭头：按着 Option 从连着的那头或另一头拖，复制出来的不连，停在原来看得见的地方；原来的还连着', async () => {
  for (const [what, from, to, at] of [['连着的那头', [430, 230], [480, 300], [150, 300]], ['另一头', [100, 230], [60, 300], [60, 300]]]) {
    await holding(bound, 'X', async ({ f, pull, others, shape }) => {
      pull(from, to, alt); await f.pointer('up', ...to, alt); const [copy] = others('X')
      assert.deepEqual([copy.x, copy.y, ends(copy), ends(shape('X')), bindings(f)], [...at, [[0, 0], [287, 0], 0], [[0, 0], [330, 0], 0], ['X.end>B']], what)
    })
  }
})

test('拖着点途中才按 Option：还是拖这个点，不复制；连着的照样连上', async () => {
  for (const [what, commands, id, from, to, expected, linked] of [
    ['箭头终点', [B, X], 'X', [300, 230], [440, 240], null, ['X.end>B']],
    ['箭头中点', [B, X], 'X', [200, 230], [200, 290], [[0, 0], [200, 0], 61], []],
    ['连着的箭头终点', bound, 'X', [430, 230], [480, 300], null, ['X.end>B']],
    ['线条的终点', [L], 'L', [300, 500], [360, 550], [[0, 0], [100, -60], [261, 51]], []],
    ['线条能加点的地方', [L], 'L', [150, 470], [150, 420], [[0, 0], [51, -79], [100, -60], [200, 0]], []],
  ]) {
    await holding(commands, id, async ({ f, pull, state, shape }) => {
      const count = f.shapes().length; pull(from, to, {}, alt); assert.equal(state().mode, 'dragging', what)
      f.key('Alt', {}, 'key_up'); f.pointer('move', to[0] + 1, to[1] + 1); await f.pointer('up', to[0] + 1, to[1] + 1)
      assert.deepEqual([f.shapes().length, bindings(f), f.commits.length], [count, linked, 1], what)
      if (expected) assert.deepEqual(ends(shape(id)), expected, what)
    })
  }
})

test('写着箭头上的字时没有点：按着 Option 按在连着的那头，复制的是下面的对象', async () => {
  // As any press that stops writing (J14-J17).
  await holding([B, arrow('X', 100, 230, 330, 0), bound[2]], 'X', async ({ f, others, state }) => {
    f.interaction.editText({ type: 'begin', id: 'shape:X' }); assert.equal(state().textEditing?.id, 'shape:X')
    f.wait(); f.pointer('move', 430, 230, { buttons: 0, ...alt }); await f.pointer('down', 430, 230, alt); f.pointer('move', 436, 233, alt); f.pointer('move', 480, 300, alt); await f.pointer('up', 480, 300, alt)
    assert.deepEqual([state().textEditing, others('X').map(copy => [copy.type, copy.x, copy.y])], [null, [['geo', 450, 270]]])
  })
})

test('箭头上的字：按着 Option 按在字上拖，选没选着都是拖字，不复制', async () => {
  // Legacy moves the label from where the drag began, ours from the press: kept on purpose (#312).
  for (const chosen of ['X', null]) {
    await holding([B, labelled], chosen, async ({ f, pull, shape }) => {
      pull([200, 230], [260, 232], alt); await f.pointer('up', 260, 232, alt)
      assert.deepEqual([f.shapes().length, shape('X').x, Math.round(shape('X').props.labelPosition * 100) / 100, f.commits.length], [2, 100, .8, 1], `${chosen}`)
    })
  }
})

test('便签的圆点：按着 Option 按下是复制整张便签；拖着圆点途中再按，还是长出一张新的去写字', async () => {
  await holding([note], 'a', async ({ f, pull, others }) => { pull([400, 400], [400, 470], alt); await f.pointer('up', 400, 470, alt); assert.deepEqual(others('a').map(copy => [copy.type, copy.x, copy.y]), [['note', 300, 270]]) })
  await holding([note], 'a', async ({ f, pull, state }) => {
    pull([400, 400], [400, 470], {}, alt); const made = state().selectedIds; assert.equal(state().mode, 'dragging')
    await f.pointer('up', 400, 470, alt); assert.deepEqual([state().selectedIds, state().textEditing?.id, f.session.store.allRecords().filter(r => r.type === 'note').length], [made, made[0], 2])
  })
})

test('按着 Option 复制途中按 Esc、失焦：全部还原，什么都不存', async () => {
  for (const cancel of ['escape', 'blur']) {
    await holding([B, X], 'X', async ({ f, pull, unchanged, selected }) => {
      pull([300, 230], [440, 240], alt); assert.equal(f.session.store.allRecords().filter(r => r.type === 'arrow').length, 2)
      if (cancel === 'escape') f.key('Escape', alt); else f.interaction.setInputContext({ owner: 'form' })
      await f.pointer('up', 440, 240, alt)
      assert.deepEqual([unchanged(), f.session.store.allRecords().filter(r => r.type === 'arrow').length, selected(), f.commits.length], [true, 1, ['X'], 0], cancel)
    })
  }
})

test('右键按在点上拖：不拖点，也不复制，按不按 Option 都一样', async () => {
  for (const held of [{}, alt]) {
    await holding([B, X], 'X', async ({ f, unchanged }) => {
      f.wait(); f.pointer('move', 300, 230, { buttons: 0, ...held }); f.pointer('down', 300, 230, { button: 2, buttons: 2, ...held }); f.pointer('move', 340, 260, { buttons: 2, ...held }); await f.pointer('up', 340, 260, { button: 2, ...held })
      assert.deepEqual([unchanged(), f.commits.length], [true, 0], JSON.stringify(held))
    })
  }
})
