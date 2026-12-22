import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { isViewState } from '../server/protocol.mjs'
import { createClipboardFixture } from './renderer-preview/clipboard-fixture.js'

test('剪贴板检查页存回去的视角服务端收得下，状态栏不会过一会儿冒出「操作失败」（#698）', () => {
  for (const empty of [false, true]) {
    // What the page sends: the fixture's view with the camera it has moved to.
    const sent = { ...createClipboardFixture({ empty }).viewState, camera: { x: 12, y: -8, z: 2 } }
    assert.ok(isViewState(sent), empty ? '目标画板' : '来源画板')
  }
})
