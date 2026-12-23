import { random } from './brush.js'

// A picture that looks like a photograph, computed: a range of forested ridges at sunrise with fog in
// the valleys, seen as a camera sees a height map (near to far, each column painted upwards). Slow
// (seconds), so tools/studio-preview/paint.mjs runs it once and keeps the picture; without its sun and without its
// mist as well, for when they are wished away.
export function mountains(width, height, { sun: shining = 1, mist = 1 } = {}) {
  const N = 1536,
    fine = new Float32Array(N * N),
    plain = new Float32Array(N * N),
    next = random(4),
    perm = new Uint8Array(512),
    grad = new Float32Array(512)
  for (let i = 0; i < 256; i++) perm[i] = i
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[perm[i], perm[j]] = [perm[j], perm[i]]
  }
  for (let i = 0; i < 256; i++) {
    perm[i + 256] = perm[i]
    grad[i] = grad[i + 256] = next() * 2 - 1
  }
  const at = (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      u = x - xi,
      v = y - yi,
      s = u * u * (3 - 2 * u),
      t = v * v * (3 - 2 * v),
      a = perm[xi & 255],
      b = perm[(xi + 1) & 255]
    const p = grad[a + (yi & 255)],
      q = grad[b + (yi & 255)],
      r = grad[a + ((yi + 1) & 255)],
      w = grad[b + ((yi + 1) & 255)]
    return (p + (q - p) * s) * (1 - t) + (r + (w - r) * s) * t
  }
  const fbm = (x, y, octaves) => {
    let sum = 0,
      gain = 0.5
    for (let o = 0; o < octaves; o++) {
      sum += at(x, y) * gain
      const nx = x * 1.62 - y * 1.18 + 3.1
      y = x * 1.18 + y * 1.62 + 7.7
      x = nx
      gain *= 0.5
    }
    return sum
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / 150,
        v = y / 150,
        wx = u + fbm(u * 0.8 + 9, v * 0.8, 3) * 0.9,
        wy = v + fbm(u * 0.8, v * 0.8 + 5, 3) * 0.9
      let sum = 0,
        gain = 0.55,
        freq = 1,
        carry = 1
      for (let o = 0; o < 7; o++) {
        const n = at(wx * freq + o * 13.1, wy * freq + o * 7.3),
          ridge = 1 - Math.sqrt(n * n + 0.0016)
        const r = ridge * ridge * carry
        sum += r * gain
        carry = Math.min(1, r * 1.5)
        gain *= 0.5
        freq *= 2.07
        if (o === 3) plain[y * N + x] = sum + 0.03
      }
      fine[y * N + x] = sum
    }
  const sample = (map, x, y) => {
    x = ((x % N) + N) % N
    y = ((y % N) + N) % N
    const xi = Math.floor(x),
      yi = Math.floor(y),
      u = x - xi,
      v = y - yi,
      x1 = (xi + 1) % N,
      y1 = (yi + 1) % N
    return (map[yi * N + xi] * (1 - u) + map[yi * N + x1] * u) * (1 - v) + (map[y1 * N + xi] * (1 - u) + map[y1 * N + x1] * u) * v
  }
  const data = new Uint8ClampedArray(width * height * 4),
    rgb = new Float32Array(width * height * 3),
    horizon = height * 0.43,
    focal = height * 1.18
  const sunX = width * 0.69,
    sunY = height * 0.335
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const haze = (px, py) => {
    const d = Math.hypot((px - sunX) / width, (py - sunY) / width),
      up = Math.min(1, Math.max(0, 1 - py / horizon)),
      near = Math.exp(-d * d * 7) * shining,
      core = Math.exp(-d * d * 60) * shining
    return [0.93 - up * 0.36 + near * 0.12 + core * 0.16, 0.815 - up * 0.2 + near * 0.05 + core * 0.16, 0.735 - up * 0.02 - near * 0.09 + core * 0.12]
  }
  for (let py = 0; py < height; py++)
    for (let px = 0; px < width; px++) {
      const c = haze(px, py),
        i = (py * width + px) * 3,
        streak = smooth(-0.02, 0.34, fbm((px / width) * 2.2 + 3, (py / height) * 9 + 1, 6)) * smooth(horizon, 0, py) * 0.55
      rgb[i] = c[0] + (1.0 - c[0]) * streak * 0.5
      rgb[i + 1] = c[1] + (0.86 - c[1]) * streak * 0.6
      rgb[i + 2] = c[2] + (0.8 - c[2]) * streak * 0.6
    }
  const eye = 1.24,
    floor = new Float32Array(width).fill(height)
  const shapeAt = (wx, z) => {
    const spread = smooth(1.2, 4.2, z),
      valley = 1 - Math.exp(-((wx + 0.12 * z - 0.1) ** 2) / (0.2 + z * 0.1)) * 0.72
    const x = wx * 210 + 830,
      y = z * 205 + 208,
      far = smooth(1.5, 3.4, z),
      tall = far >= 1 ? sample(plain, x, y) : sample(fine, x, y) * (1 - far) + sample(plain, x, y) * far
    return tall * (0.34 + spread * 0.74) * valley * (z < 2.3 ? 0.95 : 1)
  }
  for (let step = 0, z = 0.62; z < 21; step++, z *= 1.0032) {
    const e = 0.0022 * (1 + z * 0.6)
    for (let px = 0; px < width; px++) {
      const wx = ((px - width / 2) / focal) * z,
        base = shapeAt(wx, z),
        leaf = 1 - smooth(2.4, 5.2, z)
      const tree = leaf ? (Math.max(0, at(wx * 168, z * 128)) * 0.017 + Math.max(0, at(wx * 420, z * 300)) * 0.008) * leaf : 0,
        tall = base + tree,
        y = horizon + ((eye - tall) / z) * focal * 0.62
      if (y >= floor[px]) continue
      const dx = (shapeAt(wx + e, z) - base) / e,
        dz = (shapeAt(wx, z + e) - base) / e,
        l = 1 / Math.hypot(dx, dz, 1.0)
      const sun = Math.max(0, (dx * -0.66 + 0.36 + dz * -0.36) * l),
        sky = 0.5 + 0.5 * l
      const speck = 0.72 + leaf * (at(wx * 320 + 9, z * 220) * 0.34 + at(wx * 900, z * 640 + 4) * 0.28)
      let r = (0.07 + sun * 0.5) * speck + sky * 0.045,
        g = (0.1 + sun * 0.4) * speck + sky * 0.064,
        b = (0.095 + sun * 0.2) * speck + sky * 0.088
      const wisp = fbm((wx * 1.5) / (1 + z * 0.06) + 4, z * 1.2, 5),
        low = Math.exp(-(tall - 0.2) * 5.4),
        fog = 1 - Math.exp(-(Math.max(0, z - 0.8) * 0.15 + smooth(1.0, 3.2, z) * low * mist * Math.max(0.1, 1.15 + wisp * 2.6)))
      const from = Math.max(0, Math.ceil(y)),
        to = Math.min(height, Math.ceil(floor[px]))
      for (let py = from; py < to; py++) {
        const h = haze(px, Math.min(py, horizon * 1.02)),
          i = (py * width + px) * 3,
          cool = smooth(1, 9, z) * 0.1
        rgb[i] = r + (h[0] - 0.05 - cool - r) * fog
        rgb[i + 1] = g + (h[1] - 0.01 - cool * 0.5 - g) * fog
        rgb[i + 2] = b + (h[2] + 0.06 - b) * fog
      }
      floor[px] = Math.min(floor[px], y)
    }
  }
  const curve = x => {
    x = Math.max(0, x)
    x = (x * (1 + x * 0.12)) / (1 + x * 0.14)
    return Math.pow(Math.min(1, x), 0.92)
  }
  for (let py = 0; py < height; py++)
    for (let px = 0; px < width; px++) {
      const i = (py * width + px) * 3,
        o = (py * width + px) * 4,
        d = Math.hypot((px - sunX) / width, (py - sunY) / width),
        flare = Math.exp(-d * 4.6) * 0.15 * shining
      const edge = 1 - 0.24 * Math.pow(Math.hypot(px / width - 0.5, (py / height - 0.5) * 1.05) * 1.36, 3),
        film = (next() + next() - 1) * 0.03
      data[o] = curve(rgb[i] * edge + flare) * 255 + film * 255
      data[o + 1] = curve(rgb[i + 1] * edge + flare * 0.72) * 255 + film * 250
      data[o + 2] = curve(rgb[i + 2] * edge + flare * 0.42) * 255 + film * 262
      data[o + 3] = 255
    }
  return new ImageData(data, width, height)
}
