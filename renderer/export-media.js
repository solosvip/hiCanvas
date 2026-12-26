import { getContentChannel, renderContentCapture, waitForContentChannel } from '../content-channel/index.js'
import { createElement as h } from 'react'
import { Bookmark } from './bookmark.js'
import { measureBookmark } from './export-bookmark.js'
import { measureFrameTitleExport } from './export-frame-title.js'
import { describeEmbed, embedAsCard, loadEmbedHtml } from './embed-content.js'
import { loadGeneratedFrame } from './content-host.js'
import { videoSource } from './video-source.js'
import { waitExport } from './export-assets.js'
import { exportSize } from './export-bounds.js'
import { renderError, renderFault } from './words.js'

const EMPTY_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
function requireDocument(doc) { if (!doc) throw renderFault('output', 'Exporting media needs a browser canvas.') }
function canvasFor(doc, width, height) {
  requireDocument(doc)
  exportSize({ x: 0, y: 0, w: width, h: height }, { scale: 1 })
  const canvas = doc.createElement('canvas'); canvas.width = Math.ceil(width); canvas.height = Math.ceil(height)
  return canvas
}
function decodeMedia(node, event, signal) {
  return waitExport(new Promise((resolve, reject) => {
    const clean = () => { node.removeEventListener(event, loaded); node.removeEventListener('error', failed); signal.removeEventListener('abort', clean) }
    const loaded = () => { clean(); resolve() }
    const failed = () => { clean(); reject(renderError('output.mediaUndecodable')) }
    node.addEventListener(event, loaded, { once: true }); node.addEventListener('error', failed, { once: true })
    signal.addEventListener('abort', clean, { once: true })
  }), signal)
}
export const mounted = (host, selector, shape) => [...(host?.querySelectorAll(selector) || [])]
  .find(node => node.closest('[data-shape-id]')?.dataset.shapeId === shape.id || node.dataset.embedContent === shape.id)

async function imagePixels(source, doc, signal) {
  requireDocument(doc)
  const image = doc.createElement('img')
  let canvas
  try {
    image.src = source
    await waitExport(image.decode(), signal)
    canvas = canvasFor(doc, image.naturalWidth, image.naturalHeight)
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL('image/png')
  } finally { image.removeAttribute('src'); if (canvas) canvas.width = canvas.height = 0 }
}

export async function captureEmbed(shape, { document: doc, instances, signal, scale, cleanups }) {
  requireDocument(doc)
  const description = describeEmbed(shape)
  if (!description.source) throw renderError('output.externalEmbed')
  const initial = instances.get(shape.id)
  let iframe = initial?.node, owned = false
  if (initial && (!iframe.isConnected || iframe.getAttribute('src') !== initial.src)) throw renderError('output.contentReplaced')
  if (!iframe) {
    const html = await loadEmbedHtml(description.source, { signal })
    let releaseError
    const fetcher = async (url, init) => {
      if (!init?.keepalive) return fetch(url, init)
      // loadGeneratedFrame deliberately revokes independently of export cancel.
      // Bound both the DELETE headers and its JSON body, even on a stalled host.
      const releaseSignal = AbortSignal.timeout(2000)
      try {
        const response = await waitExport(fetch(url, { ...init, signal: releaseSignal }), releaseSignal)
        const data = await waitExport(response.json(), releaseSignal)
        return { ok: response.ok, status: response.status, json: async () => data }
      } catch (error) { releaseError = error; throw error }
    }
    const frame = await waitExport(loadGeneratedFrame(html, { signal, fetcher, sourceUrl: description.source.startsWith('/') ? description.source : undefined }), signal)
    cleanups.push(async () => { await frame.dispose(); if (releaseError) throw renderError('output.releaseFailed', [], { cause: releaseError }) })
    signal.throwIfAborted()
    iframe = doc.createElement('iframe')
    const container = doc.createElement('div')
    // This is an owned initial instance, not the mounted/current instance.
    // Keep the child inside the viewport: Chromium suspends animation-frame
    // callbacks in distant iframes, including capture's settled-frame wait.
    Object.assign(container.style, { position: 'fixed', left: '0', top: '0', opacity: '0', width: `${shape.props.w}px`, height: `${shape.props.h}px`, pointerEvents: 'none' })
    container.setAttribute('aria-hidden', 'true')
    iframe.width = String(shape.props.w); iframe.height = String(shape.props.h)
    for (const [key, value] of Object.entries(frame.attributes)) iframe.setAttribute(key, value)
    const loaded = decodeMedia(iframe, 'load', signal)
    container.append(iframe); doc.body.append(container)
    cleanups.push(() => container.remove())
    await loaded
    const channel = frame.bind(iframe, { film: description.kind === 'film', duration: shape.meta?.cowartFilmDuration || 15, muted: true })
    owned = true
    if (description.kind === 'film') {
      await channel.request('pause', undefined, { signal })
      await channel.request('seek', 0, { signal })
    }
  }
  const channel = getContentChannel(iframe) || await waitForContentChannel(iframe, { signal })
  if (!channel) throw renderError('output.captureNotReady')
  const canvas = await renderContentCapture(iframe, { width: shape.props.w, height: shape.props.h, pixelRatio: Math.max(1, scale) }, { signal })
  try {
    signal.throwIfAborted()
    if (!owned && (!iframe.isConnected || iframe.getAttribute('src') !== initial.src)) throw renderError('output.contentReplaced')
    return canvas.toDataURL('image/png')
  }
  finally { canvas.width = canvas.height = 0 }
}

async function captureVideo(shape, asset, { document: doc, instances, signal, scale, cleanups, stats }) {
  requireDocument(doc)
  const initial = instances.get(shape.id)
  let video = initial?.node, owned = false
  if (initial && (!video.isConnected || video.getAttribute('src') !== initial.src)) throw renderError('output.videoReplaced')
  if (!video) {
    const source = videoSource(asset?.props.src)
    if (!source) { stats.blockedResources++; throw renderError('output.videoNotOwn') }
    video = doc.createElement('video'); owned = true
    video.muted = true; video.preload = 'auto'
    cleanups.push(() => { video.pause(); video.removeAttribute('src'); video.load(); video.remove() })
    const loaded = decodeMedia(video, 'loadeddata', signal)
    video.src = source; video.load(); await loaded
  }
  // Never set currentTime, play, pause or controls on an existing instance.
  if (video.readyState < 2) await decodeMedia(video, 'loadeddata', signal)
  signal.throwIfAborted()
  if (!owned && (!video.isConnected || video.getAttribute('src') !== initial.src)) throw renderError('output.videoReplaced')
  const canvas = canvasFor(doc, shape.props.w * scale, shape.props.h * scale)
  try {
    const context = canvas.getContext('2d'), ratio = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight)
    if (!Number.isFinite(ratio)) throw renderError('output.videoBlank')
    context.drawImage(video, (canvas.width - video.videoWidth * ratio) / 2, (canvas.height - video.videoHeight * ratio) / 2, video.videoWidth * ratio, video.videoHeight * ratio)
    return canvas.toDataURL('image/png')
  } finally { canvas.width = canvas.height = 0; if (owned) video.pause() }
}

// A picture that may not be read leaves its place grey, an icon the plain one;
// one that will not decode is left out, as on the page.
async function prepareBookmark(shape, scene, { document: doc, host, assets, signal, theme, measureCard = measureBookmark }) {
  const asset = scene.records[shape.props.assetId], records = { ...scene.records }, pictures = {}
  let blank = false
  if (asset) {
    const props = { ...asset.props }
    for (const name of ['image', 'favicon']) if (props[name]) {
      const source = await assets.image(props[name])
      if (source === null) blank ||= name === 'image'
      else try { pictures[name] = await imagePixels(source, doc, signal) } catch (error) { if (signal.aborted) throw error }
      props[name] = pictures[name] ? EMPTY_PICTURE : ''
    }
    records[asset.id] = { ...asset, props }
  }
  const { renderToStaticMarkup } = await waitExport(import('react-dom/server.browser'), signal)
  const markup = renderToStaticMarkup(h(Bookmark, { shape, scene: { store: { get: id => records[id] } }, theme, blank }))
  if (measureCard === measureBookmark) requireDocument(doc)
  return { layout: measureCard(doc, host, markup, shape.props), ...pictures }
}

export async function prepareExportMedia(scene, options) {
  // No source at all, or one that may not be read: null is drawn as its placeholder.
  const media = new Map(), { assets, signal } = options
  // Pin mounted identities before any asynchronous asset preparation. A remote
  // replacement must fail explicitly, rather than changing a fixed export.
  const instances = new Map()
  for (const shape of scene.shapes) {
    const node = shape.type === 'embed' ? mounted(options.host, 'iframe[data-embed-content]', shape) : shape.type === 'video' ? mounted(options.host, 'video', shape) : null
    if (node) instances.set(shape.id, { node, src: node.getAttribute('src') })
  }
  options = { ...options, instances }
  for (const shape of scene.shapes) {
    signal.throwIfAborted()
    try {
      if (shape.type === 'image') {
        const asset = scene.records[shape.props.assetId]
        const source = asset?.props.src ? await assets.image(asset.props.src) : null
        media.set(shape.id, source === null ? null : await imagePixels(source, options.document, signal))
      } else if (shape.type === 'embed') {
        media.set(shape.id, embedAsCard(shape) ? await prepareBookmark(shape, scene, options) : await captureEmbed(shape, options))
      }
      else if (shape.type === 'video') {
        const asset = scene.records[shape.props.assetId]
        media.set(shape.id, asset?.props.src ? await captureVideo(shape, asset, options) : null)
      }
      else if (shape.type === 'bookmark') media.set(shape.id, await prepareBookmark(shape, scene, options))
      else if (shape.type === 'frame') {
        requireDocument(options.document)
        media.set(shape.id, measureFrameTitleExport(options.document, options.host, shape.props.name, shape.props.w))
      }
    } catch (error) {
      if (!signal.aborted && !assets.stats.blockedResources && !assets.stats.failedResources) assets.stats.failedResources++
      throw error
    }
  }
  return media
}
