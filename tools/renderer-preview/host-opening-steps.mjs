import assert from 'node:assert/strict'
import { old } from './host-old-looks.mjs'
import { selected, toBoard, until, wait } from './host-window.mjs'

// A part of the window check (./host-check.mjs) on a board of its own (./host-window.mjs): the board opened, a drag
// saved by the local service and taken back by undo, what is selected and the view saved beside the board and found
// again as it is opened anew, someone else's change shown, and the board deleted while it is open.
export async function opening(it, report) {
  const { page, playwright, run, api, beside, count, place, press, saved, writes } = it
  await it.open()
  const focused = await run(`document.activeElement?.className ?? ''`)
  // Opening saves beside the board at once what is selected (nothing), and soon the view. Development mounts it
  // twice and drops the first: one canvas, and it has the keys.
  const { shapes, openedSelection, openedCamera } = it
  report.editor = { shapes, canvases: await count('.hicanvas-new-editor-canvas'), focused, openedSelection, openedCamera }
  // Opening the page binds the board (twice: development mounts twice); nothing else is written.
  report.openWrites = it.openWrites
  assert.ok(it.openWrites.length && it.openWrites.every(write => write === 'POST /api/conversations/open'), it.openWrites.join())
  await it.picture('new-editor')
  // The first rectangle's left edge (it is hollow: inside, a press starts a selection box).
  press([101, 140], [[131, 160], [191, 200], [251, 240]])
  report.editor.dragged = await until(() => saved('shape:a'), at => at[0] !== 100, '拖动存进本机服务')
  report.editor.dragWrites = toBoard(writes.splice(0))
  await it.picture('new-editor-dragged')
  it.undo()
  report.editor.undone = await until(() => saved('shape:a'), at => at[0] === 100, '撤销存进本机服务')
  report.editor.undoWrites = toBoard(writes.splice(0))

  // Selecting and moving the view are not the board's: they are saved beside it. The selection is drawn on a canvas:
  // its handles change the pixels around the rectangle.
  const second = '[data-shape-id="shape:b"]', around = { x: 380, y: 100, width: 140, height: 120 }
  const look = async () => (await page.capturePage(around)).toPNG().toString('base64')
  page.sendInputEvent({ type: 'mouseMove', x: 401, y: 160 })
  await it.settle()
  const hovered = await it.steady(look, '指针停在第二个矩形边上，画面不再变')
  press([401, 160])
  await until(look, seen => seen !== hovered, '点选第二个矩形')
  await until(() => beside('selection'), value => selected(value) === 'shape:b', '存下选中')
  // Shift adds the third rectangle (by its left edge): saved in the order they were picked.
  press([251, 440], [], ['shift'])
  const selection = await until(() => beside('selection'), value => value?.selectedShapes.length === 2, '存下两个选中')
  const target = await place(second)
  page.sendInputEvent({ type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: -120, canScroll: true })
  await until(() => place(second), at => at[0] !== target[0] || at[1] !== target[1], '滚轮移动画面')
  const { camera } = await until(() => beside('view-state'), value => value?.camera.y !== 0, '存下视角')
  // Opened again, the board comes back as it was left. All the page wrote until then is looked at: nothing to the board.
  const left = await place(second), sides = ['PUT /api/selection', 'PUT /api/view-state']
  await until(() => sides.every(write => writes.includes(write)), Boolean, '选中和视角都写过')
  const sideWrites = writes.splice(0)
  await it.load()
  report.reopened = await until(() => place(second), at => at?.[0] === left[0] && at?.[1] === left[1], '再打开回到上次的视角')
  const afterwards = toBoard(writes.splice(0)).filter(write => write !== 'POST /api/conversations/open')
  report.editor.viewWrites = [...toBoard(sideWrites), ...afterwards]
  report.beside = { camera, saved: sides.filter(write => sideWrites.includes(write)) }
  report.selection = selection
  assert.deepEqual(report.editor, {
    shapes: 3, canvases: 1, focused: 'hicanvas-new-editor-canvas', openedSelection: '', openedCamera: { x: 0, y: 0, z: 1 },
    dragged: [250, 200], undone: [100, 100], dragWrites: ['POST /api/canvas/operations'], undoWrites: ['POST /api/canvas/undo'], viewWrites: [],
  })
  assert.deepEqual(report.beside.saved, sides)
  assert.ok(camera.y !== 0 && camera.z === 1, JSON.stringify(camera))
  assert.ok(report.reopened, '再打开回到上次的视角')
  assert.deepEqual(selection.selectedShapes.map(shape => shape.id), ['shape:b', 'shape:c'])
  assert.deepEqual(selection, old.selection, '依次选中同样两个矩形，存下的描述和旧版一样，顺序也一样')

  // Someone else's change shows at once, with nothing done in the window (H16, #399): the third rectangle moved 40 to
  // the right elsewhere.
  const third = '[data-shape-id="shape:c"]', before = await place(third)
  await it.elsewhere([{ type: 'update', id: 'shape:c', changes: { x: (await saved('shape:c'))[0] + 40 } }])
  report.live = (await until(() => place(third), at => at[0] !== before[0], '别处的改动画上来', 5000))[0] - before[0]
  assert.equal(report.live, 40)

  // The board deleted elsewhere while it is open (H16): the new editor hears it at once and the start page says so.
  // Told of the deletion, the page may still read the board once: the event stream ends with it,
  // and a window not yet taken down asks whether the board is gone (channel.js, #399). Whether it
  // asks depends on which comes first; when it did, its answer is waited for, here made late (#711).
  const home = () => run(`document.querySelector('.hc-board-home h1')?.textContent ?? null`), late = 500, reads = []
  it.delayReads(late)
  playwright.on('request', request => {
    if (request.method() === 'GET' && new URL(request.url()).pathname === '/api/canvas') reads.push(request)
  })
  const deleted = await it.ask(`/api/conversations/${it.board}`, 'DELETE', { expectedRevision: (await api('/api/canvas')).revision })
  if (!deleted.ok) throw new Error(`删除画板没成功：${deleted.status}`)
  report.deleted = { home: await until(home, Boolean, '删除后回到起始页', 5000), editor: await count('.hicanvas-new-editor') }
  // Whether the page asks shows only by its not having: no event says it will not. The window is down by now, and what
  // is left of it asks within a turn of the page's; 300 ms is many.
  await wait(300)
  for (const request of reads) await (await request.response())?.finished()
  await it.settle()
  // What the service answers a read of the deleted board, whether or not the page got to ask.
  report.deleted.service = (await it.ask(`/api/canvas?conversation=${it.board}`)).status
  assert.deepEqual(report.deleted, { home: '画板已删除', editor: 0, service: 410 }, `删除后页面读了 ${reads.length} 次画板`)
  // The 410 is there when the page read the board after being told of the deletion (#711).
  return { refusedWith: reads.length ? ['410'] : [] }
}
