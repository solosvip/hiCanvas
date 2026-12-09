import { createServer, build, preview as previewBuild } from 'vite'
import { captureLibraryImports } from './check-renderer-boundary.mjs'
import { createServer as createHttpServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { createVideoFixture } from './renderer-preview/video-fixtures.js'
import { createFixture } from './perf/fixture.mjs'
import {createContentRoutes} from '../server/content-routes.mjs'
import { requireLocalRequest, requireLocalRead } from '../server/local-request.mjs'
import { previewCacheDir } from './renderer-preview/native-lane.mjs'
import { fontWarningPath, takeFontWarning } from './renderer-preview/font-warning.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
export function createRendererFixture(count, { dash = 'solid' } = {}) {
  if (![500, 2000, 5000].includes(count)) throw new Error('预览只支持 500、2000、5000 个元素。')
  return createFixture(count, undefined, undefined, { dash })
}

// The page's own routes, the same whether Vite serves the sources or a production build does.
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

// watch: false is for automated runs. A merge pipeline rebases files seconds
// before the run, and macOS can report those writes late; a watching server
// then reloads the page under test mid-assertion (#123 smoke). Only the file
// watcher goes: the page's HMR client still connects on this port, so it never
// retries a closed socket and logs errors the smoke counts (#118 found that).
export async function startRendererPreview({ port = 0, geometryFixtures = false, watch = true } = {}) {
  if (port !== 0 && (!Number.isInteger(port) || port < 43300 || port > 65535)) throw new Error('预览端口须在 43300–65535，测试可使用系统分配端口。')
  const fixtures = new Map()
  const content=createContentRoutes({storageFor(){throw new Error('只读预览不发布磁盘素材。')}})
  let server
  const http = createHttpServer((request, response) => server ? server.middlewares(request, response) : response.end())
  await new Promise((accept, reject) => { http.once('error', reject); http.listen(port, '127.0.0.1', accept) })
  // Bundled ahead, so a page starts without a dependency scan; the interface's parts (#437) also
  // need lucide-react and radix-ui.
  const prebundled = [...captureLibraryImports, 'react', 'react-dom', 'react-dom/client', 'react-dom/server.browser', '@tldraw/state',
    '@tldraw/state-react', '@tldraw/store', '@tldraw/tlschema', '@tldraw/utils', 'fontkit/core', 'fontkit/formats/WOFF2Font',
    'fontkit/shapers/DefaultShaper', 'linebreak', 'unicode-segmenter/grapheme', 'unicode-segmenter/emoji', 'lucide', 'lucide-react', 'radix-ui']
  try { server = await createServer({ root, cacheDir: previewCacheDir(root, 'renderer'), configFile: false, publicDir: false, appType: 'mpa',
    optimizeDeps: { entries: ['tools/renderer-preview/index.html'], noDiscovery: true, include: prebundled },
    server: { middlewareMode: true, hmr: { server: http, host: '127.0.0.1', clientPort: http.address().port }, ...(!watch && { watch: null }) },
    plugins: [{ name: 'readonly-renderer-preview', configureServer(vite) {
    vite.middlewares.use(previewRoutes(fixtures, content))
  }, async load(id) {
    // Test-only geometry registration: prove that a geometry provider alone
    // never opts a new type into drawing. Production modules remain untouched.
    if (!geometryFixtures || id !== resolve(root, 'renderer/bounds.js')) return
    const source = await readFile(id, 'utf8'), anchor = 'const geometryByType = Object.freeze({'
    if (!source.includes(anchor)) throw new Error('合成几何注册入口已变化，请更新绘制分派守卫。')
    return source.replace(anchor, anchor + '\n  synthetic_geometry_only: boxType(stored),')
  } }] }) } catch (error) { http.close(); await content.close(); throw error }
  return { url: `http://127.0.0.1:${http.address().port}`, async close() {
    await server.close()
    await content.close()
    http.closeAllConnections()
    await new Promise((accept, reject) => http.close(error => error ? reject(error) : accept()))
  } }
}

// The page built as for release, so timings set against the old editor's production dist compare like with
// like (#585): the development server answers with React's development build and per-module requests. Built
// with the development server's settings, into outputDir, which the caller owns and removes.
export async function startProductionRendererPreview({ port = 0, outputDir }) {
  if (port !== 0 && (!Number.isInteger(port) || port < 43300 || port > 65535)) throw new Error('预览端口须在 43300–65535，测试可使用系统分配端口。')
  const settings = { root, configFile: false, publicDir: false, logLevel: 'error' }
  await build({ ...settings, build: { outDir: outputDir, emptyOutDir: true, chunkSizeWarningLimit: Infinity,
    rollupOptions: { input: resolve(root, 'tools/renderer-preview/index.html') } } })
  const content = createContentRoutes({ storageFor() { throw new Error('只读预览不发布磁盘素材。') } })
  let server
  try {
    server = await previewBuild({ ...settings, build: { outDir: outputDir }, preview: { host: '127.0.0.1', port, strictPort: true },
      plugins: [{ name: 'readonly-renderer-preview', configurePreviewServer(preview) { preview.middlewares.use(previewRoutes(new Map(), content)) } }] })
  } catch (error) { await content.close(); throw error }
  return { url: `http://127.0.0.1:${server.httpServer.address().port}`, build: 'production', async close() {
    server.httpServer.closeAllConnections()
    await new Promise((accept, reject) => server.httpServer.close(error => error ? reject(error) : accept()))
    await content.close()
  } }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length && (args.length !== 2 || args[0] !== '--port')) throw new Error('用法：npm run renderer:preview -- --port 43330')
  const server = await startRendererPreview({ port: args.length ? Number(args[1]) : 43330 })
  console.log(`只读合成预览：${server.url}/?count=500（也可用 2000、5000）`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await server.close(); process.exit(0) })
}
