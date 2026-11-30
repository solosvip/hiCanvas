import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { prepareNodeTextLayout } from '../../server/text-layout.mjs'
import { getShapeTextLayout, textLayout } from '../../renderer/geometry.js'
import { richTextCorpus } from './rich-text-corpus.js'

// Formatted text (#262): Node against the browser bit for bit, the board against
// the real editing view letter by letter, and whole screens pixel by pixel.
export async function richTextSmoke(target, output) {
  prepareNodeTextLayout()
  const contents = target.webContents, expected = richTextCorpus({ textLayout, getShapeTextLayout })
  const call = code => contents.executeJavaScript(`import('/tools/renderer-preview/rich-text-probe.js').then(module => ${code})`)
  const capture = async () => { await delay(150); return contents.capturePage() }
  const result = { ...await call(`module.runRichTextProbe(${JSON.stringify(expected)})`), sheets: [] }
  for (const type of ['text', 'geo', 'note']) for (const font of ['draw', 'sans']) {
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
      // Letters between two formats may rest on another 1/4 px and shadows of notes
      // differ slightly; nothing moves by a pixel.
      if (sheet.editing.strong > 24) throw new Error(`带格式文字的编辑视图与画面不重合：${JSON.stringify(sheet)}`)
      if (sheet.exported.strong > 60) throw new Error(`带格式文字的导出与画面不重合：${JSON.stringify(sheet)}`)
      if (board.toBitmap().every(value => value === 255)) throw new Error('带格式文字的画面是空白，比较无效')
    } finally { await call('window.__HICANVAS_RICH_SHEET__.close()') }
  }
  return result
}

function different(a, b) {
  const x = a.toBitmap(), y = b.toBitmap()
  if (x.length !== y.length) throw new Error('两张截图大小不同')
  let any = 0, strong = 0
  for (let i = 0; i < x.length; i += 4) {
    const delta = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]))
    if (delta > 8) any++
    if (delta > 96) strong++
  }
  return { any, strong }
}
