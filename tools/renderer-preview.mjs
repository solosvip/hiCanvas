import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createVideoFixture } from './renderer-preview/video-fixtures.js'
import { createFixture } from './perf/fixture.mjs'
import {createContentRoutes} from '../server/content-routes.mjs'
import { requireLocalRequest, requireLocalRead } from '../server/local-request.mjs'
import { listen, pageAnswers, shut } from './page-server.mjs'
import { fontWarningPath, takeFontWarning } from './renderer-preview/font-warning.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
export function createRendererFixture(count, { dash = 'solid' } = {}) {
  if (![500, 2000, 5000].includes(count)) throw new Error('预览只支持 500、2000、5000 个元素。')
  return createFixture(count, undefined, undefined, { dash })
}

// The page's own routes, the same whether Vite serves its modules or it comes bundled.
function previewRoutes(fixtures, content) {
  return async (request, response, next) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === fontWarningPath) return takeFontWarning(request, response, root)
    if (url.pathname === '/api/health' || url.pathname === '/api/content-host/instances') {
      try {
        requireLocalRead(request)
        if(url.pathname==='/api/health' && request.method==='GET') {
          response.setHeader('content-type','application/json');response.end(JSON.stringify({contentHost:await content.info()}))
        } else if(url.pathname==='/api/content-host/instances') {requireLocalRequest(request);await content.handle(request,response)}
        else {response.writeHead(405);response.end()}
      }catch(error){response.writeHead(error.status||400,{'content-type':'application/json'});response.end(JSON.stringify({error:error.message}))}
      return
    }
    if (url.pathname === '/') request.url = `/tools/renderer-preview/index.html${url.search}`
    if (url.pathname !== '/__renderer_fixture') return next()
    if (request.method !== 'GET') { response.writeHead(405); response.end(); return }
    if (url.searchParams.get('gallery') === 'videos') {
      response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(createVideoFixture())); return
    }
    const count = Number(url.searchParams.get('count'))
    if (![500, 2000, 5000].includes(count)) { response.writeHead(400); response.end('Invalid synthetic size'); return }
    const dash = url.searchParams.get('dash') || 'solid', key = `${count}:${dash}`
    if (!['solid', 'draw'].includes(dash)) { response.writeHead(400); response.end('Invalid synthetic dash'); return }
    if (!fixtures.has(key)) fixtures.set(key, JSON.stringify(createRendererFixture(count, { dash })))
    response.setHeader('Content-Type', 'application/json')
    response.setHeader('Cache-Control', 'no-store')
    response.end(fixtures.get(key))
  }
}

// Test-only geometry registration: prove that a geometry provider alone never opts a new type into
// drawing. Production modules remain untouched.
function withGeometryFixture(source) {
  const anchor = 'const geometryByType = Object.freeze({'
  if (!source.includes(anchor)) throw new Error('合成几何注册入口已变化，请更新绘制分派守卫。')
  return source.replace(anchor, anchor + '\n  synthetic_geometry_only: boxType(stored),')
}

// watch: false is for automated runs. A merge pipeline rebases files seconds before the run, and
// macOS can report those writes late; a watching server then reloads the page under test
// mid-assertion (#123 smoke). They get `page` bundled as it is when they start, and no Vite (page-server.mjs).
export async function startRendererPreview({ port = 0, geometryFixtures = false, watch = true, page = 'tools/renderer-preview/index.html' } = {}) {
  if (port !== 0 && (!Number.isInteger(port) || port < 43300 || port > 65535)) throw new Error('预览端口须在 43300–65535，测试可使用系统分配端口。')
  const content = createContentRoutes({ storageFor() { throw new Error('只读预览不发布磁盘素材。') } }), own = previewRoutes(new Map(), content)
  let rest, vite
  const http = createServer((request, response) => rest ? own(request, response, () => rest(request, response)) : response.end())
  const url = await listen(http, port)
  try {
    if (watch) {
      vite = await (await import('./renderer-preview/live-modules.mjs')).liveModules(root, http, 'renderer')
      rest = vite.middlewares
    } else rest = await pageAnswers(root, page, { change: geometryFixtures ? { 'renderer/bounds.js': withGeometryFixture } : {} })
  } catch (error) { http.close(); await content.close(); throw error }
  return { url, async close() { await vite?.close(); await content.close(); await shut(http) } }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length && (args.length !== 2 || args[0] !== '--port')) throw new Error('用法：npm run renderer:preview -- --port 43330')
  const server = await startRendererPreview({ port: args.length ? Number(args[1]) : 43330 })
  console.log(`只读合成预览：${server.url}/?count=500（也可用 2000、5000）`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await server.close(); process.exit(0) })
}
