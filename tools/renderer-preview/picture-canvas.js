// A picture file drawn on a canvas of its own, to read its pixels off. Not by way of an ImageBitmap: that one is kept with
// the graphics library, which draws nothing where these checks run (../webkit-on-linux.mjs).
export async function pictureCanvas(bytes, type, doc = document) {
  const image = doc.createElement('img'), url = URL.createObjectURL(new Blob([bytes], { type }))
  try {
    image.src = url
    await image.decode()
    const canvas = Object.assign(doc.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight })
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    return context
  } finally { URL.revokeObjectURL(url) }
}
