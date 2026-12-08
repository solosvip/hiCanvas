import { describeEmbed, loadEmbedHtml } from './embed-content.js'
import { waitExport } from './export-assets.js'
import { captureEmbed, mounted } from './export-media.js'
import { renderError } from './words.js'

// A web page or film hiCanvas made, on its own (#443, its toolbar's 导出, as the old app's on
// 2026-12-05): its HTML as it is saved, with the board's own pictures written into it, for 导出为 HTML
// and the film's frames; and a PNG of it as the board shows it, `scale` pixels to each of its points,
// for 导出为图片 (the instance mounted in `host` where there is one, otherwise one opened for this and
// let go after). With `pictures: false`, its HTML just as it is saved.
export async function readGeneratedPage(shape, { signal, pictures } = {}) {
  const { source } = describeEmbed(shape)
  if (!source) throw renderError('output.noPageSource')
  return loadEmbedHtml(source, { signal, pictures })
}

export async function captureGeneratedPage(shape, { document, host, scale = 1, signal = new AbortController().signal }) {
  const instances = new Map(), node = mounted(host, 'iframe[data-embed-content]', shape), cleanups = []
  if (node) instances.set(shape.id, { node, src: node.getAttribute('src') })
  let failure
  try { return await captureEmbed(shape, { document, instances, signal, scale, cleanups }) }
  catch (error) { failure = error; throw error }
  finally {
    const released = await Promise.allSettled(cleanups.reverse().map(cleanup => waitExport(Promise.resolve().then(cleanup), AbortSignal.timeout(2500))))
    const cleanupFailure = released.find(result => result.status === 'rejected')?.reason
    if (cleanupFailure && !failure) throw cleanupFailure
  }
}
