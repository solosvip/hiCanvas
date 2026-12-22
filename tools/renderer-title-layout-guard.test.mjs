import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTitleLayoutRoots } from './renderer-preview/title-layout-guard.mjs'

const box = { left: 100, top: 40, right: 260, bottom: 68 }
const quad = (left, top, right, bottom) => [left, top, right, top, right, bottom, left, bottom]
const layout = root => ({ type: 'Layout', data: { root } })

test('标题框以内的排版放行；整页排版和超出标题框的排版必须拦下', () => {
  assert.equal(checkTitleLayoutRoots([{ type: 'Paint' }, layout(quad(100, 40, 260, 68)), layout(quad(110, 44, 200, 60))], box), 2)
  assert.throws(() => checkTitleLayoutRoots([layout(quad(0, 0, 1280, 800))], box), /布局传播到标题以外/)
  assert.throws(() => checkTitleLayoutRoots([layout(quad(100, 40, 260, 68)), layout(quad(100, 40, 260, 90))], box), /布局传播到标题以外/)
})

test('没有排版记录、或记录说不出从哪里排起时，拒绝宣称隔离成功', () => {
  for (const records of [[], [{ type: 'Paint' }], [{ type: 'Layout' }], [{ type: 'Layout', data: {} }], [layout([0, 0, 1, 1])]]) {
    assert.throws(() => checkTitleLayoutRoots(records, box), /缺少标题布局证据|无法定位实际布局根/)
  }
})
