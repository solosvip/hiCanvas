import { createCanvasStore } from '../../model/index.js'
import { toRichText } from '@tldraw/tlschema'
import { executeCanvasCommands } from '../../engine/index.js'
import { mountCanvasRenderer, prepareCanvasFonts } from '../../renderer/index.js'
import { canvasFontFaces, canvasFontFamily } from '../../renderer/fonts/manifest.js'
import { getConnectionGeometry, measureText } from '../../renderer/geometry.js'
import { noteProps } from './note-fixtures.js'
import { ownLetters } from './on-linux.js'

const check = (condition, message) => { if (!condition) throw new Error(message) }
const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))

// WebKit reports an SVG label's width without its kerning, while it paints it kerned, ink for ink as it
// paints HTML (#718). So a label's painted width is taken from HTML text in each run's own style, placed
// where the run is, in one piece (keep-all: WebKit drops the kerning across a place the line could break).
// A run that does not say where it is makes it NaN.
function paintedWidth(label) {
  const runs = [...label.querySelectorAll('tspan')].filter(run => !run.closest('[data-text-outline-copy]'))
  const edges = runs.map(run => {
    const style = getComputedStyle(run), span = document.createElement('span')
    for (const key of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariationSettings', 'letterSpacing']) span.style[key] = style[key]
    Object.assign(span.style, { position: 'fixed', left: '0', top: '0', whiteSpace: 'pre', wordBreak: 'keep-all', textAutospace: 'no-autospace' })
    span.textContent = run.textContent
    document.body.append(span)
    const width = span.getBoundingClientRect().width, x = run.x.baseVal.numberOfItems ? run.x.baseVal.getItem(0).value : NaN
    span.remove()
    return [x, x + width]
  })
  return Math.max(...edges.map(edge => edge[1])) - Math.min(...edges.map(edge => edge[0]))
}

export async function runFontProbe() {
  await prepareCanvasFonts(document)
  // The packaged faces. WebKit also borrows the system's Hebrew and Arabic by name beside the hand-drawn
  // font (#709), under a family of their own, and a computer without them goes on: not among the 16.
  const registered = () => [...document.fonts].filter(face => face.family.includes('hiCanvas'))
  const loaded = registered().filter(face => !face.family.includes('Draw System')), faces = registered().length
  check(loaded.length === 16 && loaded.every(face => face.status === 'loaded'), '本地字体未全部准备好')
  const words = ownLetters('AV ffi 中文 日本語 한글').trim()
  const fixture = await (await fetch('/__renderer_fixture?count=500')).json()
  const records = Object.values(fixture.snapshot.store)
  const empty = { ...fixture.snapshot, store: Object.fromEntries(records.filter(record => record.typeName !== 'shape' && record.typeName !== 'asset').map(record => [record.id, record])) }
  const commands = []
  for (const [row, font] of ['draw', 'sans', 'serif', 'mono'].entries()) {
    for (const shapeType of ['text', 'arrow']) commands.push({ type: 'create_shape', id: `shape:font-${font}-${shapeType}`, shapeType, x: shapeType === 'text' ? 20 : 360, y: 50 + row * 100,
      props: { font, richText: toRichText(words),
        ...{ text: { w: 280, autoSize: false }, arrow: { start: { x: 0, y: 0 }, end: { x: 320, y: 0 } } }[shapeType] } })
    commands.push({ type: 'create_shape', id: `shape:font-${font}-tab`, shapeType: 'arrow', x: 20, y: 60 + row * 100,
      props: { font, richText: toRichText('A\tB'), start: { x: 0, y: 0 }, end: { x: 200, y: 0 } } })
  }
  const store = createCanvasStore()
  store.loadStoreSnapshot(executeCanvasCommands(empty, commands).snapshot)
  store.put(['draw', 'sans', 'serif', 'mono'].map(font => ({
    ...store.get(`shape:font-${font}-text`), id: `shape:font-${font}-note`, type: 'note', x: 360,
    props: noteProps({ font, richText: toRichText(words) }),
  })))
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:0;top:0;width:720px;height:500px'
  document.body.append(host)
  const renderer = mountCanvasRenderer(host, { store }), widths = {}
  try {
    await settle()
    const context = document.createElement('canvas').getContext('2d')
    for (const font of ['draw', 'sans', 'serif', 'mono']) {
      const family = canvasFontFamily(font)
      const text = host.querySelector(`[data-shape-id="shape:font-${font}-text"] [style*="font-family"]`)
      const arrow = host.querySelector(`[data-shape-id="shape:font-${font}-arrow"] [data-connection-label] tspan`)
      const note = host.querySelector(`[data-shape-id="shape:font-${font}-note"] [data-note-line]`)
      // WebKit reads the names back without their quotes.
      const named = node => getComputedStyle(node).fontFamily.replaceAll('"', '') === family.replaceAll('"', '')
      check([text, arrow, note].every(named), `${font}文字/箭头/便签未使用本地字体`)
      const range = document.createRange(); range.selectNodeContents(note)
      const painted = range.getBoundingClientRect().width, shared = measureText(note.textContent, { font, size: 22 }).width
      check(Math.abs(painted - shared) < .15, `${font}便签自然宽度与共享测量不符：${painted} / ${shared}（${note.textContent}）`)
      context.font = `20px ${family}`
      widths[font] = context.measureText('AV ffi').width
      for (const id of [`shape:font-${font}-arrow`, `shape:font-${font}-tab`]) {
        const label = getConnectionGeometry(store.get(id)).label
        const painted = paintedWidth(host.querySelector(`[data-shape-id="${id}"] [data-connection-label]`))
        check(Math.abs(painted - label.bounds.w) < .15, `${font}箭头标签的自然宽度与共享外框不一致：${id} ${painted} / ${label.bounds.w}`)
      }
    }
    check(new Set(Object.values(widths)).size === 4, '四套字体未呈现各自的实际字形宽度')
    // Preparation is idempotent across mounts and camera changes. The mounted
    // labels above use natural glyph widths, without letter-spacing estimates.
    renderer.setCamera({ x: 10, y: 20, z: 2 }); await settle()
    await prepareCanvasFonts(document)
    check(registered().length === faces, '换视角重复登记字体')
    return { localFaces: loaded.length, fourTextFamilies: true, fourArrowFamilies: true, fourNoteFamilies: true, noteNaturalWidths: true, arrowNaturalWidthsAndTabs: true, widths, preparationIsShared: true }
  } finally { renderer.unmount(); host.remove() }
}
