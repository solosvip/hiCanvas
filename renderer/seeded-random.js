// Numbers that vary from one object to the next but stay the same for an object: Marsaglia's
// xorshift128 seeded with the object's id the way the MIT seedrandom package's xor128 seeds it
// (each character xored in, 64 more steps). Each call gives the next signed 32-bit integer.
// A stylus tap's dot size (#378) and a cloud's bumps (#381) are drawn from it.
export function seededIntegers(id) {
  let x = 0, y = 0, z = 0, w = 0
  const next = () => {
    const t = x ^ (x << 11)
    x = y
    y = z
    z = w
    w ^= (w >>> 19) ^ t ^ (t >>> 8)
    return w | 0
  }
  const seed = String(id)
  for (let k = 0; k < seed.length + 64; k++) {
    x ^= seed.charCodeAt(k) | 0
    next()
  }
  return next
}
