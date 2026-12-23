import { computed, react } from '@tldraw/state'
import { getIndexBetween } from '@tldraw/utils'
import { createCanvasInteraction, createEditorSession, canvasToolRegistry } from '../../engine/index.js'
import { loadGeneratedFrame, measureFrameTitle, mountCanvasRenderer, renderCanvasExport } from '../../renderer/index.js'
import { canvasToScreen, getShapeBounds, getShapePageBounds, pageToShapePoint, screenToCanvas, shapeToPagePoint } from '../../renderer/geometry.js'
import { attachCanvasInput, controlClickIsRight, isRightPress } from '../../src/new-editor/input.js'
import { canvasHandleMetrics } from '../../src/new-editor/handle-metrics.js'
import { createWindowClipboard } from '../../src/new-editor/clipboard.js'
import { createCanvasOutputPort } from '../../src/new-editor/output.js'
import { drawInteraction } from '../../src/new-editor/draw-interaction.js'
import { attachMinimap } from '../../src/new-editor/minimap.js'
import { createChoosing } from './board-choosing.js'
import { assetRecord, createEdits } from './board-edits.js'
import { createView } from './board-view.js'
import { createIntake, withoutEnding } from './intake.js'
import { kindWord } from './history.js'

// One board of the preview: the product's own editing and drawing layers put together as the product's host
// puts them (src/new-editor/mount.js), on a board in memory; and what the studio interface asks of a board
// beyond them: its objects as a list, marks kept on a picture, a result placed beside its original.
const plain = richText =>
  (richText?.content ?? [])
    .map(block => (block.content ?? []).map(piece => piece.text ?? '').join(''))
    .join(' ')
    .trim()
const hidden = record => record.opacity === 0
const aiKinds = { cowartAiFilmHolder: 'film', cowartAiImageHolder: 'image', cowartAiDraftHolder: 'page', cowartAiSlides: 'slides' }
const aiKind = record =>
  Object.keys(aiKinds)
    .filter(key => record.meta?.[key])
    .map(key => aiKinds[key])[0] ?? null
export async function mountBoard(slot, { board, pictures, theme, takesKey, onError, onWarn, sandbox, reduceMotion }) {
  const view = slot.ownerDocument.defaultView,
    disposers = [],
    canvas = document.createElement('div'),
    mac = controlClickIsRight(view)
  canvas.className = 'st-canvas'
  canvas.tabIndex = -1
  canvas.setAttribute('aria-label', '画板')
  slot.append(canvas)
  disposers.push(() => canvas.remove())
  const session = await createEditorSession({ transport: board.memory.transport, actor: 'studio' }),
    { store } = session
  disposers.push(() => session.dispose())
  const pageId = store.allRecords().find(record => record.typeName === 'page').id
  const clipboard = createWindowClipboard({ host: canvas, transport: {}, sandbox, onError })
  // Behind what is exported lies the board's own colour, which the studio may change.
  const paper = () => view.getComputedStyle(canvas).getPropertyValue('--st-board').trim() || null
  const output = createCanvasOutputPort({
    canvas,
    render: (snapshot, options) =>
      renderCanvasExport(snapshot, {
        ...options,
        fit: true,
        background: options.background === 'board' ? paper() : options.background,
        document: canvas.ownerDocument,
        host: canvas,
      }),
  })
  disposers.push(() => output.dispose())
  let intake = null
  const interaction = createCanvasInteraction({
    session,
    camera: board.camera ?? { x: 0, y: 0, z: 1 },
    pageId,
    boardId: board.id,
    toolIds: Object.keys(canvasToolRegistry),
    reduceMotion,
    measureFrameTitle,
    clipboard: clipboard.port,
    handleMetrics: canvasHandleMetrics,
    viewport: { w: canvas.clientWidth, h: canvas.clientHeight },
    theme,
    openLink: url => view.open(url, '_blank', 'noopener,noreferrer'),
    onRequestFocus: target => {
      if (target === 'canvas') canvas.focus({ preventScroll: true })
    },
    chooseMedia: () => intake?.choose(),
    output: output.port,
  })
  disposers.push(() => interaction.dispose())
  output.attach(session, interaction)
  // Clean lines and plain letters for what is drawn next, not the hand-drawn ones.
  interaction.setStyles({ dash: 'solid', font: 'sans' })
  const renderer = mountCanvasRenderer(canvas, {
    store,
    camera: interaction.state.get().camera,
    pageId,
    loadGeneratedFrame,
    theme: interaction.state.get().theme,
    language: interaction.state.get().language,
    reduceMotion,
    onVideoInput: value => interaction.videoInput(value),
    onEmbedInput: value => interaction.embed(value),
    textEditing: {
      onChange: (content, selection) => interaction.editText({ type: 'update', content, selection }),
      onSelection: selection => interaction.editText({ type: 'selection', selection }),
      onInputContext: value => interaction.setInputContext(value),
      onOpenLink: url => view.open(url, '_blank', 'noopener,noreferrer'),
      onError,
      isBoardPress: event => isRightPress(event, mac),
    },
  })
  disposers.push(() => renderer.unmount())
  const input = attachCanvasInput(canvas, interaction, { onError, mac, leavesKey: event => takesKey(event) })
  disposers.push(() => input.dispose())
  disposers.push(() => intake?.dispose(), clipboard.attach(interaction, { onFiles: files => intake.take(files) }))
  disposers.push(
    react('studio board', () => {
      drawInteraction(renderer, interaction)
      input.wake()
    }),
  )

  const snapshot = { store: new Proxy({}, { get: (_, id) => store.get(id) }) }
  const records = computed('studio shapes', () => store.query.records('shape').get())
  const assetOf = shape => (shape?.type === 'image' && shape.props.assetId ? store.get(shape.props.assetId) : null)
  const nameOf = shape =>
    shape.meta?.studioName ||
    (shape.type === 'frame'
      ? shape.props.name || '画框'
      : ['image', 'video'].includes(shape.type)
        ? withoutEnding(store.get(shape.props.assetId)?.props.name) || kindWord(shape)
        : plain(shape.props.richText).slice(0, 24) || kindWord(shape))
  const childrenOf = parentId =>
    records
      .get()
      .filter(shape => shape.parentId === parentId)
      .sort((a, b) => (a.index < b.index ? -1 : a.index > b.index ? 1 : 0))
  const commit = commands =>
    session.commitCommands(commands).catch(error => {
      onError(error)
      return null
    })
  // A picture shows a part of its file (cropped, turned over): a place in the file ⇄ in the shape.
  const cropOf = shape => ({
    x: shape.props.crop?.topLeft.x ?? 0,
    y: shape.props.crop?.topLeft.y ?? 0,
    r: shape.props.crop?.bottomRight.x ?? 1,
    b: shape.props.crop?.bottomRight.y ?? 1,
  })
  const toShape = (shape, { x, y }) => {
    const c = cropOf(shape),
      u = (x - c.x) / (c.r - c.x),
      v = (y - c.y) / (c.b - c.y)
    return { x: (shape.props.flipX ? 1 - u : u) * shape.props.w, y: (shape.props.flipY ? 1 - v : v) * shape.props.h }
  }
  const toFile = (shape, { x, y }) => {
    const c = cropOf(shape),
      u = x / shape.props.w,
      v = y / shape.props.h
    return { x: c.x + (shape.props.flipX ? 1 - u : u) * (c.r - c.x), y: c.y + (shape.props.flipY ? 1 - v : v) * (c.b - c.y) }
  }
  const round = points => {
    const xs = points.map(p => p.x),
      ys = points.map(p => p.y),
      x = Math.min(...xs),
      y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  const boxOf = id => {
    try {
      const box = store.get(id) && getShapePageBounds(snapshot, id)
      return box ? { x: box.x, y: box.y, w: box.w, h: box.h } : null
    } catch {
      return null
    }
  }
  const union = boxes =>
    boxes.length
      ? round(
          boxes.flatMap(box => [
            { x: box.x, y: box.y },
            { x: box.x + box.w, y: box.y + box.h },
          ]),
        )
      : null
  const everything = () => union(childrenOf(pageId).map(shape => boxOf(shape.id) ?? { x: shape.x, y: shape.y, w: 1, h: 1 }))
  const flat = computed('studio layers', () => {
    const out = [],
      walk = (parentId, depth) => {
        for (const shape of childrenOf(parentId).reverse()) {
          const kids = ['frame', 'group'].includes(shape.type) ? records.get().filter(one => one.parentId === shape.id).length : 0
          out.push({
            id: shape.id,
            parentId,
            type: shape.type,
            kind: kindWord(shape),
            name: nameOf(shape),
            depth,
            hidden: hidden(shape),
            locked: shape.isLocked,
            kids,
            src: assetOf(shape)?.props.src ?? null,
          })
          if (kids) walk(shape.id, depth + 1)
        }
      }
    walk(pageId, 0)
    return out
  })
  const images = computed('studio pictures', () =>
    records.get().filter(shape => shape.type === 'image' && assetOf(shape)?.props.src && !hidden(shape)),
  )
  const pictureOf = shape => ({ id: shape.id, name: nameOf(shape), src: assetOf(shape).props.src, w: shape.props.w, h: shape.props.h })
  const marks = computed('studio marks', () =>
    images
      .get()
      .flatMap(shape =>
        (shape.meta?.studioMarks ?? []).map(mark => ({ ...mark, shapeId: shape.id, picture: nameOf(shape), src: assetOf(shape).props.src })),
      ),
  )

  const { glide, fitted, inView, reveal, letGo } = createView({ view, slot, interaction, boxOf, union })
  disposers.push(letGo)
  const choosing = createChoosing({ store, snapshot, interaction, input, layers: flat, makeAi: (tool, page) => edits.makeAi(tool, page) })
  const edits = createEdits({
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
    topLevel: () => childrenOf(pageId),
    paper,
    api: () => api,
  })
  // The frame in front at a point of the board, for what is let go there; one for the agent to fill is none.
  const frameAt = point =>
    flat.get().find(one => {
      const shape = store.get(one.id),
        box = one.type === 'frame' && !one.hidden && !one.locked && !aiKind(shape) && getShapeBounds(shape, snapshot),
        at = box && pageToShapePoint(snapshot, one.id, point)
      return box && at.x >= box.x && at.y >= box.y && at.x <= box.x + box.w && at.y <= box.y + box.h
    })?.id ?? null
  intake = createIntake({ area: slot, canvas, store, snapshot, interaction, commit, freePlace: edits.freePlace, frameAt, api: () => api, onWarn })

  const api = {
    ...edits,
    id: board.id,
    name: board.name,
    interaction,
    session,
    canvas,
    theme: () => interaction.state.get().theme,
    layers: flat,
    steps: board.memory.steps,
    marks,
    images: computed('studio picture list', () => images.get().map(pictureOf)),
    background: board.background,
    pictures: () => images.get().map(pictureOf),
    topIds: () =>
      childrenOf(pageId)
        .filter(shape => !hidden(shape))
        .map(shape => shape.id),
    picture: id => {
      const shape = store.get(id)
      return assetOf(shape)?.props.src ? pictureOf(shape) : null
    },
    kind: id => {
      const shape = store.get(id)
      return shape
        ? {
            type: shape.type,
            name: nameOf(shape),
            word: kindWord(shape),
            locked: shape.isLocked,
            ai: aiKind(shape),
            words: shape.meta?.studioMade?.words ?? null,
            kids: records.get().filter(one => one.parentId === id).length,
          }
        : null
    },
    picturesIn: id => {
      const out = [],
        walk = parent => {
          for (const shape of childrenOf(parent)) {
            if (assetOf(shape)?.props.src) out.push(shape.id)
            walk(shape.id)
          }
        }
      walk(id)
      return out
    },
    async jump(at) {
      for (let guard = 0; board.memory.steps.get().at !== at && guard < 200; guard++)
        await (board.memory.steps.get().at > at ? interaction.undo() : interaction.redo())
    },
    rename: (id, name) => {
      const shape = store.get(id)
      return (
        shape &&
        name.trim() &&
        commit([{ type: 'update', id, changes: shape.type === 'frame' ? { props: { name: name.trim() } } : { meta: { studioName: name.trim() } } }])
      )
    },
    toggleHidden(id) {
      const shape = store.get(id),
        show = hidden(shape)
      return commit([
        {
          type: 'update',
          id,
          changes: { opacity: show ? (shape.meta?.studioOpacity ?? 1) : 0, meta: { studioOpacity: show ? null : shape.opacity } },
        },
      ])
    },
    toggleLock: id => commit([{ type: 'update', id, changes: { isLocked: !store.get(id).isLocked } }]),
    // Dragged in the list: above or below another object there, or into a frame (its place on the board kept).
    move(id, targetId, where) {
      const shape = store.get(id),
        target = store.get(targetId)
      for (let up = target; up?.typeName === 'shape'; up = store.get(up.parentId)) if (up.id === id) return null
      const parentId = where === 'into' ? targetId : target.parentId,
        siblings = childrenOf(parentId).filter(one => one.id !== id),
        at = siblings.findIndex(one => one.id === targetId)
      const [below, above] =
        where === 'into' ? [siblings.at(-1), undefined] : where === 'above' ? [target, siblings[at + 1]] : [siblings[at - 1], target]
      const index = getIndexBetween(below?.index, above?.index)
      if (parentId === shape.parentId) return commit([{ type: 'update', id, changes: { index } }])
      const point = shapeToPagePoint(snapshot, id, { x: 0, y: 0 }),
        place = parentId === pageId ? point : pageToShapePoint(snapshot, parentId, point)
      return commit([{ type: 'put', record: { ...shape, parentId, index, x: place.x, y: place.y } }])
    },
    choose: choosing.choose,
    chooseMany: ids => interaction.select({ ids }),
    remove: id => commit([{ type: 'delete', ids: [id] }]),
    // The topmost picture under a point of the view, and where in its file.
    pictureAt(point) {
      const page = screenToCanvas(point, interaction.state.get().camera),
        order = new Map(flat.get().map((layer, i) => [layer.id, i]))
      for (const shape of [...images.get()].sort((a, b) => order.get(a.id) - order.get(b.id))) {
        const at = pageToShapePoint(snapshot, shape.id, page)
        if (at.x >= 0 && at.y >= 0 && at.x <= shape.props.w && at.y <= shape.props.h) return { id: shape.id, ...toFile(shape, at) }
      }
      return null
    },
    nothingAt(point) {
      const page = screenToCanvas(point, interaction.state.get().camera)
      return (
        !interaction.state.get().hoveredId &&
        !records.get().some(shape => {
          if (hidden(shape)) return false
          const at = pageToShapePoint(snapshot, shape.id, page),
            box = getShapeBounds(shape, snapshot)
          return box && at.x >= box.x && at.y >= box.y && at.x <= box.x + box.w && at.y <= box.y + box.h
        })
      )
    },
    toScreen(shapeId, place) {
      const shape = store.get(shapeId)
      return shape ? canvasToScreen(shapeToPagePoint(snapshot, shapeId, toShape(shape, place)), interaction.state.get().camera) : null
    },
    // How the picture lies in the view, for what is drawn over it: a matrix from its file's fractions.
    matrix(shapeId) {
      const [o, x, y] = [
        [0, 0],
        [1, 0],
        [0, 1],
      ].map(([u, v]) => this.toScreen(shapeId, { x: u, y: v }))
      return o && [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y]
    },
    at: (id, place) => pictures.at(assetOf(store.get(id)).props.src, nameOf(store.get(id)), place),
    // Marks set on several pictures at once, in one step; `sent`: put away because they went with a message.
    setMarks: (changes, { sent = false } = {}) =>
      commit(
        Object.entries(changes).map(([id, next]) => ({
          type: 'update',
          id,
          changes: { meta: { studioMarks: next, ...(sent && { studioSent: Date.now() }) } },
        })),
      ),
    // What is known to lie under a point, at once, for a hint while the pointer moves.
    regionAt(point) {
      const hit = this.pictureAt(point),
        seen = hit && pictures.known(assetOf(store.get(hit.id)).props.src, hit)
      return seen ? { shapeId: hit.id, ...seen } : null
    },
    shownPart: id => {
      const shape = store.get(id),
        c = cropOf(shape)
      return { left: c.x, top: c.y, right: 1 - c.r, bottom: 1 - c.b }
    },
    marksOn: id => store.get(id)?.meta?.studioMarks ?? [],
    box: boxOf,
    everything,
    union,
    fitted,
    glide,
    reveal,
    inView,
    screenBox(box) {
      const { camera } = interaction.state.get(),
        p = canvasToScreen(box, camera)
      return { x: p.x, y: p.y, w: box.w * camera.z, h: box.h * camera.z }
    },
    toPage: point => screenToCanvas(point, interaction.state.get().camera),
    // Free places for new pictures: right of the one they come from, in a row, over nothing.
    placesFor(jobs) {
      const taken = childrenOf(pageId)
          .map(shape => boxOf(shape.id))
          .filter(Boolean),
        gap = 40,
        whole = everything(),
        places = []
      const { camera, viewport } = interaction.state.get(),
        middle = screenToCanvas({ x: viewport.w / 2, y: viewport.h / 2 }, camera)
      for (const { anchor, w, h } of jobs) {
        const start = anchor && boxOf(anchor),
          place = start
            ? { x: start.x + start.w + gap, y: start.y, w, h }
            : whole
              ? { x: whole.x + whole.w + 80, y: whole.y, w, h }
              : { x: middle.x - w / 2, y: middle.y - h / 2, w, h }
        for (let hit = true, guard = 0; hit && guard < 400; guard++) {
          hit = [...taken, ...places].find(
            box => place.x < box.x + box.w + gap - 1 && place.x + w > box.x - gap + 1 && place.y < box.y + box.h && place.y + h > box.y,
          )
          if (hit) place.x = hit.x + hit.w + gap
        }
        places.push(place)
      }
      return places
    },
    show(places, anchors) {
      const box = union([...places, ...anchors.map(boxOf).filter(Boolean)])
      if (!inView(union(places))) return glide(fitted(box))
    },
    async put(image, place, { from = null, name } = {}) {
      const assetId = `asset:${crypto.randomUUID()}`,
        id = `shape:${crypto.randomUUID()}`
      await commit([
        { type: 'put', record: assetRecord(assetId, { ...image, name: name ?? image.name }) },
        {
          type: 'create_shape',
          id,
          shapeType: 'image',
          x: place.x,
          y: place.y,
          props: { assetId, w: place.w, h: place.h },
          meta: from ? { studioFrom: from } : {},
        },
      ])
      return id
    },
    replaceImage: (id, image) => {
      const assetId = `asset:${crypto.randomUUID()}`
      return commit([
        { type: 'put', record: assetRecord(assetId, image) },
        { type: 'update', id, changes: { props: { assetId } } },
      ])
    },
    commit,
    addFiles: files => intake.take(files),
    chooseReplacement: id => intake.chooseReplacement(id),
    choosePictures: point => intake.choose(point ? api.toPage(point) : null),
    makeAt: choosing.makeAt,
    tidy: ids => {
      interaction.select({ ids })
      return interaction.runAction('pack')
    },
    setStyle: patch => interaction.setStyles(patch),
    focus: () => canvas.focus({ preventScroll: true }),
    navigate: action => input.navigate(action, null, view.performance.now()),
    beginToolDrag: (event, options) => input.beginToolDrag(event, options),
    attachMinimap: place => attachMinimap(place, interaction, { store, pageId, host: canvas, dispatch: input.dispatch }),
    // The room the interface leaves the board: what is on the screen stays where it is.
    setRoom({ left, right }) {
      const before = canvas.offsetLeft,
        { camera } = interaction.state.get()
      canvas.style.left = `${left}px`
      canvas.style.right = `${right}px`
      interaction.setViewport({ w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) })
      if (canvas.offsetLeft !== before) interaction.setCamera({ ...camera, x: camera.x + (before - canvas.offsetLeft) / camera.z })
    },
    dispose() {
      board.camera = interaction.state.get().camera
      for (const release of disposers.splice(0).reverse()) {
        try {
          release()
        } catch {
          /* 其余的照样收掉。 */
        }
      }
    },
  }
  return api
}
