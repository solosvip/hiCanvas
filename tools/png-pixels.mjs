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
  for (let y = 0, at = 0; y < height; y++, at += stride + 1) unfilter(raw[at], raw.subarray(at + 1, at + 1 + stride), rows, y * stride, stride, channels)
  const data = Buffer.alloc(width * height * 4)
  for (let i = 0, o = 0; i < rows.length; i += channels, o += 4) {
    const grey = channels < 3
    data[o] = rows[i]; data[o + 1] = rows[grey ? i : i + 1]; data[o + 2] = rows[grey ? i : i + 2]
    data[o + 3] = channels === 4 ? rows[i + 3] : channels === 2 ? rows[i + 1] : 255
  }
  return { width, height, data }
}

// One row back from its filter, written into `out` at `start`; the row above is already there.
function unfilter(filter, row, out, start, stride, step) {
  for (let x = 0; x < stride; x++) {
    const left = x >= step ? out[start + x - step] : 0, up = start ? out[start + x - stride] : 0
    const corner = start && x >= step ? out[start + x - stride - step] : 0
    const guess = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? paeth(left, up, corner) : NaN
    if (Number.isNaN(guess)) throw new Error(`PNG 图片的行过滤方式不认识：${filter}。`)
    out[start + x] = (row[x] + guess) & 255
  }
}

function paeth(left, up, corner) {
  const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner)
  return a <= b && a <= c ? left : b <= c ? up : corner
}

// The same pixels in Electron's order for a screenshot's bitmap: blue, green, red, alpha.
export function bgra({ data }) {
  const out = Buffer.alloc(data.length)
  for (let i = 0; i < data.length; i += 4) { out[i] = data[i + 2]; out[i + 1] = data[i + 1]; out[i + 2] = data[i]; out[i + 3] = data[i + 3] }
  return out
}
