import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { canvasCursor } from '../engine/index.js'
import { canvasCursorKinds, canvasCursorStyle } from '../renderer/index.js'
import { Hand, HandGrab, MousePointer, Move, MoveHorizontal, Plus, ZoomIn } from 'lucide'
import { RotateCorner } from '../renderer/icons.js'
import { cursorInk, cursorRim, cursorRimWidth, cursorShadow, cursorShadowBlur } from '../renderer/text-tokens.js'
import { selectionFixture, shape } from './selection-fixture.mjs'
import { cursorName } from './renderer-preview/cursor-name.mjs'

// Which cursor shows where, as the isolated legacy app has it (#302; 2026-12-03,
// C01-C19): its own pictures for every canvas cursor, resize and turn cursors at any
// angle. A cursor is read the way the native checks read the canvas.
const seen = state => cursorName(canvasCursorStyle(canvasCursor(state)))
const turn = (origin, angle, [x, y]) => [origin[0] + x * Math.cos(angle) - y * Math.sin(angle), origin[1] + x * Math.sin(angle) + y * Math.cos(angle)]

test('选中时：角和边是改大小，角外是旋转；跟着对象转到任何角度，不取最近的四个方向', async () => {
  const f = await selectionFixture([shape('a', 100, 100), shape('r', 400, 300, { rotation: Math.PI / 6 })])
  try {
    const at = (x, y) => { f.pointer('move', x, y, { buttons: 0 }); return seen(f.state()) }
    await f.click(140, 130)
    assert.deepEqual([[100, 100], [180, 100], [180, 160], [100, 160], [140, 100], [180, 130], [140, 160], [100, 130]].map(p => at(...p)),
      ['resize 45', 'resize 135', 'resize 45', 'resize 135', 'resize 90', 'resize 0', 'resize 90', 'resize 0'])
    assert.deepEqual([[93, 93], [187, 93], [187, 167], [93, 167]].map(p => at(...p)), ['rotate 0', 'rotate 90', 'rotate 180', 'rotate 270'])
    assert.deepEqual([at(140, 130), at(400, 500)], ['default', 'default'], '里面、外面都是箭头')
    const origin = [400, 300], angle = Math.PI / 6
    await f.click(...turn(origin, angle, [40, 30]))
    assert.deepEqual([[0, 0], [80, 0], [40, 0], [-7, -7], [87, -7]].map(p => at(...turn(origin, angle, p))), ['resize 75', 'resize 165', 'resize 120', 'rotate 30', 'rotate 120'])
  } finally { f.close() }
})

test('拖着旋转时光标跟着转；拖着改大小时不变；拖着对象时是移动，松手、取消收回', async () => {
  const f = await selectionFixture([shape('a', 100, 100)])
  try {
    await f.click(140, 130)
    f.pointer('move', 187, 93, { buttons: 0 }); assert.equal(seen(f.state()), 'rotate 90')
    f.pointer('down', 187, 93)
    const turns = []
    for (const [x, y] of [[200, 110], [210, 130], [205, 160]]) { f.pointer('move', x, y); turns.push([seen(f.state()), `rotate ${Math.round(90 + f.state().selectionRotation * 180 / Math.PI)}`]) }
    for (const [now, expected] of turns) assert.equal(now, expected)
    assert.ok(new Set(turns.map(([now]) => now)).size === 3, '每一步都跟着转')
    await f.pointer('up', 205, 160)
    const g = await selectionFixture([shape('a', 100, 100)])
    try {
      await g.click(140, 130)
      g.pointer('move', 180, 160, { buttons: 0 }); g.pointer('down', 180, 160)
      for (const [x, y] of [[200, 180], [230, 200]]) { g.pointer('move', x, y); assert.equal(seen(g.state()), 'resize 45') }
      await g.pointer('up', 230, 200)
      g.pointer('move', 150, 140, { buttons: 0 }); g.pointer('down', 150, 140); assert.equal(seen(g.state()), 'default', '按住还没动')
      g.pointer('move', 170, 150); assert.equal(seen(g.state()), 'move')
      await g.pointer('up', 170, 150); assert.equal(seen(g.state()), 'default', '松手')
      g.pointer('down', 170, 150); g.pointer('move', 200, 170); assert.equal(seen(g.state()), 'move')
      g.input({ type: 'key_down', key: 'Escape' }); assert.equal(seen(g.state()), 'default', '取消')
      await g.pointer('up', 200, 170)
    } finally { g.close() }
  } finally { f.close() }
})

test('工具的光标：画东西的都是十字，抓手张开、拖动时握住，放大镜；选择工具看指针下面是什么', () => {
  const state = (extra = {}) => ({ toolId: 'select', temporaryTool: null, mode: 'idle', handleCursor: null, cursorRotation: 0, ...extra })
  for (const toolId of ['draw', 'highlight', 'eraser', 'text', 'note', 'arrow', 'line', 'geo', 'frame', 'laser', 'annotation']) assert.deepEqual(canvasCursor(state({ toolId })), { kind: 'cross', rotation: 0 }, toolId)
  assert.equal(canvasCursor(state({ toolId: 'hand' })).kind, 'grab')
  assert.equal(canvasCursor(state({ temporaryTool: 'hand' })).kind, 'grab', '按住空格')
  assert.equal(canvasCursor(state({ toolId: 'hand', mode: 'panning' })).kind, 'grabbing')
  assert.equal(canvasCursor(state({ temporaryTool: 'zoom' })).kind, 'zoom')
  assert.deepEqual(canvasCursor(state()), { kind: 'default', rotation: 0 })
  assert.deepEqual(['resize', 'rotate'].map(handleCursor => canvasCursor(state({ handleCursor, cursorRotation: 1 }))), ['resize', 'rotate'].map(kind => ({ kind, rotation: 1 })))
  assert.deepEqual(canvasCursor(state({ handleCursor: 'grab', cursorRotation: 1 })), { kind: 'grab', rotation: 0 }, '不会转的不带角度')
  assert.equal(canvasCursor(state({ toolId: 'draw', handleCursor: 'text' })).kind, 'cross', '别的工具不看指针下面')
})

test('光标图：每张都是 Lucide 的图标按 24 像素原大，加白边和 Mac 光标的淡投影；改大小只用一张两头箭头，转到任何角度；换不了图时退回系统光标', () => {
  const parse = style => {
    const [, data, x, y, fallback] = /^url\("data:image\/svg\+xml,([^"]+)"\) ([\d.]+) ([\d.]+), ([a-z-]+)$/.exec(style)
    const svg = decodeURIComponent(data), root = new DOMParser({ onError: (level, message) => { throw new Error(message) } }).parseFromString(svg, 'image/svg+xml').documentElement
    return { svg, root, hot: [Number(x), Number(y)], fallback }
  }
  const icons = { default: MousePointer, resize: MoveHorizontal, rotate: RotateCorner, move: Move, cross: Plus, zoom: ZoomIn, grab: Hand, grabbing: HandGrab }
  const drawn = canvasCursorKinds.filter(kind => !['text', 'pointer'].includes(kind))
  assert.deepEqual(drawn, Object.keys(icons))
  for (const kind of drawn) {
    const style = canvasCursorStyle({ kind }), { svg, root, hot, fallback } = parse(style)
    assert.deepEqual([root.getAttribute('width'), root.getAttribute('height'), root.getAttribute('data-cursor')], ['32', '32', kind], kind)
    // The icon itself at 24 px, on whole pixels, in the middle of the square: a rim of it
    // in light first, then its own lines in ink, each element exactly as Lucide has it.
    const place = [...root.getElementsByTagName('g')].find(g => /^translate/.test(g.getAttribute('transform') || ''))
    assert.equal(place.getAttribute('transform'), 'translate(4 4)', kind)
    const [rim, body] = [...place.childNodes].filter(node => node.nodeType === 1)
    assert.deepEqual([rim.getAttribute('stroke'), Number(rim.getAttribute('stroke-width')), body.getAttribute('stroke'), body.getAttribute('stroke-width'), body.getAttribute('stroke-linecap'), body.getAttribute('stroke-linejoin')], [cursorRim, 2 + 2 * cursorRimWidth, cursorInk, '2', 'round', 'round'], kind)
    for (const group of [rim, body]) assert.deepEqual([...group.childNodes].filter(node => node.nodeType === 1).map(node => [node.tagName, Object.fromEntries([...node.attributes].map(a => [a.name, a.value]))]), icons[kind].map(([tag, attributes]) => [tag, Object.fromEntries(Object.entries(attributes).map(([k, v]) => [k, String(v)]))]), `${kind} 用的是 Lucide 的原图`)
    assert.match(svg, new RegExp(`stdDeviation="${cursorShadowBlur}" flood-color="${cursorShadow.slice(0, 7)}" flood-opacity="0.451"`), `${kind} 的投影是 Mac 光标的`)
    assert.ok(hot.every(v => v >= 0 && v < 32), kind)
    assert.equal(/[()' ]/.test(style.slice(4, style.indexOf('")'))), false, `${kind} 图里的括号、引号和空格都转义了，CSS 读成一个值`)
    assert.equal(cursorName(style), kind === 'resize' || kind === 'rotate' ? `${kind} 0` : kind)
    assert.equal(canvasCursorStyle({ kind }), style, '同一个光标只生成一次')
    assert.ok(fallback, kind)
  }
  assert.deepEqual(['default', 'zoom', 'resize', 'rotate'].map(kind => parse(canvasCursorStyle({ kind })).hot), [[7, 7], [15, 15], [16, 16], [16, 16]], '箭头尖、镜片中心、正中')
  assert.deepEqual(['default', 'zoom', 'grab'].map(kind => parse(canvasCursorStyle({ kind })).root.getElementsByTagName('g')[4].getAttribute('fill')), [cursorInk, 'none', 'none'], '只有箭头是实心的，别的都是 Lucide 的线')
  const degrees = d => d * Math.PI / 180
  assert.deepEqual([0, 30, 45, 90, 120, 135, 179].map(d => parse(canvasCursorStyle({ kind: 'resize', rotation: degrees(d) })).fallback), ['ew-resize', 'nwse-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'nesw-resize', 'ew-resize'])
  assert.match(parse(canvasCursorStyle({ kind: 'rotate', rotation: degrees(-30) })).svg, /rotate\(330 16 16\)/)
  assert.equal(cursorName(canvasCursorStyle({ kind: 'rotate', rotation: degrees(120.04) })), 'rotate 120')
  assert.equal(cursorName(canvasCursorStyle({ kind: 'move', rotation: 2 })), 'move', '不会转的不转')
  assert.deepEqual(['text', 'pointer'].map(kind => canvasCursorStyle({ kind })), ['text', 'pointer'], '文字和链接用系统光标')
  assert.throws(() => canvasCursorStyle({ kind: 'crosshair' }), { code: 'cursor', detail: /^No canvas cursor is called/ })
})

test('自己补画的图标照 Lucide 的规范：24 格里离边至少 1，线条的端点和拐点都在整数格上，转的光标以格子中心为中心', () => {
  // Every end and corner of its lines: m pairs are relative, M and the arc's end absolute.
  const points = []
  for (const [tag, { d }] of RotateCorner) {
    assert.equal(tag, 'path')
    let at = [0, 0]
    for (const [, command, rest] of d.matchAll(/([MmA])([^MmA]*)/g)) {
      const values = rest.match(/-?\d*\.?\d+/g).map(Number), step = command === 'A' ? 7 : 2
      for (let i = 0; i < values.length; i += step) {
        const [x, y] = values.slice(i + step - 2, i + step)
        at = command === 'm' ? [at[0] + x, at[1] + y] : [x, y]
        points.push(at)
      }
    }
  }
  for (const [x, y] of points) {
    assert.ok(x >= 1 && x <= 23 && y >= 1 && y <= 23, `${x},${y} 离边至少 1`)
    assert.ok(Number.isInteger(x) && Number.isInteger(y), `${x},${y} 在整数格上`)
  }
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  assert.deepEqual([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], [12, 12])
})
