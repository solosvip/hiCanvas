import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { englishWalk } from './ui-preview/english-walk.mjs'
import { clockScript, onPageClock } from './ui-preview/page-clock.mjs'

// A page whose wall clock goes on a frame (16 ms) at a time, with the page clock in it. `animations` stand for what
// moves in it: each `[length, currentTime]`, over once its time is up, and `shown`, how it was when last drawn.
function fakePage() {
  let wall = 0, next = 1
  const timers = new Map(), frames = new Map(), heard = {}, answers = [], watchers = [], animations = []
  const performance = { now: () => wall }
  const document = { readyState: 'complete', images: [], getAnimations: () => animations.filter(one => one.currentTime < one.length) }
  class Event { constructor() { this.at = wall } get timeStamp() { return this.at } }
  class Response { async json() { return {} } async text() { return '' } async arrayBuffer() {} async blob() {} }
  class MessagePort {
    heard = []
    postMessage() {}
    addEventListener(type, run) { this.heard.push(run) }
    says(data) { for (const run of this.heard) run({ data }) }
  }
  class MessageChannel { port1 = new MessagePort(); port2 = new MessagePort() }
  class PageDate extends Date { constructor(...args) { super(...args.length ? args : [PageDate.now()]) } static now() { return 1e12 + wall } }
  const window = {
    performance, document, Event, Response, MessagePort, MessageChannel, Date: PageDate,
    setTimeout: (run, ms) => { timers.set(next, { at: wall + Math.max(0, ms), run }); return next++ },
    clearTimeout: id => { timers.delete(id) },
    requestAnimationFrame: run => { frames.set(next, run); return next++ },
    cancelAnimationFrame: id => { frames.delete(id) },
    fetch: url => new Promise(done => answers.push({ url, answer: () => done(new Response()) })),
    addEventListener: (type, run) => { (heard[type] ??= []).push(run) },
    MutationObserver: class { constructor(run) { watchers.push(run) } observe() {} disconnect() {} },
  }
  window.window = window.top = window
  vm.runInNewContext(clockScript, window)
  const frame = async () => {
    wall += 16
    for (const one of animations) one.shown = one.currentTime = Math.min(one.length, one.currentTime + 16)
    const due = [...timers].filter(([, timer]) => timer.at <= wall).sort((a, b) => a[1].at - b[1].at)
    for (const [id, timer] of due) if (timers.delete(id)) timer.run()
    const drawn = [...frames]
    frames.clear()
    drawn.forEach(([, run]) => run(wall))
    await new Promise(setImmediate)
  }
  return {
    window, document, answers, Event,
    moves: length => { animations.push({ length, currentTime: 0, playState: 'running', playbackRate: 1, transitionProperty: 'opacity',
      effect: { target: { localName: 'div', dataset: { testid: 'panel' } }, getComputedTiming: () => ({ endTime: length }) } }) },
    // A word of the page written anew: the record is of the words, in the part that holds them.
    changes: () => watchers.forEach(run => run([{ type: 'characterData', attributeName: null,
      target: { nodeType: 3, parentElement: { localName: 'p', dataset: { testid: 'count' } } } }])),
    happens: type => heard[type].forEach(run => run()),
    // How long, by the wall, `ask` takes, and what it answers; `at` does something that long into it.
    async takes(ask, at = {}) {
      const from = wall
      let over = false, answer
      ask().then(value => { over = true; answer = value })
      await new Promise(setImmediate)
      while (!over && wall - from < 20000) { at[wall - from]?.(); await frame() }
      assert.ok(over, '一直没等到头')
      return [wall - from, answer]
    },
  }
}

test('页面闲着就把钟拨到下一件事：到点的定时器一个个按先后走，各看到它该看到的时间；墙上只过了几帧（#886）', async () => {
  const { window, takes } = fakePage(), at = []
  const note = what => () => at.push([what, Math.round(window.performance.now())])
  window.setTimeout(note('提示'), 700)
  window.setTimeout(() => { note('先到的')(); window.setTimeout(note('它再约的'), 200) }, 300)
  window.setTimeout(note('这次等不到'), 1500)
  const start = window.performance.now(), [wall] = await takes(() => window.__clock.pass(1000))
  assert.deepEqual(at.map(([what]) => what), ['先到的', '它再约的', '提示'])
  for (const [n, due] of [300, 500, 700].entries()) assert.ok(at[n][1] - start >= due && at[n][1] - start < due + 60, `${at[n]}`)
  assert.ok(window.performance.now() - start >= 1000)
  assert.ok(wall < 700, `墙上过了 ${wall}`)
  await takes(() => window.__clock.pass(600))
  assert.equal(at.at(-1)[0], '这次等不到')
})

test('页面里问时间的几种问法都是同一个钟；取消掉的定时器不响，每隔一会响一次的照样隔那么久（#886）', async () => {
  const { window, takes, Event } = fakePage(), before = new Event().timeStamp, day = window.Date.now(), start = window.performance.now()
  let rung = 0
  const beat = window.setInterval(() => { rung++ }, 100), dropped = window.setTimeout(() => assert.fail('取消了还响'), 200)
  window.clearTimeout(dropped)
  await takes(() => window.__clock.pass(1050))
  assert.equal(rung, 10)
  window.clearInterval(beat)
  await takes(() => window.__clock.pass(1000))
  assert.equal(rung, 10)
  const passed = window.performance.now() - start
  assert.ok(passed >= 2050)
  assert.ok(Math.abs(window.Date.now() - day - passed) <= 1)
  assert.ok(Math.abs(new window.Date() - day - passed) <= 1)
  assert.ok(Math.abs(new Event().timeStamp - before - passed) <= 1)
})

test('页面自己在忙的（请求、一帧接一帧的活、还在载入的图片）照它真要的时间等，不拨过去（#886）', async () => {
  const { window, document, takes, answers } = fakePage()
  let hint = false
  window.setTimeout(() => { hint = true }, 700)
  window.fetch('/api')
  const [asked] = await takes(() => window.__clock.pass(300), { 160: () => answers.shift().answer() })
  assert.ok(asked >= 160 && asked < 300 && !hint, `请求答复了才走：${asked}`)
  let left = 10
  const draw = () => { if (--left) window.requestAnimationFrame(draw) }
  window.requestAnimationFrame(draw)
  const [drawn] = await takes(() => window.__clock.pass(300))
  assert.ok(left === 0 && drawn >= 160, `十帧画完才走：${drawn}`)
  document.images = [{ complete: false }]
  const [loaded] = await takes(() => window.__clock.pass(300), { 160: () => { document.images = [] } })
  assert.ok(loaded >= 160 && hint, `图片到了才走：${loaded}`)
  window.fetch('/stream')
  await takes(() => window.__clock.pass(2100))
  const [open] = await takes(() => window.__clock.pass(500))
  assert.ok(open < 200, `一直开着的不等：${open}`)
})

test('问了内容框、还没等到回答的，照它真要的时间等，不先拨到超时；影片还等它说出现在放没放；取消了、断开了就不再等（#886）', async () => {
  const { window, takes } = fakePage(), port = new window.MessagePort()
  let late = false, lateThen = null
  window.setTimeout(() => { late = true }, 5000)
  port.postMessage({ type: 'request', id: 'p1' })
  const [asked] = await takes(() => window.__clock.pass(6000), {
    160: () => { port.says({ type: 'response', id: 'p0' }); port.says({ type: 'progress', id: 'p1', stage: 'seek' }) },
    480: () => { lateThen = late; port.says({ type: 'response', id: 'p1' }) },
  })
  assert.ok(lateThen === false && late && asked >= 480 && asked < 900, `回答了才走：${asked}，${lateThen}`)
  port.postMessage({ type: 'request', id: 'p1b', command: 'pause' })
  const [paused] = await takes(() => window.__clock.pass(3000), {
    160: () => port.says({ type: 'response', id: 'p1b' }), 320: () => port.says({ type: 'status', value: { playing: false } }),
  })
  assert.ok(paused >= 320 && paused < 700, `影片说了它停下才走：${paused}`)
  for (const calledOff of [{ type: 'cancel', id: 'p2' }, { type: 'close' }]) {
    port.postMessage({ type: 'request', id: 'p2' })
    port.postMessage(calledOff)
    const [wall] = await takes(() => window.__clock.pass(3000))
    assert.ok(wall < 200, `${calledOff.type}：${wall}`)
  }
})

test('页面发给自己的消息，送到了才算停稳：React 把没做完的活这样留到下一轮；另一头交给了内容框的不等（#886）', async () => {
  const { window, takes } = fakePage(), still = () => window.__clock.still(120, 3000)
  const own = new window.MessageChannel()
  own.port1.says(null)
  own.port2.postMessage(null)
  const [wall] = await takes(still, { 320: () => own.port1.says(null) })
  assert.ok(wall >= 320 && wall < 480, `等到送到为止：${wall}`)
  own.port2.postMessage(null)
  own.port2.postMessage(null)
  const [both] = await takes(still, { 160: () => own.port1.says(null), 320: () => own.port1.says(null) })
  assert.ok(both >= 320 && both < 480, `两条都要送到：${both}`)
  const given = new window.MessageChannel()
  given.port1.postMessage(null)
  const [alone] = await takes(still)
  assert.ok(alone < 140, `交给内容框的不等：${alone}`)
})

test('在动的走到它的头：一段 150 毫秒的淡入，钟过去了它也正好完；转个不停的不拦着（#886）', async () => {
  const { window, document, takes, moves } = fakePage()
  moves(150)
  moves(Infinity)
  const fade = document.getAnimations()[0]
  const [wall] = await takes(() => window.__clock.pass(100))
  assert.ok(fade.currentTime < 150 && fade.currentTime >= 90, `还没完：${fade.currentTime}`)
  await takes(() => window.__clock.pass(60))
  assert.ok(fade.currentTime >= 150 && wall < 140, `完了：${fade.currentTime}，墙上 ${wall}`)
})

test('等页面不动：从最后一次变的时候算起静够了才算，一直在变就到最多那么久、答「没有」（#886）', async () => {
  const { window, takes, changes } = fakePage()
  const start = window.performance.now()
  window.setTimeout(changes, 100)
  window.setTimeout(changes, 200)
  const [wall, held] = await takes(() => window.__clock.still(120, 3000))
  const passed = window.performance.now() - start
  assert.ok(held === true && passed >= 320 && passed < 500 && wall < passed, `${passed}，墙上 ${wall}`)
  const beat = window.setInterval(changes, 50)
  assert.equal((await takes(() => window.__clock.still(120, 1000)))[1], '<p count> 一直在变（里面的字）')
  window.clearInterval(beat)
})

test('把在动的拨到头以后，再画过一帧才算停稳：读到的是它停下的样子，不是拨之前的（#886）', async () => {
  for (const ask of [clock => clock.still(120, 3000), clock => clock.pass(540)]) {
    const { window, document, takes, moves } = fakePage()
    moves(530)
    moves(460)
    const parts = document.getAnimations()
    await takes(() => ask(window.__clock))
    assert.deepEqual(parts.map(one => one.shown === one.length), [true, true], `画出来的停在 ${parts.map(one => one.shown)}`)
  }
})

test('等页面不动：还在动的等它动完，再静够了才算，不会在它差一点到头时就放行（#886）', async () => {
  const { window, document, takes, moves } = fakePage()
  await takes(() => window.__clock.still(120, 3000))
  moves(160)
  const [fade] = document.getAnimations(), start = window.performance.now()
  const [, held] = await takes(() => window.__clock.still(120, 3000))
  assert.ok(held === true && fade.currentTime >= 160, `停在 ${fade.currentTime}`)
  assert.ok(window.performance.now() - start >= 280, `动完又静了 ${window.performance.now() - start}`)
  moves(2000)
  assert.equal((await takes(() => window.__clock.still(120, 1000)))[1], '<div panel> 还在动（opacity）')
})

test('刚在页面里跑过脚本的，等它画完一帧再算：它放行的事这时才动起来；静多久从开始等的时候算起（#886）', async () => {
  const { window, takes, changes } = fakePage()
  await takes(() => window.__clock.pass(1000))
  let shown = null
  // What the script let go shows only after the wait has begun.
  const at = { 0: () => { shown = window.performance.now(); changes() } }
  const [, held] = await takes(() => window.__clock.still(120, 3000, true), at)
  assert.ok(held === true && shown !== null && window.performance.now() - shown >= 120)
  const start = window.performance.now(), [wall] = await takes(() => window.__clock.still(120, 3000))
  assert.ok(window.performance.now() - start >= 120 && wall < 50, `墙上 ${wall}`)
})

test('等一段时间：刚好在它末尾后一点到头的也等到，差得远的不等；一直有事的不会没完没了（#886）', async () => {
  const { window, document, takes, moves } = fakePage()
  moves(160)
  const [fade] = document.getAnimations(), done = []
  window.setTimeout(() => done.push('刚过'), 170)
  window.setTimeout(() => done.push('还早'), 400)
  await takes(() => window.__clock.pass(150))
  assert.ok(fade.currentTime >= 160, `停在 ${fade.currentTime}`)
  assert.deepEqual(done, ['刚过'])
  const beat = window.setInterval(() => {}, 10), start = window.performance.now()
  await takes(() => window.__clock.pass(100))
  window.clearInterval(beat)
  assert.ok(window.performance.now() - start < 200)
})

test('按住的请求放开了才发出去；页面正要换走时不放行（#886）', async () => {
  const { window, takes, answers, happens } = fakePage()
  window.__clock.hold('/api/models')
  let answered = false
  window.fetch('/api/models').then(() => { answered = true })
  window.fetch('/api/other')
  assert.deepEqual(answers.map(one => one.url), ['/api/other'])
  answers.shift().answer()
  const [wall] = await takes(() => window.__clock.pass(1000))
  assert.ok(!answered && wall < 300, `按住的不等：${wall}`)
  window.__clock.release()
  await new Promise(setImmediate)
  assert.deepEqual(answers.map(one => one.url), ['/api/models'])
  answers.shift().answer()
  await new Promise(setImmediate)
  assert.ok(answered)
  happens('beforeunload')
  const [leaving] = await takes(() => window.__clock.pass(300))
  assert.ok(leaving >= 300, `没拨过去：${leaving}`)
})

// The driver's side: what was asked of the page, in order.
function fakeDriver() {
  const did = []
  const driver = Object.fromEntries(['run', 'mouse', 'key', 'doubleClick', 'cdp'].map(name => [name, async (...args) => { did.push([name, ...args]) }]))
  driver.wait = async ms => { did.push(['墙上等', ms]) }
  driver.aside = async script => { did.push(['页面里', script]); return true }
  return { did, driver }
}

test('驱动这边：接着的几次等并成一次，在下一次动手前过掉；要按墙上时间等的先过掉欠的（#886）', async () => {
  const { did, driver } = fakeDriver()
  onPageClock(driver)
  await driver.wait(80)
  await driver.rest(250)
  assert.deepEqual(did, [])
  await driver.mouse('mousePressed', 1, 2)
  await driver.wait(100)
  await driver.sleep(600)
  await driver.wait(50)
  assert.equal(await driver.still({ quiet: 120, most: 3000 }), true)
  await driver.run('1')
  assert.deepEqual(did, [['页面里', 'window.__clock.pass(330, false)'], ['mouse', 'mousePressed', 1, 2], ['页面里', 'window.__clock.pass(100, false)'],
    ['墙上等', 600], ['页面里', 'window.__clock.pass(50, false)'], ['页面里', 'window.__clock.still(120, 3000, false)'], ['run', '1']])
  did.length = 0
  await driver.wait(30)
  await driver.still({ quiet: 120, most: 3000 })
  assert.deepEqual(did.map(([, script]) => script), ['window.__clock.pass(30, true)', 'window.__clock.still(120, 3000, false)'])
})

test('驱动这边：页面正在换成另一页时问不到，等新的一页来了再过这段时间（#886）', async () => {
  const { did, driver } = fakeDriver(), answer = driver.aside
  let gone = 2
  driver.aside = async script => { if (gone-- > 0) throw new Error('Execution context was destroyed'); return answer(script) }
  onPageClock(driver)
  await driver.wait(800)
  await driver.run('2')
  assert.deepEqual(did, [['墙上等', 50], ['墙上等', 50], ['页面里', 'window.__clock.pass(800, false)'], ['run', '2']])
})

test('英文排版走查：松开鼠标后照那一刻的样子扫字，别的步骤先过掉该等的再扫（#733、#886）', async () => {
  const { did, driver } = fakeDriver(), pass = script => /pass\((\d+), \w+\)/.exec(script)?.[1]
  driver.run = async () => { did.push(['扫']); return { findings: [], shown: [] } }
  driver.click = async () => { await driver.mouse('点'); await driver.rest(250) }
  onPageClock(driver)
  const { driver: walked, look } = englishWalk(driver, { name: 'probe', shots: '' })
  await walked.click(1, 2)
  await walked.mouse('mouseReleased', 1, 2)
  await walked.wait(300)
  await walked.wait(80)
  await look('名字')
  assert.deepEqual(did.map(([what, value]) => what === '页面里' ? Number(pass(value)) : what === 'mouse' ? value : what),
    ['点', 250, '扫', 'mouseReleased', '扫', 300, '扫', 80, '扫'])
})
