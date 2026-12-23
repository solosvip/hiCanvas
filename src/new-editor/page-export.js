import { isGeneratedHtmlEmbed } from '../../engine/index.js'
import { captureGeneratedPage, readGeneratedPage } from '../../renderer/index.js'
import { getFilmOptions } from '../filmConfig.js'
import { renderCowartFilmMp4 } from '../filmExport.js'
import { saveFile } from './save-file.js'
import { appError } from '../app-language.js'

// 导出 on the toolbar over a web page or film hiCanvas made (#443), as the old app's on 2026-12-05:
// 'html', its HTML as saved with the board's own pictures written in; 'image', a PNG of it, two pixels
// to a point (1.5 past 1000 points across, 1 past 1600); 'film', a film's MP4, rendered from its start
// in a page of its own, `onProgress(0..1)` as it goes. Each is handed to the browser to save under the
// name of the page's own file, with the format's ending. A film is rendered as the page in its own
// file: an AI's film is kept whole in its shape's url, which the service refuses as an address (#736).
// `host` is the board's element, whose mounted page a picture is taken from; the rest stand in for the
// browser's in tests.
export function createPageExport({
  session, document, host, read = readGeneratedPage, capture = captureGeneratedPage, film = renderCowartFilmMp4, save = saveFile,
}) {
  return async function exportPage(id, format, { onProgress = () => {}, signal } = {}) {
    const shape = session.store.get(id)
    if (!isGeneratedHtmlEmbed(shape)) throw appError('chooseWebPage')
    const view = document.defaultView
    let blob
    if (format === 'image') {
      const picture = await capture(shape, { document, host, scale: pagePixelRatio(shape.props), signal })
      blob = await (await view.fetch(picture)).blob()
    } else if (format === 'film') {
      if (shape.meta?.cowartFilm !== true) throw appError('chooseFilm')
      const html = await read(shape, { signal })
      blob = await film({ html, width: Number(shape.props.w), height: Number(shape.props.h), duration: getFilmOptions(shape).duration,
        onProgress, signal, sourceUrl: pageAddress(shape) ?? undefined })
    } else blob = new view.Blob([await read(shape, { signal, pictures: true })], { type: 'text/html' })
    const name = pageFileName(shape, { image: 'png', film: 'mp4' }[format] ?? 'html')
    await save(document, blob, name, signal)
    return { fileName: name }
  }
}

// Pixels to a point of a page's picture (also a slide set's pages, slides-export.js).
export const pagePixelRatio = ({ w, h }) => Math.max(w, h) > 1600 ? 1 : Math.max(w, h) > 1000 ? 1.5 : 2

// Where the page's own file is among the board's assets (also behind the old virtual origin), or null.
export const pageAddress = shape => [shape.meta?.cowartHtmlDraftAssetUrl, shape.props?.url].map(ownPage).find(Boolean) ?? null

// The name of the page's own file, without its ending; 'ai-draft' for a page that has none.
export function pageFileName(shape, ending) {
  const raw = pageAddress(shape)?.split('/').pop()?.split(/[?#]/)[0]
  let name = 'ai-draft.html'
  if (raw) {
    try { name = decodeURIComponent(raw) } catch { name = raw }
  }
  return `${name.replace(/\.html?$/i, '')}.${ending}`
}

const local = path => /^\/(?:c\/[^/]+\/)?(?:page-assets|assets)\/[^?#]+\.html?(?:$|[?#])/i.test(path) ? path : null
function ownPage(address) {
  if (typeof address !== 'string') return null
  if (address.startsWith('/')) return local(address)
  try {
    const url = new URL(address)
    return url.origin === 'http://cowart.local' ? local(url.pathname + url.search + url.hash) : null
  } catch { return null }
}
