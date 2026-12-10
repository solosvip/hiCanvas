import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { browserCache, electronPage, inputState, inputSteps, keyName } from './webkit-page.mjs'

const steps = events => { const state = inputState(); return events.flatMap(event => inputSteps(event, state)) }

test('鼠标：按下、拖动、松开照原样走，移到按下的地方再按', () => {
  assert.deepEqual(steps([
    { type: 'mouseMove', x: 10, y: 20 },
    { type: 'mouseDown', x: 10, y: 20, button: 'left', clickCount: 1 },
    { type: 'mouseMove', x: 30, y: 40, button: 'left', modifiers: ['leftButtonDown'] },
    { type: 'mouseUp', x: 30, y: 40, button: 'left', clickCount: 1 },
  ]), [
    ['mouse', 'move', 10, 20], ['mouse', 'move', 10, 20], ['mouse', 'down', { button: 'left', clickCount: 1 }],
    ['mouse', 'move', 30, 40], ['mouse', 'move', 30, 40], ['mouse', 'up', { button: 'left', clickCount: 1 }],
  ])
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
    ['mouse', 'move', 9, 5], ['mouse', 'up', { button: 'left', clickCount: 1 }], ['keyboard', 'up', 'Control'],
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
    ['keyboard', 'up', 'Shift'], ['mouse', 'move', 1, 1], ['mouse', 'up', { button: 'left', clickCount: 1 }],
  ])
})

test('修饰键单独按下就一直按着，直到它自己抬起', () => {
  assert.deepEqual(steps([
    { type: 'keyDown', keyCode: 'Shift' }, { type: 'mouseDown', x: 1, y: 1 }, { type: 'mouseUp', x: 1, y: 1 }, { type: 'keyUp', keyCode: 'Shift' },
  ]), [
    ['keyboard', 'down', 'Shift'], ['mouse', 'move', 1, 1], ['mouse', 'down', { button: 'left', clickCount: 1 }],
    ['mouse', 'move', 1, 1], ['mouse', 'up', { button: 'left', clickCount: 1 }], ['keyboard', 'up', 'Shift'],
  ])
})

test('字符：按下已经打出字，随后的 char 不再打；单独的 char 当文字输入；带 ⌘ 的按键不打字', () => {
  assert.deepEqual(steps(['keyDown', 'char', 'keyUp'].map(type => ({ type, keyCode: 'x' }))), [['keyboard', 'down', 'x'], ['keyboard', 'up', 'x']])
  assert.deepEqual(steps([{ type: 'char', keyCode: 'y' }]), [['keyboard', 'insertText', 'y']])
  assert.deepEqual(steps([{ type: 'keyDown', keyCode: 'v', modifiers: ['meta'] }, { type: 'char', keyCode: 'v', modifiers: ['meta'] }]),
    [['keyboard', 'down', 'Meta'], ['keyboard', 'down', 'v'], ['keyboard', 'insertText', 'v']])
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
  return {
    calls, mouse: device('mouse'), keyboard: device('keyboard'),
    evaluate: async script => { calls.push(['evaluate', script]); return later(`ran ${script}`) },
    screenshot: async options => { calls.push(['screenshot', options]); return later(Buffer.from('png')) },
    goto: async url => { calls.push(['goto', url]); return later() },
  }
}

test('网页替身：输入不等、按顺序排在后来的脚本前面；截图只给 PNG', async () => {
  const fake = fakePage(), page = electronPage(fake)
  await page.loadURL('http://127.0.0.1:1/')
  assert.equal(page.sendInputEvent({ type: 'mouseDown', x: 3, y: 4 }), undefined)
  page.sendInputEvent({ type: 'mouseUp', x: 3, y: 4 })
  await page.insertText('Hi')
  assert.equal(await page.executeJavaScript('1 + 1'), 'ran 1 + 1')
  const picture = await page.capturePage({ x: 1, y: 2, width: 3, height: 4 })
  assert.equal(picture.toPNG().toString(), 'png')
  assert.equal((await page.capturePage()).toPNG().toString(), 'png')
  assert.deepEqual(fake.calls, [
    ['goto', 'http://127.0.0.1:1/'],
    ['mouse', 'move', 3, 4], ['mouse', 'down', { button: 'left', clickCount: 1 }], ['mouse', 'move', 3, 4], ['mouse', 'up', { button: 'left', clickCount: 1 }],
    ['keyboard', 'insertText', 'Hi'], ['evaluate', '1 + 1'],
    ['screenshot', { type: 'png', clip: { x: 1, y: 2, width: 3, height: 4 } }], ['screenshot', { type: 'png' }],
  ])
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

test('浏览器在 Playwright 的默认缓存里，按账户真正的主目录找，不随测试隔离挪走的 HOME', () => {
  assert.equal(browserCache({ platform: 'darwin', home: '/Users/someone' }), '/Users/someone/Library/Caches/ms-playwright')
  assert.equal(browserCache({ platform: 'linux', home: '/home/runner', env: {} }), '/home/runner/.cache/ms-playwright')
  assert.equal(browserCache({ platform: 'linux', home: '/home/runner', env: { XDG_CACHE_HOME: '/cache' } }), '/cache/ms-playwright')
  assert.notEqual(browserCache(), browserCache({ home: process.env.HOME }))
})
