import { screenToCanvas } from '../../renderer/geometry.js'
import { appError } from '../app-language.js'

// A picture from 图片结果 (#446) put on the board as the old one puts it, seen on a synthetic board on
// 2026-12-06: its top left corner at the middle of the view, as wide as it is up to 512 (as tall as
// that makes it), over everything else, and chosen. Its record named and typed by its address, as the
// old one's. `measure(src)` says how big the file is; a test hands in its own.
export function createResultInsert({ session, interaction, pageId, measure }) {
  return async function insert(image) {
    const { w, h } = await measure(image.src)
    const { camera, viewport } = interaction.state.get()
    const at = screenToCanvas({ x: viewport.w / 2, y: viewport.h / 2 }, camera)
    const name = image.src.split('/').pop(), ending = name.split('.').pop()
    const reply = await session.commitCommands([{
      type: 'insert_image', args: { pageId, x: at.x, y: at.y, avoidOverlap: false },
      image: { src: image.src, name, w, h, mimeType: `image/${ending === 'jpg' ? 'jpeg' : ending}`, isAnimated: false },
    }])
    // The service says what it added, not each command's own answer.
    const id = Object.values(reply.changes?.added ?? {}).find(record => record.typeName === 'shape' && record.type === 'image')?.id
    if (id) interaction.select({ ids: [id] })
    return id
  }
}

// How big a picture is, loaded in the window: the old one's words if it will not load.
export const measureInWindow = view => src => new Promise((resolve, reject) => {
  const image = new view.Image()
  image.onload = () => resolve({ w: image.naturalWidth, h: image.naturalHeight })
  image.onerror = () => reject(appError('resultNotLoaded'))
  image.src = src
})
