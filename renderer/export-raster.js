import { waitExport } from './export-assets.js'
import { renderError, renderFault } from './words.js'

export async function exportRaster(svg, size, { document: doc, signal }) {
  if (!doc) throw renderFault('output', 'A PNG export needs a browser canvas.')
  const image = doc.createElement('img'), url = doc.defaultView.URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  const canvas = doc.createElement('canvas')
  try {
    image.src = url
    await waitExport(image.decode(), signal)
    signal.throwIfAborted()
    canvas.width = size.width; canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) throw renderError('output.noCanvas')
    context.drawImage(image, 0, 0, size.width, size.height)
    const blob = await waitExport(new Promise(resolve => canvas.toBlob(resolve, 'image/png')), signal)
    if (!blob) throw renderError('output.pngFailed')
    return new Uint8Array(await waitExport(blob.arrayBuffer(), signal))
  } finally { image.removeAttribute('src'); doc.defaultView.URL.revokeObjectURL(url); canvas.width = canvas.height = 0 }
}
