// A picture file drawn on a canvas of its own, to read its pixels off.
export async function pictureCanvas(bytes, type, doc = document) {
  const picture = await createImageBitmap(new Blob([bytes], { type }))
  const canvas = Object.assign(doc.createElement('canvas'), { width: picture.width, height: picture.height })
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(picture, 0, 0)
  picture.close()
  return context
}
