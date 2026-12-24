import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { allowed, framePoint, frameTargets, hideOption, webKitDriver } from './ui-preview/webkit-driver.mjs'

// Frames of a Playwright page: the main one and two of other origins, one placed on the page at
// 100,50 with a border of 2 and drawn at half its size.
function fakeFrames() {
  const box = { left: 100, top: 50, inset: [2, 2], scale: [0.5, 0.5] }
  const element = { evaluate: async () => box }
  const main = { url: () => 'http://127.0.0.1:1/' }
  const page = { a: { url: () => 'http://aa.localhost:2/', isDetached: () => false, frameElement: async () => element },
    b: { url: () => 'http://bb.localhost:2/', isDetached: () => true, frameElement: async () => element } }
  return { frames: () => [main, page.a, page.b], mainFrame: () => main, ...page }
}

test('界面对照的 WebKit 驱动：只放行本机服务、data:、blob:，要 pages 时再放行内容宿主（#622）', () => {
  const base = 'http://127.0.0.1:43405'
  assert.equal(allowed(`${base}/api/canvas`, base, false), true)
  assert.equal(allowed('ws://127.0.0.1:43405/', base, false), true)
  assert.equal(allowed('data:image/png;base64,AA', base, false), true)
  assert.equal(allowed('blob:http://127.0.0.1:43405/x', base, false), true)
  assert.equal(allowed('http://127.0.0.1:43406/', base, false), false)
  assert.equal(allowed('https://www.youtube.com/embed/x', base, true), false)
  assert.equal(allowed('http://abc123.localhost:5000/index.html', base, false), false)
  assert.equal(allowed('http://abc123.localhost:5000/index.html', base, true), true)
})

test('框当成 Chromium 的目标：列出主框以外的框，编号不变；没了的框明说', () => {
  const page = fakeFrames(), targets = frameTargets(page)
  assert.deepEqual(targets.list(), [
    { targetId: 'frame-1', type: 'iframe', url: 'http://aa.localhost:2/' }, { targetId: 'frame-2', type: 'iframe', url: 'http://bb.localhost:2/' }])
  assert.deepEqual(targets.list().map(target => target.targetId), ['frame-1', 'frame-2'])
  assert.equal(targets.find('frame-1'), page.a)
  assert.throws(() => targets.find('frame-2'), /没有这个框（或已经没了）：frame-2/)
  assert.throws(() => targets.find('frame-9'), /frame-9/)
})

test('框里的一点换成页面上的一点：从框的内容区起算，按框画出的大小缩放', () => {
  assert.deepEqual(framePoint({ left: 100, top: 50, inset: [2, 2], scale: [0.5, 0.5] }, [80, 60]), [141, 81])
  assert.deepEqual(framePoint({ left: 10, top: 20, inset: [0, 0], scale: [1, 1] }, [5, 6]), [15, 26])
})

test('驱动：鼠标、点、键照 Electron 版的调试命令发；框的会话里鼠标换到页面上，键和字照发，别的命令明说', async () => {
  const sent = [], page = { debugger: { sendCommand: async (method, params) => { sent.push([method, params]); return { ok: method } } } }
  let closed = false
  const driver = webKitDriver({ page, playwright: fakeFrames() }, { close: () => { closed = true } })
  driver.rest = async () => {}
  await driver.mouse('mouseMoved', 1, 2)
  await driver.key('Escape', 'Escape', 8, { vk: 27 })
  assert.deepEqual(sent.splice(0), [
    ['Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 2, button: 'left', clickCount: 1 }],
    ['Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', modifiers: 8, windowsVirtualKeyCode: 27 }],
    ['Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', modifiers: 8, windowsVirtualKeyCode: 27 }],
  ])
  const { targetInfos } = await driver.cdp('Target.getTargets')
  const { sessionId } = await driver.cdp('Target.attachToTarget', { targetId: targetInfos[0].targetId, flatten: true })
  assert.equal(sessionId, 'frame-1')
  await driver.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: 80, y: 60, button: 'left', clickCount: 1 }, sessionId)
  await driver.cdp('Input.insertText', { text: 'X' }, sessionId)
  assert.deepEqual(sent.splice(0), [
    ['Input.dispatchMouseEvent', { type: 'mousePressed', x: 141, y: 81, button: 'left', clickCount: 1 }], ['Input.insertText', { text: 'X' }]])
  await assert.rejects(driver.cdp('Page.captureScreenshot', {}, sessionId), /框里还没换算调试命令 Page\.captureScreenshot/)
  await assert.rejects(driver.cdp('Input.insertText', { text: 'Y' }, 'frame-2'), /没有这个框/)
  assert.deepEqual(await driver.cdp('Page.captureScreenshot', { format: 'png' }), { ok: 'Page.captureScreenshot' })
  assert.deepEqual(driver.refused, []); assert.equal(driver.engine, 'webkit')
  driver.close(); assert.equal(closed, true)
})

test('驱动：双击交给网页替身一起发，第二下说是第二下（#852）', async () => {
  const asked = [], page = { doubleClick: async (...args) => { asked.push(args) } }
  await webKitDriver({ page, playwright: {} }, { close: () => {} }).doubleClick(5, 6)
  assert.deepEqual(asked, [[5, 6, { clickCount: 2 }]])
})

test('照录旧版读数时的按法（#716）：会打字的键只按不打字，带 ⌘、⌃、⌥ 的和别的键照发；Mac 上 Tab 带 ⌥ 发，好走到按钮和链接', async () => {
  const sent = [], quieted = [], settled = []
  const sendCommand = async (method, params) => { sent.push([params.type, params.key, params.modifiers]) }
  const page = { debugger: { sendCommand }, settled: async () => { settled.push(1) } }
  const open = platform => {
    const driver = webKitDriver({ page, playwright: fakeFrames() }, { close: () => {}, asRecorded: true, platform,
      quiet: async (_playwright, key) => { quieted.push(key) } })
    driver.rest = async () => {}
    return driver
  }
  const driver = open('darwin')
  await driver.key('r', 'KeyR', 0, { vk: 82 })
  await driver.key('Enter', 'Enter', 8, { vk: 13 })
  await driver.key(' ', 'Space', 0, { vk: 32 })
  assert.deepEqual(quieted, [{ key: 'r', code: 'KeyR', modifiers: 0, vk: 82 }, { key: 'Enter', code: 'Enter', modifiers: 8, vk: 13 },
    { key: ' ', code: 'Space', modifiers: 0, vk: 32 }])
  assert.equal(settled.length, 3, '排在之前要的事后面')
  assert.deepEqual(sent.splice(0), [])
  await driver.key('a', 'KeyA', 4, { vk: 65 })
  await driver.key('Escape', 'Escape', 0, { vk: 27 })
  await driver.key('Tab', 'Tab', 8, { vk: 9 })
  assert.deepEqual(sent.splice(0), [['rawKeyDown', 'a', 4], ['keyUp', 'a', 4], ['rawKeyDown', 'Escape', 0], ['keyUp', 'Escape', 0],
    ['rawKeyDown', 'Tab', 9], ['keyUp', 'Tab', 9]])
  await open('linux').key('Tab', 'Tab', 0, { vk: 9 })
  assert.deepEqual(sent.splice(0), [['rawKeyDown', 'Tab', 0], ['keyUp', 'Tab', 0]])
  assert.equal(quieted.length, 3)
})

test('页面看到的 ⌥Tab 是不带 ⌥ 的 Tab，和应用里自己按 Tab 一样；别的键带的 ⌥ 不动', () => {
  const listeners = new Map(), window = { addEventListener: (type, listener) => listeners.set(type, listener) }
  new Function('window', hideOption)(window)
  assert.deepEqual([...listeners.keys()], ['keydown', 'keyup'])
  for (const [key, expected] of [['Tab', false], ['a', true]]) {
    const event = Object.create({ get altKey() { return true } }, { key: { value: key } })
    listeners.get('keydown')(event)
    assert.equal(event.altKey, expected, key)
  }
})

test('按键一起发：按下还没回话，松开已经发出；平时等回话再松（#840）', async () => {
  const sent = [], answers = []
  const page = { debugger: { sendCommand: (_method, params) => new Promise(done => { sent.push(params.type); answers.push(done) }) } }
  const driver = webKitDriver({ page, playwright: {} }, { close: () => {} })
  driver.rest = async () => {}
  const turn = () => new Promise(setImmediate)
  const together = driver.key('ArrowDown', 'ArrowDown', 0, { vk: 40, together: true })
  await turn()
  assert.deepEqual(sent.splice(0), ['rawKeyDown', 'keyUp'])
  answers.splice(0).forEach(done => done())
  await together
  const apart = driver.key('ArrowDown', 'ArrowDown', 0, { vk: 40 })
  await turn()
  assert.deepEqual(sent, ['rawKeyDown'])
  answers.shift()()
  await turn()
  answers.shift()()
  await apart
  assert.deepEqual(sent, ['rawKeyDown', 'keyUp'])
})

test('点和按键之后的停顿走 rest，默认就是固定等待；aside 失败不拖累后面的（#733）', async () => {
  const rested = [], page = { debugger: { sendCommand: async () => {} }, settled: async () => {} }
  const playwright = { evaluate: async script => { if (script === 'gone') throw new Error('页面换了'); return script } }
  const driver = webKitDriver({ page, playwright }, { close: () => {} })
  assert.equal(driver.rest, driver.wait)
  driver.rest = async ms => rested.push(ms)
  await driver.click(1, 2)
  await driver.key('a', 'KeyA')
  assert.deepEqual(rested, [250, 250])
  await assert.rejects(driver.aside('gone'))
  assert.equal(await driver.aside('next'), 'next')
})
