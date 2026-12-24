import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { electronPage } from './webkit-page.mjs'

// A page whose calls are answered only when `answer` says so, as on a machine too busy to (#852): each call is
// written down as it is made. `failOn` is a method that fails.
function busyPage({ failOn } = {}) {
  const calls = [], waiting = []
  const device = name => new Proxy({}, { get: (_target, method) => (...args) => {
    calls.push([name, method, ...args])
    return method === failOn ? Promise.reject(new Error(`${method} 坏了`)) : new Promise(done => waiting.push(done))
  } })
  const page = electronPage({
    on() {}, viewportSize: () => ({ width: 800, height: 600 }), mouse: device('mouse'), keyboard: device('keyboard'),
    evaluate: async script => { calls.push(['evaluate', script]) },
  })
  const answer = async (count = 1) => { waiting.splice(0, count).forEach(done => done()); await new Promise(setImmediate) }
  return { page, answer, asked: () => calls.splice(0) }
}
const at = (x, y) => ['mouse', 'move', x, y]
const press = (clickCount = 1) => ['mouse', 'down', { button: 'left', clickCount }]
const release = (clickCount = 1) => ['mouse', 'up', { button: 'left', clickCount }]

test('双击：回话再慢，两下也一起发出去；修饰键先按住，双击完才放开，后面的事再接着做（#852）', async () => {
  const { page, answer, asked } = busyPage(), order = []
  const double = page.doubleClick(3, 4, { modifiers: ['alt'], clickCount: 2 }).then(() => order.push('双击完'))
  const after = page.executeJavaScript('0').then(() => order.push('后面的脚本'))
  await answer(0)
  assert.deepEqual(asked(), [['keyboard', 'down', 'Alt']])
  await answer()
  assert.deepEqual(asked(), [at(3, 4), press(), release(), at(3, 4), press(2), release(2)], '一个回话都没到，两下已经全发出')
  await answer(5)
  assert.deepEqual(asked(), [], '还差一个回话，后面的先不发')
  await answer()
  assert.deepEqual(asked(), [['keyboard', 'up', 'Alt']])
  await answer(); await double; await after
  assert.deepEqual([asked(), order], [[['evaluate', '0']], ['双击完', '后面的脚本']])
})

test('双击：不说第二下是第几下，就让应用自己数；第二下按住不放的，接着拖，松开时才放开修饰键（#852）', async () => {
  const { page, answer, asked } = busyPage()
  page.doubleClick(3, 4)
  await answer(0)
  assert.deepEqual(asked(), [at(3, 4), press(), release(), at(3, 4), press(), release()])
  await answer(6)
  page.doubleClick(3, 4, { modifiers: ['shift'], hold: true })
  await answer(0); await answer()
  assert.deepEqual(asked(), [['keyboard', 'down', 'Shift'], at(3, 4), press(), release(), at(3, 4), press()])
  await answer(5)
  for (const type of ['mouseMove', 'mouseUp']) page.sendInputEvent({ type, x: 9, y: 4, modifiers: ['shift'] })
  await answer(0)
  assert.deepEqual(asked(), [at(9, 4)])
  await answer(); await answer()
  assert.deepEqual(asked(), [release(), ['keyboard', 'up', 'Shift']])
})

test('单击和拖动照旧一个等一个：前一个有了回话才发下一个；说好一起发的才一起发（#852）', async () => {
  const { page, answer, asked } = busyPage(), order = []
  for (const [type, x] of [['mouseDown', 1], ['mouseMove', 5], ['mouseMove', 9], ['mouseUp', 9]]) page.sendInputEvent({ type, x, y: 2 })
  await answer(0)
  for (let i = 0; i < 5; i++) { order.push(asked()); await answer() }
  assert.deepEqual(order, [[at(1, 2)], [press()], [at(5, 2)], [at(9, 2)], [release()]])
  // The last move of a flick and its release.
  page.sendTogether([{ type: 'mouseMove', x: 20, y: 2 }, { type: 'mouseUp', x: 20, y: 2 }])
  await answer(0)
  assert.deepEqual(asked(), [at(20, 2), release()])
})

test('一起发的里面有一个出错，之后要的每一样都报这个错（#852）', async () => {
  const { page, answer } = busyPage({ failOn: 'up' }), double = page.doubleClick(1, 1)
  await Promise.all([answer(0).then(() => answer(4)), assert.rejects(double, /up 坏了/)])
  await assert.rejects(page.executeJavaScript('0'), /up 坏了/)
})

// Made by hand, a check's double click goes out one event at a time again, and only a busy machine shows it.
const madeByHand = [
  /'mouseDown', ?'mouseUp', ?'mouseDown'/,
  /of \[1, ?2\]\)[\s\S]{0,120}\b(?:mousePressed|mouseDown|down\()/,
  /await ((?:\w+\.)?(?:click|clickAt|point|mouse|pointer))\(((?:[^()]|\([^()]*\))*)\)[;,\s]*await \1\(\2\)/,
]
test('检查里的双击都用公用的那一个，不自己拼（#852）', async () => {
  const samples = ["for (const type of ['mouseDown', 'mouseUp', 'mouseDown', 'mouseUp']) send(type)",
    'for (const clickCount of [1, 2]) {\n  await down(point, { clickCount })', 'await click(at(3), 4); await click(at(3), 4)']
  for (const [i, sample] of samples.entries()) assert.match(sample, madeByHand[i])
  const found = []
  for (const folder of ['renderer-preview', 'ui-preview', 'content-host']) {
    const directory = new URL(`./${folder}/`, import.meta.url)
    for (const name of (await readdir(directory)).filter(name => name.endsWith('.mjs'))) {
      const code = await readFile(new URL(name, directory), 'utf8')
      if (madeByHand.some(pattern => pattern.test(code))) found.push(`${folder}/${name}`)
    }
  }
  assert.deepEqual(found, [], '双击用 contents.doubleClick，界面步骤里用 driver.doubleClick（tools/webkit-page.mjs）')
})
