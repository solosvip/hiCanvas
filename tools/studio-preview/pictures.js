import { app } from './scenes/app.js'
import { bailu } from './scenes/bailu.js'
import { daxue } from './scenes/daxue.js'
import { dashu } from './scenes/dashu.js'
import { lichun } from './scenes/lichun.js'
import { photo } from './scenes/photo.js'
import { adjust, boundsOf, colourWord, retouch, surface } from './scenes/retouch.js'
import { circle } from './scenes/brush.js'
import { look } from './scenes/outline.js'

// The preview's pictures and what may be asked of them, standing in for the image model and for the
// service that says what is where in a picture. A sample picture is a scene that can be painted again
// with a wish changed; a picture from outside is worked on as pixels.
export const scenes = Object.freeze({ lichun, dashu, bailu, daxue, photo, app })
const startFile = scene => new URL(`./assets/${scene.id}.jpg`, import.meta.url).pathname
const pause = () => new Promise(resolve => setTimeout(resolve)),
  wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const shapes = new Map(),
  shape = d => {
    if (!shapes.has(d)) shapes.set(d, new Path2D(d))
    return shapes.get(d)
  }
// Beside something small it is meant as well: between the birds of a flock, along a stalk.
const beside = 44,
  hit = document.createElement('canvas').getContext('2d')
hit.lineWidth = beside
const shows = ({ d, little, matrix: [a, , , f, e, g] }, x, y) => {
  const [px, py] = [(x - e) / a, (y - g) / f]
  return hit.isPointInPath(shape(d), px, py) || (little && hit.isPointInStroke(shape(d), px, py))
}
// The same object for the same outline, so that what shows it knows it has not changed.
const outlines = new WeakMap(),
  outlineOf = (region, w, h) => {
    if (!outlines.has(region)) outlines.set(region, { d: region.d, matrix: region.matrix, w, h })
    return outlines.get(region)
  }

export function createPictures() {
  const known = new Map(),
    areas = new Map(),
    looking = new Map()
  for (const scene of Object.values(scenes)) known.set(startFile(scene), { scene, state: {}, name: scene.name, w: scene.w, h: scene.h })
  const loaded = new Map()
  const load = src => {
    if (!loaded.has(src))
      loaded.set(
        src,
        (async () => {
          const image = new Image()
          image.src = src
          await image.decode()
          return image
        })(),
      )
    return loaded.get(src)
  }
  const info = src => known.get(src) ?? null

  async function paint(entry, state, scale = 1) {
    const { scene, w, h } = entry,
      canvas = surface(w * scale, h * scale),
      ctx = canvas.getContext('2d', { willReadFrequently: Boolean(state.adjust) })
    await pause()
    if (scene) {
      await scene.prepare?.(state)
      ctx.scale(scale, scale)
      scene.paint(ctx, state)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    } else retouch(ctx, await load(entry.src), canvas.width, canvas.height, state, entry.regions?.map(region => ({ ...region })) ?? [])
    if (state.adjust) adjust(ctx, canvas.width, canvas.height, state.adjust)
    return canvas
  }
  const keep = (canvas, entry) => {
    const clear = entry.state.cutout || entry.state.only
    const src = clear ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9)
    const made = { ...entry, src, mimeType: clear ? 'image/png' : 'image/jpeg' }
    known.set(src, made)
    return { src, name: made.name, w: canvas.width, h: canvas.height, mimeType: made.mimeType }
  }
  const merged = (before, wish) => {
    const parts = { ...before.parts }
    for (const [id, change] of Object.entries(wish.parts ?? {})) {
      const old = parts[id] ?? {}
      parts[id] = {
        ...old,
        ...change,
        ...(change.scale && { scale: (old.scale ?? 1) * change.scale }),
        ...(change.dx && { dx: (old.dx ?? 0) + change.dx }),
        ...(change.dy && { dy: (old.dy ?? 0) + change.dy }),
      }
    }
    return { ...before, ...wish, parts }
  }

  return {
    info,
    startFile: id => startFile(scenes[id]),
    starting: () => Object.values(scenes).map(scene => ({ src: startFile(scene), name: scene.name, w: scene.w, h: scene.h })),
    // Learns a picture it has not seen (put on the board from outside), so that it can be worked on.
    async meet(src, name) {
      if (known.has(src)) return known.get(src)
      const image = await load(src),
        entry = { scene: null, src, state: {}, name, w: image.naturalWidth, h: image.naturalHeight, regions: [] }
      known.set(src, entry)
      return entry
    },
    // What is at a point (in fractions of the picture): what shows there, and what else it might be, as what lies under it.
    async at(src, name, { x, y }) {
      const seen = async () => {
        const entry = await this.meet(src, name)
        if (entry.scene) await this.look(src)
        else areas.set(src, entry.regions)
        return entry
      }
      // The service this stands in for takes about this long.
      const [entry] = await Promise.all([seen(), wait(420)]),
        { w, h } = entry
      const here = areas
          .get(src)
          .filter(region => region.covers?.(x * w, y * h) || shows(region, x * w, y * h))
          .reverse(),
        top = here.find(region => shows(region, x * w, y * h)) ?? here[0]
      if (top)
        return {
          part: top.id,
          name: top.name,
          outline: outlineOf(top, w, h),
          others: [...here.filter(region => region !== top).map(({ name, id }) => ({ name, part: id })), { name: '整张图', part: 'whole' }],
        }
      const image = await load(src),
        few = surface(9, 9),
        ctx = few.getContext('2d', { willReadFrequently: true }),
        r = Math.min(w, h) * 0.09
      ctx.drawImage(image, x * w - r / 2, y * h - r / 2, r, r, 0, 0, 9, 9)
      const sum = [0, 0, 0],
        { data } = ctx.getImageData(0, 0, 9, 9)
      for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += data[i + k] / 81
      const place = `${y < 0.34 ? '上' : y > 0.66 ? '下' : '中'}${x < 0.34 ? '左' : x > 0.66 ? '右' : '间'}`,
        words = {
          上左: '左上角',
          上间: '顶部',
          上右: '右上角',
          中左: '左侧',
          中间: '中间',
          中右: '右侧',
          下左: '左下角',
          下间: '底部',
          下右: '右下角',
        }
      const id = `spot-${areas.get(src).length + 1}`,
        d = circle(x * w, y * h, r * 1.3),
        region = { id, name: `${words[place]}的${colourWord(sum)}`, d, matrix: [1, 0, 0, 1, 0, 0] }
      if (!entry.scene) entry.regions.push(region)
      return {
        part: id,
        name: region.name,
        outline: { d, matrix: region.matrix, w, h },
        others: [
          { name: '主体', part: id },
          { name: '整张图', part: 'whole' },
        ],
      }
    },
    // What was made out already, at once: for a hint under a moving pointer. Null while it is not known.
    known(src, { x, y }) {
      const entry = info(src),
        seen = areas.get(src)
      if (!entry?.scene) return null
      if (!seen) {
        void this.look(src)
        return null
      }
      const { w, h } = entry,
        region = seen.findLast(one => shows(one, x * w, y * h))
      return region ? { name: region.name, outline: outlineOf(region, w, h) } : null
    },
    look(src) {
      if (!looking.has(src))
        looking.set(
          src,
          (async () => {
            const { scene, state } = info(src)
            await scene.prepare?.(state)
            // An interface is made of boxes and the photograph's lines are known; a painting is looked at.
            areas.set(src, scene.exact ? scene.paint(surface(1, 1).getContext('2d'), state) : await look(scene, state))
          })(),
        )
      return looking.get(src)
    },
    parts: async src => {
      const entry = info(src)
      if (!entry?.scene) return []
      await entry.scene.prepare?.(entry.state)
      return entry.scene.paint(surface(1, 1).getContext('2d'), entry.state)
    },
    // The same picture with a wish carried out, as a new picture.
    async change(src, wish, { name, scale = 1 } = {}) {
      const entry = info(src),
        state = merged(entry.state, wish)
      return keep(await paint(entry, state, scale), { ...entry, state, name: name ?? entry.name })
    },
    async make(id, wish = {}, name) {
      const scene = scenes[id],
        entry = { scene, w: scene.w, h: scene.h, state: wish, name: name ?? scene.name }
      return keep(await paint(entry, wish), entry)
    },
    // 调色 while its sliders move: a small canvas, straight away.
    async draft(src, wish, width) {
      const entry = info(src)
      return paint(entry, merged(entry.state, wish), width / entry.w)
    },
    // 扩图: the picture kept in the middle, what lies beyond it carried on from its edges.
    async expand(src, ratio) {
      const entry = info(src),
        image = await load(src),
        w = image.naturalWidth,
        h = image.naturalHeight,
        wide = ratio > w / h
      const W = wide ? Math.round(h * ratio) : w,
        H = wide ? h : Math.round(w / ratio),
        canvas = surface(W, H),
        ctx = canvas.getContext('2d'),
        x = (W - w) / 2,
        y = (H - h) / 2
      for (const [sx, sy] of wide
        ? [
            [-1, 0],
            [1, 0],
          ]
        : [
            [0, -1],
            [0, 1],
          ]) {
        ctx.save()
        ctx.translate(x + (sx > 0 ? w * 2 : 0), y + (sy > 0 ? h * 2 : 0))
        ctx.scale(sx ? -1 : 1, sy ? -1 : 1)
        ctx.drawImage(image, 0, 0)
        ctx.restore()
      }
      ctx.drawImage(image, x, y)
      const made = canvas.toDataURL('image/jpeg', 0.9)
      known.set(made, { scene: null, src: made, state: {}, name: entry.name, w: W, h: H, regions: [] })
      return { src: made, name: entry.name, w: W, h: H, mimeType: 'image/jpeg' }
    },
    // 拆分图层: each part a picture of its own, cut to where it is.
    async split(src) {
      const entry = info(src),
        out = []
      if (entry.scene) await this.look(src)
      for (const region of entry.scene ? areas.get(src) : []) {
        const box = region.all ?? boundsOf(region.d),
          pad = 24,
          x = Math.max(0, box.x - pad),
          y = Math.max(0, box.y - pad)
        const w = Math.min(entry.w, box.x + box.w + pad) - x,
          h = Math.min(entry.h, box.y + box.h + pad) - y
        if (w < 4 || h < 4) continue
        const full = await paint(entry, { ...entry.state, weather: null, only: region.id }),
          cut = surface(w, h)
        cut.getContext('2d').drawImage(full, -x, -y)
        const picture = { src: cut.toDataURL('image/png'), name: region.name, w: cut.width, h: cut.height, mimeType: 'image/png' }
        known.set(picture.src, { scene: null, src: picture.src, state: {}, name: region.name, w: cut.width, h: cut.height, regions: [] })
        out.push({ ...picture, x, y })
      }
      return { parts: out, w: entry.w, h: entry.h }
    },
  }
}
