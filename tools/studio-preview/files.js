// Files made of several: a zip with each as it is, and a PDF with a picture to a page. Nothing is packed
// smaller: pictures and films already are.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
function sumOf(bytes) {
  let c = ~0
  for (const byte of bytes) c = table[(c ^ byte) & 255] ^ (c >>> 8)
  return ~c >>> 0
}
const text = string => new TextEncoder().encode(string)
// Numbers as the zip format writes them, `[value, how many bytes]`.
function numbers(...list) {
  const out = new Uint8Array(list.reduce((sum, [, size]) => sum + size, 0))
  let at = 0
  for (const [value, size] of list) for (let i = 0; i < size; i++) out[at++] = Math.floor(value / 256 ** i) & 255
  return out
}

// What no system takes in a file's name, left out.
export const fileName = name => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || '画板'

export function zip(files, now = new Date()) {
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
    taken = new Set(),
    body = [],
    list = []
  let at = 0
  for (const { name, bytes } of files) {
    let own = name.replace(/[/\\:]/g, ' ')
    for (let n = 2; taken.has(own); n++) own = name.replace(/(\.[^.]*)?$/, ` ${n}$1`)
    taken.add(own)
    const label = text(own),
      size = bytes.length
    // 0x0800: the names are UTF-8.
    const about = [
      [20, 2],
      [0x0800, 2],
      [0, 2],
      [time, 2],
      [date, 2],
      [sumOf(bytes), 4],
      [size, 4],
      [size, 4],
      [label.length, 2],
      [0, 2],
    ]
    const head = numbers([0x04034b50, 4], ...about)
    body.push(head, label, bytes)
    list.push(numbers([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), label)
    at += head.length + label.length + size
  }
  const length = list.reduce((sum, part) => sum + part.length, 0)
  const end = numbers([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [length, 4], [at, 4], [0, 2])
  return new Blob([...body, ...list, end], { type: 'application/zip' })
}

// `pages`: JPEG bytes with their size in pixels; every page is `wide` points across.
export function pdf(pages, wide = 960) {
  const parts = [],
    places = []
  let at = 0
  const put = (...pieces) => {
    for (const piece of pieces) {
      const bytes = typeof piece === 'string' ? text(piece) : piece
      parts.push(bytes)
      at += bytes.length
    }
  }
  const object = (id, ...pieces) => {
    places[id] = at
    put(`${id} 0 obj\n`, ...pieces, '\nendobj\n')
  }
  put('%PDF-1.4\n%\u00e2\u00e3\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)
  pages.forEach(({ bytes, w, h }, i) => {
    const id = 3 + i * 3,
      tall = Math.round(((wide * h) / w) * 100) / 100,
      draw = `q ${wide} 0 0 ${tall} 0 0 cm /P Do Q`
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wide} ${tall}] /Contents ${id + 1} 0 R /Resources << /XObject << /P ${id + 2} 0 R >> >> >>`,
    )
    object(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 `,
      `/Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,
      bytes,
      '\nendstream',
    )
  })
  const start = at,
    count = 3 + pages.length * 3
  put(`xref\n0 ${count}\n0000000000 65535 f \n`, ...places.slice(1).map(place => `${String(place).padStart(10, '0')} 00000 n \n`))
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

export const bytesOf = async src => new Uint8Array(await (await fetch(src)).arrayBuffer())
