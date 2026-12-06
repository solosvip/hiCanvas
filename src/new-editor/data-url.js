// A picture's bytes as a data address, as the local service takes pictures sent to it (flattening,
// #465; the annotation buttons' screenshot, #443). Encoded in slices: one call would pass every byte
// as an argument and overflow on a large picture.
export function bytesDataUrl(mime, bytes) {
  let binary = ''
  for (let start = 0; start < bytes.length; start += 32768) binary += String.fromCharCode(...bytes.subarray(start, start + 32768))
  return `data:${mime};base64,${btoa(binary)}`
}
