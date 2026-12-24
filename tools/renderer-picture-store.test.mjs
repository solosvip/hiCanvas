import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import { days, dropCopy, isStill, keepCopy, keptCopy, most, room, tidyCopies } from '../renderer/picture-store.js'
import { kept as keptNow } from './renderer-preview/pictures-smoke.mjs'

// The browser's cache as far as it is used here: found without what stands behind the question mark, the newest last.
const bare = url => url.split('?')[0]
class Shelf {
  entries = []
  async match(from, { ignoreSearch } = {}) {
    const url = from.url ?? from
    return this.entries.find(one => ignoreSearch ? bare(one.url) === bare(url) : one.url === url)?.response.clone()
  }
  async put(from, response) {
    if (this.full) throw new DOMException('full', 'QuotaExceededError')
    const url = from.url ?? from
    this.entries = [...this.entries.filter(one => one.url !== url), { url, response }]
  }
  async delete(from, { ignoreSearch } = {}) {
    const url = from.url ?? from
    this.entries = this.entries.filter(one => ignoreSearch ? bare(one.url) !== bare(url) : one.url !== url)
  }
  async keys() { return this.entries.map(({ url }) => ({ url })) }
}
const files = new Map(), asked = []
mock.timers.enable({ apis: ['setTimeout'] })
globalThis.location = { href: 'http://127.0.0.1:1/board' }
globalThis.fetch = async (source, { method, cache }) => {
  asked.push([method, cache])
  const length = files.get(new URL(source, globalThis.location.href).pathname)
  return new Response(null, length ? { headers: { 'content-length': String(length) } } : { status: 404 })
}
// It is opened once and then stands open: what is on the shelf now answers.
let shelf, opens = 0
const cache = Object.fromEntries(['match', 'put', 'delete', 'keys'].map(name => [name, (...all) => shelf[name](...all)]))
globalThis.caches = { open: async () => { opens++; return cache } }
const fresh = () => { shelf = new Shelf(); asked.length = 0; return shelf }
const made = (words = 'copy', more) => ({ own: 1536, copy: new Blob([words], { type: 'image/png' }), file: 5000, ...more })
const words = async kept => kept && [kept.own, await kept.copy.text(), kept.copy.type]

test('做好的小图存得住、按地址和大小找得回；页面给相对地址、后台线程给全的，是同一份（#809）', async () => {
  fresh()
  await keepCopy('http://127.0.0.1:1/c/1/assets/a%20b.png', 362, made())
  assert.deepEqual(await words(await keptCopy('/c/1/assets/a%20b.png', 362)), [1536, 'copy', 'image/png'])
  assert.equal((await keptCopy('/c/1/assets/a%20b.png', 362)).file, 5000, '原图多长也记着')
  assert.deepEqual(asked, [], '找的时候不去问服务：一千张都问一遍要好几秒')
  assert.equal(await keptCopy('/c/1/assets/a%20b.png', 512), null)
  assert.equal(await keptCopy('/c/1/assets/other.png', 362), null)
  await keepCopy('/c/1/assets/a%20b.png', 362, made('newer'))
  assert.equal(shelf.entries.length, 1, '同一份再存就换掉')
  await dropCopy('/c/1/assets/a%20b.png', 362)
  assert.equal(shelf.entries.length, 0)
  assert.equal(opens, 1, '打开一次就一直用着：里面存得越多，打开越慢')
})

test('原图还是不是那一张：长短变了、文件没了就不是；服务没起来、一时答不上就当还是（#809）', async t => {
  fresh()
  files.set('/assets/image.png', 5000)
  assert.equal(await isStill('/assets/image.png', 5000), true)
  assert.deepEqual(asked, [['HEAD', 'no-store']], '只问多长，不读它')
  files.set('/assets/image.png', 7000)
  assert.equal(await isStill('/assets/image.png', 5000), false)
  files.delete('/assets/image.png')
  assert.equal(await isStill('/assets/image.png', 5000), false)
  for (const answer of [async () => { throw new TypeError('Load failed') }, async () => new Response(null, { status: 503 })]) {
    t.mock.method(globalThis, 'fetch', answer)
    assert.equal(await isStill('/assets/image.png', 5000), true)
  }
})

test('直接写在画板里的图不存；没有这个存处、存满了、读不出来，都当没有（#809）', async () => {
  fresh()
  await keepCopy('data:image/png;base64,AAAA', 362, made())
  assert.equal(shelf.entries.length, 0)
  assert.equal(await keptCopy('data:image/png;base64,AAAA', 362), null)
  shelf.full = true
  await keepCopy('/a.png', 362, made())
  assert.equal(await keptCopy('/a.png', 362), null)
  const there = globalThis.caches, keepsNone = async store => {
    await Promise.all([store.keepCopy('/a.png', 362, made()), store.dropCopy('/a.png', 362), store.tidyCopies()])
    assert.equal(await store.keptCopy('/a.png', 362), null)
  }
  globalThis.caches = { open: async () => { throw new Error('gone') } }
  await keepsNone(await import('../renderer/picture-store.js?closed'))
  delete globalThis.caches
  await keepsNone(await import('../renderer/picture-store.js?none'))
  globalThis.caches = there
})

test('缓存一秒没有一点回音：告诉每一个等着的，晚到的回音照样给；有回音就接着等，不论一共等了多久（#809）', async () => {
  fresh()
  const late = [], came = {}, answer = {}, turned = () => new Promise(done => setImmediate(done))
  const pass = async ms => { for (let passed = 0; passed < ms; passed += 100) { mock.timers.tick(100); await turned() } }
  const ask = name => { keptCopy(name, 362, () => late.push(name)).then(async kept => { came[name] = await kept?.copy.text() }) }
  for (const name of ['/1.png', '/2.png', '/3.png', '/4.png']) await keepCopy(name, 362, made(name))
  const { match } = Shelf.prototype
  shelf.match = async (url, how) => {
    await new Promise(done => { answer[decodeURIComponent(url.split('/').at(-1))] = done })
    return match.call(shelf, url, how)
  }
  // A thousand at once are answered one after the other.
  for (const name of ['/1.png', '/2.png', '/3.png', '/4.png']) ask(name)
  for (const name of ['/1.png', '/2.png']) {
    await pass(900)
    answer[name]()
    await turned(); await turned()
    assert.equal(came[name], name)
  }
  await pass(900)
  assert.deepEqual(late, [])
  await pass(100)
  assert.deepEqual(late, ['/3.png', '/4.png'])
  answer['/3.png']()
  await turned(); await turned()
  assert.equal(came['/3.png'], '/3.png')
  await pass(3000)
  assert.deepEqual(late, ['/3.png', '/4.png'], '只说一次')
})

test('放了一个月的清掉，一共太大、太多的从最早的清起（#809）', async t => {
  fresh()
  const day = 864e5, names = () => shelf.entries.map(one => decodeURIComponent(bare(one.url).split('/').at(-1)))
  t.mock.timers.enable({ apis: ['Date'], now: 1000 * day })
  await keepCopy('/old.png', 362, made())
  t.mock.timers.setTime((1000 + days - 1) * day)
  await keepCopy('/new.png', 362, made())
  await tidyCopies()
  assert.deepEqual(names(), ['/old.png', '/new.png'])
  t.mock.timers.setTime((1000 + days) * day)
  await tidyCopies()
  assert.deepEqual(names(), ['/new.png'])
  const large = { ...made(), copy: { size: room / 2, type: 'image/png' } }
  shelf.put = async url => { shelf.entries.push({ url }) }
  for (const name of ['/1.png', '/2.png']) await keepCopy(name, 362, large)
  await tidyCopies()
  assert.deepEqual(names(), ['/1.png', '/2.png'], '刚好到上限的留着，更早的清掉')
  await keepCopy('/0.jpg', 362, made())
  const { url } = shelf.entries.at(-1)
  for (let i = 1; i < most; i++) shelf.entries.push({ url: url.replace('0.jpg', `${i}.jpg`) })
  await tidyCopies()
  assert.deepEqual([names().length, names()[0]], [most, '/0.jpg'], '留得越多，下次打开越慢')
})

test('真机检查只看一眼存着的小图时，什么都不写回去：应用这时正好存了新的，不会被刚读到的旧的盖掉（#918）', async () => {
  const run = script => (0, eval)(script)
  const source = '/c/1/assets/a.png', length = async () => (await keptCopy(source, 362)).file
  fresh()
  await keepCopy(source, 362, made())
  await run(keptNow(`({ headers, body }) => ({ headers: { ...headers, 'x-file': '1' }, body })`))
  assert.equal(await length(), 1, '要改的照改')
  const { match } = shelf
  shelf.match = async (...all) => { const answer = await match.apply(shelf, all); await keepCopy(source, 362, made()); return answer }
  const [seen] = await run(keptNow())
  delete shelf.match
  assert.equal(seen['x-file'], '1', '看到的是当时的')
  assert.equal(await length(), 5000)
})
