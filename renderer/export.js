import { createExportScene, serializeExportScene } from './export-scene.js'
import { exportBounds, exportSize, CANVAS_EXPORT_LIMITS } from './export-bounds.js'
import { createExportAssets, waitExport } from './export-assets.js'
import { exportRaster } from './export-raster.js'
import { prepareExportMedia } from './export-media.js'
import { canvasBackgrounds } from './text-tokens.js'
import { checkedTheme } from './palette.js'
import { renderError, renderFault } from './words.js'
export { CANVAS_EXPORT_LIMITS } from './export-bounds.js'

export function preflightCanvasExport(snapshot, options = {}) {
  const scene = createExportScene(snapshot, options)
  return exportSize(scene.shapes.length ? options.bounds || exportBounds(scene, options.measure) : null, { ...options, scale: options.scale ?? (options.format === 'svg' ? 1 : 2) })
}

// `theme` picks the paints, light unless the caller says otherwise. Background
// 'board' is the board colour of that theme; null leaves the picture transparent.
export async function renderCanvasExport(snapshot, options = {}) {
  const theme = checkedTheme(options.theme ?? 'light'), background = options.background === 'board' ? canvasBackgrounds[theme] : options.background
  const format = options.format || 'png'
  if (!['svg', 'png'].includes(format)) throw renderFault('output', 'An export is SVG or PNG.')
  if (background != null && !/^(?:#[0-9a-f]{3,8}|rgba?\([\d.,%\s/]+\)|hsla?\([\d.,%\s/]+\)|white|black|transparent)$/i.test(background)) {
    throw renderFault('output', 'An export background must be a plain colour.')
  }
  options.signal?.throwIfAborted()
  const scene = createExportScene(snapshot, options)
  const size = exportSize(scene.shapes.length ? options.bounds || exportBounds(scene, options.measure) : null, { ...options, scale: options.scale ?? (format === 'svg' ? 1 : 2) })
  if (size.status === 'empty') return size
  const duration = options.timeout ?? CANVAS_EXPORT_LIMITS.timeout
  if (!Number.isFinite(duration) || duration <= 0 || duration > CANVAS_EXPORT_LIMITS.timeout) throw renderFault('output', 'The export time limit is not valid.')
  const controller = new AbortController(), signal = controller.signal, cleanups = []
  const abort = () => controller.abort(options.signal.reason)
  options.signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => controller.abort(renderError('output.timedOut')), duration)
  const assets = createExportAssets({ ...options, document: options.document || globalThis.document, signal })
  let failure
  try {
    const media = await prepareExportMedia(scene, { ...options, theme, scale: size.scale, document: options.document || globalThis.document, assets, stats: assets.stats, signal, cleanups })
    // Pin mounted media before any await. Load the CJS serializer only for an
    // actual export, so the old application's unused output stays tree-shaken.
    const { renderToStaticMarkup } = await waitExport(import('react-dom/server.browser'), signal)
    const fontCss = await assets.fonts(scene.shapes)
    signal.throwIfAborted()
    // A document that enlarges itself loses the kerning between formats where Chromium
    // 146 draws it on a canvas: for a picture it keeps its own size, the canvas enlarges.
    const shown = format === 'svg' ? size : { ...size, width: size.bounds.w, height: size.bounds.h }
    const doc = options.document || globalThis.document, lang = doc?.documentElement?.lang || undefined
    const svg = serializeExportScene(scene, shown, { background, theme, lang, media, fontCss, renderToStaticMarkup })
    const bytes = format === 'svg' ? new TextEncoder().encode(svg) : await exportRaster(svg, size, { document: doc, signal })
    signal.throwIfAborted()
    if (bytes.length > CANVAS_EXPORT_LIMITS.bytes) throw renderError('output.fileTooLarge')
    return { ...size, status: 'complete', mime: format === 'svg' ? 'image/svg+xml' : 'image/png', bytes, ...assets.stats, warnings: assets.warnings() }
  } catch (error) { failure = error; controller.abort(error); Object.assign(error, assets.stats); throw error }
  finally {
    const released = await Promise.allSettled(cleanups.reverse().map(cleanup => waitExport(Promise.resolve().then(cleanup), AbortSignal.timeout(2500))))
    const cleanupFailure = released.find(result => result.status === 'rejected')?.reason
    clearTimeout(timer); options.signal?.removeEventListener('abort', abort)
    if (cleanupFailure && !failure) { assets.stats.failedResources++; Object.assign(cleanupFailure, assets.stats); throw cleanupFailure }
    if (signal.aborted && !failure) { Object.assign(signal.reason, assets.stats); throw signal.reason }
  }
}
