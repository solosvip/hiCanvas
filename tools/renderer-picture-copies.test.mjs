import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { atom } from '@tldraw/state'

// A worker that answers when told to, the addresses of the files it made, and copies kept from another day.
const workers = [], alive = new Set(), kept = new Map()
globalThis.Worker = class {
  constructor(address) { this.address = String(address); this.jobs = []; workers.push(this) }
  postMessage(job) { this.jobs.push(job) }
  terminate() { this.gone = true }
  answer(data) { this.onmessage({ data }) }
}
globalThis.location = { href: 'http://127.0.0.1:1/' }
let answered = null
globalThis.caches = { open: async () => ({
  async match(url) {
    await answered
    return kept.get(url) && new Response(kept.get(url), { headers: { 'content-type': 'image/png', 'x-own': '1536', 'x-file': '5000' } })
  },
  delete: async url => kept.delete(url),
}) }
globalThis.fetch = async () => new Response(null, { headers: { 'content-length': '5000' } })
let count = 0
URL.createObjectURL = file => { const url = `blob:${file}-${++count}`; alive.add(url); return url }
URL.revokeObjectURL = url => alive.delete(url)
const { drawingOwn, holdCopy, isOwnFile, madeCopy, making, ownSize, sizeFor, spoiltCopy, worthCopies } = await import('../renderer/picture-copies.js')
const { ownFile, sizeWanted } = await import('../renderer/fitted-picture.js')
const { ahead, createPictureScale } = await import('../renderer/picture-scale.js')
const looked = () => new Promise(done => setImmediate(() => setImmediate(done)))

test('小图至少是屏幕上所占点数的 1.7 倍，按半档进位，最小 128；接近原图大小就直接用原图（#809）', () => {
  for (const points of [90, 151, 220, 300, 640]) {
    const size = sizeFor(points)
    assert.ok(size >= points * 1.7 - 1 && size <= points * 1.7 * Math.SQRT2 + 1, `${points} → ${size}`)
  }
  assert.equal(sizeFor(1), 128)
  assert.deepEqual([sizeFor(200), sizeFor(210), sizeFor(300)], [362, 362, 512], '一档之内放大缩小不用重做')
  assert.equal(isOwnFile('/unknown.png', 1024, 1536), false)
  assert.equal(isOwnFile('/unknown.png', 1448, 1536), true)
})

test('动图、SVG、本来就小的图、别的网站上的图不缩（#809）', () => {
  const worth = more => worthCopies({ src: '/assets/a.png', w: 1536, h: 1024, mimeType: 'image/png', ...more })
  assert.equal(worth(), true)
  assert.equal(worth({ w: 300, h: 2000, mimeType: 'image/jpeg' }), true, '长图按长边算')
  assert.equal(worth({ src: 'data:image/png;base64,AAAA' }), true, '老画板里直接存在记录里的图')
  assert.equal(worth({ w: 383, h: 200 }), false)
  assert.equal(worth({ mimeType: 'image/gif', isAnimated: true }), false)
  assert.equal(worth({ mimeType: 'image/svg+xml' }), false)
  for (const src of ['https://example.com/a.png', '//example.com/a.png', '', null]) assert.equal(worth({ src }), false, String(src))
  assert.equal(worthCopies(undefined), false)
})

test('放大途中够清楚就不换，不够就换原图；缩小途中一概不换；停下来换成刚好的；离开窗口的只丢原图（#809）', () => {
  const isOwn = size => size > .75 * 1536, at = more => sizeWanted({ long: 200, moving: false, near: true, last: null, isOwn, ...more })
  assert.equal(at(), 362)
  assert.equal(at({ near: null }), 362, '还不知道在不在窗口里，先算出要多大')
  assert.equal(at({ long: 700 }), ownFile)
  assert.equal(at({ moving: 'in', last: 362, long: 362 }), 362)
  assert.equal(at({ moving: 'in', last: 362, long: 363 }), ownFile)
  assert.equal(at({ moving: 'out', last: 362, long: 700 }), 362, '缩小时进窗口的图很多，都去读原图会卡住')
  assert.equal(at({ moving: 'out', last: ownFile, long: 50 }), ownFile, '缩小途中不换成小的')
  for (const moving of ['in', 'out']) assert.equal(at({ moving }), 362, '缩放途中才进窗口、手上什么都没有的，直接要刚好的')
  assert.equal(at({ near: false, long: 100 }), 181, '没进过窗口的也先备一张小的，挪过去、缩小看全板时不空着')
  assert.equal(at({ near: false, long: 3000 }), 362, '放得很大时，窗口外的也只备小的')
  assert.equal(at({ near: false, long: 3000, isOwn: size => size > .75 * 400 }), ownFile, '本来就小的图直接用原图')
  assert.equal(at({ near: false, last: 724 }), 724, '离开窗口的留着手上的小图，回来就能用')
  assert.equal(at({ near: false, long: 3000, last: ownFile }), 362, '用着原图离开窗口的，换成小图')
  assert.equal(at({ near: false, last: ownFile, moving: 'out' }), ownFile, '还在缩放就先不动')
})

const png = (name, size = 1000) => ({ own: 1536, copy: { size, toString: () => name } })
const asked = one => one?.jobs.map(job => job.source.replace(/^.*\/(\w+)\.png$/, '$1')).join('')
test('同一张图同一个大小只做一次，几处一起用；一个线程一次一张，没活了就收掉（#809）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [a, again, larger, b] = [['/a.png', 362], ['/a.png', 362], ['/a.png', 724], ['/b.png', 362]].map(one => holdCopy(...one))
  assert.equal(a.file, again.file)
  assert.equal(a.file.get(), null, '先去找上次存下的')
  await looked()
  assert.equal(a.file.get(), making, '没有存下的，才说要做')
  assert.equal(madeCopy('/a.png', 362), null)
  const [worker] = workers
  assert.deepEqual(worker.jobs, [{ source: 'http://127.0.0.1:1/a.png', size: 362 }])
  assert.match(worker.address, /picture-worker\.js$/)
  worker.answer(png('a'))
  assert.match(a.file.get(), /^blob:a-/)
  assert.equal(madeCopy('/a.png', 362), a.file.get())
  assert.equal(ownSize('/a.png'), 1536)
  assert.deepEqual(worker.jobs.at(-1), { source: 'http://127.0.0.1:1/a.png', size: 724 }, '空出来接着做下一张')
  worker.answer({ own: 700 })
  assert.equal(larger.file.get(), '/a.png', '原图没比要的大多少，就用原图')
  assert.equal(isOwnFile('/a.png', 600, 1536), true, '画板上记的大小不对，以真的为准')
  worker.onerror()
  assert.equal(b.file.get(), '/b.png', '做不成就用原图')
  assert.equal(isOwnFile('/b.png', 128, 1536), true, '做不成的不再去做')
  assert.equal(workers.length, 1)
  t.mock.timers.tick(2000)
  assert.equal(worker.gone, true)
  // Let go by one, the other still has it; by both, it stays a minute for an undo or the way back, then its file goes.
  a.letGo()
  t.mock.timers.tick(120000)
  assert.equal(alive.size, 1)
  again.letGo()
  t.mock.timers.tick(59999)
  const back = holdCopy('/a.png', 362)
  assert.equal(back.file, a.file)
  t.mock.timers.tick(120000)
  assert.equal(alive.size, 1)
  for (const one of [back, larger, b]) one.letGo()
  t.mock.timers.tick(60000)
  assert.equal(alive.size, 0)
  assert.equal(madeCopy('/a.png', 362), null)
})

test('上次存下的直接拿来用，不起线程；坏了的丢掉重做一次，还坏就用原图（#809）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const before = workers.length, stands = 'http://127.0.0.1:1/picture-copies/1/362/%2Fkept.png'
  kept.set(stands, 'old')
  const one = holdCopy('/kept.png', 362)
  await looked()
  assert.match(one.file.get(), /^blob:/)
  assert.equal(ownSize('/kept.png'), 1536, '原图多大也是上次记下的')
  assert.equal(workers.length, before)
  spoiltCopy('/kept.png', 362)
  spoiltCopy('/kept.png', 362)
  assert.equal(one.file.get(), making)
  assert.equal(alive.size, 0)
  await looked()
  assert.equal(kept.has(stands), false)
  assert.equal(asked(workers.at(-1)), 'kept')
  workers.at(-1).answer(png('kept'))
  assert.match(one.file.get(), /^blob:kept-/)
  spoiltCopy('/kept.png', 362)
  assert.equal(one.file.get(), '/kept.png')
  one.letGo()
  t.mock.timers.tick(60000)
  assert.equal(alive.size, 0)
})

test('存着的先画出来，再一张一张去问原图换过没有：换过的重做，没人要了的不问（#809）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const answers = [], names = ['same', 'changed', 'gone'], place = name => `http://127.0.0.1:1/picture-copies/1/362/%2F${name}.png`
  t.mock.method(globalThis, 'fetch', source => new Promise(done => {
    answers.push([source, length => done(new Response(null, { headers: { 'content-length': String(length) } }))])
  }))
  for (const name of names) kept.set(place(name), name)
  const [same, changed, gone] = names.map(name => holdCopy(`/${name}.png`, 362))
  await looked()
  const drawn = [same, changed, gone].map(one => one.file.get())
  assert.ok(drawn.every(url => /^blob:/.test(url)), '一个都没答，三张都画出来了')
  assert.deepEqual(answers.map(([source]) => source), ['/same.png'], '一次只问一张')
  gone.letGo()
  t.mock.timers.tick(60000)
  answers[0][1](5000)
  await looked()
  assert.equal(same.file.get(), drawn[0])
  assert.equal(answers[1][0], '/changed.png')
  answers[1][1](7000)
  await looked()
  assert.equal(changed.file.get(), making)
  assert.equal(kept.has(place('changed')), false)
  workers.at(-1).answer(png('new'))
  assert.match(changed.file.get(), /^blob:new-/)
  assert.equal(answers.length, 2, '没人要了的那张不问')
  for (const one of [same, changed]) one.letGo()
  t.mock.timers.tick(60000)
  assert.equal(alive.size, 0)
})

test('浏览器的缓存一秒没回音：先画原图，小图照做；晚到的，还没轮到做就用上，做过了、不要了就算了（#809）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let answer
  answered = new Promise(done => { answer = done })
  const names = ['made', 'none', 'late', 'gone'], [made, none, late, gone] = names.map(name => holdCopy(`/${name}.png`, 362))
  for (const name of ['made', 'late', 'gone']) kept.set(`http://127.0.0.1:1/picture-copies/1/362/%2F${name}.png`, name)
  const pass = async ms => { for (let passed = 0; passed < ms; passed += 100) { t.mock.timers.tick(100); await looked() } }
  await pass(900)
  assert.equal(made.file.get(), null)
  await pass(100)
  assert.ok([made, none, late, gone].every(one => one.file.get() === making), '说了要做，画面就先用原图')
  const worker = workers.at(-1)
  assert.equal(asked(worker), 'made')
  gone.letGo()
  answer()
  answered = null
  await looked()
  assert.match(late.file.get(), /^blob:/, '还没轮到做，回音到了就用上')
  assert.equal(made.file.get(), making)
  worker.answer(png('anew'))
  assert.match(made.file.get(), /^blob:anew-/)
  assert.equal(asked(worker), 'madenone', '用上的、不要了的都不做')
  worker.answer(png('none'))
  for (const one of [made, none, late]) one.letGo()
  t.mock.timers.tick(60000)
  assert.equal(alive.size, 0)
})

test('轮到之前就不要了的不做，正找着就不要了的也不做；做到一半不要了的，做完一分钟后丢掉（#809）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const before = workers.length, [busy, waiting] = ['/1.png', '/2.png'].map(source => holdCopy(source, 362))
  await looked()
  waiting.letGo()
  holdCopy('/3.png', 362).letGo()
  await looked()
  busy.letGo()
  const worker = workers[before]
  worker.answer(png('one'))
  assert.equal(asked(worker), '1')
  assert.equal(alive.size, 1)
  t.mock.timers.tick(60000)
  assert.equal(alive.size, 0)
})

test('窗口外的图先备着：要用的都做完才轮到；进了窗口就插到前面；小图一共占够 50 MB 就不再备（#809）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const before = workers.length, now = () => asked(workers[before]), answer = (...made) => workers[before].answer(png(...made))
  const far = ['/a.png', '/b.png', '/c.png'].map(source => holdCopy(source, 128, true))
  assert.equal(now(), 'a', '空着的时候备一张')
  const near = ['/d.png', '/e.png'].map(source => holdCopy(source, 128))
  await looked()
  answer('a'); answer('d'); answer('e')
  assert.equal(now(), 'adeb', '要用的先做')
  const wanted = holdCopy('/c.png', 128), doing = holdCopy('/b.png', 128)
  assert.equal(doing.file.get(), making, '正在做的那张进了窗口，也说要做')
  await looked()
  answer('b')
  assert.equal(now(), 'adebc')
  answer('c', 60e6)
  const more = holdCopy('/f.png', 128, true)
  assert.equal(now(), 'adebc', '占够了就不再备')
  const last = holdCopy('/g.png', 128)
  await looked()
  assert.equal(now(), 'adebcg', '要用的照做')
  answer('g')
  for (const one of [...far, ...near, wanted, doing, more, last]) one.letGo()
  t.mock.timers.tick(60000)
  assert.equal(alive.size, 0)
  const again = holdCopy('/f.png', 128, true)
  assert.equal(asked(workers.at(-1)), 'f', '放掉以后又能备')
  workers.at(-1).answer(png('f'))
  again.letGo()
  t.mock.timers.tick(60000)
})

test('画面上还在读原图时不做小图，读完了才动手（#809）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const before = workers.length, over = ['/p.png', '/q.png'].map(drawingOwn), one = holdCopy('/p.png', 362)
  await looked()
  assert.equal(one.file.get(), making)
  over[0]()
  over[0]()
  assert.equal(workers.length, before, '说两遍也只算一张')
  over[1]()
  assert.equal(asked(workers.at(-1)), 'p')
  workers.at(-1).answer(png('p'))
  one.letGo()
  t.mock.timers.tick(60000)
})

test('放大途中按半档一跳、只往大里要，停下来才按实际大小算；换到别的屏幕也重算（#809）', t => {
  assert.equal(ahead(1), 1)
  assert.ok(Math.abs(ahead(1.1) - Math.SQRT2) < 1e-9)
  assert.ok(Math.abs(ahead(1.5) - 2) < 1e-9)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const camera = atom('camera', { x: 0, y: 0, z: 1 }), screens = []
  const window = { devicePixelRatio: 2, setTimeout: (...all) => setTimeout(...all), clearTimeout: timer => clearTimeout(timer), matchMedia: query => {
    const screen = { query, addEventListener: (_, heard) => { screen.heard = heard }, removeEventListener() { screen.heard = null } }
    screens.push(screen)
    return screen
  } }
  const { scale, dispose } = createPictureScale(camera, window), seen = []
  assert.deepEqual(scale.get(), { points: 2, moving: false })
  camera.set({ x: 50, y: 0, z: 1 })
  assert.deepEqual(scale.get(), { points: 2, moving: false }, '只平移不算')
  for (const z of [1.1, 1.2, 1.3, 1.5]) { camera.set({ x: 50, y: 0, z }); seen.push(scale.get()) }
  assert.equal(new Set(seen).size, 2, '半档之内是同一个答案，图不用跟着重算')
  assert.ok(seen.every(one => one.moving === 'in') && Math.abs(seen.at(-1).points - 4) < 1e-9)
  camera.set({ x: 50, y: 0, z: 1.49 })
  assert.equal(scale.get().moving, 'out')
  camera.set({ x: 50, y: 0, z: 1.5 })
  t.mock.timers.tick(120)
  assert.deepEqual(scale.get(), { points: 3, moving: false })
  window.devicePixelRatio = 1
  screens.at(-1).heard()
  assert.deepEqual(scale.get(), { points: 1.5, moving: false })
  assert.equal(screens.at(-1).query, '(resolution: 1dppx)')
  dispose()
  assert.equal(screens.at(-1).heard, null)
  camera.set({ x: 50, y: 0, z: 4 })
  assert.deepEqual(scale.get(), { points: 1.5, moving: false })
})
