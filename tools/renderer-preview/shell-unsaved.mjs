import assert from 'node:assert/strict'

// #759: a board that cannot be saved keeps the app, the window and the page as they are, says why, and
// keeps what was drawn; ⌘Q, 重新加载 and ⌘W each go through only once it is saved. Run by
// ./shell-check.mjs on its synthetic board (./shell-board.mjs), with `saves` in the board's server.
const REASON = '合成：这一次存不进去'

// A service that cannot save, while `refused` is set: every board save answered 500, as the local
// service answers a disk it cannot write. The page keeps the work on screen as unsaved (ADR 0018).
export function refusableSaves() {
  const saves = { refused: false }
  const refuse = (request, response, next) => {
    if (!saves.refused || request.method !== 'POST' || !request.url.startsWith('/api/canvas/operations')) return next()
    response.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: REASON }))
  }
  saves.plugin = { name: 'shell-check-refused-saves', enforce: 'pre', configureServer: server => { server.middlewares.use(refuse) } }
  return saves
}

// Starts from the app running with no window and leaves it so. Square a is moved once for each of the three.
export async function checkUnsaved(it, saves) {
  const report = {}
  const corner = async () => (await it.drawn('shape:a')).slice(0, 2).map(Math.round)
  const windowOpen = async () => Boolean(await it.canvasWindow())
  // What the shell would have shown the person (ControlPort.reported), each shell's own.
  const errors = () => it.shell.events.filter(event => event.event === 'error').map(event => event.text)
  const frames = () => it.shell.evaluate(`await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
  const command = (key, code) => it.shell.press(key, code, ['command'])

  // Drags a by its left edge, having let go of any selection first (a selected edge would resize it),
  // while the service cannot save; returns where it was saved and where it is now drawn.
  async function drawUnsaved(what) {
    const [x, y] = await corner(), moved = [x + 50, y + 60]
    assert.deepEqual(await it.saved('shape:a'), [x, y], `${what}：开始前画面和存下的不一样`)
    await it.shell.click(900, 600)
    await frames()
    saves.refused = true
    await it.shell.mouse('move', x + 1, y + 40)
    await it.shell.drag([[x + 1, y + 40], [x + 31, y + 70], [x + 51, y + 100]])
    await it.until(corner, at => at[0] === moved[0] && at[1] === moved[1], `${what}：拖动后方块到新位置`)
    await it.until(() => it.shell.evaluate(`return Boolean(document.querySelector('[data-hicanvas-save-error]'))`), Boolean, `${what}：页面提示没存上`)
    return { saved: [x, y], moved, mark: errors().length }
  }
  // Refused: the shell said why, once, and nothing was lost.
  async function keptAll(what, { saved, moved, mark }) {
    const [said] = await it.until(async () => errors().slice(mark), list => list.length > 0, `${what}：外壳说出原因`)
    // Time for a window or an app that did not wait to be gone.
    await new Promise(resolve => setTimeout(resolve, 1000))
    assert.equal(await windowOpen(), true, `${what}：没存上，窗口却不在了`)
    assert.equal(errors().length, mark + 1, `${what}：外壳说了不止一次：${JSON.stringify(errors())}`)
    assert.ok(said.includes('尚未保存') && said.includes(REASON), `${what}：外壳说的不是没存上的原因：${said}`)
    assert.deepEqual(await corner(), moved, `${what}：改动从画面上没了`)
    assert.deepEqual(await it.saved('shape:a'), saved, `${what}：服务拒绝时不该存上`)
    saves.refused = false
  }
  const savedAt = (what, moved) => it.until(() => it.saved('shape:a'), at => at?.[0] === moved[0] && at[1] === moved[1], `${what}：改动存上`)
  const reopen = async () => {
    assert.equal(await it.shell.quit(), 0, '外壳没有好好退出')
    await it.open()
  }

  // ⌘Q: the app stays, and ends only once saved.
  await reopen()
  let drawn = await drawUnsaved('⌘Q')
  await command('q', 12)
  await keptAll('⌘Q', drawn)
  // Saved at once this time, the app may be gone before the key is let go.
  await command('q', 12).catch(error => { if (!error.message.startsWith('外壳退出了')) throw error })
  report.quit = await Promise.race([it.shell.exited, new Promise(resolve => setTimeout(() => resolve('没有退出'), 30000))])
  assert.equal(report.quit, 0, `服务恢复后 ⌘Q 没有退出：${report.quit}\n${it.shell.said()}`)
  assert.deepEqual(await it.saved('shape:a'), drawn.moved, '⌘Q 退出时改动没存上')

  // 重新加载: the page stays as it is, and is loaded again only once saved.
  await it.open()
  drawn = await drawUnsaved('重新加载')
  await it.shell.evaluate(`window.hiCanvasNotReloaded = true`)
  await command('r', 15)
  await keptAll('重新加载', drawn)
  assert.equal(await it.shell.evaluate(`return window.hiCanvasNotReloaded === true`), true, '没存上，页面却重新加载了')
  await command('r', 15)
  await it.until(() => it.shell.evaluate(`return window.hiCanvasNotReloaded === true`), still => !still, '服务恢复后重新加载')
  await it.until(it.shapes, count => count === 2, '重新加载后画出两个方块')
  await savedAt('重新加载', drawn.moved)
  assert.deepEqual(await corner(), drawn.moved, '重新加载后改动不在')

  // ⌘W: the window stays, and closes only once saved.
  drawn = await drawUnsaved('⌘W')
  await command('w', 13)
  await keptAll('⌘W', drawn)
  await command('w', 13)
  await it.until(windowOpen, open => !open, '服务恢复后 ⌘W 关掉窗口')
  assert.deepEqual(await it.saved('shape:a'), drawn.moved, '⌘W 关窗时改动没存上')
  report.kept = drawn.moved
  return report
}
