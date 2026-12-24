import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { askOutside } from './webkit-requests.mjs'

const own = 'http://127.0.0.1:43405/', inside = `${RegExp.escape(own)}|data:`
// Stands in for a page and what is behind it in Playwright (webkit-page.mjs pageInside): what WebKit is told, by session, and
// which requests are announced at once, or wait to hear whether they are held. As there, the first route of the window and
// that of the page have it held, and WebKit refuses to be told the same twice, which Playwright itself passes over.
function fakePage(without = []) {
  const said = [], announced = [], waiting = [], routes = []
  const session = name => ({
    send: async (method, params) => {
      const one = [name, method.replace('Network.', ''), params.url ?? params.disabled]
      if (params.url && said.some(before => before.join() === one.join())) throw new Error('already exists')
      said.push(one)
    },
  })
  const hold = async one => {
    await one.send('Network.setResourceCachingDisabled', { disabled: true })
    await one.send('Network.addInterception', { url: '.*', stage: 'request', isRegex: true }).catch(() => {})
  }
  const delegate = {
    _session: session('起先'), _updateViewport() {}, _initializeSession: hold,
    _onRequestWillBeSent: (_session, event) => { waiting.push(event.request.url) },
    _onRequest: (_session, event, held) => { announced.push([event.request.url, held]) },
  }
  for (const name of without) delete delegate[name]
  const routed = whose => async (match, handler) => {
    const first = !routes.some(([before]) => before === whose)
    routes.push([whose, match, handler])
    if (first) await hold(delegate._session)
  }
  const context = { route: routed('窗口') }
  const playwright = { route: routed('页面'), _connection: { toImpl: () => ({ delegate, browserContext: { _options: {} } }) } }
  const asks = (...urls) => { for (const url of urls) delegate._onRequestWillBeSent(delegate._session, { request: { url } }) }
  return { opened: { context, playwright }, delegate, session, said, announced, waiting, routes, asks }
}
const heldBy = said => new RegExp(said.findLast(([, method]) => method === 'addInterception')[2])

test('检查的页面只有往外面去的请求才停下来问，读过的脚本留着；页面换了程序也照办（#918）', async () => {
  const fake = fakePage(), decide = () => {}
  await askOutside(fake.opened, inside, decide)
  assert.deepEqual(fake.routes.map(([whose, match, handler]) => [whose, match('随便'), handler]), [['窗口', true, decide]])
  await fake.delegate._initializeSession(fake.session('换过'))
  assert.deepEqual(fake.said.map(([name, method]) => [name, method]),
    ['起先', '换过'].flatMap(name => [[name, 'setResourceCachingDisabled'], [name, 'addInterception']]))
  assert.deepEqual(fake.said.filter(([, method]) => method === 'setResourceCachingDisabled').map(([, , disabled]) => disabled), [false, false])
  for (const [url, held] of [
    [`${own}src/main.jsx`, false], ['https://example.com/', true], ['http://127.0.0.1:434051/', true], [`https://example.com/?${own}`, true],
  ]) assert.equal(heldBy(fake.said).test(url), held, url)
})

test('不用停的请求一发出就报，和没人拦时一样；别的照 Playwright 原来的办法（#918）', async () => {
  const fake = fakePage()
  await askOutside(fake.opened, inside, () => {})
  fake.asks(`${own}a.js`, 'https://example.com/', 'data:image/png;base64,AA')
  fake.delegate._onRequestWillBeSent(fake.delegate._session, { request: { url: `${own}b.js` }, redirectResponse: {} })
  assert.deepEqual(fake.announced, [[`${own}a.js`, false]])
  assert.deepEqual(fake.waiting, ['https://example.com/', 'data:image/png;base64,AA', `${own}b.js`], '写在地址里的图不算请求，由它自己略过')
})

test('哪项检查自己再拦请求，页面自己的就也全停下来问，换了程序也一样（#918）', async () => {
  for (const whose of ['context', 'playwright']) {
    const fake = fakePage(), handler = () => {}
    await askOutside(fake.opened, inside, () => {})
    await fake.opened[whose].route(`${own}one.svg`, handler)
    assert.deepEqual(fake.routes[1].slice(1), [`${own}one.svg`, handler])
    assert.deepEqual(fake.said.slice(2, 4), [['起先', 'setResourceCachingDisabled', true], ['起先', 'addInterception', '.*']])
    await fake.delegate._initializeSession(fake.session('换过'))
    assert.deepEqual(fake.said.slice(-2), [['换过', 'setResourceCachingDisabled', true], ['换过', 'addInterception', '.*']])
    fake.asks(`${own}a.js`)
    assert.deepEqual([fake.announced, fake.waiting], [[], [`${own}a.js`]])
  }
})

test('两处同时要拦，只跟 WebKit 说一次：说第二次它当出错，那项检查就红（#918）', async () => {
  const fake = fakePage()
  await askOutside(fake.opened, inside, () => {})
  await Promise.all([fake.opened.playwright.route(() => true, () => {}), fake.opened.context.route(() => true, () => {})])
  assert.equal(fake.said.filter(([, , value]) => value === '.*').length, 1)
  assert.equal(fake.routes.length, 3)
})

test('Playwright 内部的写法变了，当场说清要照新版改哪个文件（#918）', async () => {
  for (const name of ['_initializeSession', '_onRequestWillBeSent', '_onRequest']) {
    await assert.rejects(askOutside(fakePage([name]).opened, inside, () => {}), /照新版改 tools\/webkit-requests\.mjs/, name)
  }
})
