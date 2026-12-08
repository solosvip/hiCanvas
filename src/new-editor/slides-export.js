import { getSlidesPages, isGeneratedHtmlEmbed, isSlidesContainer } from '../../engine/index.js'
import { captureGeneratedPage, readGeneratedPage, renderCanvasExport } from '../../renderer/index.js'
import { cowartImageSlideHtml, cowartSlidesPlayerHtml, slidesExportName } from '../slides-export-html.js'
import { bytesDataUrl } from './data-url.js'
import { pageAddress, pagePixelRatio } from './page-export.js'
import { appError, appWords } from '../app-language.js'

const most = { pages: 200, bytes: 20 * 1024 * 1024 }
const pageName = (index, ending) => `page-${String(index + 1).padStart(2, '0')}.${ending}`
const textUrl = (text, type) => bytesDataUrl(type, new TextEncoder().encode(text))

// 导出 on the toolbar over a slide set (#443; C35, C36), as the old app's on 2026-12-05: its pages in
// their order (getSlidesPages), each saved by the local service among the board's exports, in a
// folder named after the set (the service takes the next free「名字-2」when it is there already).
// 'image': page-01.png and on, a page hiCanvas made as its own 导出为图片 makes it, a picture as the
// board draws it in its `theme()`, a pixel to a point on the board's colour.
// 'html': pages/page-01.html and on (a picture as a page of its own), with what they use put in them
// by the service (`channel.prepareSlides`), then Play.html, which turns them; it says which online
// addresses they still need (`online`). At most 200 pages and 20 MiB of HTML, as the old one's.
// What a person reads in the files is in the 界面语言 at the moment of the export, `language()`
// (#547): a set with no name is exported as「AI 幻灯片」or「AI Slides」, and the pages are marked so.
// `render`, `capture`, `read` and `fetch` stand in for the renderer's and the browser's in tests.
export function createSlidesExport({
  session, channel, document, host, theme, language = () => 'zh-cn', render = renderCanvasExport, capture = captureGeneratedPage,
  read = readGeneratedPage, fetch = (...args) => globalThis.fetch(...args),
}) {
  async function imageUrl(shape, signal) {
    const src = shape.props.assetId ? session.store.get(shape.props.assetId)?.props.src : null
    if (!src) throw appError('originalMissing')
    if (src.startsWith('data:')) return src
    const response = await fetch(src, { signal })
    if (!response.ok) throw appError('originalUnreadable', [response.status])
    const blob = await response.blob()
    return bytesDataUrl(blob.type || 'application/octet-stream', new Uint8Array(await blob.arrayBuffer()))
  }
  async function pngUrl(shape, signal) {
    if (isGeneratedHtmlEmbed(shape)) return capture(shape, { document, host, scale: pagePixelRatio(shape.props), signal })
    const drawn = await render(session.store.getStoreSnapshot(), {
      theme: theme(), background: 'board', format: 'png', scale: 1, padding: 0, ids: [shape.id], signal, document, host,
    })
    if (drawn.status !== 'complete') throw appError('slidePageNotDrawn')
    return bytesDataUrl('image/png', drawn.bytes)
  }

  return async function exportSlides(id, format, { signal } = {}) {
    const slides = session.store.get(id)
    if (!isSlidesContainer(slides)) throw appError('chooseSlides')
    const pages = getSlidesPages(slides, session.store.allRecords())
    if (!pages.length) throw appError('slidesEmpty')
    const said = language()
    let directoryName = slidesExportName(slides, appWords(said).slidesExport.untitled)
    // The first file makes the folder; the rest go where the service put it.
    const save = async (file, first) => {
      signal?.throwIfAborted()
      const saved = await channel.saveExport({ ...file, directoryName, overwrite: true, ...(first !== undefined && { uniqueDirectory: first }) })
      if (first && saved.directoryName) directoryName = saved.directoryName
      return saved
    }
    if (format === 'image') {
      for (const [index, shape] of pages.entries()) {
        await save({ dataUrl: await pngUrl(shape, signal), fileName: pageName(index, 'png'), mimeType: 'image/png' }, index === 0)
      }
      return {}
    }
    const written = []
    let bytes = 0
    for (const [index, shape] of pages.entries()) {
      const generated = isGeneratedHtmlEmbed(shape)
      const html = generated ? await read(shape, { signal, pictures: false })
        : cowartImageSlideHtml(await imageUrl(shape, signal), `${directoryName} · ${index + 1}`, said)
      bytes += new TextEncoder().encode(html).length
      if (written.length >= most.pages || bytes > most.bytes) throw appError('slidesTooLarge')
      written.push({ html, sourceUrl: generated ? pageAddress(shape) ?? undefined : undefined })
    }
    signal?.throwIfAborted()
    const prepared = await channel.prepareSlides(written)
    const files = []
    for (const [index, html] of prepared.pages.entries()) {
      files.push(`pages/${pageName(index, 'html')}`)
      await save({ dataUrl: textUrl(html, 'text/html'), subdirectory: 'pages', fileName: pageName(index, 'html'), mimeType: 'text/html' }, index === 0)
    }
    const player = cowartSlidesPlayerHtml(directoryName, files, prepared.playerScript, said)
    await save({ dataUrl: textUrl(player, 'text/html'), fileName: 'Play.html', mimeType: 'text/html' })
    return { online: prepared.externalResources ?? [] }
  }
}
