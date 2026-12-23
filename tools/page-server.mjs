// Where a check's page comes from (#883): its bundle (page-bundle.mjs) and, whatever else it asks for by address, the
// project's files as they lie: a font, the favicon, a page framed in it. Vite did this too, and starting it for each
// check took two seconds of a processor, of which a cloud Linux machine has four for all the checks it runs at once.
// A person's preview still has Vite, which tells the page what has changed.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileTypes } from '../server/file-types.mjs'
import { serveBundle, sharedBundle } from './page-bundle.mjs'

// Answers for `page` and what it asks for; `given` as in bundlePage (page-bundle.mjs).
export async function pageAnswers(root, page, given) {
  const bundle = serveBundle(await sharedBundle(root, page, given), page), inside = resolve(root) + sep
  const file = async (request, response) => {
    const path = resolve(root, `.${decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname)}`)
    const bytes = request.method === 'GET' && path.startsWith(inside) ? await readFile(path).catch(() => null) : null
    if (!bytes) response.writeHead(404)
    else response.writeHead(200, { 'content-type': fileTypes[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
    response.end(bytes ?? undefined)
  }
  return (request, response) => bundle(request, response, () => file(request, response))
}

// Listens on `port` of this machine alone, on any free one for 0.
export async function listen(http, port = 0) {
  await new Promise((accept, reject) => http.once('error', reject).listen(port, '127.0.0.1', accept))
  return `http://127.0.0.1:${http.address().port}`
}
// Closed at once, whatever is still connected.
export async function shut(http) {
  http.closeAllConnections()
  await new Promise((accept, reject) => http.close(error => error ? reject(error) : accept()))
}

// The app with the handlers `npm run dev` gives it (vite.config.js), on the data the environment names: a test sandbox's.
// `data`: another `workspace` and `settingsDir`. `first` is asked before the app's own handlers, for a check that needs a
// service that is slow or refuses: it answers, or passes the request on, at once or later, by its third argument.
export async function startAppPage({ root, port = 0, page = 'index.html', data = {}, first = (request, response, next) => next() }) {
  // Only now: they take the data's folders from the environment as they load.
  const [{ createImageMiddleware }, { createCanvasMiddleware }] = await Promise.all([import('../server/image-routes.mjs'), import('../server/routes.mjs')])
  const images = createImageMiddleware(data), canvas = createCanvasMiddleware(data), rest = await pageAnswers(root, page)
  const answer = async (request, response) => {
    try {
      await images(request, response, () => canvas(request, response, () => rest(request, response)))
    } catch (error) {
      console.error(error)
      if (!response.headersSent) response.writeHead(500)
      response.end()
    }
  }
  const http = createServer((request, response) => first(request, response, () => answer(request, response)))
  const url = await listen(http, port)
  return { url, close: async () => { await canvas.close(); await shut(http) } }
}
