import { Duplex } from 'node:stream'
import { executeCanvasCommands } from '../../engine/index.js'
import { rasterFiles } from './image-fixtures.js'

export const bookmarkMediaHost = 'bookmark-media.example.net'
const page = name => `https://${bookmarkMediaHost}/${name}`
const picture = Buffer.from(rasterFiles.png.base64, 'base64')
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><script>alert(1)</script><rect width="24" height="24" fill="red"/></svg>')
const cases = ['both', 'image-only', 'icon-only', 'none', 'ico', 'disguised', 'broken', 'svg', 'slow', 'next']
function head(name) {
  const image = ['none', 'icon-only'].includes(name) ? '' : `<meta property="og:image" content="/images/${name === 'disguised' ? 'fake.png' : name === 'broken' ? 'broken.png' : name === 'svg' ? 'clean.svg' : name === 'slow' ? 'slow.png' : 'preview.png'}">`
  const icon = ['none', 'image-only'].includes(name) ? '' : `<link rel="icon" href="/images/${name === 'ico' ? 'favicon.ico' : 'icon.png'}">`
  const fallback = name === 'ico' ? '<link rel="apple-touch-icon" href="/images/apple.png">' : ''
  return Buffer.from(`<head><title>合成书签 ${name}</title><meta name="description" content="本机固定图片"><meta name="viewport" content="width=device-width">${image}${icon}${fallback}</head>`)
}

export function createBookmarkMediaFixture(snapshot) {
  const commands = cases.flatMap((name, n) => [
    { type: 'insert_url', id: `shape:bookmark-media-${name}`, url: page(name), point: { x: 210 + (n % 3) * 360, y: 150 + Math.floor(n / 3) * 220 } },
    ...(name === 'both' ? [] : [{ type: 'update', id: `shape:bookmark-media-${name}`, changes: { props: { w: 300, h: 160 } } }]),
  ])
  const result = executeCanvasCommands(snapshot, commands).snapshot
  const pageId = Object.values(result.store).find(record => record.typeName === 'page').id
  return { snapshot: result, count: cases.length, counts: { bookmark: cases.length }, assetCount: cases.length,
    targetId: 'shape:bookmark-media-both', bookmarkMediaFixture: true, bookmarkMetadataFixture: true, embedsFixture: true, clipboardFixture: true,
    viewState: { camera: { x: 0, y: 0, z: 1 }, currentPageId: pageId, selectedIds: [] } }
}

// This replaces only OS DNS/socket operations of the production fetcher.
// Its HTTP parser, target/redirect policy, budgets, head parser and image
// sanitizer run unchanged. No listening socket or actual external DNS exists.
export function createBookmarkMediaBoundary() {
  const calls = [], sockets = new Set(), variants = new Map()
  let serial = 0
  function connect(config) {
    let raw = '', delivered = false
    const socket = new Duplex({ read() {}, write(bytes, _encoding, done) {
      raw += bytes.toString()
      if (!delivered && raw.includes('\r\n\r\n')) {
        delivered = true
        const path = /^GET (\S+) HTTP\/1\.1/.exec(raw)?.[1]
        const method = raw.split(' ')[0], host = /\r\nHost: ([^\r]+)/i.exec(raw)?.[1]
        const row = { id: ++serial, path, method, host, closed: false }; calls.push(row)
        socket.once('close', () => { row.closed = true })
        if (path === '/images/slow.png') { done(); return }
        let body, type = 'image/png', status = 200
        const name = path?.slice(1)
        if (host !== bookmarkMediaHost || method !== 'GET') { status = 404; body = Buffer.alloc(0) }
        else if (cases.includes(name)) { body = head(variants.get(name) || name); type = 'text/html; charset=utf-8' }
        else if (['/images/preview.png', '/images/icon.png', '/images/apple.png'].includes(path)) body = picture
        else if (path === '/images/clean.svg') { body = svg; type = 'image/svg+xml' }
        else if (path === '/images/fake.png') body = Buffer.from('<svg><script>evil()</script></svg>')
        else if (path === '/images/broken.png') body = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        else if (path === '/images/favicon.ico') { body = Buffer.from([0, 0, 1, 0]); type = 'image/x-icon' }
        else { status = 404; body = Buffer.alloc(0) }
        queueMicrotask(() => {
          if (socket.destroyed) return
          socket.push(Buffer.concat([Buffer.from(`HTTP/1.1 ${status} Synthetic\r\nContent-Type: ${type}\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`), body])); socket.push(null)
        })
      }
      done()
    } })
    Object.assign(socket, { remoteAddress: config.host, remotePort: config.port, authorized: true,
      getPeerCertificate: () => ({ subjectaltname: `DNS:${bookmarkMediaHost}` }) })
    socket.setNoDelay = socket.setKeepAlive = socket.setTimeout = () => socket
    sockets.add(socket); socket.once('close', () => sockets.delete(socket))
    queueMicrotask(() => { if (!socket.destroyed) socket.emit(config.rejectUnauthorized ? 'secureConnect' : 'connect') })
    return socket
  }
  return {
    boundary: { createResolver: () => ({ async resolve4(host) { return host === bookmarkMediaHost ? ['8.8.8.8'] : ['127.0.0.1'] }, async resolve6() { return [] }, cancel() {} }), connectTcp: connect, connectTls: connect },
    inspect: () => ({ calls: structuredClone(calls), activeSockets: sockets.size, externalConnections: 0 }),
    variant(name, value) {
      if (!cases.includes(name) || !cases.includes(value)) throw Error('Unknown fixed bookmark-media fixture')
      variants.set(name, value)
    },
    close() { for (const socket of sockets) socket.destroy() },
  }
}
