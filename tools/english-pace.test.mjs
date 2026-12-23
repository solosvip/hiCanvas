import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { paced, pendingScript } from './ui-preview/english-pace.mjs'
import { englishWalk } from './ui-preview/english-walk.mjs'
import { webKitDriver } from './ui-preview/webkit-driver.mjs'

// A driver on a clock of its own: a fixed wait takes what it asks, the page is done with a wait after 20 ms and
// with what is owed after 5.
function fakeDriver() {
  let clock = 0
  const done = [], sent = []
  const driver = {
    wait: async ms => { clock += ms; done.push(['等满', ms]) },
    aside: async script => {
      const [, kind, first] = /__(settle|pay)\((\d+)/.exec(script)
      clock += kind === 'settle' ? 20 : 5
      if (kind === 'settle') done.push(['等页面忙完', Number(first)])
      else done.push(['先结账'])
    },
    mouse: async type => { sent.push(type) },
    doubleClick: async () => { sent.push('doubleClick') },
    key: async name => { sent.push(name) },
    cdp: async method => { sent.push(method) },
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
  assert.deepEqual(done, [['等页面忙完', 300], ['等满', 50], ['先结账'], ['等满', 600], ['等页面忙完', 600]])
  assert.deepEqual(sent, ['mousePressed', 'mouseReleased'])
})

test('英文排版检查的等待：两秒以上的等待照原样等满，页面看不出它在忙什么（#733）', async () => {
  const { driver, done, now } = fakeDriver()
  paced(driver, { now })
  await driver.wait(2400)
  await driver.wait(2000)
  await driver.wait(1999)
  assert.deepEqual(done, [['等满', 2400], ['等满', 2000], ['等页面忙完', 1999]])
})

test('英文排版检查的等待：省过时间以后，给页面按键、插字、动鼠标之前先结账（#733）', async () => {
  const { driver, done, sent, now } = fakeDriver()
  paced(driver, { now })
  await driver.key('a')
  assert.deepEqual(done, [], '还没省过时间')
  await driver.wait(400)
  await driver.key('Tab')
  await driver.cdp('Input.insertText', { text: 'x' })
  await driver.cdp('Target.getTargets')
  await driver.mouse('mouseMoved', 1, 1)
  assert.equal(done.filter(([what]) => what === '先结账').length, 3)
  assert.deepEqual(sent, ['a', 'Tab', 'Input.insertText', 'Target.getTargets', 'mouseMoved'])
})

test('英文排版检查的等待：原来隔得够开的两次点同一处，仍旧不算连点；原来就算连点的不动（#733）', async () => {
  const { driver, done, now, pass } = fakeDriver()
  paced(driver, { now })
  const press = async (x = 10) => { await driver.mouse('mousePressed', x, 10); await driver.mouse('mouseReleased', x, 10) }
  const whole = () => done.filter(([what]) => what === '等满')
  // Two clicks' waits and a slow look between them: more than 400 ms with the whole waits, so held apart.
  await press(); await driver.rest(250); await driver.wait(300); pass(30); await press()
  assert.deepEqual(whole(), [['等满', 420 - 75]], '两次按下实际只隔 75 毫秒，补到 420')
  // One click's wait only: a double click before, and left as one.
  await driver.rest(250)
  await press()
  assert.equal(whole().length, 1)
  // Elsewhere on the page it never matters.
  await driver.wait(600)
  await press(200)
  assert.equal(whole().length, 1)
})

test('英文排版检查的等待：第一下发得晚（机器忙），两次单击到了页面仍隔开 400 毫秒以上，不算连点（#812）', async () => {
  const { driver, now, pass } = fakeDriver(), happened = []
  // The first press is 40 ms in the sending and reaches the page at its end; the second reaches it at once.
  driver.mouse = async type => {
    if (type !== 'mousePressed') return
    if (!happened.length) pass(40)
    happened.push(now())
  }
  paced(driver, { now })
  const press = async () => { await driver.mouse('mousePressed', 10, 10); await driver.mouse('mouseReleased', 10, 10) }
  await press(); await driver.rest(250); await driver.wait(250); await press()
  assert.ok(happened[1] - happened[0] > 400, `两下到页面只隔 ${happened[1] - happened[0]} 毫秒`)
})

test('英文排版检查的等待：双击之前也先结账，和前后点在同一处的单击照样隔开（#852）', async () => {
  const { driver, done, sent, now } = fakeDriver()
  paced(driver, { now })
  const press = async () => { await driver.mouse('mousePressed', 10, 10); await driver.mouse('mouseReleased', 10, 10) }
  const whole = () => done.filter(([what]) => what === '等满')
  await press(); await driver.rest(250); await driver.wait(300)
  await driver.doubleClick(10, 10)
  assert.deepEqual([sent.at(-1), done.filter(([what]) => what === '先结账').length], ['doubleClick', 1])
  assert.deepEqual(whole(), [['等满', 420 - 45]], '和前面那次单击补到隔 420 毫秒')
  await driver.rest(250); await driver.wait(300); await press()
  assert.equal(whole().length, 2, '后面那次单击也和双击隔开')
})

test('英文排版走查：松开鼠标后照那一刻的样子扫字，别的步骤扫之前先结账（#733）', async () => {
  const done = []
  const driver = { run: async () => ({ findings: [], shown: [] }), pay: async () => done.push('结账'),
    click: async () => done.push('点'), doubleClick: async () => done.push('双击'), mouse: async type => done.push(type),
    key: async () => done.push('键'), wait: async () => done.push('等') }
  const { driver: walked, look } = englishWalk(driver, { name: 'probe', shots: '' })
  await walked.click(1, 2)
  await walked.mouse('mouseReleased', 1, 2)
  await walked.doubleClick(1, 2)
  await walked.key('a')
  await walked.wait(300)
  await look('名字')
  assert.deepEqual(done, ['点', '结账', 'mouseReleased', '双击', '键', '结账', '等', '结账', '结账'])
})

test('WebKit 驱动：点和按键之后的停顿走 rest，默认就是固定等待；aside 失败不拖累后面的（#733）', async () => {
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

test('英文排版检查的等待：等到一半页面被刷新掉，剩下的时间照原样等完（#733）', async () => {
  const { driver, done, now, pass } = fakeDriver()
  driver.aside = async () => { pass(30); throw new Error('Execution context was destroyed') }
  paced(driver, { now })
  await driver.wait(800)
  assert.deepEqual(done, [['等满', 770]])
})

// The page's side on a clock of its own: each frame is 16 ms, timers fire as they come due.
function fakePage() {
  let clock = 0, next = 1
  const timers = new Map(), frames = [], answers = [], heard = {}
  const window = {
    setTimeout: (run, ms) => { timers.set(next, { at: clock + ms, run }); return next++ },
    clearTimeout: id => timers.delete(id),
    fetch: () => new Promise(done => answers.push(done)),
    addEventListener: (type, run) => { heard[type] = run },
  }
  window.top = window
  const document = { readyState: 'complete', getAnimations: () => [] }
  vm.runInNewContext(pendingScript, {
    window, document, performance: { now: () => clock }, requestAnimationFrame: run => frames.push(run),
    MutationObserver: class { observe() {} disconnect() {} },
  })
  // How long `ask` (a wait in the page) takes; `at` does something that long into it.
  const time = async (ask, at = {}) => {
    const start = clock
    let over = false
    ask().then(() => { over = true })
    await new Promise(setImmediate)
    while (!over && clock - start < 5000) {
      clock += 16
      at[clock - start]?.()
      for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.run() }
      frames.splice(0).forEach(run => run())
      await new Promise(setImmediate)
    }
    return clock - start
  }
  return { window, document, heard,
    settle: (most, at, saved = 0) => time(() => window.__settle(most, 80, saved), at),
    pay: saved => time(() => window.__pay(80, saved)),
    answer: () => answers.shift()(), pass: ms => { clock += ms } }
}

test('页面里的忙完判断：没事就很快放行；等得到的定时器和请求要等；最多等原来那么久（#733）', async () => {
  const { window, document, settle, answer, pass } = fakePage()
  assert.equal(await settle(600), 80, '没事可做：静 80 毫秒就走')
  document.readyState = 'loading'
  const loading = await settle(900, { 320: () => { document.readyState = 'complete' } })
  assert.ok(loading >= 320 && loading < 450, `页面还在载入时等着：${loading}`)
  let shown = false
  window.setTimeout(() => { shown = true }, 500)
  const took = await settle(900)
  assert.ok(shown && took > 500 && took < 700, `提示的定时器要等到：${took}`)
  window.setTimeout(() => {}, 4000)
  assert.equal(await settle(300), 80, '这次等待里轮不到的定时器不管')
  pass(4000)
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

test('页面里的忙完判断：按原来的时间表早该到点的定时器，读页面和给输入之前先让它到点（#733）', async () => {
  const { window, settle, pay, pass } = fakePage()
  // Told its saving once already, so it is not a page just loaded.
  await settle(100)
  // A hint after 700 ms: a wait of 300 does not reach it, what comes between and after on the old clock does.
  let hint = false
  window.setTimeout(() => { hint = true }, 700)
  const first = await settle(300, {}, 200)
  assert.ok(!hint && first < 120, `这次等待里轮不到，先放行：${first}`)
  pass(100)
  assert.equal(await pay(200), 0, '原来的时间表上也还没到点')
  const paid = await pay(600)
  assert.ok(hint && paid > 0, `原来早该出现：让它到点，${paid}`)
  // One set after the saving is not ahead by it.
  let late = false
  window.setTimeout(() => { late = true }, 700)
  assert.equal(await pay(600), 0)
  assert.ok(!late)
})

test('页面里的忙完判断：刚载入的页面不欠之前页面省下的时间（#733）', async () => {
  // Set before the page was ever told a saving: the page was just loaded again, the saving is from before it.
  const { window, pay, settle } = fakePage()
  window.setTimeout(() => {}, 9000)
  assert.equal(await pay(60000), 0, '九秒后才到点的定时器不该被当成早该到了')
  assert.ok(await settle(250, {}, 60000) <= 272)
})

test('页面里的忙完判断：正等着请求时不为到点的定时器多等，页面照它在等的样子读（#733）', async () => {
  const { window, settle, pay } = fakePage()
  window.setTimeout(() => {}, 700)
  await settle(300, {}, 0)
  window.fetch('/api')
  assert.equal(await pay(900), 0)
  assert.ok(await settle(250, {}, 900) <= 272)
})

test('页面里按住的请求放行之后才发出去，按住期间算还没答复（#733）', async () => {
  const { window, settle, answer } = fakePage()
  window.__hold('/api/images/results')
  let answered = false
  window.fetch('/api/images/results').then(() => { answered = true })
  assert.ok(await settle(400) >= 400, '按住时算还在请求')
  assert.throws(answer, '还没发出去')
  window.__release()
  await new Promise(setImmediate)
  answer()
  await new Promise(setImmediate)
  assert.ok(answered)
})

test('页面里的忙完判断：页面正要换走时不放行（#733）', async () => {
  const { settle, heard } = fakePage()
  heard.beforeunload()
  assert.ok(await settle(400) >= 400)
})
