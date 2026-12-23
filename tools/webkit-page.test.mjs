import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  browserCache, composeScript, cutShort, debuggerKey, debuggerMouse, dragScript, electronPage, fileType, inputState, inputSteps, keyComposed, keyName,
  pageInside,
} from './webkit-page.mjs'
import { pageRecord } from './page-record.mjs'

const steps = events => { const state = inputState(); return events.flatMap(event => inputSteps(event, state)) }

test('鼠标：按下、拖动、松开照原样走；按下前先移过去，松开时已经在那儿就不多移一次（#622）', () => {
  assert.deepEqual(steps([
    { type: 'mouseMove', x: 10, y: 20 },
    { type: 'mouseDown', x: 10, y: 20, button: 'left', clickCount: 1 },
    { type: 'mouseMove', x: 30, y: 40, button: 'left', modifiers: ['leftButtonDown'] },
    { type: 'mouseUp', x: 30, y: 40, button: 'left', clickCount: 1 },
  ]), [
    ['mouse', 'move', 10, 20], ['mouse', 'move', 10, 20], ['mouse', 'down', { button: 'left', clickCount: 1 }],
    ['mouse', 'move', 30, 40], ['mouse', 'up', { button: 'left', clickCount: 1 }],
  ])
  assert.deepEqual(steps([{ type: 'mouseMove', x: 1, y: 2 }, { type: 'mouseMove', x: 1, y: 2 }, { type: 'mouseUp', x: 3, y: 2 }]),
    [['mouse', 'move', 1, 2], ['mouse', 'move', 1, 2], ['mouse', 'move', 3, 2], ['mouse', 'up', { button: 'left', clickCount: 1 }]])
  assert.deepEqual(steps([{ type: 'mouseDown', x: 1, y: 2, button: 'middle' }]),
    [['mouse', 'move', 1, 2], ['mouse', 'down', { button: 'middle', clickCount: 1 }]])
})

test('事件带的修饰键先按住，键或按钮抬起后放开；拖动途中一直按着', () => {
  assert.deepEqual(steps([
    { type: 'mouseDown', x: 5, y: 5, button: 'left', modifiers: ['control'] },
    { type: 'mouseMove', x: 9, y: 5, modifiers: ['control', 'leftButtonDown'] },
    { type: 'mouseUp', x: 9, y: 5, button: 'left', modifiers: ['control'] },
  ]), [
    ['keyboard', 'down', 'Control'], ['mouse', 'move', 5, 5], ['mouse', 'down', { button: 'left', clickCount: 1 }],
    ['mouse', 'move', 9, 5],
    ['mouse', 'up', { button: 'left', clickCount: 1 }], ['keyboard', 'up', 'Control'],
  ])
  // ⌘Z, then ⇧F: each combination's modifiers come up with it.
  assert.deepEqual(steps([
    { type: 'keyDown', keyCode: 'z', modifiers: ['meta'] }, { type: 'keyUp', keyCode: 'z', modifiers: ['meta'] },
    { type: 'keyDown', keyCode: 'F', modifiers: ['shift'] }, { type: 'keyUp', keyCode: 'F', modifiers: ['shift'] },
  ]), [
    ['keyboard', 'down', 'Meta'], ['keyboard', 'down', 'z'], ['keyboard', 'up', 'z'], ['keyboard', 'up', 'Meta'],
    ['keyboard', 'down', 'Shift'], ['keyboard', 'down', 'F'], ['keyboard', 'up', 'F'], ['keyboard', 'up', 'Shift'],
  ])
  // Shift on a press, none on the release: let go before the release, as Electron's says.
  assert.deepEqual(steps([{ type: 'mouseDown', x: 1, y: 1, modifiers: ['shift'] }, { type: 'mouseUp', x: 1, y: 1 }]), [
    ['keyboard', 'down', 'Shift'], ['mouse', 'move', 1, 1], ['mouse', 'down', { button: 'left', clickCount: 1 }],
    ['keyboard', 'up', 'Shift'], ['mouse', 'up', { button: 'left', clickCount: 1 }],
  ])
})

test('修饰键单独按下就一直按着，直到它自己抬起', () => {
  assert.deepEqual(steps([
    { type: 'keyDown', keyCode: 'Shift' }, { type: 'mouseDown', x: 1, y: 1 }, { type: 'mouseUp', x: 1, y: 1 }, { type: 'keyUp', keyCode: 'Shift' },
  ]), [
    ['keyboard', 'down', 'Shift'], ['mouse', 'move', 1, 1], ['mouse', 'down', { button: 'left', clickCount: 1 }],
    ['mouse', 'up', { button: 'left', clickCount: 1 }], ['keyboard', 'up', 'Shift'],
  ])
})

test('字符：按下已经打出字，随后的 char 不再打；单独的 char 当文字输入；带 ⌘ 的按键不打字', () => {
  assert.deepEqual(steps(['keyDown', 'char', 'keyUp'].map(type => ({ type, keyCode: 'x' }))), [['keyboard', 'down', 'x'], ['keyboard', 'up', 'x']])
  assert.deepEqual(steps([{ type: 'char', keyCode: 'y' }]), [['keyboard', 'insertText', 'y']])
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'b', modifiers: ['meta'] }, { type: 'char', keyCode: 'b', modifiers: ['meta'] }]),
    [['keyboard', 'down', 'Meta'], ['keyboard', 'down', 'b'], ['keyboard', 'insertText', 'b']])
})

test('同一个键没抬起又按下：Electron 当新的一次按下，先抬起再按；说了是按住重复的照 Playwright 的重复发', () => {
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'D' }, { type: 'keyDown', keyCode: 'D', modifiers: ['shift'] }]), [
    ['keyboard', 'down', 'D'], ['keyboard', 'down', 'Shift'], ['keyboard', 'up', 'D'], ['keyboard', 'down', 'D'],
  ])
  assert.deepEqual(steps(['keyDown', 'keyUp', 'keyDown'].map(type => ({ type, keyCode: 'x' }))),
    [['keyboard', 'down', 'x'], ['keyboard', 'up', 'x'], ['keyboard', 'down', 'x']])
  const held = debuggerKey({ type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', autoRepeat: true })
  assert.deepEqual(held, { type: 'keyDown', keyCode: 'ArrowRight', modifiers: [], isAutoRepeat: true })
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'ArrowRight' }, held]), [['keyboard', 'down', 'ArrowRight'], ['keyboard', 'down', 'ArrowRight']])
})

test('回车：按下时已经换了行，随后的 \\r 是这一下的一部分，不再打；带修饰键也一样（#622）', () => {
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'Return' }, { type: 'char', keyCode: '\r' }, { type: 'keyUp', keyCode: 'Return' }]),
    [['keyboard', 'down', 'Enter'], ['keyboard', 'up', 'Enter']])
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'Return', modifiers: ['alt'] }, { type: 'char', keyCode: '\r', modifiers: ['alt'] }]),
    [['keyboard', 'down', 'Alt'], ['keyboard', 'down', 'Enter']])
})

test('Electron 的键名换成 Playwright 的，单个字符不变', () => {
  assert.deepEqual(['Return', 'Escape', 'Esc', 'Up', 'Left', 'Space', 'Plus', 'Backspace', 'a', 'F'].map(keyName),
    ['Enter', 'Escape', 'Escape', 'ArrowUp', 'ArrowLeft', ' ', '+', 'Backspace', 'a', 'F'])
  assert.throws(() => steps([{ type: 'keyDown' }]), /keyCode/)
  assert.throws(() => steps([{ type: 'contextMenu', x: 1, y: 1 }]), /不认识/)
})

test('滚轮：Electron 的方向和页面收到的相反，照页面的发', () => {
  assert.deepEqual(steps([{ type: 'mouseWheel', x: 600, y: 400, deltaX: 20, deltaY: -120, canScroll: true }]),
    [['mouse', 'move', 600, 400], ['mouse', 'wheel', -20, 120]])
  assert.deepEqual(steps([{ type: 'mouseWheel', x: 1, y: 1, deltaY: 3, modifiers: ['control'] }]),
    [['keyboard', 'down', 'Control'], ['mouse', 'move', 1, 1], ['mouse', 'wheel', 0, -3]])
})

// A Playwright page that writes down what is asked of it, each call taking a moment.
function fakePage({ failOn } = {}) {
  const calls = [], later = value => new Promise(resolve => setTimeout(() => resolve(value), 5))
  const device = name => new Proxy({}, { get: (target, method) => async (...args) => {
    calls.push([name, method, ...args])
    if (failOn === method) throw new Error(`${method} 坏了`)
    return later()
  } })
  const handlers = {}, mainFrame = {}, contextHandlers = {}
  // Its context: what it hears of every page's requests, the windows it opens included.
  const context = { on: (event, handler) => { contextHandlers[event] = handler }, fire: (event, value) => contextHandlers[event](value) }
  // What stands behind the page in Playwright (webkit-page.mjs pageInside): its inspector session
  // and its context's options.
  const session = { send: async (method, params) => { calls.push(['session', method, params]); return later({}) } }
  const inside = { delegate: { _session: session, _updateViewport() {} }, browserContext: { _options: { deviceScaleFactor: 1 } } }
  const page = {
    calls, inside, mouse: device('mouse'), keyboard: device('keyboard'), touchscreen: device('touchscreen'),
    evaluate: async script => { calls.push(['evaluate', script]); return later(`ran ${script}`) },
    screenshot: async options => { calls.push(['screenshot', options]); return later(picture) },
    goto: async url => { calls.push(['goto', url]); return later() },
    viewportSize: () => ({ width: 1280, height: 800 }),
    setViewportSize: async size => { calls.push(['viewport', size, inside.browserContext._options.deviceScaleFactor]); return later() },
    url: () => 'http://127.0.0.1:1/now', isClosed: () => false,
    on: (event, handler) => { handlers[event] = handler },
    off: (event, handler) => { if (handlers[event] === handler) delete handlers[event] },
    addInitScript: async source => { calls.push(['init', source]); return later() },
    route: async (matcher, handler) => { calls.push(['route']); handlers.route = handler },
    mainFrame: () => mainFrame, context: () => context,
    fire: (event, value) => handlers[event](value),
  }
  page._connection = { toImpl: target => target === page ? inside : null }
  return page
}
// A 2 by 1 PNG, red then half-clear blue, unfiltered.
const picture = (() => {
  const chunk = (kind, body) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(body.length)
    return Buffer.concat([length, Buffer.from(kind), body, Buffer.alloc(4)])
  }
  const header = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 6, 0, 0, 0])
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 128]))), chunk('IEND', Buffer.alloc(0))])
})()

test('网页替身：输入不等、按顺序排在后来的脚本前面；截图给 PNG，也给 Electron 排法的像素', async () => {
  const fake = fakePage(), page = electronPage(fake)
  await page.loadURL('http://127.0.0.1:1/')
  assert.equal(page.sendInputEvent({ type: 'mouseDown', x: 3, y: 4 }), undefined)
  page.sendInputEvent({ type: 'mouseUp', x: 3, y: 4 })
  await page.insertText('Hi')
  assert.equal(await page.executeJavaScript('1 + 1'), 'ran 1 + 1')
  const shot = await page.capturePage({ x: 1, y: 2, width: 3, height: 4 })
  assert.equal(shot.toPNG(), picture)
  assert.deepEqual(shot.getSize(), { width: 2, height: 1 })
  assert.deepEqual([...shot.toBitmap()], [0, 0, 255, 255, 255, 0, 0, 128])
  assert.equal((await page.capturePage()).toPNG(), picture)
  assert.deepEqual(fake.calls, [
    ['goto', 'http://127.0.0.1:1/'],
    ['mouse', 'move', 3, 4], ['mouse', 'down', { button: 'left', clickCount: 1 }], ['mouse', 'up', { button: 'left', clickCount: 1 }],
    ['keyboard', 'insertText', 'Hi'], ['evaluate', '1 + 1'],
    ['screenshot', { type: 'png', clip: { x: 1, y: 2, width: 3, height: 4 } }], ['screenshot', { type: 'png' }],
  ])
})

test('网页替身：改窗口大小也排队，后来要的都等它改完（#883）', async () => {
  const fake = fakePage(), page = electronPage(fake), done = [], change = fake.setViewportSize
  fake.setViewportSize = async size => { await change(size); done.push('改完') }
  page.resize(390, 800)
  await page.executeJavaScript('innerWidth').then(() => done.push('问到'))
  assert.deepEqual(done, ['改完', '问到'])
  assert.deepEqual(fake.calls, [['viewport', { width: 390, height: 800 }, 1], ['evaluate', 'innerWidth']])
})

test('网页替身：一个输入出错，之后要的每一样都报这个错，不悄悄跳过', async () => {
  const fake = fakePage({ failOn: 'down' }), page = electronPage(fake)
  page.sendInputEvent({ type: 'mouseDown', x: 1, y: 1 })
  page.sendInputEvent({ type: 'mouseUp', x: 1, y: 1 })
  await assert.rejects(page.executeJavaScript('0'), /down 坏了/)
  await assert.rejects(page.settled(), /down 坏了/)
  assert.ok(!fake.calls.some(([name]) => name === 'evaluate'), JSON.stringify(fake.calls))
  assert.throws(() => page.sendInputEvent({ type: 'mouseEnter', x: 1, y: 1 }), /不认识/)
})

test('网页替身：控制台照 Electron 的样子转出，WebKit 自己记的出错回应不算；页面崩溃也转出；回应交给 onCompleted', () => {
  const fake = fakePage(), page = electronPage(fake), heard = [], gone = [], answers = []
  const listener = detail => heard.push(detail)
  page.on('console-message', listener).on('render-process-gone', (_event, detail) => gone.push(detail.reason))
  page.session.webRequest.onCompleted(detail => answers.push(detail))
  const message = (type, text) => fake.fire('console', { type: () => type, text: () => text })
  message('error', 'boom'); message('log', 'hello'); message('warning', 'careful')
  message('error', 'Failed to load resource: the server responded with a status of 409 (Conflict)')
  fake.fire('pageerror', new TypeError('x is not a function'))
  fake.fire('crash'); fake.fire('response', { url: () => 'http://127.0.0.1:1/a', status: () => 404 })
  assert.deepEqual(heard, [
    { level: 'error', message: 'boom' }, { level: 'info', message: 'hello' }, { level: 'warning', message: 'careful' },
    { level: 'error', message: 'Uncaught TypeError: x is not a function' },
  ])
  assert.deepEqual(gone, ['crashed'])
  assert.deepEqual(answers, [{ url: 'http://127.0.0.1:1/a', statusCode: 404 }])
  page.off('console-message', listener); page.session.webRequest.onCompleted(null)
  message('error', 'later'); fake.fire('response', { url: () => 'http://127.0.0.1:1/b', status: () => 500 })
  assert.equal(heard.length, 4); assert.equal(answers.length, 1)
  assert.equal(page.getURL(), 'http://127.0.0.1:1/now'); assert.equal(page.isDestroyed(), false)
  assert.equal(page.invalidate(), undefined); assert.equal(page.focus(), undefined)
})

test('调试命令：按键照 Electron 换算，保持焦点不用做，没换算的命令明说', async () => {
  const fake = fakePage(), page = electronPage(fake)
  page.debugger.attach(); assert.equal(page.debugger.isAttached(), true)
  await page.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  await page.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', autoRepeat: false })
  await page.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight' })
  await page.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', modifiers: 4 | 8 })
  assert.deepEqual(fake.calls, [['keyboard', 'down', 'ArrowRight'], ['keyboard', 'up', 'ArrowRight'],
    ['keyboard', 'down', 'Meta'], ['keyboard', 'down', 'Shift'], ['keyboard', 'down', 'z']])
  await assert.rejects(page.debugger.sendCommand('Page.printToPDF', {}), /还没换算调试命令 Page\.printToPDF/)
  page.debugger.detach(); assert.equal(page.debugger.isAttached(), false)
  assert.deepEqual(debuggerKey({ type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 1 | 2 }), { type: 'keyUp', keyCode: 'a', modifiers: ['alt', 'control'] })
  assert.throws(() => debuggerKey({ type: 'keyDown', key: 'å', code: 'KeyA', modifiers: 1 }), /按不出打成「å」的 KeyA/)
})

test('调试命令的鼠标：按下、移动、松开、双击和滚轮照 Electron 换算，滚轮的方向和页面一样；笔的事件明说发不出', () => {
  const state = inputState(), mouse = params => inputSteps(debuggerMouse(params), state)
  assert.deepEqual([
    ...mouse({ type: 'mouseMoved', x: 1, y: 2, button: 'none' }),
    ...mouse({ type: 'mousePressed', x: 1, y: 2, button: 'left', buttons: 1, clickCount: 2, modifiers: 8 }),
    ...mouse({ type: 'mouseMoved', x: 3, y: 4, button: 'left', buttons: 1, modifiers: 8 }),
    ...mouse({ type: 'mouseReleased', x: 3, y: 4, button: 'left', clickCount: 2, modifiers: 8 }),
    ...mouse({ type: 'mouseWheel', x: 5, y: 6, deltaX: 0, deltaY: 120, button: 'none', clickCount: 0, modifiers: 2 }),
  ], [
    ['mouse', 'move', 1, 2],
    ['keyboard', 'down', 'Shift'], ['mouse', 'move', 1, 2], ['mouse', 'down', { button: 'left', clickCount: 2 }],
    ['mouse', 'move', 3, 4],
    ['mouse', 'up', { button: 'left', clickCount: 2 }], ['keyboard', 'up', 'Shift'],
    ['keyboard', 'down', 'Control'], ['mouse', 'move', 5, 6], ['mouse', 'wheel', 0, 120],
  ])
  assert.throws(() => debuggerMouse({ type: 'mousePressed', x: 1, y: 1, pointerType: 'pen', force: .5 }), /发不出 pen 的指针事件：在页面里合成/)
  assert.throws(() => debuggerMouse({ type: 'mouseDragged', x: 1, y: 1 }), /不认识这种鼠标事件：mouseDragged/)
})

test('调试命令：换倍数改的是这一页的，恢复回打开时的大小和 1 倍；手指开关跟着页面；截图给 base64', async () => {
  const fake = fakePage(), page = electronPage(fake)
  await page.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 4, mobile: false })
  await page.debugger.sendCommand('Emulation.clearDeviceMetricsOverride')
  await page.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true })
  assert.equal(fake.inside.browserContext._options.hasTouch, true)
  await page.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false })
  await page.debugger.sendCommand('Input.insertText', { text: '汉' })
  const { data } = await page.debugger.sendCommand('Page.captureScreenshot', { format: 'png' })
  assert.deepEqual(Buffer.from(data, 'base64'), picture)
  assert.deepEqual(fake.calls, [
    ['viewport', { width: 1280, height: 800 }, 4], ['viewport', { width: 1280, height: 800 }, 1],
    ['session', 'Page.setTouchEmulationEnabled', { enabled: true }], ['session', 'Page.setTouchEmulationEnabled', { enabled: false }],
    ['keyboard', 'insertText', '汉'], ['screenshot', { type: 'png' }],
  ])
})

test('调试命令的手指：一个手指按下又抬起是点一下；拖动、两个手指都明说做不到（#622 拿掉了）', async () => {
  const fake = fakePage(), page = electronPage(fake)
  await page.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 7, y: 8 }] })
  assert.deepEqual(fake.calls, [])
  await page.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  assert.deepEqual(fake.calls, [['touchscreen', 'tap', 7, 8]])
  const moved = electronPage(fakePage())
  await moved.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 1, y: 1 }] })
  await assert.rejects(moved.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 2, y: 2 }] }),
    /手指只会点一下（touchMove，1 个触点）/)
  const two = electronPage(fakePage())
  await assert.rejects(two.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 1, y: 1 }, { x: 9, y: 9 }] }),
    /手指只会点一下（touchStart，2 个触点）/)
})

test('Playwright 内部写法变了就明说，不悄悄少做', () => {
  assert.throws(() => pageInside({}), /playwright-core 的内部写法变了/)
  assert.throws(() => pageInside({ _connection: { toImpl: () => ({ delegate: {}, browserContext: { _options: {} } }) } }), /照新版改 tools\/webkit-page\.mjs/)
})

test('浏览器在 Playwright 的默认缓存里，按账户真正的主目录找，不随测试隔离挪走的 HOME', () => {
  assert.equal(browserCache({ platform: 'darwin', home: '/Users/someone' }), '/Users/someone/Library/Caches/ms-playwright')
  assert.equal(browserCache({ platform: 'linux', home: '/home/runner', env: {} }), '/home/runner/.cache/ms-playwright')
  assert.equal(browserCache({ platform: 'linux', home: '/home/runner', env: { XDG_CACHE_HOME: '/cache' } }), '/cache/ms-playwright')
  assert.notEqual(browserCache(), browserCache({ home: process.env.HOME }))
})

test('输入法组字：在页面里合成，组字时按的键交给页面当输入法的键，随后打的字把组字结束；换页就不再组字（#622）', async () => {
  const fake = fakePage(), page = electronPage(fake), send = (method, params) => page.debugger.sendCommand(method, params)
  await send('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 })
  for (const type of ['keyDown', 'char', 'keyUp']) page.sendInputEvent({ type, keyCode: 'h' })
  await send('Input.insertText', { text: 'N' })
  await send('Input.insertText', { text: 'x' })
  await send('Input.imeSetComposition', { text: 'a' }); await page.loadURL('http://127.0.0.1:1/')
  await send('Input.insertText', { text: 'y' })
  assert.deepEqual(fake.calls, [
    ['evaluate', composeScript('ni', false)],
    ['evaluate', keyComposed({ type: 'keyDown', keyCode: 'h' })], ['evaluate', keyComposed({ type: 'keyUp', keyCode: 'h' })],
    ['evaluate', composeScript('N', true)], ['keyboard', 'insertText', 'x'],
    ['evaluate', composeScript('a', false)], ['goto', 'http://127.0.0.1:1/'], ['keyboard', 'insertText', 'y'],
  ])
  assert.match(composeScript('ni', false), /compositionstart[\s\S]*compositionupdate[\s\S]*execCommand\('insertText'/)
  assert.match(keyComposed({ type: 'keyUp', keyCode: 'Return' }), /"keyup", key = "Enter"[\s\S]*isComposing: true[\s\S]*value: 229/)
})

test('页面自己换地址：先问 will-navigate，拦下的就不去；打开的地址、别的框架和换页不问；新窗口照处理的答复关掉（#622）', async () => {
  const fake = fakePage(), page = electronPage(fake), asked = [], opened = []
  const navigate = (event, url) => { asked.push(url); if (url.endsWith('stop')) event.preventDefault() }
  page.on('will-navigate', navigate); await page.settled()
  const route = (url, { navigation = true, frame = fake.mainFrame() } = {}) => ({
    request: () => ({ isNavigationRequest: () => navigation, frame: () => frame, url: () => url }),
    abort: async () => fake.calls.push(['abort', url]), fallback: async () => fake.calls.push(['fallback', url]),
  })
  const asks = [['http://a/stop'], ['http://a/go'], ['http://a/img', { navigation: false }], ['http://a/frame', { frame: {} }]]
  for (const [url, options] of asks) await fake.fire('route', route(url, options))
  page.removeListener('will-navigate', navigate); await fake.fire('route', route('http://a/stop'))
  assert.deepEqual(asked, ['http://a/stop', 'http://a/go'])
  assert.deepEqual(fake.calls, [['route'], ['abort', 'http://a/stop'], ['fallback', 'http://a/go'], ['fallback', 'http://a/img'],
    ['fallback', 'http://a/frame'], ['fallback', 'http://a/stop']])
  page.setWindowOpenHandler(({ url }) => { opened.push(url); return { action: 'deny' } })
  let closed = false
  await fake.fire('popup', { waitForEvent: async () => ({ url: () => 'https://b/' }), url: () => 'about:blank', close: async () => { closed = true } })
  assert.deepEqual([opened, closed], [['https://b/'], true])
  // One opened with noopener asks for its address before its window is made (a link with target _blank), so
  // Playwright has no frame for that ask: the address is that ask's, not waited for again. The page's own asks,
  // and asks for anything but a page, are not a window's.
  const popup = { waitForEvent: () => new Promise(() => {}), url: () => '', close: async () => { closed = 'again' } }
  const ask = (url, { navigation = true, framed = true } = {}) => ({
    isNavigationRequest: () => navigation,
    url: () => url,
    frame: () => {
      if (!framed) throw new Error('Frame for this navigation request is not available')
      return mainFrame
    },
  })
  const mainFrame = fake.mainFrame()
  fake.context().fire('request', ask('http://a/own'))
  fake.context().fire('request', ask('http://a/picture.png', { navigation: false, framed: false }))
  fake.context().fire('request', ask('https://c/linked', { framed: false }))
  await fake.fire('popup', popup)
  assert.deepEqual([opened, closed], [['https://b/', 'https://c/linked'], 'again'])
})

test('⌘C、⌘X、⌘V 不发：WebKit 会当系统剪贴板命令执行；带 Shift、Option、Control 的不是剪贴板命令，照发（#622）', () => {
  for (const key of ['C', 'c', 'X', 'v']) {
    assert.throws(() => steps([{ type: 'keyDown', keyCode: key, modifiers: ['meta'] }]), /当系统剪贴板命令执行/, key)
  }
  assert.throws(() => steps([{ type: 'keyDown', keyCode: 'Meta' }, { type: 'keyDown', keyCode: 'v' }]), /⌘V/)
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'C', modifiers: ['meta', 'shift'] }]),
    [['keyboard', 'down', 'Meta'], ['keyboard', 'down', 'Shift'], ['keyboard', 'down', 'C']])
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'c', modifiers: ['control'] }]), [['keyboard', 'down', 'Control'], ['keyboard', 'down', 'c']])
})

test('修饰键里的 isAutoRepeat 是按住重复：照 Playwright 的重复发，不先抬起', () => {
  assert.deepEqual(steps([
    { type: 'keyDown', keyCode: 'C', modifiers: ['meta', 'shift'] }, { type: 'keyDown', keyCode: 'C', modifiers: ['meta', 'shift', 'isAutoRepeat'] },
  ]), [['keyboard', 'down', 'Meta'], ['keyboard', 'down', 'Shift'], ['keyboard', 'down', 'C'], ['keyboard', 'down', 'C']])
})

test('before-input-event：按键先问听的人，拦下的不进页面；听的人看到 Electron 的写法', async () => {
  const fake = fakePage(), page = electronPage(fake), seen = []
  page.on('before-input-event', (event, input) => { seen.push(input); if (input.meta && input.key.toLowerCase() === 'v') event.preventDefault() })
  page.sendInputEvent({ type: 'keyDown', keyCode: 'V', modifiers: ['meta'] })
  page.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control', 'isAutoRepeat'] })
  page.sendInputEvent({ type: 'mouseMove', x: 1, y: 2 })
  await page.settled()
  assert.deepEqual(seen, [
    { type: 'keyDown', key: 'V', isAutoRepeat: false, shift: false, control: false, alt: false, meta: true },
    { type: 'keyDown', key: 'P', isAutoRepeat: true, shift: false, control: true, alt: false, meta: false },
  ])
  assert.deepEqual(fake.calls, [['keyboard', 'down', 'Control'], ['keyboard', 'down', 'P'], ['keyboard', 'up', 'Control'], ['mouse', 'move', 1, 2]])
})

test('调试命令：页面初始脚本交给 addInitScript，要马上跑的这一页也跑；Page.enable 不用做', async () => {
  const fake = fakePage(), page = electronPage(fake)
  await page.debugger.sendCommand('Page.enable')
  assert.deepEqual(await page.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: 'a()' }), { identifier: '1' })
  assert.deepEqual(await page.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: 'b()', runImmediately: true }), { identifier: '2' })
  assert.deepEqual(fake.calls, [['init', 'a()'], ['init', 'b()'], ['evaluate', 'b()']])
})

test('调试命令：文件选择框拦下来、编上号告诉听 message 的人，按号填文件；号不对明说；别的调试事件不认', async () => {
  const fake = fakePage(), page = electronPage(fake), heard = [], filled = []
  const listener = (_event, method, params) => heard.push([method, params])
  page.debugger.on('message', listener)
  assert.throws(() => page.debugger.on('detach', () => {}), /没有 detach 事件/)
  await page.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true })
  fake.fire('filechooser', { isMultiple: () => true, setFiles: async files => { filled.push(files) } })
  assert.deepEqual(heard, [['Page.fileChooserOpened', { mode: 'selectMultiple', backendNodeId: 1 }]])
  await page.debugger.sendCommand('DOM.setFileInputFiles', { files: ['/x/a.png'], backendNodeId: 1 })
  assert.deepEqual(filled, [['/x/a.png']])
  page.debugger.removeListener('message', listener)
  await page.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: false })
  assert.throws(() => fake.fire('filechooser', {}), TypeError)
  await assert.rejects(page.debugger.sendCommand('DOM.setFileInputFiles', { files: [], backendNodeId: 1 }), /没有这个文件选择框：1/)
  assert.equal(heard.length, 1)
})

test('调试命令：拖文件进来，在页面里放进 DataTransfer、发到那一点下面的东西；类型照 Chromium 按文件名给', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'webkit-drag-'))
  try {
    const file = join(folder, 'a.PNG'); await writeFile(file, 'png bytes')
    const fake = fakePage(), page = electronPage(fake)
    await page.debugger.sendCommand('Input.dispatchDragEvent', { type: 'drop', x: 5, y: 6, data: { items: [], files: [file], dragOperationsMask: 1 } })
    const files = [{ name: 'a.PNG', type: 'image/png', base64: Buffer.from('png bytes').toString('base64') }]
    assert.deepEqual(fake.calls, [['evaluate', dragScript({ type: 'drop', x: 5, y: 6, files, items: [] })]])
  } finally { await rm(folder, { recursive: true, force: true }) }
  assert.match(dragScript({ type: 'dragEnter', x: 1, y: 2 }), /new DragEvent\("dragenter"/)
  assert.match(dragScript({ type: 'dragCancel', x: 1, y: 2 }), /new DragEvent\("dragleave"[\s\S]*delete window\.__webkitDrag/)
  assert.throws(() => dragScript({ type: 'dragEnd', x: 1, y: 2 }), /不认识这种拖放事件：dragEnd/)
  assert.deepEqual(['x.apng', 'x.jpg', 'x.svg', 'x.mov', 'x.txt', 'x.unknown'].map(fileType),
    ['image/apng', 'image/jpeg', 'image/svg+xml', 'video/quicktime', 'text/plain', ''])
})

test('框的权限里写了浏览器不认识的词，记成的出错照算：嵌入框现在不写它了（#693）', () => {
  const fake = fakePage(), page = electronPage(fake), heard = []
  page.on('console-message', detail => heard.push(detail.message))
  const flag = name => `Error while parsing the 'sandbox' attribute: '${name}' is an invalid sandbox flag.`
  for (const name of ['allow-presentation', 'allow-everything']) fake.fire('console', { type: () => 'error', text: () => flag(name) })
  assert.deepEqual(heard, [flag('allow-presentation'), flag('allow-everything')])
})

test('页面换页时被取消的本应用 /api/ 读取，WebKit 记成的出错不算；没在换页、别的来源、别的路径、别的话照算（#622）', () => {
  const fake = fakePage(), page = electronPage(fake), heard = []
  page.on('console-message', detail => heard.push(detail.message))
  const cut = url => `Fetch API cannot load ${url} due to access control checks.`
  const say = text => fake.fire('console', { type: () => 'error', text: () => text })
  const leave = frame => fake.fire('request', { isNavigationRequest: () => true, frame: () => frame })
  say(cut('http://127.0.0.1:1/api/view-state?board=a'))
  leave({}); say(cut('http://127.0.0.1:1/api/view-state?board=a'))
  leave(fake.mainFrame()); fake.fire('requestfailed', { isNavigationRequest: () => true, frame: () => fake.mainFrame() })
  say(cut('http://127.0.0.1:1/api/selection'))
  leave(fake.mainFrame())
  say(cut('http://127.0.0.1:1/api/view-state?board=a')); say(cut('http://127.0.0.1:1/api/selection'))
  say(cut('http://localhost:1/api/view-state')); say(cut('http://127.0.0.1:1/c/board/a.png')); say('TypeError: Load failed')
  fake.fire('request', { isNavigationRequest: () => false, frame: () => fake.mainFrame() })
  fake.fire('load'); say(cut('http://127.0.0.1:1/api/view-state?board=b'))
  assert.deepEqual(heard, [cut('http://127.0.0.1:1/api/view-state?board=a'), cut('http://127.0.0.1:1/api/view-state?board=a'),
    cut('http://127.0.0.1:1/api/selection'), cut('http://localhost:1/api/view-state'), cut('http://127.0.0.1:1/c/board/a.png'),
    'TypeError: Load failed', cut('http://127.0.0.1:1/api/view-state?board=b')])
  // WebKit may also say it as an uncaught error, which Playwright splits at its first colon (record-conflicts).
  const thrown = url => {
    const text = cut(url), colon = text.indexOf(':')
    fake.fire('pageerror', { name: text.slice(0, colon), message: text.slice(colon + 1) })
  }
  heard.length = 0
  leave(fake.mainFrame())
  thrown('http://127.0.0.1:1/api/canvas?conversation=a')
  fake.fire('load')
  thrown('http://127.0.0.1:1/api/canvas?conversation=a')
  assert.deepEqual(heard, ['Uncaught Fetch API cannot load http: //127.0.0.1:1/api/canvas?conversation=a due to access control checks.'])
  assert.equal(cutShort(cut('http://127.0.0.1:1/api/x'), null), false)
  assert.equal(cutShort('Fetch API cannot load not-a-url due to access control checks.', 'http://127.0.0.1:1'), false)
  assert.equal(cutShort(`${cut('http://127.0.0.1:1/api/x')} Extra`, 'http://127.0.0.1:1'), false)
})

// A check that closes only the browser closes each page's context with it (#622): the record
// is written then, once, as when the page itself is closed.
test('页面的执行记录在它关掉时写下，只写一次', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'webkit-record-'))
  try {
    const handlers = {}
    const context = {
      on: (event, handler) => { handlers[event] = handler },
      once: (event, handler) => { handlers[event] = (...values) => { delete handlers[event]; handler(...values) } },
    }
    const response = (url, type = 'script', status = 200) => ({ url: () => url, status: () => status, request: () => ({ resourceType: () => type }) })
    pageRecord(folder, context)
    handlers.response(response('http://127.0.0.1:1/engine/index.js'))
    handlers.response(response('http://127.0.0.1:1/engine/missing.js', 'script', 404))
    handlers.response(response('http://127.0.0.1:1/ui/ui.css', 'stylesheet'))
    assert.deepEqual((await readdir(folder)).map(name => name.split('-')[0]), ['started'], '关掉之前只记着开始')
    handlers.close()
    assert.equal(handlers.close, undefined, '只在第一次关掉时写')
    const names = await readdir(folder), page = names.find(name => name.startsWith('page-'))
    assert.equal(names.length, 2)
    const record = JSON.parse(await readFile(join(folder, page), 'utf8'))
    assert.deepEqual(record, { scripts: [], lost: ['http://127.0.0.1:1/engine/index.js'], failures: [], content: 0 })
    assert.equal(page.split('-')[1], names.find(name => name.startsWith('started-')).slice(8), '记录和开始对得上')
  } finally { await rm(folder, { recursive: true, force: true }) }
})
