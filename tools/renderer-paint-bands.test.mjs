import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { inOrder, levelsOf, paintBands } from '../renderer/paint-bands.js'
import { createPaintReach } from '../renderer/paint-reach.js'
import { createScene } from '../renderer/scene.js'
import { cutSignals } from '../renderer/world.js'

// The store coalesces its notifications into frames.
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)

// A page told by `tree`, each parent's children in paint order, and the box of each in its parent. A name's first
// letter says what it is: v a video, e a page, f a frame, anything else a picture.
const layer = id => 've'.includes(id[0])
const edges = ([left, top, w, h]) => ({ left, top, right: left + w, bottom: top + h })
const touch = (a, b) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
const cut = (tree, boxes) => {
  const ids = parent => tree[parent] ?? []
  return paintBands(ids, layer, 'page', levelsOf(ids, layer, 'page', id => edges(boxes[id])))
}

test('摆在网页旁边的便签不管先放后放，都留在最底下那段：交错三十次也只有一段（#853）', () => {
  const tree = { page: [] }, boxes = {}
  for (let i = 0; i < 30; i++) {
    tree.page.push(`e${i}`, `n${i}`)
    boxes[`e${i}`] = [i * 500, 0, 300, 200]
    boxes[`n${i}`] = [i * 500 + 320, 0, 100, 100]
  }
  const { bands, own } = cut(tree, boxes)
  assert.deepEqual(bands.filter(band => !band.layer).map(band => band.key), ['below'])
  for (let i = 0; i < 30; i++) assert.equal(own.get(`n${i}`), 'below')
})

test('只有压在网页上的上去一段，压着它的跟着上去；网页压着便签再压网页，才多一段（#853）', () => {
  const boxes = { a: [0, 0, 10, 10], e1: [0, 0, 100, 100], note: [90, 0, 50, 50], tail: [130, 0, 50, 50], far: [500, 0, 50, 50], e2: [170, 0, 100, 100],
    on: [260, 0, 50, 50], e3: [600, 0, 100, 100] }
  const { bands, own } = cut({ page: Object.keys(boxes) }, boxes)
  assert.deepEqual(inOrder(bands), ['below', 'e1', 'e3', 'above:1', 'e2', 'above:2'])
  assert.deepEqual(['a', 'note', 'tail', 'far', 'on'].map(id => own.get(id)), ['below', 'above:1', 'above:1', 'below', 'above:2'])
})

test('只量网页和放在它上面的，最底下的一样都不量：没有网页的那部分画板再大也不多花工夫（#853）', () => {
  const tree = { page: ['under', 'frame', 'e', 'on'], frame: ['inside'] }, ids = parent => tree[parent] ?? [], asked = []
  levelsOf(ids, layer, 'page', id => {
    asked.push(id)
    return edges([0, 0, 10, 10])
  })
  assert.deepEqual(asked, ['e', 'on'])
})

// Numbers that look random and are the same each time.
const dice = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647
test('随便怎么摆，碰在一起的两样，画的先后都和叠放次序一样；网页、视频从不和别的混在一段（#853）', () => {
  let most = 0, met = 0
  for (let seed = 1; seed <= 1000; seed++) {
    const roll = dice(seed * 1234567), pick = list => list[Math.floor(roll() * list.length)], tree = { page: [] }, boxes = {}, around = {}
    const size = 4 + Math.floor(roll() * 40), spread = 200 + roll() * 2000
    for (let i = 0; i < size; i++) {
      const id = `${pick('vefnnnn')}${i}`, parent = pick(['page', 'page', ...Object.keys(tree)])
      ;(tree[parent] ??= []).push(id)
      if (id[0] === 'f') tree[id] = []
      boxes[id] = [roll() * spread, roll() * spread, 20 + roll() * 400, 20 + roll() * 300]
      around[id] = parent
    }
    const { bands, own, span, last } = cut(tree, boxes), order = inOrder(bands), place = key => order.indexOf(key)
    assert.equal(new Set(order).size, order.length, '每段的名字各不相同')
    const inside = id => (tree[id] ?? []).flatMap(child => [child, ...inside(child)])
    for (const [parent, ids] of Object.entries(tree)) ids.forEach((above, i) => {
      if (layer(above)) assert.equal(own.get(above), above)
      else assert.ok(!layer(own.get(above)), `${above} 画进了 ${own.get(above)}`)
      for (const under of ids.slice(0, i)) if (touch(edges(boxes[above]), edges(boxes[under]))) {
        met++
        // All there is of the one above comes after all there is of the one under it, or in the same band.
        const places = id => [id, ...inside(id)].map(one => place(own.get(one)))
        const least = Math.min(...places(above)), top = Math.max(...places(under))
        assert.ok(least >= top, `第 ${seed} 块画板：${parent} 里 ${above} 该盖住 ${under}`)
        if (least === top) assert.ok(!layer(above) && !layer(under))
      }
    })
    for (const [id, bandsOf] of span) {
      assert.deepEqual(new Set([id, ...inside(id)].map(one => own.get(one))), bandsOf)
      assert.equal(place(last.get(id)), Math.max(...[...bandsOf].map(place)))
    }
    most = Math.max(most, order.filter(key => key.startsWith('above:')).length)
  }
  assert.ok(met > 10000 && most > 3, `没摆出要看的样子：碰在一起 ${met} 对，最多 ${most} 段`)
})

const shape = (name, shapeType, x, y, props, more) => ({ type: 'create_shape', id: `shape:${name}`, shapeType, x, y, props, ...more })
const box = (name, x, y, more) => shape(name, 'geo', x, y, { w: 50, h: 50, dash: 'solid' }, more)
const page = (name, x, y) => shape(name, 'embed', x, y, { w: 300, h: 200, url: 'https://example.invalid/page' })
// A board on the real store, changed by the editing layer's own commands as a person's hand does.
function boardOf(commands) {
  let snapshot = executeCanvasCommands(createCanvasSnapshot(), commands).snapshot
  const store = createCanvasStore()
  store.loadStoreSnapshot(snapshot)
  const scene = createScene(store)
  const change = async (...more) => {
    const result = executeCanvasCommands(snapshot, more), records = Object.values(result.snapshot.store)
    store.put(records.filter(record => snapshot.store[record.id] !== record))
    store.remove(Object.keys(snapshot.store).filter(id => !result.snapshot.store[id]))
    snapshot = result.snapshot
    await new Promise(done => setTimeout(done, 5))
  }
  return { store, scene, change }
}
const move = (name, x, y) => ({ type: 'update', id: `shape:${name}`, changes: { x, y } })
const bind = (arrow, terminal, to) => ({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', meta: {},
  fromId: `shape:${arrow}`, toId: `shape:${to}`,
  props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isPrecise: false, isExact: false, snap: 'none' } } })

test('便签拖到网页上，只有它自己换到上一段，别的都不动；在旁边拖，什么都不重算（#853）', async t => {
  const { scene, change } = boardOf([page('page', 0, 0), box('note', 400, 0), box('beside', 500, 0), page('page2', 0, 400), box('on', 100, 450)])
  t.after(() => scene.dispose())
  const { bands, list } = cutSignals(scene), before = bands.get()
  assert.deepEqual(inOrder(list.get()), ['below', 'shape:page', 'shape:page2', 'above:1'])
  assert.deepEqual([before.own.get('shape:note'), before.own.get('shape:beside'), before.own.get('shape:on')], ['below', 'below', 'above:1'])
  await change(move('note', 390, 60))
  assert.equal(bands.get(), before, '没碰到网页，那一刀还是原来那一刀')
  const kept = list.get()
  await change(move('note', 200, 60))
  const after = bands.get()
  assert.deepEqual([...after.own].filter(([id, band]) => before.own.get(id) !== band), [['shape:note', 'above:1']])
  assert.equal(list.get(), kept, '那一段本来就有，页面里不加也不减')
  await change(move('note', 390, 60))
  assert.equal(bands.get().own.get('shape:note'), 'below')
})

test('组合、画框、连线、转过的，都按画到的地方算压没压着（#853）', async t => {
  const { scene, change } = boardOf([page('page', 0, 0),
    box('one', 400, 0), box('two', 480, 0), { type: 'group_shapes', ids: ['shape:one', 'shape:two'], groupId: 'shape:group' },
    shape('long', 'geo', 420, 400, { w: 400, h: 20, dash: 'solid' }),
    shape('frame', 'frame', 700, 700, { w: 200, h: 200 }), box('framed', 10, 10, { parentId: 'shape:frame' }),
    box('from', 400, 900), box('to', 700, 1100), shape('arrow', 'arrow', 0, 0, { start: { x: 420, y: 920 }, end: { x: 720, y: 1120 } }),
    bind('arrow', 'start', 'from'), bind('arrow', 'end', 'to')])
  t.after(() => scene.dispose())
  const { bands } = cutSignals(scene), at = name => bands.get().own.get(`shape:${name}`)
  for (const name of ['group', 'one', 'two', 'long', 'frame', 'framed', 'arrow']) assert.equal(at(name), 'below', name)
  await change(move('group', 270, 100))
  assert.deepEqual([at('group'), at('one'), at('two')], ['above:1', 'above:1', 'above:1'], '组里有一个压着，整组一起上去')
  await change({ type: 'update', id: 'shape:long', changes: { rotation: Math.PI * 1.2 } })
  assert.equal(at('long'), 'above:1', '转过去以后压着网页')
  await change(move('from', 100, 100))
  assert.equal(at('arrow'), 'above:1', '连着的东西挪到网页上，线也跟着压上去')
})

test('画框的标题在屏幕上一样大，画板缩得越小它盖得越远：按缩到最小时算（#853）', t => {
  const { scene } = boardOf([shape('frame', 'frame', 0, 0, { w: 200, h: 200, name: '标题' })])
  t.after(() => scene.dispose())
  const { left, top, right, bottom } = createPaintReach(scene)('shape:frame')
  // 5%: a title 28 points high covers 560 of the board, and the seven it stands out to the left 140.
  assert.ok(left <= -140 && top <= -560 && right >= 200 + 180 && bottom >= 200 + 20)
})
