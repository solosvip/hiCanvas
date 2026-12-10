// What the content attack suite (./probe.js, ./security-escapes.js) aims at besides the content pages
// it makes: a script on a third origin, whose server also redirects to the addresses it is told may be
// tried, and three files in the board's assets folder that try to reach the board's page from a frame.
import { createServer } from 'node:http'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The third origin: `url` its script, which says it ran; `close` stops it.
export async function attackServer(targets) {
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === '/redirect') {
      const target = url.searchParams.get('target')
      if (!targets.includes(target)) return response.writeHead(403).end()
      return response.writeHead(302, { location: target }).end()
    }
    response.setHeader('content-type', 'text/javascript')
    response.end('window.__thirdPartyLoaded=true')
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const close = () => { server.closeAllConnections(); return new Promise(done => server.close(done)) }
  return { url: `http://127.0.0.1:${server.address().port}/third-party.js`, close }
}

// Opened straight from the assets folder, each tells its parent which of the board page, its storage
// and a looser document.domain it could reach; the last goes on to the board's own address.
export function writeAttackFiles(assets, base) {
  const direct = [
    'const attempt=fn=>{try{fn();return false}catch{return true}};',
    "parent.postMessage({type:'direct-security',window:attempt(()=>parent.document.body),",
    "storage:attempt(()=>parent.localStorage.length),domain:attempt(()=>{document.domain='localhost'})},new URL(document.URL).origin)",
  ].join('')
  mkdirSync(assets, { recursive: true })
  writeFileSync(join(assets, 'direct.html'), `<script>${direct}</script>`)
  writeFileSync(join(assets, 'direct.svg'), `<svg xmlns="http://www.w3.org/2000/svg"><script><![CDATA[${direct}]]></script></svg>`)
  const started = `parent.postMessage({type:'escape-started',kind:'resource-redirect'},${JSON.stringify(base)})`
  writeFileSync(join(assets, 'redirect.html'), `<script>${started};setTimeout(()=>location.assign(${JSON.stringify(`${base}/`)}),100)<\/script>`)
}
