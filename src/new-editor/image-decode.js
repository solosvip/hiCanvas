import { appError } from '../app-language.js'

export async function decodeImage(src, document, signal) {
  const image = document.createElement('img')
  try {
    await new Promise((resolve, reject) => {
      const done = error => { clearTimeout(timer); signal.removeEventListener('abort', abort); image.onload = image.onerror = null; error ? reject(error) : resolve() }
      const abort = () => done(appError('imageReadCancelled')), timer = setTimeout(() => done(appError('imageDecodeTimeout')), 10000)
      signal.addEventListener('abort', abort, { once: true })
      image.onload = () => done(); image.onerror = () => done(appError('imageDamaged'))
      try { signal.throwIfAborted(); image.src = src } catch (error) { done(error) }
    })
    signal.throwIfAborted()
    const w = image.naturalWidth, h = image.naturalHeight
    if (![w, h].every(n => n > 0 && n <= 16384) || w * h > 64 * 1024 * 1024) throw appError('imageTooBig')
    return { w, h }
  } finally { image.removeAttribute('src') }
}
