import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { LOOK, LOOKS, MOVING, createSharpPages, fromMiddle } from '../renderer/sharp-pages.js'
import { outlineRest } from '../renderer/text-outline.js'
import { drawOnceMore } from '../renderer/world.js'

// #847：放大以后网页框里也要清楚，但动着的东西一多，每帧就贵，所以只换窗口中间的那几个，画不动的放回去。
const at = (left, top, wide = 100, high = 100) => ({ left, top, right: left + wide, bottom: top + high })
// 假的窗口 1000×800，时间也是假的：`run(毫秒)` 一帧一帧往前走，一帧多久由 `state.pace()` 说。假的网页记下别人叫它
// 怎么画，`moving` 是它有几样在动。
function board(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const state = { zoom: 2, now: 0, pace: () => 16.7 }, waiting = [], touched = []
  const host = { innerWidth: 1000, innerHeight: 800, requestAnimationFrame: act => waiting.push(act) }
  const pages = createSharpPages(host, () => state.zoom, element => touched.push(element.name))
  t.after(() => pages.stop())
  function page(name, box, moving, { silent = false } = {}) {
    const told = [], listeners = new Set(), element = { name, box, getBoundingClientRect: () => element.box }
    const one = { name, told, element, moving, sharp: false, say: () => { for (const listener of listeners) listener() } }
    const channel = {
      async request(command, most) {
        assert.equal(command, 'sharp')
        told.push(most)
        if (silent) throw new Error('没人答')
        one.sharp = most !== undefined && one.moving <= most
        return one.sharp ? one.moving : undefined
      },
      subscribeDrawn(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    }
    one.remove = pages.add(channel, element)
    return one
  }
  const settled = () => new Promise(setImmediate)
  // `each` 在每一帧之后看一眼。
  async function run(time, each = () => {}) {
    for (const end = state.now + time; state.now < end;) {
      const took = state.pace()
      state.now += took
      t.mock.timers.tick(took)
      await settled()
      for (const act of waiting.splice(0)) act(state.now)
      await settled()
      each()
    }
  }
  const frames = async count => { for (let i = 0; i < count; i++) await run(1) }
  const rest = () => run(outlineRest + LOOK * LOOKS * 4)
  return { state, pages, page, touched, run, frames, rest, waiting }
}
const sharp = list => list.filter(one => one.sharp).map(one => one.name)

test('离窗口中间多远：盖住中间的是 0，窗口外的不算', () => {
  const view = { innerWidth: 1000, innerHeight: 800 }
  assert.equal(fromMiddle(at(450, 350), view), 0)
  assert.equal(fromMiddle(at(530, 440), view), 50)
  assert.equal(fromMiddle(at(1000, 0), view), null)
  assert.equal(fromMiddle(at(0, -100), view), null)
})
test('停下来以后近中间的先换，合起来不超过上限，放不下的整个不换，再远的放得下照换', async t => {
  const { page, rest } = board(t)
  const list = [page('远的小', at(0, 0), 3), page('近的大', at(620, 350), 21), page('中间', at(450, 350), 18), page('远的正好', at(900, 700), 9)]
  await rest()
  assert.deepEqual(sharp(list), ['远的小', '中间', '远的正好'])
  assert.equal(MOVING, 30)
})
test('离中间最近的那个，自己就超过上限也换，别的在动的不换，不动的照换', async t => {
  const { page, rest } = board(t)
  const list = [page('中间', at(450, 350), 400), page('旁边', at(620, 350), 1), page('不动的', at(300, 350), 0)]
  await rest()
  assert.deepEqual(sharp(list), ['中间', '不动的'])
})
test('没放大时一个都不换，不去打扰网页，也不跟着一帧帧走', async t => {
  const { page, state, rest, waiting } = board(t)
  state.zoom = 1
  const one = page('中间', at(450, 350), 5)
  await rest()
  assert.deepEqual([one.told, waiting.length], [[], 0])
})
test('换好、看过不慢以后，就不再跟着一帧帧走', async t => {
  const { page, rest, waiting } = board(t)
  const one = page('中间', at(450, 350), 5)
  await rest()
  assert.deepEqual([one.told, waiting.length], [[Number.MAX_SAFE_INTEGER], 0])
})
test('画板动着的时候不挑也不换；挑到一半又动了就停手，停下来再挑', async t => {
  const { page, pages, run, frames, rest, waiting } = board(t)
  const list = [page('一', at(450, 350), 5), page('二', at(600, 350), 5), page('三', at(750, 350), 5)]
  for (let i = 0; i < 6; i++) { pages.moved(); await run(outlineRest / 3) }
  assert.deepEqual([sharp(list), waiting.length], [[], 0])
  while (!sharp(list).length) await frames(1)
  assert.deepEqual(sharp(list), ['一'])
  pages.moved()
  await frames(3)
  assert.deepEqual(sharp(list), ['一'])
  await rest()
  assert.deepEqual(sharp(list), ['一', '二', '三'])
})
test('一帧只换一个', async t => {
  const { page, run } = board(t), list = [], seen = []
  for (const [i, name] of ['一', '二', '三'].entries()) list.push(page(name, at(450 + i * 150, 350), 5))
  await run(outlineRest * 2, () => { const count = sharp(list).length; if (count !== seen.at(-1)) seen.push(count) })
  assert.deepEqual(seen, [0, 1, 2, 3])
})
test('挪一点再停，还放得下的不换回去；挪到放不下了才换回去', async t => {
  const { page, pages, rest } = board(t)
  const kept = page('一直在', at(450, 350), 20), other = page('后来近的', at(620, 350), 20)
  await rest()
  assert.deepEqual(sharp([kept, other]), ['一直在'])
  kept.element.box = at(440, 350)
  pages.moved()
  await rest()
  assert.deepEqual(sharp([kept, other]), ['一直在'])
  assert.ok(!kept.told.includes(undefined))
  kept.element.box = at(280, 350)
  other.element.box = at(460, 350)
  pages.moved()
  await rest()
  assert.deepEqual(sharp([kept, other]), ['后来近的'])
})
test('出了窗口、缩回原大小、收走的，都放回原样', async t => {
  const { page, pages, state, rest } = board(t)
  const gone = page('出窗口', at(450, 350), 5), stays = page('留着', at(600, 350), 5), taken = page('收走', at(300, 350), 5)
  await rest()
  assert.deepEqual(sharp([gone, stays, taken]), ['出窗口', '留着', '收走'])
  gone.element.box = at(-400, 0)
  pages.moved()
  taken.remove()
  await rest()
  assert.deepEqual(sharp([gone, stays, taken]), ['留着'])
  state.zoom = .5
  pages.moved()
  await rest()
  assert.deepEqual(sharp([gone, stays, taken]), [])
})
test('一个网页答不上来，别的照换', async t => {
  const { page, rest } = board(t)
  const list = [page('不答', at(450, 350), 5, { silent: true }), page('别的', at(600, 350), 5)]
  await rest()
  assert.deepEqual(sharp(list), ['别的'])
})
test('网页说自己换好了，就碰它的框；说又有东西动起来了，再数一遍，放不下的换回去', async t => {
  const { page, touched, rest } = board(t)
  const one = page('一', at(450, 350), 5), two = page('二', at(600, 350), 5)
  await rest()
  assert.deepEqual(sharp([one, two]), ['一', '二'])
  two.moving = 300
  two.say()
  await rest()
  assert.deepEqual([sharp([one, two]), touched], [['一'], ['二']])
  one.remove()
  one.say()
  assert.deepEqual(touched, ['二'])
})
test('换好以后碰它那一层画板：挪一个看不出来的零头，再碰就挪回来，不越挪越远；不在画板里的不管', () => {
  const style = { transform: 'scale(4) translate(10px, 20px)' }, first = style.transform
  const element = { closest: selector => selector === '[data-renderer-world]' ? { style } : null }
  drawOnceMore(element)
  const [, hair] = style.transform.match(/^scale\(4\) translate\(10px, 20px\) translateX\(([\d.]+)px\)$/)
  assert.ok(hair > 0 && hair * 4 <= .01)
  drawOnceMore(element)
  assert.equal(style.transform, first)
  drawOnceMore({ closest: () => null })
})
test('有一个换了就画不动：全放回去，再一个个试，拖慢的那个从此不换，别的照换', async t => {
  const { page, pages, state, rest, run } = board(t)
  const list = [page('大块模糊', at(450, 350), 3), page('二', at(600, 350), 5), page('三', at(750, 350), 5)]
  state.pace = () => list[0].sharp ? 80 : 16.7
  await run(outlineRest + LOOK * (LOOKS - 1))
  assert.deepEqual(sharp(list), ['大块模糊', '二', '三'])
  await rest()
  assert.deepEqual(sharp(list), ['二', '三'])
  const asked = list[0].told.length
  for (let i = 0; i < 3; i++) { pages.moved(); await rest() }
  assert.deepEqual([sharp(list), list[0].told.length], [['二', '三'], asked])
})
test('放回去还是一样慢，说明不是因为它们（省电时一秒只画 30 帧）：都拿回来，以后也不再试', async t => {
  const { page, pages, state, rest } = board(t)
  const list = [page('一', at(450, 350), 5), page('二', at(600, 350), 5)]
  state.pace = () => 33.3
  await rest()
  assert.deepEqual(sharp(list), ['一', '二'])
  assert.equal(list[0].told.filter(most => most === undefined).length, 1)
  pages.moved()
  await rest()
  assert.equal(list[0].told.filter(most => most === undefined).length, 1)
  // 不省电了：又按平常的快慢来看。
  state.pace = () => 16.7
  pages.moved()
  await rest()
  state.pace = () => list[1].sharp ? 40 : 16.7
  pages.moved()
  await rest()
  assert.deepEqual(sharp(list), ['一'])
})
test('偶尔一帧很长、电脑忙一阵都不算慢：刚换好要重画一遍，窗口被挡住时一帧都不画', async t => {
  const { page, pages, state, rest } = board(t)
  const one = page('一', at(450, 350), 5)
  let count = 0
  state.pace = () => ++count % 9 ? 16.7 : 400
  await rest()
  const busy = state.now + outlineRest + LOOK * (LOOKS - 1)
  state.pace = () => state.now < busy ? 100 : 16.7
  pages.moved()
  await rest()
  assert.deepEqual([sharp([one]), one.told.includes(undefined)], [['一'], false])
})
test('试到一半画板又动了：停下来接着试，不会当它没事', async t => {
  const { page, pages, state, run, rest } = board(t)
  const list = [page('大块模糊', at(450, 350), 3), page('二', at(600, 350), 5)]
  state.pace = () => list[0].sharp ? 80 : 16.7
  while (!list[0].told.includes(undefined)) await run(100)
  while (!list[0].sharp) await run(100)
  pages.moved()
  await rest()
  assert.deepEqual(sharp(list), ['二'])
})
