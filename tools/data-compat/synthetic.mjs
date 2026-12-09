// A made-up data folder for trying the data check end to end (#583), written through the current
// service's own routes the way the app writes: one board with something of every kind the check looks
// at (pictures, a video, a bookmark with its own picture, a web page, a film, text, an arrow tied to
// two shapes, a group, a frame), an empty board and a board whose only shape is locked (made, then
// locked: a new shape starts unlocked). The text and the names carry marks the report must never
// repeat (`secrets`).
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { addPages, boardApi, photo, video } from '../renderer-preview/readings-boards.mjs'
import { videoData } from '../renderer-preview/video-fixtures.js'

export const secrets = Object.freeze({ text: '合成特征文字-7Q2', title: '合成画板标题-K9', file: 'synthetic-secret-photo.svg' })
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

const shape = (name, shapeType, x, y, extra = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType, x, y, ...extra })
const bind = (name, toId, terminal) => ({ type: 'put', record: { id: `binding:${name}`, typeName: 'binding', type: 'arrow', fromId: 'shape:arrow', toId,
  props: { terminal, normalizedAnchor: { x: 0.5, y: 0.5 }, isExact: false, isPrecise: false, snap: 'none' }, meta: {} } })

async function board(api, title) {
  const id = (await api('/api/conversations/open', 'POST', { createNew: true, title })).conversation.id
  return { id, revision: (await api(`/api/canvas?conversation=${id}`)).revision }
}
const write = async (api, id, revision, operations) => {
  const answer = await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: revision, operations })
  return answer.revision
}

// The boards' ids; `canvas` is the data folder's canvas folder the service on `base` uses.
export async function makeSyntheticData(base, canvas) {
  const api = boardApi(base, 'zh-cn')
  const full = await board(api, secrets.title)
  let at = await write(api, full.id, full.revision, [
    shape('a', 'geo', 100, 100), shape('b', 'geo', 500, 100, { props: { geo: 'ellipse' } }),
    shape('label', 'text', 100, 320, { text: secrets.text }),
    shape('arrow', 'arrow', 300, 160), bind('start', 'shape:a', 'start'), bind('end', 'shape:b', 'end'),
    shape('c', 'geo', 100, 500), shape('d', 'geo', 360, 500, { props: { geo: 'star' } }),
    shape('frame', 'frame', 900, 100, { props: { w: 400, h: 300, name: secrets.title } }),
    shape('inside', 'geo', 40, 60, { parentId: 'shape:frame' }),
    photo(secrets.file, 100, 800, 320, 220), ...video(500, 800),
  ])
  at = await write(api, full.id, at, [{ type: 'group_shapes', ids: ['shape:c', 'shape:d'], groupId: 'shape:group' }])
  // A picture, a video and a bookmark's picture as files of the board's own (the media import), as
  // pictures and videos dropped on a board are kept; the ones above stay inside their records.
  const assets = join(canvas, 'conversations', full.id, 'assets'), file = name => `/c/${full.id}/assets/${name}`
  await mkdir(assets, { recursive: true })
  await writeFile(join(assets, 'synthetic-media-import-preview.png'), png)
  await writeFile(join(assets, 'synthetic-media-import-photo.png'), png)
  await writeFile(join(assets, 'synthetic-media-import-clip.mp4'), Buffer.from(videoData.mp4.split(',')[1], 'base64'))
  const image = file('synthetic-media-import-preview.png')
  at = await write(api, full.id, at, [
    { type: 'put', record: { id: 'asset:photo-file', typeName: 'asset', type: 'image', meta: {},
      props: { src: file('synthetic-media-import-photo.png'), name: secrets.file, w: 1, h: 1, mimeType: 'image/png', isAnimated: false } } },
    shape('photo-file', 'image', 500, 1100, { props: { w: 100, h: 100, assetId: 'asset:photo-file' } }),
    { type: 'put', record: { id: 'asset:clip-file', typeName: 'asset', type: 'video', meta: {},
      props: { src: file('synthetic-media-import-clip.mp4'), name: 'clip.mp4', w: 320, h: 180, mimeType: 'video/mp4', isAnimated: true } } },
    shape('clip-file', 'video', 700, 1100, { props: { w: 320, h: 180, assetId: 'asset:clip-file' } }),
  ])
  const site = 'https://example.invalid/synthetic-bookmark'
  const page = Object.values((await api(`/api/canvas?conversation=${full.id}`)).snapshot.store).find(record => record.typeName === 'page').id
  at = await write(api, full.id, at, [
    { type: 'put', record: { id: 'asset:bookmark', typeName: 'asset', type: 'bookmark', meta: {},
      props: { src: site, title: secrets.title, description: secrets.text, image, favicon: '' } } },
    { type: 'put', record: { id: 'shape:bookmark', typeName: 'shape', type: 'bookmark', x: 900, y: 500, rotation: 0, index: 'aZ', parentId: page,
      isLocked: false, opacity: 1, meta: {}, props: { w: 300, h: 320, url: site, assetId: 'asset:bookmark' } } },
  ])
  await addPages(api, full.id, at, { page: [900, 900], film: [1400, 900] })
  const empty = await board(api, `${secrets.title}-空`)
  const locked = await board(api, `${secrets.title}-锁`)
  await write(api, locked.id, locked.revision, [shape('locked', 'geo', 100, 100), { type: 'toggle_lock', ids: ['shape:locked'] }])
  return { full: full.id, empty: empty.id, locked: locked.id }
}
