import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'
import { createConversations } from './conversations.mjs'
import { createCanvasMiddleware } from './routes.mjs'
import { createImageMiddleware } from './image-routes.mjs'
import { requireLocalRead } from './local-request.mjs'
import { sendJson } from './protocol.mjs'

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4' }

// 桌面版和 MCP 使用与 Vite 插件完全相同的接口，只替换静态文件宿主。
// `version`：应用的版本（默认读程序旁边的 package.json，打包后是 app.asar 里那份），后台连同进程号在
// /api/service 报出，换了版本的应用据此换掉它（#601）。
export function createHiCanvasService({ distDir, canvasDir, settingsDir, version = ownVersion() }) {
  const workspace = createConversations(canvasDir)
  const images = createImageMiddleware({ workspace, settingsDir })
  const canvas = createCanvasMiddleware({ workspace, settingsDir })
  const root = resolve(distDir)
  async function staticFile(req, res) {
    try {
      requireLocalRead(req)
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return }
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      if (pathname.startsWith('/api/') || pathname.includes('\0')) { res.writeHead(404); res.end(); return }
      const path = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`)
      if (!path.startsWith(root + sep) || !(await stat(path)).isFile()) { res.writeHead(404); res.end(); return }
      const bytes = await readFile(path)
      res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream', 'content-length': bytes.length, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' })
      res.end(req.method === 'HEAD' ? undefined : bytes)
    } catch (error) {
      res.writeHead(error.status || (error.code === 'ENOENT' ? 404 : 400)); res.end()
    }
  }
  function serviceInfo(req, res, next) {
    if (req.method !== 'GET' || new URL(req.url, 'http://localhost').pathname !== '/api/service') return next()
    try { requireLocalRead(req) } catch (error) { res.writeHead(error.status || 403); res.end(); return }
    sendJson(res, 200, { name: 'hiCanvas', version, pid: process.pid })
  }
  const service = createServer((req, res) => {
    Promise.resolve().then(() => serviceInfo(req, res, () => images(req, res, () => canvas(req, res, () => staticFile(req, res))))).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })
  service.once('close', () => canvas.close())
  service.waitForIdle = images.waitForIdle
  return service
}

// 停下后台（收到停止信号时）：先不再接新请求，等手上的生图做完、写进画板才算停下，
// 换版本或退出时不打断已经提交的任务（#601）。
export async function retireService(service) {
  const closed = new Promise(resolve => service.close(resolve))
  service.closeAllConnections()
  await Promise.all([closed, service.waitForIdle()])
}
const ownVersion = () => JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
