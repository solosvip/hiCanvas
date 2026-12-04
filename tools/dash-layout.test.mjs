import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Geometry } from '../renderer/geo.js'
import { DASH_ENDS, dashLayout } from '../renderer/geo-metrics.js'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { createExportScene, serializeExportScene } from '../renderer/export-scene.js'

// What the legacy editor writes on each piece it draws dashed or dotted: the dash array, the
// offset and the piece. Read 2026-12-04 from its SVG (isolated legacy, synthetic shapes; #379).
const numbers = text => (text.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) || []).map(Number)
const close = (actual, expected, what, tolerance = 1e-9) => {
  assert.equal(actual.length, expected.length, what)
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= tolerance, `${what}: ${actual} ≠ ${expected}`))
}
const { open, joined, clear } = DASH_ENDS

test('每段单独排：短划瞄准两倍笔宽、点瞄准百分之一笔宽；转角处各伸出半个，叉从角往里让一个；太短的整段画', () => {
  for (const [length, size, dash, ends, array, offset] of [
    // Lines and arrows end open.
    [6, 's', 'dashed', [open, open], [6, 0], 0],
    [8, 's', 'dashed', [open, open], [2.6666666666666665, 2.6666666666666665], 0],
    [22, 's', 'dashed', [open, open], [7.333333333333333, 7.333333333333333], 0],
    [24, 's', 'dashed', [open, open], [4, 6], 0],
    [100, 'm', 'dashed', [open, open], [7.142857142857143, 8.333333333333334], 0],
    [4, 's', 'dotted', [open, open], [0.02, 3.98], 0],
    // 3.5 / 100 × 200 is a hair over 7: legacy fits one dot in 14, two in 16.
    [14, 'm', 'dotted', [open, open], [0.07, 13.93], 0],
    [16, 'm', 'dotted', [open, open], [0.04, 15.92], 0],
    [400, 'm', 'dotted', [open, open], [0.03508771929824561, 7.107142857142857], 0],
    // The sides of a shape meet at its corners.
    [10, 'm', 'dashed', [joined, joined], [12.5, 0], 1.25],
    [12, 'm', 'dashed', [joined, joined], [5, 5], 1.5],
    [30, 'm', 'dashed', [joined, joined], [12.333333333333332, 12.333333333333332], 3.5],
    [100, 'xl', 'dashed', [joined, joined], [20, 30], 10],
    [100, 'm', 'dotted', [joined, joined], [0.03572678571428571, 7.656525], 0.0175],
    // An x-box arm, from its corner to the middle of a 50 × 50 box.
    [Math.hypot(25, 25), 'l', 'dashed', [clear, joined], [10.311973892303818, 10.311973892303818], -8.838834764831844],
  ]) {
    const what = `${length} ${size} ${dash} ${ends}`, layout = dashLayout({ size, dash }, length, ends)
    close(layout.array, array, what, 1e-12)
    assert.ok(Math.abs(layout.offset - offset) < 1e-12, `${what} 偏移 ${layout.offset}`)
  }
  // Legacy writes "Infinity NaN" on a dotted run too short for one dot; the browser draws it plain.
  assert.equal(dashLayout({ size: 's', dash: 'dotted' }, 3), null)
  assert.equal(dashLayout({ size: 'm', dash: 'solid' }, 100), null)
})

const attributes = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]))
const drawn = (markup, kind) => [...markup.matchAll(new RegExp(`<path data-${kind}=""[^>]*>`, 'g'))].map(([tag]) => attributes(tag))
const geo = props => drawn(renderToStaticMarkup(createElement(Geometry, {
  shape: { type: 'geo', props: { scale: 1, fill: 'none', color: 'black', ...props } }, theme: 'light',
})), 'geo-stroke')
// Each legacy piece in turn, matched by its path (the star's points are fitted to a ten-thousandth,
// #278); curves allow for legacy's own lengths, a ten-thousandth off.
const same = (a, b) => a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) < 2e-4)
function matches(mine, legacy, what) {
  assert.equal(mine.length, legacy.length, `${what} 段数`)
  for (const [array, offset, d] of legacy) {
    const path = mine.find(piece => same(numbers(piece.d), numbers(d)))
    assert.ok(path, `${what} 没有这一段：${d}`)
    close(numbers(path['stroke-dasharray']), numbers(array), `${what} ${d}`, 1e-4)
    assert.ok(Math.abs(Number(path['stroke-dashoffset']) - Number(offset)) < 1e-4, `${what} ${d} 偏移`)
  }
}

test('图形分段排：椭圆两半、胶囊四段、心形四条曲线、叉四条臂、勾一条两段的线、星形每条边', () => {
  matches(geo({ geo: 'ellipse', w: 200, h: 100, size: 'm', dash: 'dashed' }), [
    ['7.330759731602571 7.788932214827732', '3.5', 'M 0 50 C 0 22.3858 44.7715 0 100 0 C 155.2285 0 200 22.3858 200 50'],
    ['7.330759731602573 7.788932214827733', '3.5', 'M 200 50 C 200 77.6142 155.2285 100 100 100 C 44.7715 100 0 77.6142 0 50'],
  ], '椭圆')
  // A square capsule's straight sides have no length; legacy writes them, nothing shows.
  matches(geo({ geo: 'oval', w: 50, h: 50, size: 'xl', dash: 'dashed' }), [
    ['32.72952464105288 32.72952464105288', '9.818857392315866', 'M 25 50 C 11.1929 50 0 38.8071 0 25 C 0 11.1929 11.1929 0 25 0'],
    ['32.72952464105288 32.72952464105288', '9.818857392315866', 'M 25 0 C 38.8071 0 50 11.1929 50 25 C 50 38.8071 38.8071 50 25 50'],
  ], '胶囊')
  matches(geo({ geo: 'heart', w: 200, h: 100, size: 'l', dash: 'dashed' }), [
    ['11.34659681813424 13.615916181761088', '5', 'M 100 100 C 75 75 0 62.5 0 30'],
    ['11.013105445165891 13.215726534199069', '5', 'M 0 30 C 0 -8 92.5 -8 100 22.5'],
    ['11.01310544516589 13.215726534199067', '5', 'M 100 22.5 C 107.5 -8 200 -8 200 30'],
    ['11.34659681813424 13.615916181761088', '5', 'M 200 30 C 200 62.5 125 75 100 100'],
  ], '心形')
  const side = ['10 15', '5'], arm = ['10.311973892303818 10.311973892303818', '-8.838834764831844']
  matches(geo({ geo: 'x-box', w: 50, h: 50, size: 'l', dash: 'dashed' }), [
    [...side, 'M 0 0 L 50 0'], [...side, 'M 50 0 L 50 50'], [...side, 'M 50 50 L 0 50'], [...side, 'M 0 50 L 0 0'],
    [...arm, 'M 0 0 L 25 25'], [...arm, 'M 50 50 L 25 25'], [...arm, 'M 50 0 L 25 25'], [...arm, 'M 0 50 L 25 25'],
  ], '带叉方框')
  matches(geo({ geo: 'check-box', w: 200, h: 100, size: 'm', dash: 'dotted' }), [
    ['0.03572053571428572 7.371660185185186', '0.0175', 'M 0 0 L 200 0'], ['0.03572678571428571 7.656525', '0.0175', 'M 200 0 L 200 100'],
    ['0.03572053571428572 7.371660185185186', '0.0175', 'M 200 100 L 0 100'], ['0.03572678571428571 7.656525', '0.0175', 'M 0 100 L 0 0'],
    ['0.03697877557350589 9.81170178550356', '0', 'M 79.5 51.64 L 95.9 76.24'],
    ['0.03613764377458307 8.218732698448035', '0.0175', 'M 95.9 76.24 L 126.24 27.04'],
  ], '带勾方框')
  const star = geo({ geo: 'star', w: 200, h: 100, size: 's', dash: 'dashed' })
  assert.equal(star.length, 10)
  matches(star.slice(0, 2), [
    ['4.073381300883866 4.88805756106064', '2', 'M 100 0 L 130.8277 32.6178'],
    ['4.0628296865149665 4.570683397329337', '2', 'M 130.8277 32.6178 L 199.7605 37.8483'],
  ], '星形')
})

const points = list => Object.fromEntries(list.map(([x, y], i) => [`a${i + 1}`, { id: `a${i + 1}`, index: `a${i + 1}`, x, y }]))
const exported = (type, props) => {
  const commands = [{ type: 'create_shape', id: 'shape:a', shapeType: type, props }]
  const scene = createExportScene(executeCanvasCommands(createCanvasSnapshot(), commands).snapshot)
  return drawn(serializeExportScene(scene, { width: 100, height: 100, bounds: { x: 0, y: 0, w: 100, h: 100 } }, { theme: 'light', renderToStaticMarkup }),
    'connection-body')
}
const bare = { arrowheadStart: 'none', arrowheadEnd: 'none' }

test('线逐段排、折线箭头逐条腿排（直着接下去的腿算一条），直的和弯的箭头整条排', () => {
  matches(exported('line', { spline: 'line', size: 'm', dash: 'dashed', points: points([[0, 0], [100, -60], [200, 0]]) }), [
    ['7.5074398685566255 8.57993127835043', '0', 'M 0 0 L 100 -60'], ['7.5074398685566255 8.57993127835043', '3.5', 'M 100 -60 L 200 0'],
  ], '折线')
  matches(exported('line', { spline: 'cubic', size: 's', dash: 'dotted', points: points([[0, 0], [100, -60], [200, 0]]) }), [
    ['0.020508302019952192 4.226907534183718', '0', 'M 0 0 C 0 0 58.3333 -60 100 -60'],
    ['0.0205083020199522 4.226907534183719', '0.01', 'M 100 -60 C 141.6667 -60 200 0 200 0'],
  ], '曲线')
  const arrow = props => exported('arrow', { start: { x: 0, y: 0 }, end: { x: 200, y: 0 }, bend: 0, size: 'm', ...bare, ...props })
  matches(arrow({ kind: 'elbow', end: { x: 200, y: 120 }, dash: 'dashed' }), [
    ['7.392857142857143 8.625', '0', 'M 0 0 L 100 0'], ['7.055555555555555 7.9375', '3.5', 'M 100 0 L 100 120'],
    ['7.392857142857143 8.625', '3.5', 'M 100 120 L 200 120'],
  ], '折线箭头')
  matches(arrow({ kind: 'elbow', dash: 'dashed' }), [['7.142857142857143 7.6923076923076925', '0', 'M 0 0 L 200 0']], '拉平的折线箭头')
  matches(arrow({ bend: 40, size: 's', dash: 'dashed' }), [['4.087395803502962 4.244603334406923', '0', 'M 0 0 C 56 53.3333 144 53.3333 200 0']], '弯箭头')
  matches(arrow({ end: { x: 500, y: 0 }, bend: -80, size: 'xl', dash: 'dotted' }), [
    ['0.10259257400345852 21.232559115755777', '0', 'M 0 0 C 149.6 -106.6667 350.4 -106.6667 500 0'],
  ], '长弯箭头点线')
  const [solid] = arrow({ dash: 'solid' })
  assert.equal(solid['stroke-dasharray'], undefined)
})
