import { maxVideoBytes } from '../../engine/index.js'
import { appError } from '../app-language.js'

export async function readVideoFile(file, document, signal) {
  signal?.throwIfAborted()
  const mimeType = file.type || ({ mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' })[file.name.split('.').at(-1).toLowerCase()]
  if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(mimeType)) throw appError('videoType')
  if (!file.size || file.size > maxVideoBytes) throw appError('videoTooLarge')
  const url = URL.createObjectURL(file), node = document.createElement('video')
  try {
    await new Promise((resolve, reject) => {
      const done = error => { clearTimeout(timer); signal?.removeEventListener('abort', abort); error ? reject(error) : resolve() }
      const abort = () => done(appError('videoReadCancelled'))
      const timer = setTimeout(() => done(appError('videoReadTimeout')), 10000)
      node.onloadedmetadata = () => done()
      node.onerror = () => done(appError('videoDamaged'))
      signal?.addEventListener('abort', abort, { once: true })
      node.src = url
    })
    if (![node.videoWidth, node.videoHeight].every(n => n > 0 && n <= 16384)) throw appError('videoSize')
    signal?.throwIfAborted()
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader(), abort = () => reader.abort()
      const done = error => { signal?.removeEventListener('abort', abort); error ? reject(error) : resolve(reader.result) }
      reader.onload = () => done(); reader.onerror = () => done(appError('videoReadFailed')); reader.onabort = () => done(appError('videoReadCancelled'))
      signal?.addEventListener('abort', abort, { once: true }); reader.readAsDataURL(file)
    })
    return { w: node.videoWidth, h: node.videoHeight, name: file.name, mimeType, fileSize: file.size, dataUrl: dataUrl.replace(/^data:[^;]+;/, `data:${mimeType};`) }
  } finally { node.onloadedmetadata = node.onerror = null; node.removeAttribute('src'); node.load(); URL.revokeObjectURL(url) }
}

