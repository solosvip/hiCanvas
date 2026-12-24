// The pixels of a PNG, for checks that read a screenshot (#622): Playwright's WebKit gives its
// pictures only as PNG, where Electron's gave raw pixels too (toBitmap). Reads the PNGs a browser
// writes: 8 bits a channel, grey, RGB, grey with alpha or RGBA, not interlaced, any row filter.
import { inflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 }

// { width, height, data }: data is RGBA, four bytes a pixel, rows top to bottom.
export function pngPixels(png) {
  if (!Buffer.isBuffer(png) || !png.subarray(0, 8).equals(SIGNATURE)) throw new Error('不是 PNG 图片。')
  let header = null
  const parts = []
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at), kind = png.toString('latin1', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + length)
    if (kind === 'IHDR') header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] }
    else if (kind === 'IDAT') parts.push(body)
    else if (kind === 'IEND') break
    at += 12 + length
  }
  if (!header) throw new Error('PNG 图片缺少文件头。')
  const { width, height, depth, color, interlace } = header, channels = CHANNELS[color]
  if (depth !== 8 || !channels || interlace) throw new Error(`读不了这种 PNG：位深 ${depth}，颜色类型 ${color}，交错 ${interlace}。`)
  const raw = inflateSync(Buffer.concat(parts)), stride = width * channels
  if (raw.length < (stride + 1) * height) throw new Error('PNG 图片的像素数据不完整。')
  const rows = Buffer.alloc(stride * height)
  for (let y = 0, at = 0; y < height; y++, at += stride + 1) unfilter(raw, at, rows, y * stride, stride, channels)
  if (channels === 4) return { width, height, data: rows }
  const data = Buffer.alloc(width * height * 4), grey = channels < 3
  for (let i = 0, o = 0; i < rows.length; i += channels, o += 4) {
    data[o] = rows[i]; data[o + 1] = rows[grey ? i : i + 1]; data[o + 2] = rows[grey ? i : i + 2]
    data[o + 3] = channels === 2 ? rows[i + 1] : 255
  }
  return { width, height, data }
}

// The row at `at` of `raw` (its filter, then its bytes) back from that filter, written into `out` at `start`; the row
// above is already there. A loop a filter: asking which at every byte took most of the time of reading a screenshot
// (#918). A byte keeps what it is given modulo 256.
function unfilter(raw, at, out, start, stride, step) {
  const filter = raw[at], end = start + stride, first = start + Math.min(step, stride), from = at + 1 - start
  const top = start === 0
  // The first row has nothing above: up is nothing, and Paeth is left.
  if (filter === 0 || (filter === 2 && top)) raw.copy(out, start, at + 1, at + 1 + stride)
  else if (filter === 1 || (filter === 4 && top)) {
    for (let i = start; i < first; i++) out[i] = raw[i + from]
    for (let i = first; i < end; i++) out[i] = raw[i + from] + out[i - step]
  } else if (filter === 2) {
    for (let i = start; i < end; i++) out[i] = raw[i + from] + out[i - stride]
  } else if (filter === 3) {
    for (let i = start; i < first; i++) out[i] = raw[i + from] + (top ? 0 : out[i - stride] >> 1)
    if (top) for (let i = first; i < end; i++) out[i] = raw[i + from] + (out[i - step] >> 1)
    else for (let i = first; i < end; i++) out[i] = raw[i + from] + ((out[i - step] + out[i - stride]) >> 1)
  } else if (filter === 4) {
    for (let i = start; i < first; i++) out[i] = raw[i + from] + out[i - stride]
    for (let i = first; i < end; i++) {
      // Paeth, written out: of left, up and the corner, the nearest to left + up - corner.
      const left = out[i - step], up = out[i - stride], corner = out[i - stride - step]
      const p = up - corner, q = left - corner, a = p < 0 ? -p : p, b = q < 0 ? -q : q, c = p + q < 0 ? -p - q : p + q
      out[i] = raw[i + from] + (a <= b && a <= c ? left : b <= c ? up : corner)
    }
  } else if (stride) throw new Error(`PNG 图片的行过滤方式不认识：${filter}。`)
}

// The same pixels in Electron's order for a screenshot's bitmap: blue, green, red, alpha.
export function bgra({ data }) {
  const out = Buffer.alloc(data.length)
  for (let i = 0; i < data.length; i += 4) { out[i] = data[i + 2]; out[i + 1] = data[i + 1]; out[i + 2] = data[i]; out[i + 3] = data[i + 3] }
  return out
}
