// Steps of the window check (host-hand-steps.mjs) for pictures that come onto the board (from
// outside, or made of what is chosen) and for right presses (#400). They work a board of host-window.mjs's.

// Pictures chosen with ⌘U, dropped (one, then two), pasted, and a file the editor cannot take
// dropped, as the old editor was checked. Each picture is told by its corner on screen;
// `shape(id)` is the editor's selector for a shape, `said()` reads what it said last.
export async function mediaIntake({ page, run, until, wait, api, settle, steady }, { shape, said }) {
  await run(`(async () => {
    window.__click = HTMLInputElement.prototype.click
    window.__chosen = []
    HTMLInputElement.prototype.click = function () { if (this.type === 'file') window.__chosen.push(this); else window.__click.call(this) }
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 48
    canvas.getContext('2d').fillRect(0, 0, 64, 48)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    window.__picture = () => new File([blob], 'picture.png', { type: 'image/png' })
  })().then(() => 0)`)
  const pictures = async () => Object.values((await api('/api/canvas')).snapshot.store)
    .filter(record => record.typeName === 'shape' && record.type === 'image').map(record => record.id)
  // Top left corners of the 64 by 48 pictures (the new editor's box for one runs on under it).
  const corners = ids => run(`${JSON.stringify(ids.map(shape))}.map(selector => (r => [r.left, r.top].map(Math.round))(
    document.querySelector(selector).getBoundingClientRect())).sort((a, b) => a[0] - b[0])`)
  async function landed(step, count, what) {
    const before = await pictures()
    await step()
    const ids = await until(async () => (await pictures()).filter(id => !before.includes(id)), list => list.length === count, what, 10000)
    await until(() => run(`${JSON.stringify(ids.map(shape))}.every(selector => document.querySelector(selector))`), Boolean, `${what}画出来`)
    return steady(() => corners(ids), `${what}停稳`)
  }
  const drop = (x, y, files) => run(`(() => {
    const data = new DataTransfer()
    for (const file of ${files}) data.items.add(file)
    const target = document.elementFromPoint(${x}, ${y}), options = { dataTransfer: data, clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true }
    target.dispatchEvent(new DragEvent('dragover', options))
    return !target.dispatchEvent(new DragEvent('drop', options))
  })()`)
  const report = {}
  // A press on empty ground gives the board the keys; the pointer stays there, away from the
  // middle: ⌘U and pasting do not follow it.
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) page.sendInputEvent({ type, x: 300, y: 650, button: 'left', clickCount: 1 })
  await settle()
  report.chosen = await landed(async () => {
    const command = process.platform === 'darwin' ? ['meta'] : ['control']
    page.sendInputEvent({ type: 'keyDown', keyCode: 'u', modifiers: command })
    page.sendInputEvent({ type: 'keyUp', keyCode: 'u', modifiers: command })
    const opened = () => run(`(input => input && { accept: input.accept, multiple: input.multiple })(window.__chosen.at(-1))`)
    report.picker = await until(opened, Boolean, '⌘U 打开选文件框')
    await run(`(() => {
      const input = window.__chosen.at(-1), data = new DataTransfer()
      data.items.add(window.__picture())
      input.files = data.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  }, 1, '⌘U 选的图片')
  report.dropped = await landed(() => drop(300, 600, '[__picture()]'), 1, '拖入的一张图片')
  report.droppedTwo = await landed(() => drop(900, 300, '[__picture(), __picture()]'), 2, '拖入的两张图片')
  report.pasted = await landed(() => run(`(() => {
    const data = new DataTransfer()
    data.items.add(window.__picture())
    return !document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  })()`), 1, '粘贴的图片')
  const before = (await pictures()).length, earlier = await said()
  report.refusedTaken = await drop(600, 500, `[new File(['hello'], 'words.txt', { type: 'text/plain' })]`)
  report.refused = await until(said, words => words && words !== earlier, '说不支持这种文件', 5000)
  // It said no before anything was sent; a picture that went in all the same is saved within half a second.
  await wait(500)
  report.refusedAdded = (await pictures()).length - before
  await run(`HTMLInputElement.prototype.click = window.__click; 0`)
  return report
}

// Shuts whatever menu is open with Esc and waits until none shows (#610). On a Mac a press with
// Control opens the right-click menu, and while it is open a press on the board only shuts it,
// so a step after it that presses to select would select nothing.
async function shutMenus({ page, run, until, settle }) {
  const open = () => run(`[...document.querySelectorAll('[role="menu"]')].some(menu => menu.getClientRects().length)`)
  for (let tries = 0; tries < 3 && await open(); tries++) {
    page.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    page.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
    await settle()
  }
  await until(open, shown => !shown, '右键菜单关上')
}

// While a rectangle's words are being written, a middle press in its corner
// leaves them with the keys: a letter typed next goes in (the old app keeps the writing on but
// takes the keys away; feature list difference). A right press on them ends the writing, the
// words kept, and keeps it selected; on a Mac, Control with the main button is a right press
// too: it selects what is under it and drags nothing. (#290, #289, #400.)
export async function rightPresses({ page, run, until, wait, api, beside, settle }) {
  const box = id => run(`(r => [r.left, r.top, r.width, r.height])(
    document.querySelector('.hicanvas-new-editor [data-shape-id="${id}"]').getBoundingClientRect())`)
  const mouse = (type, [x, y], button = 'left', modifiers = []) => page.sendInputEvent({ type, x, y, button, clickCount: 1, modifiers })
  const click = async (at, button, modifiers) => {
    mouse('mouseMove', at)
    mouse('mouseDown', at, button, modifiers)
    await settle()
    mouse('mouseUp', at, button, modifiers)
    await settle()
  }
  // What is saved as selected since `since`; without it, the latest after a while (unchanged, it is not saved again: the
  // app looks every 250 ms whether it has changed, and 800 ms are three looks).
  const chosen = async since => {
    if (!since) await wait(800)
    return (await until(() => beside('selection', since), Boolean, '存下选中'))?.selectedShapes?.map(item => item.id)
  }
  const report = {}
  const [cx, cy, cw, ch] = await box('shape:c'), middle = [Math.round(cx + cw / 2), Math.round(cy + ch / 2)]
  const editing = () => run(`Boolean(document.querySelector('[data-canvas-input-owner="text-editing"]'))`)
  await click([Math.round(cx) + 1, middle[1]])
  page.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
  page.sendInputEvent({ type: 'keyUp', keyCode: 'Return' })
  await until(editing, Boolean, '开始写字')
  await page.insertText('Hi')
  await settle()
  await click([Math.round(cx) + 6, Math.round(cy) + 6], 'middle')
  report.middleEditing = await editing()
  for (const type of ['keyDown', 'char', 'keyUp']) page.sendInputEvent({ type, keyCode: 'x' })
  await settle()
  report.pressedOn = await run(`document.elementFromPoint(${middle}).closest('[data-canvas-input-owner]')?.dataset.canvasInputOwner`)
  await click(middle, 'right')
  // The writing ends once what was typed is saved, on a busy machine later than two frames.
  report.editing = await until(editing, on => !on, '右键后写完')
  const words = async () => JSON.stringify((await api('/api/canvas')).snapshot.store['shape:c'].props.richText)
  report.words = (await until(words, text => text.includes('Hi'), '写的字存下')).match(/Hix?/)[0]
  report.selected = await chosen()
  if (process.platform !== 'darwin') return report
  const [bx, by, , bh] = await box('shape:b'), edge = [Math.round(bx) + 1, Math.round(by + bh / 2)]
  const place = async () => (({ x, y }) => [x, y])((await api('/api/canvas')).snapshot.store['shape:b'])
  const start = await place(), controlled = Date.now()
  await click(edge, 'left', ['control'])
  report.controlSelected = await chosen(controlled)
  mouse('mouseDown', edge, 'left', ['control'])
  for (let step = 1; step <= 8; step++) {
    mouse('mouseMove', [edge[0] + step * 15, edge[1] + step * 5], 'left', ['control', 'leftButtonDown'])
    await wait(30)
  }
  mouse('mouseUp', [edge[0] + 120, edge[1] + 40], 'left', ['control'])
  // A drag would be saved within one request of the button coming up; nothing says that there was none.
  await wait(600)
  report.controlDragged = JSON.stringify(await place()) !== JSON.stringify(start)
  await shutMenus({ page, run, until, settle })
  return report
}

// #465: ⇧F makes the chosen rectangle one picture saved with the board: the
// rectangle goes, a picture of the board's own takes its place and stays chosen.
export async function flattenStep({ page, run, until, api, beside, settle }, id) {
  const store = async () => (await api('/api/canvas')).snapshot.store
  const before = await store()
  if (!before[id]) throw new Error(`扁平化前 ${id} 不在画板上。`)
  await shutMenus({ page, run, until, settle })
  const [left, top, , height] = await run(`(r => [r.left, r.top, r.width, r.height])(
    document.querySelector('.hicanvas-new-editor [data-shape-id="${id}"]').getBoundingClientRect())`)
  const at = { x: Math.round(left) + 1, y: Math.round(top + height / 2) }
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) page.sendInputEvent({ type, ...at, button: 'left', clickCount: 1 })
  const chosen = async () => (await beside('selection'))?.selectedShapes?.map(item => item.id).join() ?? ''
  await until(chosen, ids => ids === id, `扁平化前选中 ${id}`, 5000)
  const pressed = Date.now()
  page.sendInputEvent({ type: 'keyDown', keyCode: 'F', modifiers: ['shift'] })
  page.sendInputEvent({ type: 'keyUp', keyCode: 'F', modifiers: ['shift'] })
  const after = await until(store, records => !records[id], '⇧F 扁平化存进本机服务', 15000)
  const made = Object.values(after).filter(record => record.typeName === 'shape' && record.type === 'image' && !before[record.id])
  const asset = made.length === 1 ? after[made[0].props.assetId] : null
  const selected = (await until(() => beside('selection', pressed), Boolean, '存下扁平化后的选中'))?.selectedShapes?.map(item => item.id)
  return {
    made: made.length,
    picture: Boolean(asset && asset.props.mimeType === 'image/png' && /^\/c\/[\w-]+\/assets\/[\w-]+-media-import-[\w-]+\.png$/.test(asset.props.src)),
    selected: made.length === 1 && JSON.stringify(selected) === JSON.stringify([made[0].id]),
  }
}
