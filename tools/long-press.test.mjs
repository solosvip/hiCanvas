import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { arrow, board, create, doc, geo, group, name } from './words-fixture.mjs'

// A press held still for half a second counts as the start of a drag. Every expectation
// was read from the isolated legacy editor with native input, 2026-12-01 (N23-N25).
const a = geo('a', 300, 200, 300, 160, { richText: doc('Plenty') }), b = geo('b', 760, 200, 100, 100), meta = { metaKey: true }
const B = geo('B', 250, 180, 200, 160), X = arrow('X', 100, 230, 200, 0, { richText: doc('') })

// Time goes by as the host's frames bring it: one that comes much later than the last was held up (#909).
const pass = (f, ms) => { for (; ms > 0; ms -= 100) f.frame(Math.min(ms, 100)) }

async function holding(commands, chosen, run) {
  await board(commands, async found => {
    const { f, state } = found
    for (const [i, id] of chosen.entries()) { f.wait(); await found.click(...{ a: [330, 230], b: [790, 230], X: [150, 230], n: [350, 250], g: [330, 230], h: [302, 300] }[id], { shiftKey: i > 0 }) }
    const before = structuredClone(f.current().store), commits = f.commits.length
    // Pressed and held for ms, with host frames on the way.
    const hold = (x, y, ms = 600, extra = {}) => {
      f.wait()
      f.pointer('move', x, y, { buttons: 0, ...extra })
      f.pointer('down', x, y, extra)
      pass(f, ms)
      return state().mode
    }
    await run({ ...found, hold, mode: () => state().mode, selected: () => state().selectedIds.map(name), unchanged: () => isDeepStrictEqual(f.current().store, before), saved: () => f.commits.length - commits })
  })
}

test('按住不动：不到半秒还是按着，到半秒开始拖，什么都没动；松手什么都不存，不算点一下', async () => {
  await holding([a, b], [], async ({ f, state, mode, selected, unchanged, saved }) => {
    f.wait(); f.pointer('move', 330, 230, { buttons: 0 }); f.pointer('down', 330, 230); pass(f, 499)
    assert.deepEqual([mode(), selected(), state().needsFrame], ['pointing', ['a'], true], '不到半秒')
    f.frame(1); assert.deepEqual([mode(), selected(), state().needsFrame], ['dragging', ['a'], false], '到半秒')
    await f.pointer('up', 330, 230); assert.deepEqual([mode(), selected(), unchanged(), saved(), state().textEditing], ['idle', ['a'], true, 0, null])
  })
  // Let go on what is selected, it is no click: the words are not edited, Shift takes nothing away.
  for (const [what, extra, point] of [['选着的字上', {}, [450, 280]], ['Shift 按着选着的', { shiftKey: true }, [330, 230]]]) {
    await holding([a, b], ['a'], async ({ f, hold, selected, saved, state }) => { assert.equal(hold(...point, 600, extra), 'dragging', what); await f.pointer('up', ...point, extra); assert.deepEqual([selected(), state().textEditing, saved()], [['a'], null, 0], what) })
  }
  await holding([a, b], ['a'], async ({ f, selected, state }) => { f.wait(); await f.click(450, 280); assert.deepEqual([selected(), state().textEditing?.id], [['a'], 'shape:a'], '不按住，点选着的字是写字') })
})

test('按住半秒以后再挪：从按下的地方算，挪多少动多少；一次保存，一次撤销；按 Esc 全部还原', async () => {
  await holding([a, b], [], async ({ f, hold, shape, saved, unchanged }) => {
    hold(330, 230); f.pointer('move', 380, 260); await f.pointer('up', 380, 260)
    assert.deepEqual([shape('a').x, shape('a').y, saved()], [350, 230, 1]); await f.key('z', { metaKey: true }); assert.equal(unchanged(), true)
  })
  // Moved 2 px on the way: still half a second from the press, and the 2 px count.
  await holding([a, b], [], async ({ f, mode, shape }) => {
    f.wait()
    f.pointer('move', 330, 230, { buttons: 0 })
    f.pointer('down', 330, 230)
    pass(f, 150)
    f.pointer('move', 332, 231)
    assert.equal(mode(), 'pointing')
    pass(f, 348)
    assert.equal(mode(), 'pointing')
    f.frame(2)
    assert.equal(mode(), 'dragging')
    await f.pointer('up', 332, 231)
    assert.deepEqual([shape('a').x, shape('a').y], [302, 201])
  })
  // Past the drag distance it is a drag already: no frames are asked for.
  await holding([a, b], [], async ({ f, state }) => { f.wait(); f.pointer('down', 330, 230); f.pointer('move', 340, 230); assert.deepEqual([state().mode, state().needsFrame], ['dragging', false]); await f.pointer('up', 340, 230) })
  await holding([a, b], [], async ({ f, hold, unchanged, saved, selected }) => { hold(330, 230); f.key('Escape'); await f.pointer('up', 330, 230); assert.deepEqual([unchanged(), saved(), selected()], [true, 0, ['a']]) })
})

test('按着 Command、Option、在组里：Command 也拿起按着的那个；Option 半秒就复制一份叠在原处；组整个拖，选着的组松手不进组', async () => {
  for (const chosen of [[], ['a']]) {
    await holding([a, b], chosen, async ({ f, mode, selected, shape }) => {
      f.wait()
      f.pointer('move', 330, 230, { buttons: 0, ...meta })
      f.pointer('down', 330, 230, meta)
      pass(f, 499)
      assert.deepEqual([mode(), selected()], ['pointing', chosen], `Command ${chosen}`)
      f.frame(1); assert.deepEqual([mode(), selected()], ['dragging', ['a']]); f.pointer('move', 380, 260, meta); await f.pointer('up', 380, 260, meta); assert.deepEqual([shape('a').x, shape('a').y], [350, 230])
    })
  }
  // With Command, what is selected is dragged, whichever is pressed (N26).
  for (const chosen of [['b'], ['a', 'b']]) {
    await holding([a, b], chosen, async ({ f, hold, selected, shape }) => {
      assert.equal(hold(330, 230, 600, meta), 'dragging'); assert.deepEqual(selected(), chosen); f.pointer('move', 380, 260, meta); await f.pointer('up', 380, 260, meta)
      assert.deepEqual([shape('a').x, shape('b').x], [chosen.includes('a') ? 350 : 300, 810], `${chosen}`)
    })
  }
  await holding([a, b], [], async ({ f, hold, shapes, selected, saved }) => {
    hold(330, 230, 600, { altKey: true }); await f.pointer('up', 330, 230, { altKey: true }); const copy = shapes().find(s => !['shape:a', 'shape:b'].includes(s.id))
    assert.deepEqual([copy.x, copy.y, selected(), saved()], [300, 200, [name(copy.id)], 1])
  })
  const members = [geo('a', 300, 200, 120, 100), geo('c', 460, 200, 120, 100), b, group('g', 'a', 'c')]
  for (const chosen of [[], ['g']]) await holding(members, chosen, async ({ f, hold, seen }) => { hold(330, 230); assert.deepEqual(seen(), [['g'], 'page:page']); await f.pointer('up', 330, 230); assert.deepEqual(seen(), [['g'], 'page:page'], `${chosen}`) })
})

test('按着 Command：按在选着的空心图形里面、在组里选着一个按在别处，拖的都是选着的，还在组里；什么都没选按在组员上，拖整个组', async () => {
  // N29, the same without Command.
  const hollow = [geo('h', 300, 200, 300, 200, { fill: 'none' }), b]
  for (const extra of [meta, {}]) {
    await holding(hollow, ['h'], async ({ f, hold, shape, selected }) => {
      assert.equal(hold(450, 300, 600, extra), 'dragging'); f.pointer('move', 490, 330, extra); await f.pointer('up', 490, 330, extra)
      assert.deepEqual([shape('h').x, shape('h').y, shape('b').x, selected()], [340, 230, 760, ['h']], `${Object.keys(extra)}`)
    })
  }
  const members = [geo('a', 300, 200, 120, 100), geo('c', 460, 200, 120, 100), b, group('g', 'a', 'c')]
  for (const [what, point] of [['组外', [790, 230]], ['另一个组员', [490, 230]]]) {
    await holding(members, [], async ({ f, hold, seen, shape }) => {
      f.wait(); await f.click(330, 230); f.wait(); await f.click(330, 230); assert.deepEqual(seen(), [['a'], 'g'])
      assert.equal(hold(...point, 600, meta), 'dragging', what); assert.deepEqual(seen(), [['a'], 'g'], what)
      f.pointer('move', point[0] + 40, point[1] + 30, meta); await f.pointer('up', point[0] + 40, point[1] + 30, meta)
      assert.deepEqual([shape('a').x, shape('a').y, shape('c').x, shape('b').x, seen()], [40, 30, 160, 760, [['a'], 'g']], what)
    })
  }
  // In the group with nothing selected (Shift took it away): what is pressed, and the group it is in (N30).
  for (const [point, expected] of [[[790, 230], [['b'], 'page:page']], [[490, 230], [['c'], 'g']]]) {
    await holding(members, [], async ({ f, hold, seen }) => {
      f.wait(); await f.click(330, 230); f.wait(); await f.click(330, 230); f.wait(); await f.click(330, 230, { shiftKey: true }); assert.deepEqual(seen(), [[], 'g'])
      assert.equal(hold(...point, 600, meta), 'dragging'); assert.deepEqual(seen(), expected); await f.pointer('up', ...point, meta)
    })
  }
  await holding(members, [], async ({ f, hold, seen }) => {
    hold(330, 230, 600, meta); assert.deepEqual(seen(), [['g'], 'page:page']); f.pointer('move', 370, 260, meta); await f.pointer('up', 370, 260, meta)
    assert.deepEqual([f.session.store.get('shape:g').x, f.session.store.get('shape:g').y], [340, 230])
  })
})

test('空白处按住不动不框选；画图形、箭头、便签、文字的工具按住不动和点一下一样', async () => {
  for (const chosen of [[], ['a']]) await holding([a, b], chosen, async ({ f, hold, selected, state }) => { assert.equal(hold(700, 600, 900), 'pointing'); assert.deepEqual([state().marquee, state().needsFrame], [null, false]); await f.pointer('up', 700, 600); assert.deepEqual(selected(), []) })
  for (const tool of ['geo', 'arrow', 'note', 'text']) {
    const after = async held => { let result; await holding([b], [], async ({ f, mode, state, shapes }) => { f.interaction.setTool(tool); f.wait(); f.pointer('move', 400, 400, { buttons: 0 }); f.pointer('down', 400, 400); const pressed = mode(); for (let t = 0; t < held; t += 100) f.frame(100); assert.equal(mode(), pressed, tool); assert.equal(state().needsFrame && tool !== 'arrow', false, `${tool} 不要帧`); await f.pointer('up', 400, 400); result = [mode(), shapes().map(s => [s.type, s.x, s.y]), Boolean(state().textEditing)] }); return result }
    assert.deepEqual(await after(900), await after(0), tool)
  }
})

test('手柄、转角、箭头的点、便签的圆点：按住半秒就开始拖；松手不动就什么都不存，箭头的头在对象里面就连上', async () => {
  for (const [what, point, moved, expected] of [['角', [600, 360], [640, 380], { w: 340, h: 180 }], ['边', [600, 280], [640, 280], { w: 340, h: 160 }]]) {
    await holding([a, b], ['a'], async ({ f, hold, unchanged, saved }) => { assert.equal(hold(...point), 'resizing', what); await f.pointer('up', ...point); assert.deepEqual([unchanged(), saved()], [true, 0], what) })
    await holding([a, b], ['a'], async ({ f, hold, shape }) => { hold(...point); f.pointer('move', ...moved); await f.pointer('up', ...moved); assert.deepEqual([shape('a').props.w, shape('a').props.h], [expected.w, expected.h], what) })
  }
  await holding([a, b], ['a'], async ({ f, hold, unchanged, saved, shape }) => {
    assert.equal(hold(609, 369), 'rotating'); f.pointer('move', 640, 420); await f.pointer('up', 640, 420); assert.ok(shape('a').rotation > .05, '转'); assert.equal(saved(), 1)
  })
  await holding([B, X], ['X'], async ({ f, hold, saved, current }) => {
    assert.equal(hold(300, 230), 'dragging'); await f.pointer('up', 300, 230)
    assert.deepEqual([Object.values(current().store).filter(r => r.typeName === 'binding').map(r => [r.fromId, r.toId, r.props.terminal]), saved()], [[['shape:X', 'shape:B', 'end']], 1])
  })
  await holding([B, X], ['X'], async ({ f, hold, shape }) => { assert.equal(hold(200, 230), 'dragging'); f.pointer('move', 200, 290); await f.pointer('up', 200, 290); assert.equal(Math.round(shape('X').props.bend), 60) })
  // With Command the point is dragged too, held on to nothing; and a note's dot makes a note (N26).
  await holding([B, X], ['X'], async ({ f, hold, shape, current }) => {
    assert.equal(hold(300, 230, 600, meta), 'dragging'); f.pointer('move', 320, 300, meta); await f.pointer('up', 320, 300, meta)
    assert.deepEqual([shape('X').props.end, Object.values(current().store).filter(r => r.typeName === 'binding').length], [{ x: 220, y: 70 }, 0])
  })
  await holding([create('n', 'note', 300, 200)], ['n'], async ({ f, hold, state }) => { hold(400, 400, 600, meta); f.pointer('move', 400, 470, meta); await f.pointer('up', 400, 470, meta); assert.equal(f.session.store.allRecords().filter(r => r.type === 'note').length, 2); assert.ok(state().textEditing) })
  await holding([create('n', 'note', 300, 200)], ['n'], async ({ f, hold, state, shapes }) => {
    hold(400, 400); const made = state().selectedIds; assert.equal(shapes().length, 1); f.pointer('move', 400, 470); await f.pointer('up', 400, 470)
    assert.deepEqual([state().textEditing?.id, f.session.store.allRecords().filter(r => r.type === 'note').length], [made[0], 2])
  })
})

test('箭头上的字：按住半秒是拖整条箭头，不是拖字，选没选着都一样', async () => {
  await holding([geo('B', 500, 180, 100, 100), arrow('X', 100, 230, 200, 0)], [], async ({ f, hold, shape, saved }) => {
    assert.equal(hold(200, 230), 'dragging'); f.pointer('move', 260, 232); await f.pointer('up', 260, 232)
    assert.deepEqual([shape('X').x, shape('X').y, shape('X').props.labelPosition, saved()], [160, 232, .5, 1])
  })
  // Selected, on its words away from the middle point (N27).
  const words = [geo('B', 600, 180, 100, 100), arrow('X', 100, 230, 300, 0, { richText: doc('Hello there friend') })]
  await holding(words, ['X'], async ({ f, hold, shape, saved }) => {
    assert.equal(hold(290, 232), 'dragging'); f.pointer('move', 330, 262); await f.pointer('up', 330, 262)
    assert.deepEqual([shape('X').x, shape('X').y, shape('X').props.labelPosition, saved()], [140, 260, .5, 1])
  })
  await holding(words, ['X'], async ({ f, hold, unchanged, saved }) => { hold(290, 232); await f.pointer('up', 290, 232); assert.deepEqual([unchanged(), saved()], [true, 0]) })
})

test('两个都选着：按住框里的空白处，两个一起拖；松手什么都不变', async () => {
  await holding([a, b], ['a', 'b'], async ({ f, hold, shape, selected }) => {
    assert.equal(hold(700, 300), 'dragging'); f.pointer('move', 740, 330); await f.pointer('up', 740, 330)
    assert.deepEqual([shape('a').x, shape('a').y, shape('b').x, shape('b').y, selected()], [340, 230, 800, 230, ['a', 'b']])
  })
  await holding([a, b], ['a', 'b'], async ({ f, hold, unchanged, saved, selected }) => { hold(700, 300); await f.pointer('up', 700, 300); assert.deepEqual([unchanged(), saved(), selected()], [true, 0, ['a', 'b']]) })
})

test('手指按住一样；右键、小地图、松手和取消以后都不算，也不要帧', async () => {
  await holding([a, b], [], async ({ f, mode }) => {
    f.wait()
    f.pointer('down', 330, 230, { pointerType: 'touch' })
    pass(f, 500)
    assert.equal(mode(), 'dragging')
    await f.pointer('up', 330, 230, { pointerType: 'touch' })
  })
  await holding([a, b], [], async ({ f, mode, state }) => {
    f.wait()
    f.pointer('down', 330, 230, { button: 2, buttons: 2 })
    assert.equal(state().needsFrame, false)
    pass(f, 800)
    assert.deepEqual([mode(), state().needsFrame], ['idle', false])
    await f.pointer('up', 330, 230, { button: 2 })
  })
  await holding([a, b], [], async ({ f, mode, state, unchanged }) => {
    f.wait()
    f.pointer('down', 330, 230)
    f.frame(100)
    f.pointer('cancel', 330, 230)
    assert.equal(state().needsFrame, false)
    pass(f, 800)
    assert.deepEqual([mode(), unchanged()], ['idle', true])
  })
  // Another tool chosen on the way ends the wait; nothing reaches that tool.
  for (const key of ['r', 'a']) await holding([a, b], [], async ({ f, state, unchanged }) => {
    f.wait()
    f.pointer('down', 330, 230)
    f.frame(100)
    f.key(key)
    assert.equal(state().needsFrame, false, key)
    pass(f, 800)
    assert.equal(state().needsFrame, false, key)
    await f.pointer('up', 330, 230)
    assert.equal(unchanged(), true)
  })
  await holding([a, b], [], async ({ f, state }) => { f.interaction.setMinimap({ w: 152, h: 88 }); f.wait(); f.pointer('down', 76, 44, { target: 'minimap' }); assert.equal(state().needsFrame, false); await f.pointer('up', 76, 44, { target: 'minimap' }) })
  await holding([a, b], [], async ({ f, mode, state }) => {
    f.wait()
    f.pointer('down', 330, 230)
    await f.pointer('up', 330, 230)
    assert.equal(state().needsFrame, false)
    pass(f, 800)
    assert.deepEqual([mode(), state().needsFrame], ['idle', false])
  })
})

// On a busy cloud machine, 2026-12-23: a click on a link of the board opened nothing, one beside what was edited left it
// selected. The page had been stuck between the press and its release, and took that time for time held.
test('按着时页面卡住了一下，手其实早松开了：不算按住不放，照点一下办（#909）', async () => {
  await holding([a, b], [], async ({ f, mode, selected, unchanged }) => {
    f.wait()
    f.pointer('down', 330, 230)
    f.frame(16)
    f.frame(900)
    assert.equal(mode(), 'pointing')
    await f.pointer('up', 330, 230)
    assert.deepEqual([mode(), selected(), unchanged()], ['idle', ['a'], true])
  })
})
