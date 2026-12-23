import { canvasToScreen, screenToCanvas } from '../../renderer/geometry.js'
import { renderCanvasExport } from '../../renderer/index.js'

// What the studio does to a board in one step each, beyond the editing layer's own actions: an AI frame put
// where there is room and filled, a picture taken apart, several things made one picture or files.
export const newId = kind => `${kind}:${crypto.randomUUID()}`
export const assetRecord = (id, { name, src, w, h, mimeType }) => ({
  id,
  typeName: 'asset',
  type: 'image',
  props: { name, src, w, h, mimeType, isAnimated: false },
  meta: {},
})
const dataUrl = blob =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
// The part of a picture that fills a box of another shape.
export function cover(picture, w, h) {
  const ratio = w / h,
    own = picture.w / picture.h,
    x = own > ratio ? (1 - ratio / own) / 2 : 0,
    y = own < ratio ? (1 - own / ratio) / 2 : 0
  return x || y ? { topLeft: { x, y }, bottomRight: { x: 1 - x, y: 1 - y } } : null
}
const frames = { 'ai-image': [512, 683], 'ai-draft': [1024, 576], 'ai-film': [1024, 576], 'ai-slides': [1048, 600] }
// Room over a frame for its name and the bar with what can be done.
const roomy = { top: 146 }
const slide = { w: 1024, h: 576, pad: 12, gap: 32 },
  longest = pages => slide.pad * 2 + pages * slide.w + (pages - 1) * slide.gap

export function createEdits({
  store,
  session,
  interaction,
  canvas,
  pictures,
  commit,
  boxOf,
  childrenOf,
  assetOf,
  nameOf,
  pictureOf,
  topLevel,
  paper,
  api,
}) {
  // The free place for a box, nearest to where it is wanted: there, or beside what lies there. Over a frame there is
  // room for its name, as large on the screen from wherever it is seen: from here, or from where all of it is in view.
  function freePlace(w, h, middle, { lead = w, except = null, named = false } = {}) {
    const { z } = interaction.state.get().camera,
      gap = 40,
      over = named ? Math.max(gap, Math.min(320, 44 / Math.min(z, api().fitted({ x: 0, y: 0, w, h }, roomy).z))) : gap,
      taken = topLevel()
        .filter(shape => shape.id !== except)
        .map(shape => boxOf(shape.id))
        .filter(Boolean)
    const away = box => Math.hypot(box.x + box.w / 2 - middle.x, box.y + box.h / 2 - middle.y),
      near = [...taken].sort((a, b) => away(a) - away(b)).slice(0, 40)
    const xs = [middle.x - lead / 2, ...near.flatMap(box => [box.x + box.w + gap, box.x - gap - w])],
      ys = [middle.y - h / 2, ...near.flatMap(box => [box.y + box.h + over, box.y - over - h])]
    let best = null
    for (const x of xs)
      for (const y of ys) {
        const far = Math.hypot(x + lead / 2 - middle.x, y + h / 2 - middle.y) * (y < ys[0] - 1 || x < xs[0] - 1 ? 1.25 : 1)
        if (
          (best && far >= best.far) ||
          taken.some(box => x < box.x + box.w + gap - 1 && x + w > box.x - gap + 1 && y < box.y + box.h + over - 1 && y + h > box.y - over + 1)
        )
          continue
        best = { x, y, far }
      }
    const { x, y } = best ?? { x: xs[0], y: ys[0] }
    return { x: Math.round(x), y: Math.round(y) }
  }
  // Drawn whole or not at all: a picture the renderer could not read would be left out without a word. A board
  // too wide for one picture is drawn smaller.
  async function drawn(ids, options) {
    const one = await renderCanvasExport(session.store.getStoreSnapshot('document'), {
      ids,
      fit: true,
      theme: interaction.state.get().theme,
      document: canvas.ownerDocument,
      host: canvas,
      ...options,
    })
    if (one.blockedResources || one.failedResources) throw new Error('A picture on the board could not be read.')
    return one
  }
  // Several things on the board's colour have some of it around them; one alone is cut to itself, a frame without its name.
  const written = async (ids, { format, behind }) => {
    const alone = ids.length === 1 ? store.get(ids[0]) : null,
      bounds = alone?.type === 'frame' && !alone.rotation ? boxOf(alone.id) : undefined
    const one = await drawn(ids, { format, bounds, background: behind ? paper() : null, padding: behind && !alone ? 40 : 0 })
    return one.status === 'complete' ? { bytes: new Uint8Array(one.bytes), mime: one.mime } : null
  }
  const filmIn = id => (store.get(id)?.type === 'video' ? store.get(id) : childrenOf(id).find(one => one.type === 'video'))

  return {
    freePlace,
    // The editing layer makes an AI frame in the middle of the view, over whatever is there and inside it. So
    // the view is over a free place for that moment.
    async makeAi(tool, at = null) {
      const {
          camera,
          viewport: { w: across, h: down },
        } = interaction.state.get(),
        middle = at ?? screenToCanvas({ x: across / 2, y: down / 2 }, camera),
        [w, h] = frames[tool]
      const place = freePlace(tool === 'ai-slides' ? longest(4) : w, h, middle, { lead: w, named: true }),
        before = new Set(interaction.state.get().selectedIds)
      interaction.setCamera({ ...camera, x: across / 2 / camera.z - place.x - w / 2, y: down / 2 / camera.z - place.y - h / 2 })
      const made = interaction.pressToolbarButton({ toolId: tool }),
        [id] = interaction.state.get().selectedIds
      interaction.setCamera(camera)
      if (!id || before.has(id)) return
      void api().reveal([id], roomy)
      await made
    },
    // What it was asked for: a picture takes the frame's place, the rest lies inside it.
    async fill(id, ai, made, asked) {
      const frame = store.get(id)
      if (!frame) return []
      const { w, h } = frame.props,
        commands = [],
        laid = [],
        old = childrenOf(id).map(shape => shape.id)
      const lay = (picture, parentId, x, y, w, h, extra) => {
        const assetId = newId('asset'),
          shape = newId('shape'),
          crop = cover(picture, w, h)
        commands.push(
          { type: 'put', record: assetRecord(assetId, picture) },
          { type: 'create_shape', id: shape, parentId, shapeType: 'image', x, y, props: { assetId, w, h, ...(crop && { crop }) }, ...extra },
        )
        laid.push({ id: shape, picture })
      }
      if (ai === 'image') {
        lay(made, frame.parentId, frame.x, frame.y, w, h, { rotation: frame.rotation })
        commands.push({ type: 'delete', ids: [id] })
      } else {
        if (old.length) commands.push({ type: 'delete', ids: old })
        const meta = { studioMade: { asked, words: made.words } },
          changes = { meta }
        // A page is as long as it is, and its frame with it.
        if (ai === 'page') {
          const long = Math.round((w * made.picture.h) / made.picture.w)
          Object.assign(changes, { props: { h: long } })
          lay(made.picture, id, 0, 0, w, long)
        }
        if (ai === 'slides') {
          const long = longest(made.pages.length),
            tall = slide.pad * 2 + slide.h,
            onBoard = topLevel().some(shape => shape.id === id)
          const place = onBoard ? freePlace(long, tall, { x: frame.x + w / 2, y: frame.y + tall / 2 }, { lead: w, except: id, named: true }) : frame
          Object.assign(changes, { x: place.x, y: place.y, props: { w: long, h: tall } })
          made.pages.forEach((page, i) => lay(page, id, slide.pad + i * (slide.w + slide.gap), slide.pad, slide.w, slide.h))
        }
        if (ai === 'film' && !made.file) lay(made.still, id, 0, 0, w, h)
        if (ai === 'film' && made.file) {
          const assetId = newId('asset'),
            shape = newId('shape'),
            { file, still } = made,
            tall = (w * file.h) / file.w
          commands.push(
            {
              type: 'put',
              record: {
                id: assetId,
                typeName: 'asset',
                type: 'video',
                props: { name: file.name, src: file.src, w: file.w, h: file.h, mimeType: file.mimeType, isAnimated: true },
                meta: {},
              },
            },
            {
              type: 'create_shape',
              id: shape,
              parentId: id,
              shapeType: 'video',
              x: 0,
              y: (h - tall) / 2,
              props: { assetId, w, h: tall, playing: true, autoplay: true },
            },
          )
          laid.push({ id: shape, picture: still, file })
        }
        commands.push({ type: 'update', id, changes })
      }
      await commit(commands)
      for (const { picture, file } of laid) if (!file) await pictures.meet(picture.src, picture.name)
      const show = ai === 'image' ? laid[0].id : id
      api().choose(show)
      void api().reveal([show], ai === 'image' ? undefined : roomy)
      if (made.file) this.playFilm(id, true)
      return laid
    },
    madeOf: id => store.get(id)?.meta?.studioMade ?? null,
    // The pages of a slide set, as they are read.
    pagesOf: id =>
      childrenOf(id)
        .map(shape => ({ x: shape.x, picture: assetOf(shape)?.type === 'image' ? pictureOf(shape) : null }))
        .filter(one => one.picture)
        .sort((a, b) => a.x - b.x)
        .map(one => one.picture),
    // The film in a frame, or a film itself.
    filmOf(id) {
      const film = filmIn(id),
        asset = film && store.get(film.props.assetId)
      return asset
        ? { id: film.id, name: asset.props.name, src: asset.props.src, playing: Boolean(interaction.state.get().videoPlayback[film.id]?.playing) }
        : null
    },
    playFilm(id, on) {
      const film = filmIn(id),
        at = film && interaction.state.get().videoPlayback[film.id]
      if (film)
        interaction.videoInput({
          type: 'playback',
          event: on ? 'play' : 'pause',
          id: film.id,
          assetId: film.props.assetId,
          time: at?.time ?? 0,
          playing: on,
        })
    },
    // Where a point of the board is on the screen now.
    onScreen: page => canvasToScreen(page, interaction.state.get().camera),
    quarterTurn(id) {
      const shape = store.get(id),
        { w, h } = shape.props,
        from = shape.rotation ?? 0,
        turn = from + Math.PI / 2
      const middle = angle => ({
          x: (w / 2) * Math.cos(angle) - (h / 2) * Math.sin(angle),
          y: (w / 2) * Math.sin(angle) + (h / 2) * Math.cos(angle),
        }),
        a = middle(from),
        b = middle(turn)
      return commit([{ type: 'update', id, changes: { rotation: turn, x: shape.x + a.x - b.x, y: shape.y + a.y - b.y } }])
    },
    // Several things drawn as one picture in their place.
    async merge(ids) {
      const one = await drawn(ids, { format: 'png', background: null })
      if (one.status !== 'complete') throw new Error('They could not be drawn as one picture.')
      const { bounds } = one,
        assetId = newId('asset'),
        id = newId('shape'),
        src = await dataUrl(new Blob([one.bytes], { type: one.mime }))
      await commit([
        { type: 'put', record: assetRecord(assetId, { name: '合成的图', src, w: one.width, h: one.height, mimeType: one.mime }) },
        { type: 'create_shape', id, shapeType: 'image', x: bounds.x, y: bounds.y, props: { assetId, w: bounds.w, h: bounds.h } },
        { type: 'delete', ids },
      ])
      await pictures.meet(src, '合成的图')
      interaction.select({ ids: [id] })
    },
    // Things drawn as one picture, or each as a file of its own.
    drawing: written,
    async filesOf(ids, look) {
      const out = []
      for (const id of ids) {
        const one = await written([id], look)
        if (one) out.push({ name: `${nameOf(store.get(id))}.${look.format}`, bytes: one.bytes })
      }
      return out
    },
    // A picture's parts, each a picture, laid as they lie in it, in a frame of their own beside it.
    async putParts(id, parts, k, name) {
      const size = boxOf(id),
        [place] = api().placesFor([{ anchor: id, w: size.w, h: size.h }]),
        frame = newId('shape')
      const commands = [{ type: 'create_shape', id: frame, shapeType: 'frame', x: place.x, y: place.y, props: { w: size.w, h: size.h, name } }]
      for (const part of parts) {
        const assetId = newId('asset')
        commands.push(
          { type: 'put', record: assetRecord(assetId, part) },
          {
            type: 'create_shape',
            id: newId('shape'),
            parentId: frame,
            shapeType: 'image',
            x: part.x * k,
            y: part.y * k,
            props: { assetId, w: part.w * k, h: part.h * k },
          },
        )
      }
      await commit(commands)
      interaction.select({ ids: [frame] })
      void api().reveal([id, frame])
    },
  }
}
