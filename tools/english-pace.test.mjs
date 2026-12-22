import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { paced, pendingScript } from './ui-preview/english-pace.mjs'
import { webKitDriver } from './ui-preview/webkit-driver.mjs'

// A driver on a clock of its own: a fixed wait takes what it asks, the page is done with a wait after 20 ms.
function fakeDriver() {
  let clock = 0
  const done = [], sent = []
  const driver = {
    wait: async ms => { clock += ms; done.push(['等满', ms]) },
    run: async script => { clock += 20; done.push(['等页面忙完', Number(/__settle\((\d+)/.exec(script)[1])]) },
    mouse: async type => { sent.push(type) },
  }
  return { driver, done, sent, now: () => clock, pass: ms => { clock += ms } }
}

test('英文排版检查的等待：页面忙完就走，按住鼠标时和很短的等待照原样（#733）', async () => {
  const { driver, done, sent, now } = fakeDriver()
  paced(driver, { now })
  await driver.wait(300)
  await driver.wait(50)
  await driver.mouse('mousePressed', 10, 10)
  await driver.rest(600)
  await driver.mouse('mouseReleased', 10, 10)
  await driver.wait(600)
  assert.deepEqual(done, [['等页面忙完', 300], ['等满', 50], ['等满', 600], ['等页面忙完', 600]])
  assert.deepEqual(sent, ['mousePressed', 'mouseReleased'])
})

test('英文排版检查的等待：原来隔得够开的两次点同一处，仍旧不算连点；原来就算连点的不动（#733）', async () => {
  const { driver, done, now, pass } = fakeDriver()
  paced(driver, { now })
  const press = async (x = 10) => { await driver.mouse('mousePressed', x, 10); await driver.mouse('mouseReleased', x, 10) }
  // Two clicks' waits and a slow look between them: more than 400 ms with the whole waits, so held apart.
  await press(); await driver.rest(250); await driver.wait(300); pass(30); await press()
  assert.deepEqual(done.at(-1), ['等满', 420 - 70], '两次按下实际只隔 70 毫秒，补到 420')
  // One click's wait only: a double click before, and left as one.
  await driver.rest(250); const before = done.length
  await press()
  assert.equal(done.length, before)
  // Elsewhere on the page it never matters.
  await driver.wait(600); const after = done.length
  await press(200)
  assert.equal(done.length, after)
})

test('WebKit 驱动：点和按键之后的停顿走 rest，默认就是固定等待（#733）', async () => {
  const rested = [], page = { debugger: { sendCommand: async () => {} } }
  const driver = webKitDriver({ page, playwright: {} }, { close: () => {} })
  assert.equal(driver.rest, driver.wait)
  driver.rest = async ms => rested.push(ms)
  await driver.click(1, 2)
  await driver.key('a', 'KeyA')
  assert.deepEqual(rested, [250, 250])
})

// The page's side on a clock of its own: each frame is 16 ms, timers fire as they come due.
function fakePage() {
  let clock = 0, next = 1
  const timers = new Map(), frames = [], answers = []
  const window = {
    setTimeout: (run, ms) => { timers.set(next, { at: clock + ms, run }); return next++ },
    clearTimeout: id => timers.delete(id),
    fetch: () => new Promise(done => answers.push(done)),
  }
  window.top = window
  vm.runInNewContext(pendingScript, {
    window, performance: { now: () => clock }, requestAnimationFrame: run => frames.push(run),
    MutationObserver: class { observe() {} disconnect() {} }, document: { getAnimations: () => [] },
  })
  const settle = async (most, at = {}) => {
    const start = clock
    let over = false
    window.__settle(most, 80).then(() => { over = true })
    while (!over && clock - start < 5000) {
      clock += 16
      at[clock - start]?.()
      for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.run() }
      frames.splice(0).forEach(run => run())
      await new Promise(setImmediate)
    }
    return clock - start
  }
  return { window, settle, answer: () => answers.shift()(), pass: ms => { clock += ms } }
}

test('页面里的忙完判断：没事就很快放行；等得到的定时器和请求要等；最多等原来那么久（#733）', async () => {
  const { window, settle, answer, pass } = fakePage()
  assert.equal(await settle(600), 80, '没事可做：静 80 毫秒就走')
  let shown = false
  window.setTimeout(() => { shown = true }, 500)
  const took = await settle(900)
  assert.ok(shown && took > 500 && took < 700, `提示的定时器要等到：${took}`)
  window.setTimeout(() => {}, 4000)
  assert.equal(await settle(300), 80, '这次等待里轮不到的定时器不管')
  window.fetch('/api')
  const asked = await settle(900, { 320: answer })
  assert.ok(asked >= 400 && asked < 600, `请求答复后再静一会：${asked}`)
  window.fetch('/held')
  assert.ok(await settle(300) <= 320, '一直不答复的请求，最多等原来那么久')
  pass(2000)
  assert.equal(await settle(600), 80, '挂了 2 秒以上的请求不再等')
  const cancelled = window.setTimeout(() => {}, 100)
  window.clearTimeout(cancelled)
  assert.equal(await settle(600), 80, '取消掉的定时器不等')
})
