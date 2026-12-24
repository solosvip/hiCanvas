import { coloursOf, headLength, moves } from './picture-file.js'
import { isStill, keepCopy, keptCopy, tidyCopies } from './picture-store.js'

// Makes a smaller copy of a picture (./picture-copies.js) away from the page, which goes on drawing. From the picture
// itself in one step at the best setting, which is nearest to what the screen draws of the picture: halved time and
// again, or at a lesser one, it is softer or rougher. Without loss: a JPEG of WebKit's has a colour for every four
// points only, and small coloured words turn pale in it.
async function copyOf(source, size) {
  const kept = await new Promise(done => { keptCopy(source, size, () => done(null)).then(done) })
  if (kept && await isStill(source, kept.file)) return { own: kept.own, copy: kept.copy }
  const answer = await fetch(source, { cache: 'no-store' })
  if (!answer.ok) throw new Error(`picture ${answer.status}`)
  const file = await answer.blob()
  const head = new TextDecoder('latin1').decode(await file.slice(0, headLength).arrayBuffer())
  if (moves(head)) return { own: 0 }
  const whole = await createImageBitmap(file), own = Math.max(whole.width, whole.height), part = size / own
  if (part >= 1) { whole.close(); return { own } }
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(whole.width * part)), Math.max(1, Math.round(whole.height * part)))
  // `willReadFrequently` has the processor draw it: the graphics chip takes no notice of the quality asked for below.
  const pen = canvas.getContext('2d', { colorSpace: coloursOf(head), willReadFrequently: true })
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(whole, 0, 0, canvas.width, canvas.height)
  whole.close()
  return { own, copy: await canvas.convertToBlob({ type: 'image/png' }), file: file.size }
}

// `own` is the picture's own size, 0 for one there is no copy to make of; `file` comes with a copy made just now,
// which is kept for the next time. Each worker looks once whether those kept have become too many or too old.
let tidied = null
self.onmessage = async ({ data: { source, size } }) => {
  const made = await copyOf(source, size).catch(() => ({ own: 0 }))
  self.postMessage(made)
  if (made.file) await keepCopy(source, size, made)
  tidied ??= tidyCopies()
}
