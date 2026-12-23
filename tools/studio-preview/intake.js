import { pageToShapePoint } from '../../renderer/geometry.js'
import { IMAGE_TYPES, VIDEO_TYPES } from '../../src/new-editor/media-upload.js'
import { readVideoFile } from '../../src/new-editor/video-file.js'
import { assetRecord, cover, newId } from './board-edits.js'

// Pictures and films from the computer, with no service to hand them to: they are kept in the board as they
// came. Dropped, they lie where they are let go, in the frame that is there; chosen or pasted, in the free place
// nearest to the middle of the view. An SVG is drawn as a picture, so nothing in it can run.
const endings = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  apng: 'image/apng',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}
const typeOf = file => (file.type && file.type !== 'application/octet-stream' ? file.type : endings[file.name?.split('.').at(-1).toLowerCase()])
const largest = 800,
  apart = 24,
  picture = 20 * 1024 * 1024
export const withoutEnding = name => name?.replace(/\.(png|jpe?g|webp|gif|apng|avif|svg|mp4|webm|mov)$/i, '')

const read = file =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.replace(/^data:[^;,]*/, `data:${typeOf(file)}`))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
async function item(file) {
  const mimeType = typeOf(file),
    name = file.name || '图片'
  if (VIDEO_TYPES.includes(mimeType)) {
    const { w, h, dataUrl } = await readVideoFile(file, document)
    return { video: true, name, src: dataUrl, w, h, mimeType }
  }
  if (!file.size || file.size > picture) throw new Error('too large')
  const image = new Image()
  image.src = await read(file)
  await image.decode()
  const w = image.naturalWidth || 512,
    h = image.naturalHeight || 512
  if (mimeType !== 'image/svg+xml') return { name, src: image.src, w, h, mimeType }
  const more = Math.max(1, Math.min(4, 1600 / Math.max(w, h))),
    canvas = document.createElement('canvas')
  canvas.width = Math.round(w * more)
  canvas.height = Math.round(h * more)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  return { name, src: canvas.toDataURL('image/png'), w, h, mimeType: 'image/png' }
}
const record = (id, one) =>
  one.video
    ? {
        id,
        typeName: 'asset',
        type: 'video',
        props: { name: one.name, src: one.src, w: one.w, h: one.h, mimeType: one.mimeType, isAnimated: true },
        meta: {},
      }
    : assetRecord(id, one)

export function createIntake({ area, canvas, store, snapshot, interaction, commit, freePlace, frameAt, api, onWarn }) {
  const carries = event => [...(event.dataTransfer?.types ?? [])].includes('Files'),
    picker = document.createElement('input')
  Object.assign(picker, { type: 'file', accept: [...IMAGE_TYPES, ...VIDEO_TYPES].join(','), hidden: true })
  document.body.append(picker)
  const middle = () => {
    const { viewport } = interaction.state.get()
    return api().toPage({ x: viewport.w / 2, y: viewport.h / 2 })
  }

  // The files that can be read, and a word on the ones that cannot.
  async function sorted(files) {
    const known = files.filter(file => [...IMAGE_TYPES, ...VIDEO_TYPES].includes(typeOf(file))),
      came = await Promise.allSettled(known.map(item))
    const items = came.flatMap(one => (one.status === 'fulfilled' ? [one.value] : [])),
      other = files.length - known.length,
      broken = known.length - items.length
    if (other) onWarn(new Error(items.length ? `有 ${other} 个放不进来：这里能放图片和影片` : '这里能放图片和影片，别的放不进来'))
    if (broken)
      onWarn(
        new Error(
          broken > 1
            ? `有 ${broken} 个打不开，可能坏了或太大`
            : `「${known[came.findIndex(one => one.status === 'rejected')].name}」打不开，可能坏了或太大`,
        ),
      )
    return items
  }
  async function take(files, at = null) {
    const items = (await sorted([...files])).map(one => ({ ...one, k: Math.min(1, largest / Math.max(one.w, one.h)) })),
      wide = items.reduce((sum, one) => sum + one.w * one.k + apart, -apart),
      tall = Math.max(...items.map(one => one.h * one.k))
    if (!items.length) return []
    const start = at ? { x: at.x - wide / 2, y: at.y - tall / 2 } : freePlace(wide, tall, middle()),
      frame = at && frameAt(at),
      commands = [],
      ids = []
    let x = start.x
    for (const one of items) {
      const assetId = newId('asset'),
        id = newId('shape'),
        w = one.w * one.k,
        h = one.h * one.k,
        corner = { x, y: at ? at.y - h / 2 : start.y },
        place = frame ? pageToShapePoint(snapshot, frame, corner) : corner
      commands.push(
        { type: 'put', record: record(assetId, one) },
        {
          type: 'create_shape',
          id,
          ...(frame && { parentId: frame }),
          shapeType: one.video ? 'video' : 'image',
          x: place.x,
          y: place.y,
          props: { assetId, w, h },
        },
      )
      ids.push(id)
      x += w + apart
    }
    if (!(await commit(commands))) return []
    if (interaction.state.get().toolId !== 'select') interaction.setTool('select')
    interaction.select({ ids })
    void api().reveal(ids)
    return ids
  }
  // Another in its place, in the same box: what sticks out is cut off, and the marks on the old one go with it.
  async function replace(files, id) {
    const [one] = await sorted([...files].slice(0, 1)),
      shape = store.get(id)
    if (!one || !shape) return
    if (Boolean(one.video) !== (shape.type === 'video')) {
      onWarn(new Error(shape.type === 'video' ? '影片只能换成影片' : '图片只能换成图片'))
      return
    }
    const assetId = newId('asset')
    await commit([
      { type: 'put', record: record(assetId, one) },
      {
        type: 'update',
        id,
        changes: { props: { assetId, ...(!one.video && { crop: cover(one, shape.props.w, shape.props.h) }) }, meta: { studioMarks: [] } },
      },
    ])
  }
  const choose = (many, use) => {
    picker.multiple = many
    picker.onchange = () => {
      const files = [...picker.files]
      picker.value = ''
      if (files.length) void use(files)
    }
    picker.click()
  }

  const over = event => {
    if (!carries(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const drop = event => {
    if (!carries(event)) return
    event.preventDefault()
    const box = canvas.getBoundingClientRect()
    void take(event.dataTransfer.files, api().toPage({ x: event.clientX - box.left, y: event.clientY - box.top }))
  }
  area.addEventListener('dragover', over)
  area.addEventListener('drop', drop)
  return {
    take,
    choose: at => choose(true, files => take(files, at)),
    chooseReplacement: id => choose(false, files => replace(files, id)),
    dispose() {
      area.removeEventListener('dragover', over)
      area.removeEventListener('drop', drop)
      picker.remove()
    },
  }
}
