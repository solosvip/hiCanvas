import { BLANK, SHIFT, arrow, createTypingProbe, doc, frame, geo, group, label, note, text } from './typing-probe.mjs'

// Pressing and dragging with the real Command key held, against readings of the
// isolated legacy at the same places (2026-12-01, J06, J22-J27).
const image = { type: 'create_shape', id: 'shape:a', shapeType: 'image', x: 300, y: 200, props: { w: 200, h: 160 } }
const line = { type: 'create_shape', id: 'shape:a', shapeType: 'line', x: 300, y: 300, props: { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 240, y: 0 } } } }
const z = geo('z', 700, 500, 80, 80), solid = geo('a', 300, 200, 200, 160, label('Label')), hollow = geo('a', 300, 200, 200, 160, { fill: 'none' }), lab = label('Lab')
const two = [geo('a', 300, 200, 120, 100), geo('b', 460, 200, 120, 100), z], grouped = [...two, group('g', 'a', 'b')], Z = [740, 540]
// [what, its shapes, what is clicked to select, where; then with Command: selected
// while pressed, after a click, while dragged and afterwards, the same with Shift].
const rows = [
  ['实心', [solid, z], [], [340, 240], [], ['a'], [], []], ['实心，选着', [solid, z], [[320, 220]], [340, 240], ['a'], [], [], ['a']], ['实心，选着别的', [solid, z], [Z], [340, 240], ['z'], ['z', 'a'], [], ['z']], ['选着的字上', [solid, z], [[320, 220]], [400, 280], ['a'], [], [], ['a']],
  ['空心的边', [hollow, z], [Z], [300, 280], ['z'], ['z', 'a'], [], ['z']], ['空心里面，选着', [hollow, z], [[300, 230]], [340, 240], ['a'], [], [], ['a']], ['空心里面', [hollow, z], [Z], [340, 240], ['z'], ['z'], [], ['z']], ['空白', [solid, z], [Z], [640, 640], ['z'], ['z'], [], ['z']],
  ['文字', [text(300, 250, doc('Some words')), z], [Z], [320, 265], ['z'], ['z', 'a'], [], ['z']], ['便签', [note(300, 200, doc('Note')), z], [Z], [320, 220], ['z'], ['z', 'a'], [], ['z']], ['图片，选着', [image, z], [[320, 220]], [400, 280], ['a'], [], [], ['a']], ['箭头，选着', [arrow('a', 300, 300, 240, 0, lab), z], [[340, 300]], [350, 300], ['a'], [], [], ['a']],
  ['箭头的字，选着', [arrow('a', 300, 300, 240, 0, lab), z], [[340, 300]], [412, 302], ['a'], ['a'], [], ['a']], ['画框名字', [frame('a', 300, 200, 300, 240, 'a'), z], [Z], [305, 186], ['z'], ['z', 'a'], [], ['z']], ['画框里面，选着', [frame('a', 300, 200, 300, 240, 'a'), z], [[300, 260]], [450, 320], ['a'], [], [], ['a']],
  ['组', grouped, [Z], [360, 250], ['z'], ['z', 'g'], [], ['z']], ['组，选着', grouped, [[320, 220]], [360, 250], ['g'], ['a'], [], ['g']], ['组里', grouped, [[320, 220], [320, 220]], [520, 250], ['a'], ['a', 'b'], [], ['a']], ['组里，空白', grouped, [[320, 220], [320, 220]], [640, 640], ['a'], ['a'], [], ['a']],
]
const handles = [
  ['图形', [geo('a', 300, 200, 200, 160), z], [[320, 220]], [[500, 360], [500, 280], [400, 200], [509, 369]], ['a']], ['文字', [text(300, 250, doc('Some'), { autoSize: false, w: 100 }), z], [[310, 265]], [[400, 266]], ['a']],
  ['几个', two, [[320, 220], [480, 220]], [[580, 300], [580, 250], [589, 309]], ['a', 'b']], ['组', grouped, [[320, 220]], [[580, 300], [589, 309]], ['g']], ['转图片', [image, z], [[320, 220]], [[509, 369]], ['a']],
]
const points = [['便签', note(300, 200, doc('Note')), [320, 220], [[500, 300], [400, 400]]], ['箭头', arrow('a', 300, 300, 240, 0), [340, 300], [[540, 300], [420, 300], [300, 300]]], ['线条', line, [340, 300], [[540, 300], [420, 300]]]]

// Each stage from a board of its own (#316, #883).
export async function commandSmoke(target, output, stage) {
  const {
    send, equal, state, flush, move, down, up, apart, press, click, double, camera, cursorAt, shot, selection, record, edits, load, run,
  } = createTypingProbe(target, output)
  const ids = async () => (await selection())[0], mode = async () => (await state()).mode
  const modifiers = { meta: 4, shift: 12, alt: 5 }, names = { Meta: ['MetaLeft', 91], Shift: ['ShiftLeft', 16], Alt: ['AltLeft', 18] }
  const key = async (name, on, held) => { await send('Input.dispatchKeyEvent', { type: on ? 'rawKeyDown' : 'keyUp', key: name, code: names[name][0], windowsVirtualKeyCode: names[name][1], modifiers: held }); await flush() }
  const keys = { meta: ['Meta'], shift: ['Meta', 'Shift'], alt: ['Meta', 'Alt'] }, bits = { Meta: 4, Shift: 8, Alt: 1 }
  const hold = async how => { let held = 0; for (const name of keys[how]) { held |= bits[name]; await key(name, true, held) } }, letGo = async how => { let held = modifiers[how]; for (const name of [...keys[how]].reverse()) { held &= ~bits[name]; await key(name, false, held) } }
  const open = async (shapes, clicks) => { await load(...shapes); await camera(0, 0, 1); for (const [i, point] of clicks.entries()) await click(point, i && String(point) !== String(clicks[0]) ? SHIFT : undefined) }
  // The same board again: nothing selected, then what is clicked.
  const again = async clicks => { for (let i = 0; i < 3; i++) await press('Escape'); await click(BLANK); for (const [i, point] of clicks.entries()) await click(point, i && String(point) !== String(clicks[0]) ? SHIFT : undefined) }
  const places = async () => JSON.stringify((await state()).revision)
  const pressed = async (point, held) => { await apart(point); await move(point, { modifiers: held }); await down(point, { modifiers: held }) }
  const pulled = async (point, held, buttons = { buttons: 1, button: 'left', modifiers: held }) => { for (const [dx, dy] of [[5, 4], [15, 10], [30, 20]]) await move([point[0] + dx, point[1] + dy], buttons) }
  return run('command', async () => {
    for (const [name, shapes, clicks, point, down1, clicked, dragged, kept] of rows) {
      if (!stage(name)) continue
      await open(shapes, clicks); const before = await places()
      await hold('meta'); await pressed(point, 4); equal(await ids(), down1, `${name} 按下`); await up(point, { modifiers: 4 }); await letGo('meta'); equal([await ids(), await edits(), await mode()], [clicked, null, 'idle'], `${name} 点`)
      for (const [how, left] of [['meta', dragged], ['shift', kept]]) { await again(clicks); await hold(how); await pressed(point, modifiers[how]); await pulled(point, modifiers[how]); equal([await mode(), await ids()], ['marquee', left], `${name} ${how} 拖`); await up([point[0] + 30, point[1] + 20], { modifiers: modifiers[how] }); await letGo(how); equal([await mode(), await ids()], ['idle', left], `${name} ${how} 松手`) }
      await again(clicks); await hold('alt'); await pressed(point, 5); await pulled(point, 5); equal(await mode(), 'scribble', `${name} 涂抹`); await up([point[0] + 30, point[1] + 20], { modifiers: 5 }); await letGo('alt'); equal(await places(), before, `${name} 什么都没存`)
    }
    for (const [name, shapes, clicks, spots, kept] of handles) {
      if (!stage(`${name}的手柄`)) continue
      await open(shapes, clicks); const before = await places()
      for (const spot of spots) for (const [how, begun, left] of [['meta', 'marquee', []], ['shift', 'marquee', kept], ['alt', 'scribble', null]]) {
        await again(clicks); await hold(how); await move(spot, { modifiers: modifiers[how] }); const over = await cursorAt(spot); equal(over !== 'default', true, `${name} ${spot} 光标`)
        await pressed(spot, modifiers[how]); equal([await mode(), ...left ? [await ids()] : []], [begun, ...left ? [left] : []], `${name} ${spot} ${how} 按下`); if (name === '图形' && how === 'meta' && String(spot) === '500,360') { await pulled(spot, 4); await shot('command-handle') } else await pulled(spot, modifiers[how]); equal(await mode(), begun, `${name} ${spot} ${how} 拖`)
        await up([spot[0] + 30, spot[1] + 20], { modifiers: modifiers[how] }); await letGo(how); equal([await mode(), ...left ? [await ids()] : []], ['idle', ...left ? [left] : []], `${name} ${spot} ${how} 松手`)
      }
      equal(await places(), before, `${name} 什么都没存`)
    }
    for (const [name, shape, body, spots] of points) for (const spot of spots) {
      if (!stage(`${name}的点 ${spot}`)) continue
      await open([shape, z], [body]); const before = await places(), count = (await state()).renderedShapes
      for (const how of ['meta', 'shift', 'alt']) { await again([body]); await hold(how); await pressed(spot, modifiers[how]); equal(await ids(), ['a'], `${name} ${spot} ${how} 按下`); await pulled(spot, modifiers[how]); equal(await mode(), how === 'alt' ? 'scribble' : 'marquee', `${name} ${spot} ${how} 拖`); await up([spot[0] + 30, spot[1] + 20], { modifiers: modifiers[how] }); await letGo(how); if (how !== 'alt') equal(await ids(), how === 'shift' ? ['a'] : [], `${name} ${spot} ${how} 松手`) }
      await again([body]); await hold('alt'); await pressed(spot, 5); await up(spot, { modifiers: 5 }); await letGo('alt'); equal([await ids(), (await state()).renderedShapes, await edits(), await places()], [[], count, null, before], `${name} ${spot} 加 Option 点`)
      await again([body]); await hold('meta'); await pressed(spot, 4); await up(spot, { modifiers: 4 }); await letGo('meta')
      if (name === '便签') { await flush(); equal([(await state()).renderedShapes - count, await edits() !== 'a' && Boolean(await edits())], [1, true], `${name} ${spot} 点一下长出一个`) } else equal([await ids(), await places() === before], [['a'], true], `${name} ${spot} 点`)
    }
    // The rest, each on a board of its own, are cases too (#328).
    // The empty place in the box of several and of a group is dragged as without it.
    if (stage('几个和组的空处')) {
      for (const [name, shapes, clicks, left] of [['几个', two, [[320, 220], [480, 220]], ['a', 'b']], ['组', grouped, [[320, 220]], ['g']]]) {
        await open(shapes, clicks)
        await hold('meta')
        await pressed([440, 250], 4)
        await pulled([440, 250], 4)
        equal([await mode(), await ids()], ['dragging', left], `${name} 的空处`)
        await up([470, 270], { modifiers: 4 })
        await letGo('meta')
        equal((await record(left[0] === 'g' ? 'z' : 'a')).x, left[0] === 'g' ? 700 : 330, `${name} 移动了`)
        await hold('meta')
        await pressed([470, 270], 4)
        await up([470, 270], { modifiers: 4 })
        await letGo('meta')
        equal(await ids(), left, `${name} 的空处点一下`)
      }
    }
    // Only what is held as the press begins decides; the box asks on the way.
    if (stage('按下以后才按')) {
      await open([geo('a', 300, 200, 200, 160), z], [[320, 220]])
      await pressed([340, 240])
      await hold('meta')
      await pulled([340, 240], 4)
      equal(await mode(), 'dragging', '按下以后才按 Command')
      await up([370, 260], { modifiers: 4 })
      await letGo('meta')
      equal((await record('a')).x, 330, '移动了')
      await hold('meta')
      await pressed([360, 260], 4)
      await letGo('meta')
      await pulled([360, 260])
      equal([await mode(), await ids()], ['marquee', ['a']], '按下以后放开')
      await up([390, 280])
    }
    if (stage('圈住和碰到')) {
      await open([solid, z], [])
      await hold('meta')
      await pressed([640, 440], 4)
      for (const at of [[660, 460], [760, 560]]) await move(at, { buttons: 1, button: 'left', modifiers: 4 })
      equal(await ids(), [], '按着要圈住')
      await letGo('meta')
      equal(await ids(), ['z'], '放开碰到就算')
      await hold('meta')
      equal(await ids(), [], '又按上')
      await move([800, 600], { buttons: 1, button: 'left', modifiers: 4 })
      equal(await ids(), ['z'], '圈住了')
      await shot('command-marquee')
      await key('Alt', true, 5)
      equal(await mode(), 'scribble', 'Option')
      await key('Alt', false, 4)
      equal(await mode(), 'marquee', '放开 Option')
      await press('Escape')
      equal([await mode(), await ids()], ['idle', []], 'Escape')
      await up([800, 600], { modifiers: 4 })
      await letGo('meta')
    }
    if (stage('按下和松开时按着的不一样')) {
      for (const [downs, ups, left] of [[4, 0, ['a']], [0, 4, []], [8, 0, ['a']], [0, 8, []]]) {
        await open([geo('a', 300, 200, 200, 160), z], [[320, 220]])
        await pressed([340, 240], downs)
        await up([340, 240], { modifiers: ups })
        equal(await ids(), left, `松手看 ${downs} → ${ups}`)
      }
    }
    // Double clicks are two clicks; a frame is cropped by its handles, a picture too.
    if (stage('双击')) {
      for (const [name, shapes] of [['图形', [solid, z]], ['图片', [image, z]], ['空白', [z]]]) {
        await open(shapes, [])
        await double([400, 280], { modifiers: ['meta'] })
        const now = await state()
        equal([await ids(), await edits(), now.croppingId || null, now.renderedShapes], [[], null, null, shapes.length], `双击${name}`)
      }
    }
    if (stage('画框的手柄')) {
      await open([frame('a', 300, 200, 300, 240, 'a'), geo('k', 200, 60, 60, 60, {}, { parentId: 'shape:a' }), z], [[300, 260]])
      await hold('meta')
      await pressed([300, 340], 4)
      await pulled([300, 340], 4)
      equal(await mode(), 'resizing', '画框手柄')
      await up([330, 360], { modifiers: 4 })
      await letGo('meta')
      equal([(await record('a')).x, (await record('k')).x], [330, 170], '裁框')
    }
    if (stage('图片的手柄')) {
      await open([image, z], [[320, 220]])
      await hold('meta')
      await pressed([500, 280], 4)
      await move([490, 280], { buttons: 1, button: 'left', modifiers: 4 })
      await move([470, 280], { buttons: 1, button: 'left', modifiers: 4 })
      equal(await mode(), 'crop-resizing', '图片手柄')
      await up([470, 280], { modifiers: 4 })
      await letGo('meta')
      equal([(await state()).selectedShapes[0].w, await mode()], [170, 'idle'], '裁图')
    }
    if (stage('裁剪中点别处')) {
      for (const [point, left] of [[[400, 280], []], [[640, 640], ['a']], [Z, ['a', 'z']]]) {
        await open([image, z], [[320, 220]])
        await press('Enter')
        equal(await mode(), 'cropping', '裁剪中')
        await hold('meta')
        await pressed(point, 4)
        await up(point, { modifiers: 4 })
        await letGo('meta')
        equal([await ids(), await mode()], [left, 'idle'], `裁剪中点 ${point}`)
      }
    }
    // Away from the format bar, which is over the top left of what is edited.
    if (stage('写字时点别处')) {
      for (const [point, left] of [[[330, 345], []], [[500, 360], []], [[640, 640], ['a']], [Z, ['a', 'z']]]) {
        await open([solid, z], [[320, 220]])
        await press('Enter')
        equal(await edits(), 'a', '编辑中')
        await hold('meta')
        await pressed(point, 4)
        await up(point, { modifiers: 4 })
        await letGo('meta')
        const words = point === Z
        equal([await edits(), await ids()], words ? ['z', ['z']] : [null, left], `编辑中点 ${point}`)
      }
    }
    if (stage('写字时拖另一个')) {
      await open([solid, z], [[320, 220]])
      await press('Enter')
      await hold('meta')
      await pressed(Z, 4)
      await pulled(Z, 4)
      equal([await mode(), await ids()], ['dragging', ['z']], '编辑中拖另一个的字')
      await up([770, 560], { modifiers: 4 })
      await letGo('meta')
    }
  })
}
