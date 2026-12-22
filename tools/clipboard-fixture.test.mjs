import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCanvasSnapshot } from '../model/index.js'
import { isViewState } from '../server/protocol.mjs'
import { createBookmarkMediaFixture } from './renderer-preview/bookmark-media-fixtures.mjs'
import { createClipboardFixture } from './renderer-preview/clipboard-fixture.js'
import { createSlidesFixture, slidesFixtureCases } from './renderer-preview/slides-fixture.js'

test('剪贴板检查页存回去的视角服务端收得下，状态栏不会过一会儿冒出「操作失败」（#698）', () => {
  for (const empty of [false, true]) {
    // What the page sends: the fixture's view with the camera it has moved to.
    const sent = { ...createClipboardFixture({ empty }).viewState, camera: { x: 12, y: -8, z: 2 } }
    assert.ok(isViewState(sent), empty ? '目标画板' : '来源画板')
  }
})

test('预览页存回去的视角都带版本号：幻灯片、书签图片这两类夹具自己没写，也收得下（#698）', () => {
  // The page's own expression for what it saves, run as it is written.
  const page = readFileSync(new URL('./renderer-preview/main.js', import.meta.url), 'utf8')
  const [, expression] = page.match(/transport\.saveView\((\{[^()]*\})\)/)
  const saved = new Function('metadata', 'state', `return ${expression}`)
  const fixtures = [
    ...slidesFixtureCases.map(name => [`幻灯片 ${name}`, createSlidesFixture(createCanvasSnapshot(), name)]),
    ['书签图片', createBookmarkMediaFixture(createCanvasSnapshot())],
  ]
  for (const [label, { viewState }] of fixtures) assert.ok(isViewState(saved({ viewState }, { camera: { x: 12, y: -8, z: 2 } })), label)
})
