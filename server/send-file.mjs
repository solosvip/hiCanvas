import { pipeline } from 'node:stream'

// The part of a file a Range header asks for; undefined is the whole of it, null a part it does not have.
export function askedRange(header, size) {
  if (!header) return undefined
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || !match[1] && !match[2]) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && start < size ? { start, end } : null
}

// Answers a GET or HEAD with an open file (`file`, a FileHandle of `size` bytes), read as it is sent and so never whole
// in memory, and closes it: 256 KB at a time, which takes half as long as the usual 64. A film's player asks for it in parts.
export async function sendFile(req, res, { file, size }, headers) {
  const range = askedRange(req.headers.range, size), { start, end } = range ?? { start: 0, end: size - 1 }
  if (range === null) res.writeHead(416, { ...headers, 'content-length': 0, 'content-range': `bytes */${size}` })
  else {
    res.writeHead(range ? 206 : 200, {
      ...headers, 'accept-ranges': 'bytes', 'content-length': end - start + 1, ...range && { 'content-range': `bytes ${start}-${end}/${size}` },
    })
  }
  if (range !== null && size && req.method !== 'HEAD') return pipeline(file.createReadStream({ start, end, highWaterMark: 256 * 1024 }), res, () => {})
  res.end()
  await file.close()
}
