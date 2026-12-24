import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { barKind, orderedColours, styledParts } from '../ui/studio/bar-model.js'
import { barPlace } from '../ui/studio/bar-place.js'

// #948: the bar over what is chosen in the studio interface. Which one there is, what it offers and
// where it stands; presses, keys and looks in a real window are studio-bar-steps'.
const one = (type, extra = {}) => ({ id: `shape:${type}`, type, written: false, editable: true, ...extra })
const media = (kind, extra = {}) => ({ id: `shape:${kind}`, kind, editable: true, cropping: false, alt: null, ...extra })

test('哪种选中出哪一条：图形和文字一条，图片、裁剪、描述、视频、网页、幻灯片各一条，几样一起一条', () => {
  assert.equal(barKind(null, null), null)
  assert.equal(barKind([], null), null)
  for (const type of ['geo', 'arrow', 'line', 'draw', 'highlight', 'text', 'note']) assert.equal(barKind([one(type)], null), 'styled', type)
  assert.equal(barKind([one('image')], media('image')), 'image')
  assert.equal(barKind([one('image')], media('image', { cropping: true })), 'crop')
  assert.equal(barKind([one('image')], media('image', { alt: '' })), 'alt', '正在写描述：哪怕写的还是空的')
  assert.equal(barKind([one('video')], media('video')), 'video')
  assert.equal(barKind([one('embed')], media('web')), 'page')
  assert.equal(barKind([one('frame')], media('film')), 'page')
  assert.equal(barKind([one('slides')], media('slides', { editable: false })), 'slides', '锁着的幻灯片照出')
  assert.equal(barKind([one('image', { editable: false })], media('image', { editable: false })), null)
  assert.equal(barKind([one('geo', { editable: false })], null), null)
  assert.equal(barKind([one('frame')], null), 'frame')
  assert.equal(barKind([one('group')], null), 'group')
  assert.equal(barKind([one('bookmark')], null), 'other')
  assert.equal(barKind([one('geo'), one('image')], null), 'many')
  assert.equal(barKind([one('frame')], null, { id: 'shape:frame' }), 'ai', '空的 AI 框不是普通画框')
  assert.equal(barKind([one('slides')], media('slides'), { id: 'shape:slides', kind: 'slides' }), 'ai', '还没有页的幻灯片先写要做什么')
})

test('图形、线、画笔、文字各有哪几样样式；图形里有字的多字体和对齐，粗细照旧是那四个点', () => {
  const has = (type, written) => Object.entries(styledParts(type, written)).filter(([, on]) => on).map(([part]) => part)
  assert.deepEqual(has('geo', false), ['fill', 'dash', 'shape'])
  assert.deepEqual(has('geo', true), ['fill', 'dash', 'words', 'align', 'upDown', 'shape'])
  assert.deepEqual(has('text', false), ['words', 'sizeMenu', 'align'])
  assert.deepEqual(has('note', true), ['words', 'sizeMenu', 'align', 'upDown'])
  assert.deepEqual(has('arrow', false), ['fill', 'dash', 'arrow'])
  assert.deepEqual(has('arrow', true), ['fill', 'dash', 'words', 'arrow'])
  assert.deepEqual(has('line', false), ['dash', 'spline'])
  assert.deepEqual(has('draw', false), ['fill', 'dash'])
  assert.deepEqual(has('highlight', false), [])
})

test('颜色照原型排：先八个，浅的四个在下面；多出来没见过的放最后', () => {
  // As the editing layer lists them.
  const listed = ['black', 'grey', 'light-violet', 'violet', 'blue', 'light-blue', 'yellow', 'orange', 'green', 'light-green', 'light-red', 'red', 'white']
  assert.deepEqual(orderedColours(listed), ['black', 'grey', 'red', 'orange', 'yellow', 'green', 'blue', 'violet',
    'light-red', 'light-green', 'light-blue', 'light-violet', 'white'])
  assert.deepEqual(orderedColours(['red', 'black']), ['black', 'red'])
})

const view = { w: 1280, h: 800 }, bar = { w: 300, h: 40 }
const spacing = { edge: 12, gap: 14, top: 56, foot: 72 }
const at = (box, extra = {}) => barPlace(box, bar, view, { ...spacing, ...extra })

test('放在哪：上面居中；上面放不下到下面；左右不出屏幕；画框的名字让开', () => {
  assert.deepEqual(at({ x: 500, y: 300, w: 200, h: 100 }), { x: 450, y: 246 })
  assert.deepEqual(at({ x: 500, y: 300, w: 200, h: 100 }, { name: 24 }), { x: 450, y: 222 })
  assert.deepEqual(at({ x: 500, y: 60, w: 200, h: 100 }), { x: 450, y: 174 }, '上面不够：到下面')
  assert.deepEqual(at({ x: 2, y: 300, w: 40, h: 40 }).x, 12, '左边不出屏幕')
  assert.deepEqual(at({ x: 1250, y: 300, w: 40, h: 40 }).x, 1280 - 300 - 12, '右边不出屏幕')
  assert.deepEqual(at({ x: 500.4, y: 300.6, w: 201, h: 100 }), { x: 451, y: 247 }, '整像素')
})

test('放在哪：盖满屏幕时贴着顶；长高了往上长；整个出屏就没有', () => {
  assert.deepEqual(at({ x: 0, y: -100, w: 1280, h: 1100 }), { x: 490, y: 56 })
  const tall = barPlace({ x: 500, y: 300, w: 200, h: 100 }, { w: 300, h: 120 }, view, spacing)
  assert.equal(tall.y + 120, 286, '下边对着框不动')
  assert.equal(at({ x: 500, y: 650, w: 200, h: 100 }).y, 596, '靠底的东西照样在上面')
  for (const box of [{ x: 1280, y: 300, w: 10, h: 10 }, { x: -50, y: 300, w: 50, h: 10 }, { x: 500, y: 800, w: 10, h: 10 }, { x: 500, y: -20, w: 10, h: 20 }]) {
    assert.equal(at(box), null, JSON.stringify(box))
  }
})
