import { BLANK, arrow, createTypingProbe, doc, frame, geo, group, label, note, text } from './typing-probe.mjs'

// What an arrow holds on to, with a real mouse and real keys, against readings of the
// isolated legacy at the same places (2026-12-01, K01–K11), and where it ends there.
// What the arrow tool lines beforehand is in hints-smoke.
const line = (x, y, dx, dy, id = 'b') => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'line', x, y, props: { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: dx, y: dy } } } })
const within = (shape, parent, x, y) => ({ ...shape, x, y, parentId: `shape:${parent}` }), lock = id => ({ type: 'update', id: `shape:${id}`, changes: { isLocked: true } })
const big = (id, props) => geo(id, 400, 200, 200, 160, props), small = (id, props) => geo(id, 440, 240, 100, 80, props), hollow = { fill: 'none' }, pair = [geo('b', 400, 200, 100, 100), geo('c', 560, 200, 100, 100)]
// [what, its shapes, then point by point what is held on to].
const rows = [
  ['组', [...pair, group('g', 'b', 'c')], [[450, 250, 'b'], [530, 250, null], [610, 250, 'c']]], ['两层组', [...pair, geo('d', 720, 200, 100, 100), group('g', 'b', 'c'), group('h', 'g', 'd')], [[450, 250, 'b'], [690, 250, null], [770, 250, 'd']]], ['锁着的组', [...pair, group('g', 'b', 'c'), lock('g')], [[450, 250, 'b'], [530, 250, null]]], ['锁着的', [big('b'), small('c'), lock('c')], [[490, 280, 'b']]],
  ['线条', [line(400, 280, 160, 0)], [[480, 280, 'b'], [480, 273, 'b'], [480, 272, null], [393, 280, 'b'], [392, 280, null]]], ['斜线条', [line(400, 280, 160, 160)], [[402, 280, 'b'], [474.7, 365.3, 'b'], [473.9, 366.1, null]]],
  ['实心上的空心', [big('b'), small('c', hollow)], [[490, 280, 'b'], [447, 280, 'c'], [449, 280, 'b'], [438, 280, 'b']]], ['空心上的空心', [big('b', hollow), small('c', hollow)], [[490, 280, 'c'], [420, 220, 'b']]], ['有字的空心', [big('b'), small('c', { ...hollow, ...label('Lab') })], [[490, 280, 'c'], [420, 220, 'b']]], ['空心盖着文字', [text(450, 270, doc('Some words'), {}, 'b'), big('c', hollow)], [[490, 280, 'b'], [420, 220, 'c']]], ['空心盖着便签', [note(400, 200, doc('Note'), 'b'), big('c', hollow)], [[490, 280, 'b']]], ['空心盖着线条', [line(420, 280, 160, 0), big('c', hollow)], [[490, 280, 'b'], [490, 240, 'c']]], ['边外面', [big('b')], [[399, 280, null], [400, 280, 'b'], [601, 280, null]]],
  ['画框', [frame('b', 400, 200, 200, 160, 'b'), small('c', hollow)], [[490, 280, 'c'], [420, 220, 'b'], [404, 186, 'b'], [404, 198, null], [402, 290, 'b']]], ['画框盖着实心', [small('b'), frame('c', 400, 200, 200, 160, 'c')], [[490, 280, 'c']]], ['画框里的', [frame('f', 300, 120, 400, 300, 'f'), within(big('b'), 'f', 100, 80)], [[500, 280, 'b'], [320, 400, 'f']]],
]
// [what, its shapes, where the end is let go, where the arrow drawn then ends].
const stops = [
  ['线条', [line(400, 280, 160, 0)], [440, 274], [432.21, 291.03]], ['组里的', [...pair, group('g', 'b', 'c')], [450, 250], [408.66, 311.19]], ['折线', [{ type: 'create_shape', id: 'shape:b', shapeType: 'line', x: 400, y: 200, props: { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 100 }, a3: { id: 'a3', index: 'a3', x: 0, y: 160 } } } }], [530, 275], [468.55, 340.52]],
  ['三折', [{ type: 'create_shape', id: 'shape:b', shapeType: 'line', x: 400, y: 200, props: { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 40 }, a3: { id: 'a3', index: 'a3', x: 0, y: 80 }, a4: { id: 'a4', index: 'a4', x: 160, y: 120 } } } }], [500, 222], [440.2, 302.85]],
]

export async function targetsSmoke(target, output, stage) {
  const { evaluate, send, equal, state, flush, move, down, up, click, press, camera, shot, selection, load, run } = createTypingProbe(target, output)
  const hint = async () => (await state()).overlays.find(item => item.kind === 'hints')?.targetId?.replace('shape:', '') ?? null
  const key = async (name, on, modifiers) => { await send('Input.dispatchKeyEvent', { type: on ? 'rawKeyDown' : 'keyUp', key: name, code: `${name}Left`, windowsVirtualKeyCode: { Meta: 91, Alt: 18, Control: 17 }[name], modifiers }); await flush() }
  // What is painted, from the bottom up; an arrow drawn here is an A.
  const ids = () => evaluate(`[...document.querySelectorAll('[data-shape-id]')].map(n => n.dataset.shapeId.replace('shape:', ''))
    .map(id => id.length > 1 ? 'A' : id).join(' ')`)
  const held = { buttons: 1, button: 'left' }, tip = async () => evaluate(`(() => { const path = document.querySelector('[data-shape-id="shape:x"] path[data-connection-body], [data-shape-id="shape:x"] svg path'), p = path.getPointAtLength(path.getTotalLength()), m = path.getScreenCTM(); return [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f] })()`)
  const open = async shapes => { await load(...shapes, arrow('x', 200, 620, 40, 0, { dash: 'solid', size: 'm' })); await camera(0, 0, 1); await click([220, 620]); equal((await selection())[0], ['x'], '选中箭头'); await move([240, 620]); await down([240, 620]) }
  const over = async (point, modifiers = 0) => { await move([point[0] - 2, point[1]], { ...held, modifiers }); await move(point, { ...held, modifiers }); return hint() }
  return run('targets', async () => {
    for (const [name, shapes, points] of rows) {
      if (!stage(`连着什么：${name}`)) continue
      await open(shapes); for (const [x, y, id] of points) equal(await over([x, y]), id, `${name} ${x},${y}`)
      await press('Escape'); await up(points.at(-1).slice(0, 2))
    }
    for (const [name, shapes, point, end] of stops) {
      if (!stage(`停在哪里：${name}`)) continue
      await open(shapes); equal(await over(point), 'b', `${name} 连上`); await up(point); await move(BLANK); const at = await tip()
      equal(at.every((value, i) => Math.abs(value - end[i]) < .6), true, `${name} 停在 ${at} 而不是 ${end}`)
      await shot(`targets-${{ 线条: 'line', 折线: 'zigzag', 三折: 'legs' }[name] || 'group'}`)
      await press('z', ['meta']); equal((await state()).selectedIds, ['shape:x'], `${name} 撤销`)
    }
    // #295 (legacy K03, N16): drawn from one member of a group to another, the arrow is in
    // the group, just above the higher one and under w, in the group above them, and under
    // z, above the group; and it is there while the end is still held.
    if (stage('从组里的一个画到另一个')) {
      const painted = async () => (await ids()).split(' ').filter(id => id !== 'g').join(' ')
      await load(...pair, geo('w', 720, 200, 100, 100), geo('z', 300, 330, 560, 60), group('g', 'b', 'c', 'w'))
      await camera(0, 0, 1)
      equal(await painted(), 'b c w z', '画之前')
      await evaluate("document.querySelector('[data-creation-toolbar] [data-tool=arrow]').click()")
      await flush()
      await move([450, 250])
      await down([450, 250])
      await move([460, 254], held)
      await move([600, 250], held)
      await move([610, 250], held)
      equal(await painted(), 'b c A w z', '拖着时箭头已经夹在 c 和 w 之间')
      await up([610, 250])
      equal(await painted(), 'b c A w z', '松手后箭头夹在 c 和 w 之间')
      await shot('targets-layer')
      await press('z', ['meta'])
      equal(await painted(), 'b c w z', '撤销一次箭头没了')
    }
    // Command and Control, pressed on the way and let go again; Option.
    if (stage('途中按 Command、Control、Option')) {
      await open([big('b')])
      equal(await over([450, 250]), 'b', '连着')
      for (const [name, bit] of [['Meta', 4], ['Control', 2]]) {
        await key(name, true, bit)
        equal(await hint(), null, `按下 ${name}`)
        await key(name, false, 0)
        equal(await hint(), 'b', `放开 ${name}`)
      }
      await key('Alt', true, 1)
      equal(await hint(), 'b', 'Option 还连着')
      await key('Alt', false, 0)
      await press('Escape')
      await up([450, 250])
    }
    // #298 (legacy N21): Option held as the end of the selected arrow is pressed copies the
    // whole arrow and moves the copy; pressed once the end is dragged, the end goes on.
    if (stage('按着 Option 拖端点')) {
      const near = async ([x, y]) => {
        const [a, b] = await tip()
        return Math.hypot(a - x, b - y) < 3
      }
      const alt = { ...held, modifiers: 1 }
      await load(big('b'), arrow('x', 200, 620, 40, 0, { dash: 'solid', size: 'm' }))
      await camera(0, 0, 1)
      await click([220, 620])
      equal((await selection())[0], ['x'], '选中箭头')
      await key('Alt', true, 1)
      await move([240, 620], { modifiers: 1 })
      await down([240, 620], { modifiers: 1 })
      await move([246, 623], alt)
      await move([300, 660], alt)
      await up([300, 660], { modifiers: 1 })
      await key('Alt', false, 0)
      equal([await ids(), await near([240, 620]), (await selection())[0].length], ['b x A', true, 1], 'Option 按着按在端点上：复制整条，原来的不动')
      await shot('targets-option-copy')
      await press('z', ['meta'])
      equal([await ids(), (await selection())[0]], ['b x', ['x']], '撤销一次复制的没了')
      await move([240, 620])
      await down([240, 620])
      await move([246, 623], held)
      await key('Alt', true, 1)
      await move([300, 660], alt)
      await up([300, 660], { modifiers: 1 })
      await key('Alt', false, 0)
      equal([await ids(), await near([300, 660])], ['b x', true], '拖着端点途中才按 Option：还是拖端点')
    }
  })
}
