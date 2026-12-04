export async function decodeImage(src, document, signal) {
  const image = document.createElement('img')
  try {
    await new Promise((resolve, reject) => {
      const done = error => { clearTimeout(timer); signal.removeEventListener('abort', abort); image.onload = image.onerror = null; error ? reject(error) : resolve() }
      const abort = () => done(new Error('图片读取已取消。')), timer = setTimeout(() => done(new Error('图片解码超时。')), 10000)
      signal.addEventListener('abort', abort, { once: true })
      image.onload = () => done(); image.onerror = () => done(new Error('图片损坏或浏览器不支持该编码。'))
      try { signal.throwIfAborted(); image.src = src } catch (error) { done(error) }
    })
    signal.throwIfAborted()
    const w = image.naturalWidth, h = image.naturalHeight
    if (![w, h].every(n => n > 0 && n <= 16384) || w * h > 64 * 1024 * 1024) throw new Error('图片尺寸超限。')
    return { w, h }
  } finally { image.removeAttribute('src') }
}
