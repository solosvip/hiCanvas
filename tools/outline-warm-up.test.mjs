import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { createWarmUp } from '../renderer/outline-warm-up.js'
import { createOutlinePainter } from '../renderer/outline-painter.js'

// A page whose clock and frames go only as told: `frames(20, 16)` is twenty frames 16 ms apart.
function page() {
  let now = 0, next = 1
  const waiting = new Map()
  const window = {
    performance: { now: () => now },
    requestAnimationFrame: call => { waiting.set(next, call); return next++ },
    cancelAnimationFrame: id => waiting.delete(id),
  }
  const frames = (count, gap) => {
    for (let i = 0; i < count; i++) { now += gap; const calls = [...waiting.values()]; waiting.clear(); calls.forEach(call => call()) }
  }
  return { window, frames, asked: () => waiting.size }
}
function worker() {
  const made = []
  const start = () => { made.push({ ended: 0, terminate() { this.ended++ } }); return made.at(-1) }
  const answer = async data => { made.at(-1).onmessage({ data }); await new Promise(setImmediate) }
  return { start, made, answer }
}

test('热身：后台线程说显卡进程起来了、画面又连着半秒没停顿，才画那一笔，只画一次（#845）', async () => {
  const { window, frames } = page(), { start, made, answer } = worker(), warmUp = createWarmUp(start)
  let strokes = 0
  warmUp(window, () => strokes++)
  frames(100, 16)
  assert.equal(strokes, 0, '后台线程还没回话')
  await answer(true)
  assert.equal(made[0].ended, 1, '回完话后台线程就收掉')
  frames(20, 16)
  frames(1, 900)
  frames(30, 16)
  assert.equal(strokes, 0, '停过一下，从头数半秒')
  frames(3, 16)
  assert.equal(strokes, 1)
  // Another board, or the same mounted again.
  warmUp(window, () => strokes++); await new Promise(setImmediate)
  frames(100, 16)
  assert.deepEqual([strokes, made.length], [1, 1])
})

test('热身：板子没等到就关了，留给下一块，后台线程不重开（#845）', async () => {
  const { window, frames, asked } = page(), { start, made, answer } = worker(), warmUp = createWarmUp(start), drawn = []
  const first = warmUp(window, () => drawn.push('第一块'))
  first(); await answer(true)
  assert.equal(asked(), 0)
  const second = warmUp(window, () => drawn.push('第二块')); await new Promise(setImmediate)
  frames(10, 16); second()
  assert.equal(asked(), 0)
  warmUp(window, () => drawn.push('第三块')); await new Promise(setImmediate)
  frames(100, 16)
  assert.deepEqual([drawn, made.length], [['第三块'], 1])
})

test('热身：后台线程起不来、出错、画不了，都悄悄不做（#845）', async () => {
  const quiet = async (start, then = () => {}) => {
    const { window, frames, asked } = page(), warmUp = createWarmUp(start)
    let strokes = 0
    warmUp(window, () => strokes++); await new Promise(setImmediate)
    await then(); await new Promise(setImmediate)
    warmUp(window, () => strokes++); await new Promise(setImmediate)
    frames(100, 16)
    assert.deepEqual([strokes, asked()], [0, 0])
  }
  // Node has no Worker of the web's: the module's own way of starting one throws there.
  await quiet(undefined)
  await quiet(() => { throw new Error('内容规则不许') })
  const cannot = worker(), broken = worker()
  await quiet(cannot.start, () => cannot.answer(false))
  let dealtWith = 0
  await quiet(broken.start, () => broken.made[0].onerror({ preventDefault: () => dealtWith++ }))
  assert.deepEqual([dealtWith, broken.made.map(({ ended }) => ended)], [1, [1]], '不当成页面自己的错报出去')
})

test('热身：后台线程画一笔读回来才算起来了；没有这种画布的内核回「没有」（#845）', async () => {
  const code = await readFile(new URL('../renderer/graphics-worker.js', import.meta.url), 'utf8'), said = []
  const canvas = alpha => class { getContext() { return { fillRect() {}, getImageData: () => ({ data: [0, 0, 0, alpha] }) } } }
  for (const world of [{ OffscreenCanvas: canvas(255) }, { OffscreenCanvas: canvas(0) }, {}]) {
    runInNewContext(code, { ...world, postMessage: up => said.push(up) })
  }
  assert.deepEqual(said, [true, false, false])
})

test('选中框的画布：热身时透明地露两帧再藏回去；中间真选中了就不藏，已经有东西的不热（#845）', () => {
  const calls = [], { window, frames } = page()
  const context = new Proxy({}, {
    get: (target, name) => target[name] ?? ((...args) => calls.push([name, ...name === 'fillRect' ? [context.fillStyle, ...args] : []])),
  })
  const style = { visibility: 'hidden' }
  const tokens = { '--color-overlay-hint': 'red' }
  window.getComputedStyle = () => ({ getPropertyValue: name => tokens[name] ?? (name.startsWith('--color') ? 'blue' : '1px') })
  const canvas = { style, width: 0, height: 0, getContext: () => context, ownerDocument: { defaultView: window } }
  const painter = createOutlinePainter(canvas), nothing = { view: { x: 0, y: 0, z: 1 }, entries: [], groups: [], box: null, handles: null, points: null }
  painter.paint(nothing); painter.warmUp()
  assert.deepEqual([style.visibility, calls.splice(0)], ['hidden', []], '还没有大小')
  painter.resize({ w: 100, h: 80, ratio: 2 }); painter.warmUp()
  assert.deepEqual([style.visibility, calls.splice(0)], ['', [['fillRect', 'transparent', 0, 0, 1, 1]]])
  frames(1, 16); assert.equal(style.visibility, '')
  frames(1, 16); assert.equal(style.visibility, 'hidden')
  painter.warmUp()
  painter.paint({ ...nothing, box: { bounds: { x: 0, y: 0, w: 10, h: 10 } } })
  frames(3, 16); assert.equal(style.visibility, '', '两帧里真选中了')
  calls.splice(0); painter.warmUp()
  assert.deepEqual(calls, [])
})
