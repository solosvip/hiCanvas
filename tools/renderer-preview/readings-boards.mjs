import { videoData } from './video-fixtures.js'

// The synthetic boards the interface is read on (readings-check.mjs, english-layout-check.mjs): three
// shapes, and what a part asks for besides (readings-parts.mjs: `photos`, `videos`, `pages`, `board`),
// written through the board's own routes of the product app on `base`, on the test sandbox's data.
const geo = (id, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props } })
const shapes = [geo('a', 260, 220), geo('b', 520, 240, { color: 'blue', fill: 'solid' }), geo('c', 380, 430, { geo: 'ellipse' })]
// A part read with pictures (`photos`, #443) has two more below them, each with a file of its own (a
// picture made up here): one named with its kind's ending, one without.
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><rect width="320" height="220" fill="#7aa7d8"/>'
  + '<circle cx="90" cy="80" r="40" fill="#f4d35e"/></svg>'
export const photo = (name, x, y, w, h) => ({
  type: 'insert_image', args: { x, y, avoidOverlap: false },
  image: { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, name, w, h, mimeType: 'image/svg+xml' },
})
const photos = [photo('probe-photo.svg', 760, 600, 320, 220), photo('Synthetic grid', 1120, 600, 240, 165)]
// A part read with a video (`videos`, #443) has one below them: the renderer's synthetic colour grid,
// with a file of its own named with its kind's ending.
export const video = (x, y) => [{ type: 'put', record: { id: 'asset:probe-video', typeName: 'asset', type: 'video', meta: {},
  props: { src: videoData.mp4, name: 'probe-clip.mp4', w: 320, h: 180, mimeType: 'video/mp4', isAnimated: true } } },
{ type: 'create_shape', id: 'shape:probe-video', shapeType: 'video', x, y,
  props: { w: 320, h: 180, assetId: 'asset:probe-video', time: 0, playing: false, autoplay: false } }]
const videos = video(760, 600)
// A part read with pages (`pages`, #443) has a web page right of the shapes and a film below it,
// each made by the board's own HTML route (a file of its own), as hiCanvas makes them.
const style = 'body{margin:0;font:28px sans-serif;background:#f6efe2;color:#333}h1{margin:40px}'
const page = [`<!doctype html><html><head><meta charset="utf-8"><title>Probe page</title><style>${style}</style></head>`
  + '<body><h1>Probe page</h1><p style="margin:40px">Synthetic content.</p></body></html>', 'probe-page.html']
const film = ['<!doctype html><html><head><meta charset="utf-8"><title>Probe film</title><style>body{margin:0;background:#123;color:#fff;font:32px sans-serif}'
  + '</style></head><body><h1 style="margin:40px">Probe film</h1></body></html>', 'probe-film.html', { cowartFilm: true, cowartFilmDuration: 3 }]
// The web page and the film, each at its place [x, y]; the board's revision after them.
export async function addPages(api, id, at, { page: pageAt, film: filmAt }) {
  for (const [[htmlContent, fileName, shapeMeta], [x, y]] of [[page, pageAt], [film, filmAt]]) {
    at = (await api(`/api/canvas/html?conversation=${id}`, 'POST', { expectedRevision: at, htmlContent, fileName, x, y,
      displayWidth: 400, displayHeight: 225, avoidOverlap: false, ...shapeMeta && { shapeMeta } })).revision
  }
  return at
}
// The product app's routes on `base`, as its page calls them; in `language`, the 界面语言 the page
// asks in (#544), so what the service names itself (the first board) is named as that page sees it.
export const boardApi = (base, language) => async (path, method = 'GET', body) => {
  const headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json', ...language && { 'x-hicanvas-language': language } }
  const response = await fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body) })
  const answer = await response.json()
  if (!response.ok) throw new Error(`${path}：${JSON.stringify(answer)}`)
  return answer
}

// A new board named `title` laid out for `part`; its id.
export async function readingBoard(api, part, title) {
  const id = (await api('/api/conversations/open', 'POST', { createNew: true, title })).conversation.id
  const { revision } = await api(`/api/canvas?conversation=${id}`)
  const operations = [...shapes, ...part.photos ? photos : [], ...part.videos ? videos : []]
  let at = (await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: revision, operations })).revision
  if (part.pages) at = await addPages(api, id, at, { page: [1000, 300], film: [1000, 650] })
  // A part that lays out more of its own (`board(api, id, revision)`, the slide sets' #443).
  if (part.board) await part.board(api, id, at)
  return id
}
