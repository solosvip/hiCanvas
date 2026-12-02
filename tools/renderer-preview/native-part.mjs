// Which share of a native check this run is, from HICANVAS_NATIVE_PART (say 2/3, #316):
// tools/run-native-checks.mjs sets it so one long check can run on several machines at
// once. Unset, the run is the whole check. Written wrong, a share would run nothing and
// pass, so it stops instead.
export function nativePart() {
  const text = process.env.HICANVAS_NATIVE_PART || '1/1'
  const [part, parts] = text.split('/').map(Number)
  if (!(Number.isInteger(part) && Number.isInteger(parts) && part >= 1 && part <= parts)) throw new Error(`HICANVAS_NATIVE_PART 写成「第几份/共几份」，比如 2/3，现在是 ${text}。`)
  return { part, parts, mine: index => index % parts === part - 1 }
}

// Shares of one check that run on the same machine at once (#321) each keep their
// output, results and screenshots, in a folder of their own.
export function partFolder(path) {
  const { part, parts } = nativePart()
  return parts > 1 ? `${path}-${part}-of-${parts}` : path
}
