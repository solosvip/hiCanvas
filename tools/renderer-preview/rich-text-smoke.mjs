import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { prepareNodeTextLayout } from '../../server/text-layout.mjs'
import { getShapeTextLayout, textLayout } from '../../renderer/geometry.js'
import { richParts, richTextCorpus } from './rich-text-corpus.js'
import { untilDrawn } from './wait-ready.mjs'

// Letters between two formats may rest on another 1/4 px and shadows of notes differ slightly;
// nothing moves by a pixel. At 2x in WebKit, Hebrew beside numbers stands one device pixel apart, and
// lines under and through words are three thick on the board and four in an export, which draws them
// in whole pixels. So there only what is thicker than such an edge counts: what each sheet has of it,
// in the editor and in the export, and 100 more. A line of words adds up to 84 by one device pixel,
// 485 and more by two, two bullets on the wrong side 460.
// On the cloud's Linux machines (#893) the editor is the board's to that edge everywhere, and in an export a line with
// letters of several faces stands one device pixel higher.
const thickOf = process.platform === 'linux'
  ? { 'text/draw': [0, 604], 'text/sans': [0, 637], 'geo/draw': [0, 951], 'geo/sans': [0, 391], 'note/draw': [0, 985], 'note/sans': [0, 463] }
  : { 'text/draw': [389, 156], 'text/sans': [232, 67], 'geo/draw': [469, 251], 'geo/sans': [262, 186], 'note/draw': [541, 222], 'note/sans': [297, 20] }
const limitsOf = ({ type, font }) => thickOf[`${type}/${font}`].map(count => count + 100)

// Formatted text (#262): Node against the browser bit for bit, the board against
// the real editing view letter by letter, and whole screens pixel by pixel. Each stage from a page of its own (#883).
export async function richTextSmoke(target, output, stage) {
  const contents = target.webContents
  const open = async () => {
    await target.loadURL(`${new URL(contents.getURL()).origin}/?gallery=text-editing&edgeScrolling=0`)
    await untilDrawn(code => contents.executeJavaScript(code), 30000)
  }
  const call = code => contents.executeJavaScript(`import('/tools/renderer-preview/rich-text-probe.js').then(module => ${code})`)
  const capture = async () => { await delay(150); return contents.capturePage() }
  // WebKit stands its letters on the pixels of a 2x screen, the one the shell runs on, and exports
  // follow it there (#709): the sheets are compared on one.
  const metrics = deviceScaleFactor => contents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',
    { width: 1280, height: 800, deviceScaleFactor, mobile: false })
  const result = { sheets: [], layouts: [] }
  for (const [part, kinds] of richParts.entries()) {
    if (!stage(`排版和编辑框 ${kinds.map(kind => kind.join(' ')).join('、')}`)) continue
    await open()
    let expected = 'null'
    // The whole corpus as Node lays it out, against the browser's: once is enough.
    if (part === 0) {
      prepareNodeTextLayout()
      expected = JSON.stringify(richTextCorpus({ textLayout, getShapeTextLayout }))
    }
    result.layouts.push(await call(`module.runRichTextProbe(${expected}, ${part})`))
  }
  const apart = []
  contents.debugger.attach('1.3')
  for (const type of ['text', 'geo', 'note']) for (const font of ['draw', 'sans']) {
    if (!stage(`整屏对照 ${type} ${font}`)) continue
    await open()
    await metrics(2)
    await call(`module.showRichSheet('${type}', '${font}')`)
    try {
      const board = await capture()
      await call('window.__HICANVAS_RICH_SHEET__.export()')
      const exported = await capture()
      await call("document.querySelector('img[src^=\"blob:\"][style*=\"2147483647\"]').remove()")
      await call('window.__HICANVAS_RICH_SHEET__.edit()')
      const editing = await capture()
      for (const [name, image] of Object.entries({ board, exported, editing })) await writeFile(join(output, `rich-text-${type}-${font}-${name}.png`), image.toPNG())
      const sheet = { type, font, editing: different(board, editing), exported: different(board, exported) }
      result.sheets.push(sheet)
      const [inEditor, inExport] = limitsOf(sheet)
      if (sheet.editing.thick > inEditor || sheet.exported.thick > inExport) apart.push(JSON.stringify(sheet))
      if (board.toBitmap().every(value => value === 255)) throw new Error('带格式文字的画面是空白，比较无效')
    } finally { await call('window.__HICANVAS_RICH_SHEET__.close()') }
  }
  await metrics(1); contents.debugger.detach()
  if (apart.length) throw new Error(`带格式文字的编辑视图或导出与画面不重合：${apart.join('；')}`)
  return result
}

// `thick`: of the strong ones, those with strong neighbours left, above and between: more than an
// edge one pixel wide.
function different(a, b) {
  const x = a.toBitmap(), y = b.toBitmap(), across = a.getSize().width
  if (x.length !== y.length) throw new Error('两张截图大小不同')
  const hits = new Uint8Array(x.length / 4)
  let any = 0, strong = 0, thick = 0
  for (let i = 0; i < x.length; i += 4) {
    const delta = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])), at = i / 4
    if (delta > 8) any++
    if (delta <= 96) continue
    strong++; hits[at] = 1
    if (at % across && hits[at - 1] && hits[at - across] && hits[at - across - 1]) thick++
  }
  return { any, strong, thick }
}
