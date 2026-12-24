import { quantizeFilmTime } from './film-time.js'
import { contentAbort, contentError, contentFault } from './words.js'
import { contentText } from './text.js'
import { systemFontFace } from './system-fonts.js'

// `step` names what is waited for, in what is said when it takes too long (film.timedOut).
export function waitForFilmTask(task, { signal, timeout = 15000, step = 'render' } = {}) {
  if (!Object.hasOwn(contentText.film.timedOut, step)) throw contentFault('film-step', `No film step is called ${step}.`)
  return new Promise((resolve, reject) => {
    let timer
    const abort = () => finish(contentAbort('film.cancelled'))
    function finish(error, value) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      error ? reject(error) : resolve(value)
    }
    if (signal?.aborted) { abort(); return }
    signal?.addEventListener('abort', abort, { once: true })
    timer = setTimeout(() => finish(contentError(`film.timedOut.${step}`)), timeout)
    Promise.resolve().then(() => typeof task === 'function' ? task() : task).then((value) => finish(null, value), finish)
  })
}

export async function waitForFilmAPI(frame, options = {}) {
  const deadline = Date.now() + (options.timeout || 15000)
  while (Date.now() < deadline) {
    if (options.signal?.aborted) throw contentAbort('film.cancelled')
    const film = frame.CowartFilm
    if (film) {
      if (!['seek', 'play', 'pause', 'setMuted'].every((key) => typeof film[key] === 'function')) {
        throw contentError('film.exportIncomplete')
      }
      if (film.ready) await waitForFilmTask(film.ready, { ...options, step: 'ready' })
      return film
    }
    await waitForFilmTask(new Promise((resolve) => setTimeout(resolve, 25)), options)
  }
  throw contentError('film.noInterface')
}

const decodedAssets = new WeakMap()

export async function prepareFilmAssets(doc, options = {}) {
  let cache = decodedAssets.get(doc)
  if (!cache) { cache = new Map(); decodedAssets.set(doc, cache) }
  const tasks = []
  function decode(url, image) {
    if (!url) return
    if (!cache.has(url)) {
      const promise = (async () => {
        const asset = image || new doc.defaultView.Image()
        if (!image) asset.src = url
        await asset.decode()
        if (!asset.naturalWidth) throw contentError('film.imageUndecodable')
      })().catch(() => { cache.delete(url); throw contentError('film.assetsFailed') })
      cache.set(url, promise)
    }
    tasks.push(cache.get(url))
  }
  for (const image of doc.images) decode(image.currentSrc || image.src, image)
  for (const image of doc.querySelectorAll('svg image')) decode(image.href?.baseVal)
  // Force style/layout before fonts.ready; seek may have revealed new text.
  doc.documentElement.getBoundingClientRect()
  for (const element of doc.querySelectorAll('*')) {
    for (const pseudo of [null, '::before', '::after']) {
      const style = doc.defaultView.getComputedStyle(element, pseudo)
      for (const value of [style.backgroundImage, style.maskImage, style.borderImageSource, style.content]) {
        for (const match of (value || '').matchAll(/url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^)]*))\s*\)/g)) {
          decode((match[1] ?? match[2] ?? match[3]).trim())
        }
      }
    }
  }
  if (doc.fonts) tasks.push(Promise.resolve(doc.fonts.ready).then(() => {
    if (Array.from(doc.fonts).some((font) => font.status === 'error' && !systemFontFace(font))) throw contentError('film.fontsFailed')
  }))
  await waitForFilmTask(Promise.all(tasks), { ...options, step: 'assets' })
}

export async function seekFilmFrame(iframe, film, seconds, options = {}) {
  const time = quantizeFilmTime(seconds, film.duration)
  iframe.contentWindow.__cowartSetExportTime?.(time)
  options.onStage?.('seek')
  await waitForFilmTask(() => film.seek(time), { ...options, step: 'seek' })
  // Yield for queued style work, then flush layout before the DOM snapshot.
  if (iframe.contentWindow.__cowartExportPaint) {
    options.onStage?.('paint')
    await waitForFilmTask(() => iframe.contentWindow.__cowartExportPaint(), { ...options, step: 'paint' })
  }
  options.onStage?.('assets')
  await prepareFilmAssets(iframe.contentDocument, options)
  return time
}
