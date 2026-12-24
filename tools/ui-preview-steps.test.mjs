import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { englishWalk } from './ui-preview/english-walk.mjs'
import { englishOf } from './ui-preview/english-words.mjs'
import { centre, over, pointerSteps, reloaded, still, underPointer, workedOut } from './ui-preview/steps.mjs'
import { withoutWaiting } from './virtual-time.mjs'

// #471: the pointer and keys the interface scenarios share send what each of them sent before, and
// wait as long after as the scenario says (its old readings were taken so).
// The board turns dark after `missed` presses of ⌘/ are lost (a page just opened can miss them).
const recorder = ({ missed = 0 } = {}) => {
  const calls = []
  let dark = false, presses = 0
  const driver = {
    key: async (...args) => { calls.push(['key', ...args]); if (args[0] === '/' && ++presses > missed) dark = true },
    wait: async ms => { calls.push(['wait', ms]) },
    mouse: async (...args) => { calls.push(['mouse', ...args]) }, click: async (...args) => { calls.push(['click', ...args]) },
    run: async () => dark,
  }
  return { calls, driver }
}

test('按键：名字对上窗口的键码和代码，按完等场景给的时长；没登记的键直接报错', async () => {
  const { calls, driver } = recorder(), steps = pointerSteps(driver, { key: 250, letter: 500 })
  await steps.key('ArrowDown'); await steps.key('.', 4); await steps.letter('r'); await steps.letter('1', 8)
  assert.deepEqual(calls, [
    ['key', 'ArrowDown', 'ArrowDown', 0, { vk: 40 }], ['wait', 250], ['key', '.', 'Period', 4, { vk: 190 }], ['wait', 250],
    ['key', 'r', 'KeyR', 0, { vk: 82 }], ['wait', 500], ['key', '1', 'Digit1', 8, { vk: 49 }], ['wait', 500],
  ])
  await assert.rejects(steps.key('F13'), /没有登记的键/)
})

test('不给时长就不另等；左键、右键、开头的主题照原来的走法', async () => {
  const { calls, driver } = recorder(), steps = pointerSteps(driver)
  await steps.key('Tab', 8); await steps.choose([10, 20], 8); await steps.rightClick([30, 40]); await steps.start('dark', [1300, 300])
  assert.deepEqual(calls, [
    ['key', 'Tab', 'Tab', 8, { vk: 9 }],
    ['mouse', 'mouseMoved', 10, 20], ['mouse', 'mousePressed', 10, 20, { modifiers: 8 }], ['mouse', 'mouseReleased', 10, 20, { modifiers: 8 }], ['wait', 400],
    ['mouse', 'mouseMoved', 30, 40], ['mouse', 'mousePressed', 30, 40, { button: 'right', buttons: 2 }],
    ['mouse', 'mouseReleased', 30, 40, { button: 'right', buttons: 0 }], ['wait', 500],
    ['click', 1300, 300], ['key', '/', 'Slash', 4, { vk: 191 }], ['wait', 600], ['mouse', 'mouseMoved', 1300, 300], ['wait', 250],
  ])
  assert.deepEqual(centre([10, 20, 30, 40]), [25, 40])
})

test('鼠标底下的东西挪走以后：等页面停稳了，才在原地动一下鼠标（#886）', async () => {
  const { calls, driver } = recorder(), steps = pointerSteps({ ...driver, still: async () => { calls.push(['still']); return true } })
  await steps.stir([10, 20])
  assert.deepEqual(calls, [['still'], ['mouse', 'mouseMoved', 10, 20], ['wait', 250]])
  await assert.rejects(pointerSteps({ ...driver, still: async () => '还在变' }).stir([10, 20]), /还没停稳：还在变/)
  assert.equal(calls.length, 3, '没停稳就不动鼠标')
})

test('开头切深色：按了 ⌘/ 没切过去就再按，直到画板是深色；按 4 次还不是就报错（#441）', async () => {
  const { calls, driver } = recorder({ missed: 2 })
  await pointerSteps(driver).start('dark', [1300, 300])
  assert.equal(calls.filter(([kind, key]) => kind === 'key' && key === '/').length, 3)
  await assert.rejects(pointerSteps(recorder({ missed: 9 }).driver).start('dark', [1300, 300]), /4 次/)
  const light = recorder()
  await pointerSteps(light.driver).start('light', [1300, 300])
  assert.ok(!light.calls.some(([kind]) => kind === 'key'), '浅色不按')
})

// #480: a page the stillness wait runs in, whose animations and changes the test drives.
// A frame is drawn `frame` ms after one is asked for, and runs all that asked by then; none is when that is 0.
const page = ({ frame = 16, hidden = false } = {}) => {
  const watchers = [], animations = [], asked = []
  const requestAnimationFrame = call => {
    if (asked.push(call) === 1 && p.frame) setTimeout(() => asked.splice(0).forEach(one => one()), p.frame)
  }
  const context = {
    setTimeout, performance, requestAnimationFrame,
    document: { hidden, getAnimations: () => animations },
    MutationObserver: class {
      constructor(call) { this.call = call }
      observe() { watchers.push(this) }
      disconnect() { watchers.splice(watchers.indexOf(this), 1) }
    },
  }
  const p = {
    frame, requestAnimationFrame, animations, watchers, driver: { run: script => runInNewContext(script, context) },
    change: () => watchers.forEach(w => w.call([{ type: 'attributes', attributeName: 'class', target: { nodeType: 1, localName: 'button',
      dataset: { testid: 'save' } } }])),
  }
  return p
}
const pause = ms => new Promise(done => setTimeout(done, ms))

test('等页面静下来：没有变化、没有在动的动画满一段时间才算；一直循环的动画不算；最多等到上限，超了就报错、说清在等什么', t => withoutWaiting(t, async () => {
  let p = page()
  let begun = performance.now()
  await still(p.driver, { quiet: 60 })
  assert.ok(performance.now() - begun >= 60 && !p.watchers.length, '静满 60 毫秒，看完不再盯着页面')
  // A change at 40 ms puts it off: still 60 ms after that.
  p = page()
  begun = performance.now()
  const waiting = still(p.driver, { quiet: 60 })
  await pause(40)
  p.change()
  await waiting
  assert.ok(performance.now() - begun >= 100)
  // An animation running for 100 ms holds it; one that loops for ever does not.
  p = page()
  begun = performance.now()
  const opening = { playState: 'running', effect: { getComputedTiming: () => ({ iterations: 1 }) } }
  p.animations.push(opening, { playState: 'running', effect: { getComputedTiming: () => ({ iterations: Infinity }) } })
  setTimeout(() => { opening.playState = 'finished' }, 100)
  await still(p.driver, { quiet: 60 })
  // Not before the animation ends; how long after depends on when the wait last saw it running,
  // which a busy machine puts off (the whole suite once answered at 156 ms).
  assert.ok(performance.now() - begun >= 100)
  // A page that never holds still fails at the most, saying what goes on in it.
  p = page()
  begun = performance.now()
  const busy = setInterval(p.change, 10)
  try {
    await assert.rejects(still(p.driver, { quiet: 60, most: 200 }), /等了 0\.2 秒页面还没停稳：<button save> 一直在变（class）/)
  } finally { clearInterval(busy) }
  assert.ok(performance.now() - begun < 400)
}))

test('等页面静下来：之后还要画过一帧才算，这一帧里又变了就接着等；不画的页面最多多等半秒（#871）', t => withoutWaiting(t, async () => {
  let p = page({ frame: 150 }), left = false
  setTimeout(() => { left = true }, 200)
  await still(p.driver, { quiet: 60 })
  assert.ok(left, '不能用了的输入框，要到这一帧画完才交出焦点')
  p = page({ frame: 100 })
  const begun = performance.now()
  setTimeout(p.change, 120)
  await still(p.driver, { quiet: 60 })
  assert.ok(performance.now() - begun >= 180 && !p.watchers.length)
  await still(page({ frame: 0, hidden: true }).driver, { quiet: 60 })
}))

// The board zooming: a step at each frame, put in the page a task later.
test('等页面静下来：画板自己的动画两帧隔得再久，也等它走完才算（#871）', t => withoutWaiting(t, async () => {
  const p = page({ frame: 90 }), zoom = [106, 160, 190, 200], shown = [100]
  const step = () => {
    const next = zoom.shift()
    setTimeout(() => { shown.push(next); p.change() }, 5)
    if (zoom.length) p.requestAnimationFrame(step)
  }
  p.requestAnimationFrame(step)
  await still(p.driver, { quiet: 60 })
  assert.deepEqual(shown, [100, 106, 160, 190, 200])

  const stuck = page({ frame: 650 })
  let drawn = false
  stuck.requestAnimationFrame(() => { drawn = true; stuck.frame = 16 })
  await still(stuck.driver, { quiet: 60 })
  assert.ok(drawn, '卡了半秒多的那一帧也要等到')
}))

// A page whose scroll goes so far at each tap, in turn, and the last of them ever after.
function scrolling(...lengths) {
  let top = 200, taps = 0
  const driver = {
    wait: async () => {},
    key: async (_name, _code, _modifiers, { together }) => {
      assert.equal(together, true, '按下、松开一起发')
      top += lengths[Math.min(taps++, lengths.length - 1)]
    },
    run: async script => {
      const put = script.match(/scrollTop = ([\d.]+)\)$/)
      if (put) top = Number(put[1])
      return top
    },
  }
  return { driver, seen: () => ({ top, taps }) }
}

test('滚动键：每次从原处轻按，两次滚得一样远才算；机器忙时多滚的那次不算（#840、#871）', async () => {
  const said = [], tap = async (...lengths) => {
    const page = scrolling(...lengths)
    await pointerSteps(page.driver).tapToScroll('ArrowDown', 'body', { say: line => said.push(line) })
    return page.seen()
  }
  assert.deepEqual(await tap(40, 40), { top: 240, taps: 2 })
  assert.deepEqual(await tap(40, 39), { top: 239, taps: 2 }, '差一两点算一样')
  assert.deepEqual(said, [])
  assert.deepEqual(await tap(68, 40, 40), { top: 240, taps: 3 })
  assert.deepEqual(await tap(40, 68, 40), { top: 240, taps: 3 })
  assert.deepEqual(await tap(68, 40, 68, 40), { top: 240, taps: 4 }, '停在两次相同的最近那次上')
  assert.match(said[0], /ArrowDown .*68、40、40$/)
})

test('滚动键：自己就滚过头的，次次都过头，照样读得出来；怎么按都不一样远，按到上限为止', async () => {
  const far = scrolling(80)
  await pointerSteps(far.driver).tapToScroll('ArrowDown', 'body')
  assert.deepEqual(far.seen(), { top: 280, taps: 2 })
  const never = scrolling(90, 85, 80, 75, 70, 65, 60)
  await pointerSteps(never.driver).tapToScroll('ArrowDown', 'body', { say: () => {} })
  assert.deepEqual(never.seen(), { top: 265, taps: 6 })
})

// A page that is told to reload: the telling answers or fails as said, then the new page is ready after `after` asks. One
// `run` that fails fails every one after it, as the driver's does (webkit-page.mjs); what is asked aside fails alone.
function reloading(answer, after = 1) {
  let clock = 0, asks = 0, failed = null
  const aside = async script => {
    if (script.startsWith('window.__reloading = true')) { if (answer) throw new Error(answer); return true }
    if (++asks <= after) throw new Error('page.evaluate: Execution context was destroyed')
    return true
  }
  const run = async script => {
    if (failed) throw failed
    return aside(script).catch(error => { throw failed = error })
  }
  return { driver: { run, aside, wait: async ms => { clock += ms } }, now: () => clock }
}

test('等应用忙完：它要多久就等多久，页面的钟走得再快也不提前放弃；墙上过了时限还没完，照当时的样子读（#886）', async () => {
  let wall = 0, left = 200
  const driver = { wait: async () => { wall += 20 } }
  await over(driver, async () => --left > 0, { now: () => wall })
  assert.equal(left, 0)
  assert.equal(wall, 199 * 20)
  wall = 0
  await over(driver, async () => true, { now: () => wall })
  assert.equal(wall, 8000)
})

test('鼠标底下的按钮重新生成以后，等浏览器认出鼠标在它上面再读；一直认不出就红，说是哪个按钮（#886）', async () => {
  let looks = 0
  const driver = { still: async () => true, wait: async () => {}, run: async () => ++looks > 3 }
  await underPointer(driver, 'tool.send')
  assert.ok(looks > 3)
  let now = 0
  const never = { still: async () => true, wait: async ms => { now += ms }, run: async () => false }
  const clock = Date.now
  Date.now = () => now
  try { await assert.rejects(underPointer(never, 'tool.send'), /「tool\.send」/) } finally { Date.now = clock }
})

test('读之前叫浏览器重算：给选中的每一块放一段空动画，马上取消（#886）', async () => {
  const run = []
  await workedOut({ run: async script => run.push(script) }, 'button svg g[class]')
  const moved = [], part = { animate: (frames, ms) => ({ cancel: () => moved.push([Object.keys(frames), ms]) }) }
  new Function('document', run[0])({ querySelectorAll: which => (assert.equal(which, 'button svg g[class]'), [part, part]) })
  assert.deepEqual(moved, [[['opacity'], 1], [['opacity'], 1]])
})

test('重新载入：叫它的那句回话被页面带走不算错，别的报错照旧抛出；新页面好了以后驱动照样能用（#918）', async () => {
  const lost = reloading('page.evaluate: Execution context was destroyed, most likely because of a navigation')
  await reloaded(lost.driver, 'true', { now: lost.now })
  assert.equal(await lost.driver.run('next'), true)
  const broken = reloading('page.evaluate: ReferenceError: x is not defined')
  await assert.rejects(reloaded(broken.driver, 'true', { now: broken.now }), /ReferenceError/)
})

test('重新载入：新页面到时限还没好就红，说清在等什么、页面走到了哪一步', async () => {
  const never = reloading('', Infinity)
  await assert.rejects(reloaded(never.driver, 'window.button', { most: 3000, now: never.now }), /3 秒还没好，在等：window\.button；页面现在：.*destroyed/)
  const page = {
    window: {}, performance: { getEntriesByType: () => [{ name: 'a.js' }] },
    document: { readyState: 'loading', body: { innerText: '载入中' }, querySelectorAll: () => [{ src: 'a.js' }, { href: 'b.css' }] },
  }
  const half = { ...never.driver, aside: async script => script.startsWith('(() =>') &&
    new Function(...Object.keys(page), `return ${script}`)(...Object.values(page)) }
  await assert.rejects(reloaded(half, 'window.button', { most: 3000, now: never.now }),
    /"旧页面还在":false,"读到":"loading","显示":"载入中","来了的文件":1,"没来的":\["b\.css"\]/)
})

test('英文走查时重新载入：叫它和等它的话照样换成英文，新页面照样开成英文（#918）', async () => {
  const [chinese, english] = englishOf.entries().next().value, asked = []
  const driver = { run: async () => ({ findings: [], shown: [] }), aside: async script => asked.push(script), wait: async () => {} }
  await reloaded(englishWalk(driver, { name: 'probe', shots: '' }).driver, `find('${chinese}')`)
  assert.match(asked[0], /location\.replace\(.*lang=en/)
  assert.ok(asked[1].includes(`find('${english}')`), asked[1])
})
