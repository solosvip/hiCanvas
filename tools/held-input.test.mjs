// What is done while an undo, a command or a paste is not yet to be seen is kept and done after it,
// in order (#819, #805 step two). Every reply is held until the test lets it go.
import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { toRichText } from '@tldraw/tlschema'
import { creationFixture } from './creation-test-fixture.mjs'
import { createWindowClipboard } from '../src/new-editor/clipboard.js'

const box = (id, x, y, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 80, h: 60, fill: 'solid' }, ...extra })
const boxes = [box('a', 100, 100), box('b', 300, 100), box('c', 200, 260)]
const turn = () => new Promise(done => setTimeout(done, 0))

// Replies held one by one once `hold()` is called: `open()` lets them all go, `refuse()` fails them.
async function board(t, { commands = boxes, ...options } = {}) {
  let held = null
  const gate = () => held?.promise
  const f = await creationFixture({ commands, beforeCommit: gate, beforeStep: gate, ...options })
  const hold = () => {
    let open, refuse
    const promise = new Promise((ok, fail) => { open = ok; refuse = () => fail(new Error('拒收')) })
    promise.catch(() => {})
    held = { promise, open, refuse }
  }
  // Until nothing is kept and nothing is on its way.
  const done = async () => {
    for (let n = 0; n < 20; n++) { await f.session.whenIdle(); await turn() }
  }
  // What was sent gets to the gate first: a step is handed to the service a moment after it is asked.
  const release = async how => { await turn(); const last = held; held = null; last[how](); await done() }
  const open = () => release('open'), refuse = () => release('refuse')
  t.after(() => { held?.open(); f.close() })
  const at = id => f.session.store.get(`shape:${id}`)
  const chosen = () => f.interaction.state.get().selectedIds.map(id => id.slice(6))
  const drag = (x, y, dx, dy) => {
    f.wait()
    f.pointer('down', x, y)
    f.pointer('move', x + dx, y + dy)
    const up = f.pointer('up', x + dx, y + dy)
    Promise.resolve(up).catch(() => {})
  }
  const click = (x, y) => drag(x, y, 0, 0)
  const press = (key, extra) => {
    const result = f.key(key, extra)
    Promise.resolve(result).catch(() => {})
    f.key(key, extra, 'key_up')
    return result
  }
  const undo = () => press('z', { metaKey: true })
  // A box dragged and saved, then taken back with the reply held.
  const undoing = async () => {
    drag(140, 130, 30, 0)
    await done()
    hold()
    undo()
  }
  return { f, at, chosen, drag, click, press, undo, undoing, hold, open, refuse, done }
}

test('拖完、⌘Z、马上点另一个框：选中的是后点的那个', async t => {
  const { at, chosen, click, undoing, open } = await board(t)
  await undoing()
  click(340, 130)
  assert.deepEqual(chosen(), ['a'], '还没回来，先不动')
  await open()
  assert.deepEqual([at('a').x, chosen()], [100, ['b']])
})

test('撤销没回来时拖另一个框：回来后照样拖到', async t => {
  const { at, drag, undoing, open } = await board(t)
  await undoing()
  drag(340, 130, 40, 20)
  assert.equal(at('b').x, 300)
  await open()
  assert.deepEqual([at('a').x, at('b').x, at('b').y], [100, 340, 120])
})

test('撤销没回来时按删除：撤销完再删', async t => {
  const { f, at, press, undoing, open } = await board(t)
  await undoing()
  press('Delete')
  assert.ok(at('a'))
  await open()
  assert.equal(at('a'), undefined)
  assert.equal(f.commits.length, 2)
})

test('撤销没回来时换工具、画一个：按先后做成', async t => {
  const { f, at, press, click, undoing, open } = await board(t)
  await undoing()
  press('n')
  click(600, 500)
  assert.equal(f.interaction.state.get().toolId, 'select', '切工具的键也排着')
  await open()
  assert.equal(at('a').x, 100)
  assert.equal(f.previewShapes().filter(shape => shape.type === 'note').length, 1)
})

test('撤销没回来时画一笔：一个点都不少', async t => {
  const { f, press, undoing, open } = await board(t)
  await undoing()
  press('d')
  f.wait()
  f.pointer('down', 500, 500)
  for (let i = 1; i <= 20; i++) f.pointer('move', 500 + i * 5, 500 + (i % 2) * 10)
  Promise.resolve(f.pointer('up', 600, 500)).catch(() => {})
  await open()
  const [stroke] = f.shapes().filter(shape => shape.type === 'draw')
  assert.ok(stroke)
  assert.ok(stroke.props.segments.some(segment => segment.path.length > 40), '笔迹里有中间的点')
})

test('撤销没回来时连着拖十下：一下不丢', async t => {
  const { f, at, drag, undoing, open } = await board(t)
  await undoing()
  // 画面还没动，人每次都按在看得见的那一处。
  for (let i = 0; i < 10; i++) drag(340, 130, 10, 0)
  await open()
  assert.deepEqual([at('a').x, at('b').x, f.commits.length], [100, 400, 11])
})

test('按下的是撤销要挪回去的框：跟着它走，按住不放也不跳', async t => {
  const { f, at, undoing, open, done } = await board(t)
  await undoing()
  // a 还显示在挪过去的地方（130）。
  f.wait()
  f.pointer('down', 170, 130)
  f.pointer('move', 180, 130)
  await open()
  assert.equal(at('a').x, 110, '撤回到 100，再跟着手挪 10')
  f.pointer('move', 190, 130)
  assert.equal(at('a').x, 120, '接着挪不跳')
  Promise.resolve(f.pointer('up', 190, 130)).catch(() => {})
  await done()
  assert.equal(at('a').x, 120)
})

test('撤销没成：留着的整批丢掉', async t => {
  const { f, at, chosen, click, press, undoing, refuse } = await board(t)
  await undoing()
  click(340, 130)
  press('Delete')
  await refuse()
  assert.deepEqual([at('a').x, Boolean(at('b')), chosen(), f.commits.length], [130, true, ['a'], 1])
  assert.ok(f.interaction.state.get().lastError)
})

test('点的是撤销掉的那个东西：这一下和后面的都不做', async t => {
  const { f, at, drag, click, press, undo, hold, open, done } = await board(t)
  press('d')
  drag(600, 500, 60, 0)
  await done()
  press('v')
  hold()
  undo()
  click(630, 500)
  press('Delete')
  await open()
  assert.equal(f.shapes().length, 3, '撤掉的只是那一笔')
  assert.deepEqual([at('a').x, at('b').x, at('c').x], [100, 300, 200], '删除没落到别的东西上')
})

test('撤销没回来时缩放平移照常走，切视角不等', async t => {
  const { f, undoing, open } = await board(t)
  await undoing()
  const before = f.interaction.state.get().camera
  f.interaction.dispatch({ type: 'wheel', time: 10000, point: { x: 100, y: 100 }, delta: { x: 0, y: 50 } })
  assert.notEqual(f.interaction.state.get().camera.y, before.y)
  await open()
})

test('平移过后放回的那一下，还是落在当时点的地方', async t => {
  const { f, chosen, click, undoing, open } = await board(t)
  await undoing()
  click(340, 130)
  f.interaction.dispatch({ type: 'wheel', time: 10000, point: { x: 0, y: 0 }, delta: { x: 200, y: 0 } })
  await open()
  assert.deepEqual(chosen(), ['b'])
})

test('命令没回来时按删除：命令做完再删', async t => {
  const { f, at, click, press, hold, open } = await board(t)
  click(340, 130)
  hold()
  const sent = f.session.commitCommands([{ type: 'update', id: 'shape:c', changes: { x: 222 } }], { expectedRevision: f.session.state.get().revision })
  press('Delete')
  assert.ok(at('b'))
  await open()
  await sent
  assert.deepEqual([at('b'), at('c').x], [undefined, 222])
})

test('粘贴还没落到画板上时按删除：删的是刚贴上的那个', async t => {
  let copied, arrive
  const reading = new Promise(done => { arrive = done })
  const clipboard = { write: async value => { copied = value }, read: async () => { await reading; return copied } }
  const { f, at, click, press, done } = await board(t, { clipboard })
  click(340, 130)
  await f.interaction.runAction('copy').result
  press('v', { metaKey: true })
  press('Delete')
  assert.ok(at('b'), '还没贴上，先不删')
  arrive()
  await done()
  assert.ok(at('b'), '原来那个还在')
  assert.equal(f.shapes().length, 3)
  assert.deepEqual(f.commits.map(commit => commit.commands[0].type), ['paste_content', 'delete'])
})

test('粘贴还没落到画板上时按 Esc：这次粘贴不做了', async t => {
  let arrive
  const reading = new Promise(done => { arrive = done })
  const clipboard = { write: async () => {}, read: async () => { await reading; return null } }
  const { f, press, done } = await board(t, { clipboard })
  const pasted = f.interaction.runAction('paste')
  press('Escape')
  arrive()
  await assert.rejects(pasted.result ?? pasted)
  await done()
  assert.equal(f.commits.length, 0)
})

test('文字收尾时敲的键和点的地方：收完照做', async t => {
  const geo = box('g', 500, 300, { props: { w: 200, h: 200, fill: 'solid' } })
  const { f, press, click, hold, open } = await board(t, { commands: [geo] })
  click(600, 400)
  click(600, 400)
  f.wait()
  press('Enter')
  assert.equal(f.interaction.state.get().textEditing?.id, 'shape:g')
  f.interaction.editText({ type: 'update', content: toRichText('字') })
  hold()
  f.interaction.setInputContext({ owner: 'text-editing' })
  Promise.resolve(f.key('Enter', { metaKey: true })).catch(() => {})
  press('n')
  f.interaction.setInputContext({ owner: 'canvas' })
  click(900, 600)
  await open()
  assert.equal(f.previewShapes().filter(shape => shape.type === 'note').length, 1)
})

test('工具条换工具也排在已经留着的后面', async t => {
  const { f, at, drag, undoing, open } = await board(t)
  await undoing()
  drag(340, 130, 40, 0)
  f.interaction.setTool('note')
  await open()
  assert.deepEqual([at('b').x, f.interaction.state.get().toolId], [340, 'note'])
})

test('关掉时还留着的不再做', async t => {
  const { f, at, press, undoing, open } = await board(t)
  await undoing()
  press('Delete')
  f.interaction.dispose()
  await open()
  assert.ok(at('a'))
  assert.equal(f.commits.length, 1)
})

// The Swift shell's ⌘V comes as the page's own paste event, whose contents do not outlast it.
for (const [name, data] of [
  ['文字', () => ({ types: ['text/plain'], getData: () => '贴进来的字', files: [] })],
  ['文件', () => ({ types: ['Files'], getData: () => '', files: [new File(['synthetic'], 'synthetic.png', { type: 'image/png' })] })],
]) test(`撤销没回来时系统粘贴的${name}：回来后照样贴进去`, async t => {
  const document = new EventTarget()
  document.defaultView = {}
  const adapter = createWindowClipboard({ host: { ownerDocument: document }, transport: {}, sandbox: false })
  const { f, undoing, open } = await board(t, { clipboard: adapter.port })
  const files = []
  const detach = adapter.attach(f.interaction, { onFiles: list => { files.push(...list) } })
  t.after(detach)
  await undoing()
  const event = new Event('paste', { cancelable: true }), carried = data()
  Object.defineProperty(event, 'clipboardData', { value: carried })
  document.dispatchEvent(event)
  assert.equal(event.defaultPrevented, true)
  // The event is over: nothing can be read from it any more.
  carried.types = []; carried.files = []
  assert.equal(f.shapes().length, 3)
  await open()
  if (name === '文字') assert.equal(f.shapes().filter(shape => shape.type === 'text').length, 1)
  else assert.equal(files.length, 1)
})

test('撤销没回来时从工具条拖出一个图形：排在后面做', async t => {
  const { f, at, drag, undoing, open } = await board(t)
  await undoing()
  drag(340, 130, 40, 0)
  f.interaction.beginToolDrag({ toolId: 'geo' })
  f.wait()
  f.pointer('down', 600, 500)
  f.pointer('move', 700, 600)
  Promise.resolve(f.pointer('up', 700, 600)).catch(() => {})
  await open()
  assert.deepEqual([at('b').x, f.shapes().length], [340, 4])
})

test('撤销没回来时接着按 ⌘C、⌘V：先复制完，再贴上', async t => {
  let copied
  // The copy takes a moment, as the service and the system's clipboard do.
  const clipboard = { write: async value => { await turn(); await turn(); copied = value }, read: async () => copied }
  const { f, click, press, undoing, open } = await board(t, { clipboard })
  await undoing()
  click(340, 130)
  press('c', { metaKey: true })
  press('v', { metaKey: true })
  await open()
  assert.equal(f.shapes().length, 4)
})

test('撤销把按着的框挪回去了：右键出来的还是它的菜单', async t => {
  const { f, at, chosen, undoing, open } = await board(t)
  await undoing()
  f.wait()
  // Just inside the box as it is seen, 30 to the right of where it was.
  f.pointer('down', 205, 130, { button: 2, buttons: 2 })
  f.menu(205, 130)
  f.pointer('up', 205, 130, { button: 2, buttons: 0 })
  await open()
  assert.equal(at('a').x, 100)
  assert.deepEqual(chosen(), ['a'])
  const menu = f.interaction.state.get().contextMenu
  assert.deepEqual({ ...menu.point }, { x: 175, y: 130 })
})

test('留着的快捷键当场应答，系统自己的键不应答', async t => {
  const { press, undoing, open } = await board(t)
  await undoing()
  for (const key of ['c', 'v', 'x', 'a', 'd', 'g', 'u']) assert.equal(press(key, { metaKey: true }), true, `⌘${key.toUpperCase()}`)
  for (const key of ['r', 'q', 'w']) assert.equal(press(key, { metaKey: true }), false, `⌘${key.toUpperCase()}`)
  await open()
})

test('复制没写进剪贴板时，后面留着的粘贴不做：不把上一次的旧内容贴上来', async t => {
  let copied, late = false
  const clipboard = { write: async value => { if (late) throw new Error('没写进去'); copied = value }, read: async () => copied }
  const { f, click, press, undoing, open, done } = await board(t, { clipboard })
  click(340, 130)
  await f.interaction.runAction('copy').result
  await done()
  late = true
  await undoing()
  click(240, 290)
  press('c', { metaKey: true })
  press('v', { metaKey: true })
  await open()
  assert.equal(f.shapes().length, 3)
})

