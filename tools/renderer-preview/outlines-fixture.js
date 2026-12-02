import { createCanvasSnapshot } from '../../model/index.js'
import { executeCanvasCommands } from '../../engine/index.js'

const pictureSource = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="100%" height="100%" fill="#cc8800"/></svg>')}`
const word = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

// Anchor, whether it is a spot ('exact': reached), and where the arrow begins.
export const anchors = [[0, true], [.015, true], [.035, true], [.04, true], [.05, true], [.055, true], [.08, true], [.5, true], [.5, false], [.5, 'exact'], [.5, true, [300, 100], [10, 0]]]

// The board the legacy readings of 2026-11-30 were taken on, with one of every
// kind. Places are whole pixels at 100%, so a line is read without its blur.
export function createOutlinesFixture(name = 'board') {
  const commands = [], shape = (id, shapeType, x, y, props, rest) => commands.push({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...rest })
  const solid = (id, x, y, props, rest) => shape(id, 'geo', x, y, { w: 160, h: 100, dash: 'solid', fill: 'solid', ...props }, rest)
  const picture = (id, x, y, w, h, rest, props) => {
    if (!commands.some(command => command.record?.typeName === 'asset')) commands.push({ type: 'put', record: { id: 'asset:picture', typeName: 'asset', type: 'image', meta: {}, props: { name: 'p', src: pictureSource, w: 160, h: 120, mimeType: 'image/svg+xml', isAnimated: false } } })
    commands.push({ type: 'put', record: { id: `shape:${id}`, typeName: 'shape', type: 'image', parentId: 'page:page', index: 'a8', x, y, rotation: 0, isLocked: false, opacity: 1, meta: {}, props: { w, h, assetId: 'asset:picture', playing: false, url: '', crop: null, flipX: false, flipY: false, altText: '', ...props }, ...rest } })
  }
  if (name === 'board') {
    solid('rect', 120, 120); solid('ell', 340, 120, { geo: 'ellipse' }); solid('star', 560, 120, { geo: 'star' })
    shape('arrow', 'arrow', 120, 280, { start: { x: 0, y: 0 }, end: { x: 160, y: 60 }, bend: 30, dash: 'solid', richText: word('Lab') })
    shape('frame', 'frame', 340, 300, { w: 220, h: 160, name: 'F' })
    solid('kid', 20, 30, { w: 60, h: 50 }, { parentId: 'shape:frame' })
    picture('img', 620, 300, 160, 120)
    shape('text', 'text', 620, 480, { size: 'xl', font: 'sans', richText: word('Text') })
    solid('tilt', 900, 140, {}, { rotation: Math.PI / 6 }); solid('locked', 120, 520)
    shape('line', 'line', 340, 520, { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 60 } } })
    shape('note', 'note', 900, 360, {})
    commands.push({ type: 'toggle_lock', ids: ['shape:locked'] })
  } else if (name === 'edges') {
    solid('a', 100, 100); solid('b', 260, 100); solid('c', 100, 300)
  } else if (name === 'groups') {
    solid('a', 100, 100); solid('b', 320, 100, { geo: 'ellipse' }); solid('c', 100, 400)
    commands.push({ type: 'group_shapes', ids: ['shape:a', 'shape:b'], groupId: 'shape:g' })
  } else if (name === 'bound') {
    solid('from', 100, 100); solid('to', 500, 260)
    shape('link', 'arrow', 0, 0, { start: { x: 180, y: 150 }, end: { x: 580, y: 310 }, dash: 'solid' })
    for (const [terminal, target] of [['start', 'from'], ['end', 'to']]) commands.push({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:link', toId: `shape:${target}`, meta: {}, props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none' } } })
  } else if (name === 'handles') {
    // Each where the readings had it, a board apart.
    const at = k => 300 + k * 1000
    solid('0', at(0), 200, { w: 200, h: 160 })
    shape('1', 'line', at(1), 200, { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 240, y: 0 } } })
    shape('2', 'arrow', at(2), 200, { dash: 'solid', start: { x: 0, y: 0 }, end: { x: 240, y: 0 } })
    shape('3', 'note', at(3), 200, {})
    shape('4', 'text', at(4), 240, { size: 'xl', font: 'draw', richText: word('Some text') })
    picture('5', at(5), 200, 200, 160, { index: 'a0V' })
    ;[[8, 8], [14, 14], [16, 16], [200, 8], [8, 200], [31, 31], [32, 32], [20, 200], [30, 200]].forEach(([w, h], i) => solid(String(6 + i), at(6 + i), 200, { w, h }))
    shape('15', 'arrow', at(15), 200, { dash: 'solid', start: { x: 0, y: 0 }, end: { x: 240, y: 0 }, bend: 60 })
    solid('16', at(16) + 60, 200, { w: 160, h: 120 }, { rotation: .5 })
    shape('17', 'arrow', at(17), 200, { dash: 'solid', start: { x: 0, y: 0 }, end: { x: 47, y: 0 } })
    shape('18', 'arrow', at(18), 200, { dash: 'solid', start: { x: 0, y: 0 }, end: { x: 48, y: 0 } })
    shape('19', 'line', at(19), 300, { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 16, y: 0 } } })
    picture('20', at(20) + 200, 360, 200, 160, { index: 'a0W', rotation: Math.PI })
    solid('21a', at(21), 200, { w: 60, h: 60 }); solid('21b', at(21) + 140, 300, { w: 60, h: 60 })
    commands.push({ type: 'group_shapes', ids: ['shape:21a', 'shape:21b'], groupId: 'shape:21' })
  } else if (name === 'crops') {
    const crop = { topLeft: { x: .25, y: .25 }, bottomRight: { x: .75, y: .75 } }
    ;[[200, 160], [40, 40], [39, 39], [200, 39], [39, 160], [8, 8], [200, 160, { rotation: .3 }], [200, 160, {}, { flipX: true, flipY: true }], [200, 160, {}, { crop: { ...crop, isCircle: true } }]].forEach(([w, h, rest, props], k) => picture(String(k), 300 + k * 1000, 200, w, h, { index: `a${k + 1}`, ...rest }, { crop, ...props }))
    // Beside the first picture, to be pressed while it is cropped (#301).
    solid('b', 560, 200, { w: 100, h: 100 })
  } else if (name === 'elbow') {
    solid('B', 400, 200, { w: 200, h: 160 }); shape('X', 'arrow', 200, 620, { kind: 'elbow', dash: 'solid', start: { x: 0, y: 0 }, end: { x: 40, y: 0 } })
  } else if (name === 'anchors') {
    // One arrow to a hollow square, aimed at a spot of it or at all of it.
    anchors.forEach(([x, precise, from = [200, 300], by = [100, 0]], k) => {
      solid(`B${k}`, 400 + k * 1000, 200, { w: 200, h: 200, fill: 'none' })
      shape(`X${k}`, 'arrow', from[0] + k * 1000, from[1], { dash: 'solid', start: { x: 0, y: 0 }, end: { x: by[0], y: by[1] } })
      commands.push({ type: 'put', record: { id: `binding:${k}`, typeName: 'binding', type: 'arrow', fromId: `shape:X${k}`, toId: `shape:B${k}`, meta: {}, props: { terminal: 'end', normalizedAnchor: { x, y: .5 }, isExact: precise === 'exact', isPrecise: Boolean(precise), snap: 'none' } } })
    })
  } else if (name === 'targets') {
    solid('A', 300, 200, { w: 160, h: 120 }); solid('B', 560, 260, { w: 160, h: 120 }); solid('E', 300, 420, { w: 160, h: 120, geo: 'ellipse' })
    shape('free', 'arrow', 520, 500, { dash: 'solid', start: { x: 0, y: 0 }, end: { x: 200, y: 0 } })
    solid('g1', 800, 200, { w: 60, h: 60 }); solid('g2', 940, 300, { w: 60, h: 60 })
    commands.push({ type: 'group_shapes', ids: ['shape:g1', 'shape:g2'], groupId: 'shape:g' })
    shape('L', 'line', 300, 620, { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 0 } } })
  } else if (name === 'frames') {
    shape('F', 'frame', 400, 200, { w: 300, h: 240, name: '' }); solid('a', 200, 260, { w: 60, h: 60 })
    shape('I', 'frame', 60, 120, { w: 120, h: 100, name: '' }, { parentId: 'shape:F' })
    shape('L', 'frame', 760, 200, { w: 200, h: 240, name: '' }); commands.push({ type: 'toggle_lock', ids: ['shape:L'] })
  } else if (name.startsWith('focus')) {
    // As large on the screen at any zoom, as the readings had it.
    const z = Number(name.slice(5) || 1)
    solid('a', 300, 200, { w: 80 / z, h: 60 / z }); solid('b', 300 + 160 / z, 200 + 120 / z, { w: 80 / z, h: 60 / z })
    commands.push({ type: 'group_shapes', ids: ['shape:a', 'shape:b'], groupId: 'shape:g' })
  } else throw new Error('未知描边夹具。')
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), commands).snapshot, records = Object.values(snapshot.store).filter(record => record.typeName === 'shape')
  return { snapshot, count: records.length, counts: Object.fromEntries([...new Set(records.map(record => record.type))].map(type => [type, records.filter(record => record.type === type).length])), viewState: { currentPageId: 'page:page', camera: { x: 0, y: 0, z: 1 } }, outlinesFixture: true }
}
