import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { getStrokeGeometry, pointInShape } from '../renderer/geometry.js'

const shape = (type, scaleX = 1, scaleY = 1) => ({ type, props: {
  color: type === 'draw' ? 'black' : 'yellow', size: 'm', scale: 1, scaleX, scaleY,
  fill: 'none', dash: 'solid', isComplete: true, isPen: false,
  segments: [{ type: 'straight', path: b64Vecs.encodePoints([{ x: 0, y: 0, z: .5 }, { x: 200, y: 0, z: .5 }]) }],
} })
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

// What legacy measures (#378): a solid line by its centre, so a level one is 0 high; a
// marker by its outline, 1 + its width across.
for (const [type, thickness, outside] of [['draw', 0, 3], ['highlight', 27.88, 14]]) {
  test(`${type}：只缩中心线，纵向放大不改变线宽或点中范围`, () => {
    const before = shape(type), after = shape(type, 2, 2)
    near(getStrokeGeometry(before).bounds.h, thickness)
    near(getStrokeGeometry(after).bounds.h, thickness)
    assert.equal(pointInShape(after, { x: 200, y: 0 }), true)
    assert.equal(pointInShape(after, { x: 200, y: outside }), false)
    assert.deepEqual(after.props.segments, before.props.segments)
  })
  test(`${type}：反射后线宽与点中半径仍保持原值`, () => {
    const after = shape(type, -2, -2)
    near(getStrokeGeometry(after).bounds.h, thickness)
    assert.equal(pointInShape(after, { x: -200, y: 0 }), true)
    assert.equal(pointInShape(after, { x: -200, y: outside }), false)
  })
}

for (const type of ['draw', 'highlight']) for (const mode of ['resize_bounds', 'scale_shape']) test(`${type}/${mode}：命令仅改变笔迹轴倍率，编码、压力和线宽比例保持原样`, async () => {
  const { fixture, subject, scale } = await import('./scale-fixtures.mjs')
  const before = fixture(type, { scaleX: 1.5, scaleY: .5 })
  const result = scale(before, { x: -2, y: 1.5 }, { mode })
  const shape = result.snapshot.store[subject]
  assert.deepEqual([shape.x, shape.y, shape.props.scaleX, shape.props.scaleY, shape.props.scale], [300, 250, -3, .75, 1])
  assert.deepEqual(shape.props.segments, before.store[subject].props.segments)
})

test('scaleX/Y=1 的三份笔迹图鉴几何与改动前一致（精确到万分之一画布单位）', async () => {
  const { createHash } = await import('node:crypto')
  const { createStrokeGallery } = await import('./renderer-preview/stroke-fixtures.js')
  // Captured when #378 matched the legacy editor's geometry (checked point for point
  // against readings of the running legacy editor); a change here must be deliberate.
  // stroke-details moved with #390: a stylus start leans on its first stretch; then again
  // by at most 0.0003 units when the stylus width table went from 40 to 160 readings.
  // Numbers are rounded to 1e-4 canvas units before hashing: Apple-silicon
  // and Linux x64 V8 builds can differ in the last floating-point bit of
  // trigonometric helpers, which made the raw-byte hash pass locally but fail
  // in CI. 1e-4 units is far below any visible change in a stroke outline.
  const rounded = (_key, value) => typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value
  for (const [gallery, expected] of [
    ['stroke-styles', '90e37db8e3ec573d67a81b400f50c427676cce9d05600a5fd34f5c33840f386e'],
    ['stroke-details', 'dd201a13e85fd1090fc79d72e853e1499a85b52e6652dd7620e6f7a2fe9b1ebc'],
    ['stroke-highlights', '6e120dda47164a8258095bc56a757e9f633eca93ccc014eb710ae338559be988'],
  ]) {
    const shapes = Object.values(createStrokeGallery(gallery).snapshot.store).filter(s => ['draw', 'highlight'].includes(s.type))
    assert.equal(createHash('sha256').update(JSON.stringify(shapes.map(getStrokeGeometry).map(({ outline, outlines, decorations, ellipse, fill, bounds }) => ({ outline, outlines, decorations, ellipse, fill, bounds })), rounded)).digest('hex'), expected, gallery)
  }
})
