import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { getShapeOutline } from '../renderer/shape-outline.js'
import { createConnectionContext, getConnectionGeometry } from '../renderer/geometry.js'
import { linePath, segmentDistance } from '../renderer/connection-path.js'
import { getHandDrawnContour } from '../renderer/hand-drawn.js'

// The hover and selection line the legacy editor draws, read 2026-12-03 from its public indicator
// path (isolated legacy, synthetic shapes; #376). Legacy writes four decimals.
const legacyHandDrawn = [
  ['rectangle', 300, 80, 's', 1, 'M 4 0 L 296 0 Q 300 0 300 4 L 300 76 Q 300 80 296 80 L 4 80 Q 0 80 0 76 L 0 4 Q 0 0 4 0'],
  ['rectangle', 200, 100, 'm', 2, 'M 14 0 L 186 0 Q 200 0 200 14 L 200 86 Q 200 100 186 100 L 14 100 Q 0 100 0 86 L 0 14 Q 0 0 14 0'],
  ['triangle', 200, 100, 'm', 1,
    'M 104.9497 4.9497 L 197.5251 97.5251 Q 200 100 196.5 100 L 3.5 100 Q 0 100 2.4749 97.5251 L 95.0503 4.9497 Q 100 0 104.9497 4.9497'],
  ['diamond', 12, 12, 's', 1, 'M 7.5 1.5 L 10.5 4.5 Q 12 6 10.5 7.5 L 7.5 10.5 Q 6 12 4.5 10.5 L 1.5 7.5 Q 0 6 1.5 4.5 L 4.5 1.5 Q 6 0 7.5 1.5'],
  ['arrow-right', 50, 50, 'xl', 1, 'M 7.75 8 L 23.25 8 Q 31 8 31 6 L 31 2 Q 31 0 35.75 6.25 L 45.25 18.75 Q 50 25 45.25 31.25 '
    + 'L 35.75 43.75 Q 31 50 31 48 L 31 44 Q 31 42 23.25 42 L 7.75 42 Q 0 42 0 33.5 L 0 16.5 Q 0 8 7.75 8'],
  ['octagon', 50, 50, 'l', 1, 'M 29.4194 1.8306 L 38.2583 5.4917 Q 42.6777 7.3223 44.5083 11.7417 L 48.1694 20.5806 Q 50 25 48.1694 29.4194 '
    + 'L 44.5083 38.2583 Q 42.6777 42.6777 38.2583 44.5083 L 29.4194 48.1694 Q 25 50 20.5806 48.1694 L 11.7417 44.5083 '
    + 'Q 7.3223 42.6777 5.4917 38.2583 L 1.8306 29.4194 Q 0 25 1.8306 20.5806 L 5.4917 11.7417 Q 7.3223 7.3223 11.7417 5.4917 '
    + 'L 20.5806 1.8306 Q 25 0 29.4194 1.8306'],
  ['star', 30, 20, 'xl', 1, 'M 16.156 1.6309 L 18.4681 4.8927 Q 19.6242 6.5236 22.2091 6.7851 L 27.3791 7.3081 Q 29.9641 7.5697 28.0936 8.8391 '
    + 'L 24.3525 11.3781 Q 22.482 12.6475 22.9236 14.4401 L 23.8067 18.0251 Q 24.2483 19.8176 21.9362 18.9713 L 17.3121 17.2787 '
    + 'Q 15 16.4324 12.6879 17.2787 L 8.0638 18.9713 Q 5.7517 19.8176 6.1933 18.0251 L 7.0764 14.4401 Q 7.518 12.6475 5.6475 11.3781 '
    + 'L 1.9064 8.8391 Q 0.0359 7.5697 2.6209 7.3081 L 7.7909 6.7851 Q 10.3758 6.5236 11.5319 4.8927 L 13.844 1.6309 Q 15 0 16.156 1.6309'],
  ['check-box', 50, 50, 'xl', 1, 'M 12.5 0 L 37.5 0 Q 50 0 50 12.5 L 50 37.5 Q 50 50 37.5 50 L 12.5 50 Q 0 50 0 37.5 L 0 12.5 Q 0 0 12.5 0 '
    + 'M 14.75 25.82 L 20.9 35.045 Q 22.95 38.12 26.7425 31.97 L 38.12 13.52'],
  ['x-box', 200, 100, 'm', 1, 'M 7 0 L 193 0 Q 200 0 200 7 L 200 93 Q 200 100 193 100 L 7 100 Q 0 100 0 93 L 0 7 Q 0 0 7 0 '
    + 'M 2.17 2.17 L 197.83 97.83 M 197.83 2.17 L 2.17 97.83'],
  ['x-box', 12, 12, 'xl', 2, 'M 3 0 L 9 0 Q 12 0 12 3 L 12 9 Q 12 12 9 12 L 3 12 Q 0 12 0 9 L 0 3 Q 0 0 3 0 M 12 12 L 0 0 M 0 12 L 12 0'],
  ['heart', 200, 100, 'm', 1, 'M 100 100 C 75 75 0 62.5 0 30 C 0 -8 92.5 -8 100 22.5 C 107.5 -8 200 -8 200 30 C 200 62.5 125 75 100 100'],
]
const words = d => d.replace(/ Z$/, '').match(/[MLQC]|-?\d+(?:\.\d+)?(?:e-?\d+)?/g).map(word => /[A-Z]/.test(word) ? word : Number(word))
function sameLine(mine, legacy, what, within = 6e-5) {
  const a = words(mine), b = words(legacy)
  assert.equal(a.filter(word => typeof word === 'string').join(''), b.filter(word => typeof word === 'string').join(''), `${what} 的写法`)
  assert.equal(a.length, b.length, what)
  a.forEach((word, i) => typeof word === 'number' && assert.ok(Math.abs(word - b[i]) <= within, `${what} 第 ${i} 个数：${word}，旧版 ${b[i]}`))
}
// How far a point is from a run of chords (closed: back to the first).
function gapTo(point, chords, closed = false) {
  const ends = closed ? [...chords, chords[0]] : chords
  return Math.min(...ends.slice(1).map((end, i) => segmentDistance(point, ends[i], end)))
}
const shape = (type, props) => ({
  id: 'shape:a', typeName: 'shape', type, parentId: 'page:page', index: 'a1',
  x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1, meta: {}, props,
})

test('手绘图形的蓝线和旧版一样：角是二次曲线，离角两倍笔宽乘角度比直角，不超过边长四分之一；叉往里缩 0.62 个笔宽', () => {
  for (const [geo, w, h, size, scale, legacy] of legacyHandDrawn) {
    const what = `${geo} ${w}×${h} ${size} ×${scale}`
    const outline = getShapeOutline(shape('geo', { geo, w, h, size, scale, dash: 'draw', fill: 'none', growY: 0 }))
    sameLine(outline.map(line => line.d).join(' '), legacy, what, geo === 'star' ? 1.5e-4 : 6e-5)
  }
})

test('三次曲线线条的蓝线就是这条曲线，手绘的也一样', () => {
  const zigzag = [[0, 0], [40, 60], [80, -60], [120, 60], [160, 0]]
  const points = Object.fromEntries(zigzag.map(([x, y], i) => [`a${i + 1}`, { id: `a${i + 1}`, index: `a${i + 1}`, x, y }]))
  const legacy = 'M 0 0 C 0 0 23.3333 72.5 40 60 C 56.6667 47.5 63.3333 -60 80 -60 C 96.6667 -60 103.3333 47.5 120 60 C 136.6667 72.5 160 0 160 0'
  for (const dash of ['solid', 'draw']) {
    const line = shape('line', { spline: 'cubic', size: 'xl', dash, points, color: 'black', scale: 1 })
    sameLine(getShapeOutline(line, getConnectionGeometry(line, createConnectionContext([line])))[0].d, legacy, dash)
  }
})

// Each piece of the curve against the chords that stand for it, where hits and bindings use them.
test('三次曲线线条转成的折线离曲线不到 0.025 个单位', () => {
  const at = (a, b, c, d, t) => {
    const [x, y] = ['x', 'y'].map(k => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t ** 2 * c[k] + t ** 3 * d[k])
    return { x, y }
  }
  for (const list of [[[0, 0], [100, -60], [200, 0]], [[0, 0], [400, -900], [-300, 500], [2000, 0]]]) {
    const path = linePath({ spline: 'cubic', points: Object.fromEntries(list.map(([x, y], i) => [`a${i}`, { index: `a${i}`, x, y }])) })
    const pieces = [...path.d.matchAll(/C(\S+),(\S+) (\S+),(\S+) (\S+),(\S+)/g)].map(m => m.slice(1).map(Number))
    let from = { x: list[0][0], y: list[0][1] }
    let worst = 0
    for (const [bx, by, cx, cy, x, y] of pieces) {
      const end = { x, y }
      for (let i = 0; i <= 400; i++) {
        const point = at(from, { x: bx, y: by }, { x: cx, y: cy }, end, i / 400)
        worst = Math.max(worst, gapTo(point, path.points))
      }
      from = end
    }
    assert.ok(worst <= .025, `离曲线最远 ${worst}`)
    assert.ok(worst > .005, `折线没有密到浪费：${worst}`)
  }
})

test('手绘图形的角再大，算外框用的折线也贴着画出的曲线：差不到 0.1，大图形按边长的 1/8192', () => {
  for (const [w, h, scale] of [[160, 100, 1], [2000, 1000, 4], [9000, 300, 8]]) {
    const { center, centerPath } = getHandDrawnContour(shape('geo', { geo: 'triangle', w, h, size: 'xl', scale, dash: 'draw', fill: 'none', growY: 0 }))
    const limit = Math.max(.1, Math.max(w, h) / 8192)
    const corners = [...centerPath.matchAll(/L(\S+),(\S+) Q(\S+),(\S+) (\S+),(\S+)/g)].map(m => m.slice(1).map(Number))
    let worst = 0
    for (const [ax, ay, vx, vy, bx, by] of corners) for (let i = 0; i <= 64; i++) {
      const t = i / 64
      const point = { x: (1 - t) ** 2 * ax + 2 * (1 - t) * t * vx + t * t * bx, y: (1 - t) ** 2 * ay + 2 * (1 - t) * t * vy + t * t * by }
      worst = Math.max(worst, gapTo(point, center, true))
    }
    assert.equal(corners.length, 3, `${w}×${h}`)
    assert.ok(worst <= limit, `${w}×${h} ×${scale}：离曲线最远 ${worst}，最多 ${limit}`)
  }
})
