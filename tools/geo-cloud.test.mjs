import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { getShapeBounds, getShapeBox, getShapeContour, pointInShape, getHandDrawnContour } from '../renderer/geometry.js'
import { getGeoDashes } from '../renderer/geo-contours.js'

// The cloud is a ring of round bumps (#381, the look the user chose on 2026-12-04). Legacy's
// exact bumps are random and not readable from outside; how many bumps it draws, read from its
// drawn paths on 2026-12-04, follows the size and line size alone (the same for every id and
// scale). Dashed, legacy draws one path per bump.
const cloud = (w, h, id = 'shape:a', props = {}) => ({ id, typeName: 'shape', type: 'geo', x: 0, y: 0, rotation: 0, opacity: 1,
  props: { geo: 'cloud', w, h, growY: 0, scale: 1, size: 'm', fill: 'none', dash: 'solid', ...props } })
const IDS = ['shape:a', 'shape:b', 'shape:c', 'shape:cloud1', 'shape:S']
const SIZES = ['20x20', '50x50', '100x100', '150x60', '200x100', '100x200', '300x80', '400x400', '600x600', '1000x300',
  '410x410', '500x40', '40x500', '700x25', '800x150', '1000x1000']
const LEGACY_BUMPS = {
  s: [6, 6, 7, 8, 11, 11, 14, 26, 38, 47, 26, 27, 27, 58, 36, 63],
  m: [6, 6, 6, 7, 8, 8, 10, 18, 27, 34, 19, 27, 27, 58, 26, 45],
  l: [6, 6, 6, 7, 6, 6, 9, 13, 19, 24, 13, 27, 27, 58, 18, 32],
  xl: [6, 6, 6, 7, 6, 6, 9, 10, 15, 19, 10, 27, 27, 58, 14, 25],
}

// A dashed cloud is dashed bump by bump, as legacy's: one piece per bump, each joined at both ends.
test('云朵的鼓包个数和旧版一样：跟大小和线的粗细走，不跟编号和缩放走；虚线一个鼓包一段', () => {
  for (const [line, counts] of Object.entries(LEGACY_BUMPS)) SIZES.forEach((size, i) => {
    const [w, h] = size.split('x').map(Number)
    for (const [id, scale] of [['shape:a', 1], ['shape:b', 2], ['shape:c', 0.5]]) {
      const pieces = getGeoDashes(cloud(w, h, id, { dash: 'dashed', size: line, scale }))
      assert.equal(pieces.length, counts[i], `${line} ${size} ${id} ×${scale}`)
      assert.ok(pieces.every(piece => piece.ends.every(end => end === pieces[0].ends[0]) && piece.length > 0), `${line} ${size} 每段两头都接着`)
    }
  })
  // The same record changed in place: the outline and dashes follow, not what was kept before.
  const record = cloud(200, 100, 'shape:a', { size: 's', dash: 'dashed' }), thin = getShapeContour(record).path
  assert.equal(getGeoDashes(record).length, 11)
  record.props.size = 'xl'
  assert.notEqual(getShapeContour(record).path, thin, '换粗细就换鼓包')
  assert.equal(getGeoDashes(record).length, 6)
})

test('同一朵云每次画得一样，不同编号的云鼓包位置不一样', () => {
  for (const [w, h] of [[200, 100], [100, 100], [400, 400]]) {
    const paths = IDS.map(id => getShapeContour(cloud(w, h, id)).path)
    assert.equal(getShapeContour(cloud(w, h, 'shape:a')).path, paths[0], '新的记录、同一个编号')
    assert.equal(new Set(paths).size, IDS.length, `${w}x${h} 五个编号五种样子`)
  }
})

// Existing clouds keep their place and size: what is selected is the box, filled exactly.
test('云朵正好填满它的框，很扁、很窄、很小、很大的都画得出来', () => {
  for (const [w, h] of [[200, 100], [1, 1], [0.5, 300], [3000, 2], [5000, 5000], [13, 700], [91.7, 33.3]]) {
    const record = cloud(w, h), contour = getShapeContour(record), { outline } = contour
    assert.deepEqual(getShapeBox(record), { x: 0, y: 0, w, h })
    assert.deepEqual(getShapeBounds(record), { x: 0, y: 0, w, h }, `${w}x${h} 外框`)
    assert.ok(outline.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), `${w}x${h} 点都是数`)
    assert.ok(outline.every((p, i) => p.x !== outline[(i + 1) % outline.length].x || p.y !== outline[(i + 1) % outline.length].y), `${w}x${h} 相邻点重复`)
    assert.match(contour.path, /^M[^MLZ]+$/, `${w}x${h} 一笔曲线画完`)
    assert.ok(getGeoDashes(cloud(w, h, 'shape:a', { dash: 'dashed' })).length >= 6, `${w}x${h} 至少六个鼓包`)
    assert.ok(getHandDrawnContour(cloud(w, h, 'shape:a', { dash: 'draw' })).outline.every(p => Number.isFinite(p.x)), `${w}x${h} 手绘`)
  }
})

// Sample each cubic of the drawn path finely, to compare the outline that hits and snaps with it.
function drawnPoints(path) {
  const numbers = path.match(/-?\d*\.?\d+(?:e-?\d+)?/g).map(Number), points = []
  let from = numbers.slice(0, 2)
  for (let i = 2; i + 5 < numbers.length; i += 6) {
    const [c1, c2, to] = [numbers.slice(i, i + 2), numbers.slice(i + 2, i + 4), numbers.slice(i + 4, i + 6)]
    for (let k = 0; k < 64; k++) {
      const t = k / 64, u = 1 - t, at = n => u ** 3 * from[n] + 3 * u * u * t * c1[n] + 3 * u * t * t * c2[n] + t ** 3 * to[n]
      points.push({ x: at(0), y: at(1) })
    }
    from = to
  }
  return points
}

// How far a point is from a closed line through the given points.
function away({ x, y }, line) {
  return Math.min(...line.map((a, i) => {
    const b = line[(i + 1) % line.length], dx = b.x - a.x, dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy)
  }))
}

test('云朵的点中和吸附轮廓贴着画出来的鼓包，框的角上点不中', () => {
  for (const [w, h] of [[300, 180], [100, 200]]) {
    const record = cloud(w, h), { outline, path } = getShapeContour(record), drawn = drawnPoints(path)
    assert.ok(Math.max(...outline.map(point => away(point, drawn))) < 0.1, `${w}x${h} 轮廓离曲线`)
    assert.ok(Math.max(...drawn.map(point => away(point, outline))) < 0.1, `${w}x${h} 曲线离轮廓`)
    assert.equal(pointInShape(record, { x: w / 2, y: h / 2 }), false, '不填充：中间点不中')
    assert.equal(pointInShape(cloud(w, h, 'shape:a', { fill: 'solid' }), { x: w / 2, y: h / 2 }), true, '填充：中间点中')
  }
  // The box's corner lies between bumps, outside the cloud even when it is filled.
  assert.equal(pointInShape(cloud(300, 180, 'shape:a', { fill: 'solid' }), { x: 2, y: 2 }), false)
})
