import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { mountSlidePage } from '../renderer/slide-page.js'

const settled = async () => { for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve)) }

// A board with one web page, and a place for it in the show whose elements only keep what they are given.
function show() {
  const store = createCanvasStore(), snapshot = createCanvasSnapshot(), place = []
  const page = Object.values(snapshot.store).find(record => record.typeName === 'page')
  snapshot.store['shape:page'] = {
    id: 'shape:page', typeName: 'shape', type: 'embed', parentId: page.id, index: 'a1', x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1,
    props: { w: 320, h: 180, url: 'data:text/html,<h1>one</h1>' }, meta: { cowartHtmlDraft: true },
  }
  store.loadStoreSnapshot(snapshot)
  const createElement = name => {
    const node = { tagName: name.toUpperCase(), style: {}, dataset: {}, heard: {}, remove() { place.splice(place.indexOf(node), 1) } }
    node.addEventListener = (kind, listener) => { node.heard[kind] = listener }
    return node
  }
  return { store, place, element: { ownerDocument: { createElement }, append: node => place.push(node) } }
}

// 2026-12-23 差点弄丢：排队那段里起了同名的变量，点页面就翻不了页，只有真机检查看得出（#854）。
test('放映时点页面上没人接的地方要翻页：告诉内容通道这是放映，点了就说往哪翻', async () => {
  const { store, place, element } = show(), turned = [], bound = []
  let press
  const page = mountSlidePage(element, {
    store, id: 'shape:page', title: '第 1 页', onUnhandledClick: direction => turned.push(direction),
    loadGeneratedFrame: async () => ({ attributes: { src: 'http://x.localhost:1/' }, dispose() {}, bind(iframe, options) {
      bound.push(options)
      return { subscribeNavigation(listener) { press = listener; return () => {} } }
    } }),
  })
  await settled()
  assert.deepEqual([place.length, place[0].tagName, place[0].title], [1, 'IFRAME', '第 1 页'])
  place[0].heard.load()
  assert.deepEqual(bound, [{ slides: true }])
  press('next'); press('previous')
  assert.deepEqual(turned, ['next', 'previous'])
  page.unmount()
})
