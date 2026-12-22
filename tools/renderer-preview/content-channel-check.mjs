import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'

// #728: the board's play bar drives a film in its isolated page through the instance channel, in
// WebKit as the app ships (ADR 0025), for both kinds of film an agent may write (src/agent-prompts.js):
// one with the CowartFilm interface and one that speaks the older cowart-film messages. The film-bar
// check holds the looks and the gestures, the unit tests the protocol; this one that the real channel
// reaches a message film too. The page is served as `npm run dev` serves it.
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/content-channel-check')
const port = Number(process.env.HICANVAS_CHANNEL_PORT || 43467)
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-'))
const page = script => '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#22283a;color:white;font:32px system-ui;padding:32px}</style>'
  + `<h1>本机合成影片</h1><p id="time">0.00</p><script>${script}</script>`
const films = {
  api: page(`let anchor=0,clock=performance.now();
window.CowartFilm={duration:3,currentTime:0,playing:false,muted:false,
getState(){
  if(this.playing)this.currentTime=Math.min(3,anchor+(performance.now()-clock)/1000)
  document.querySelector('#time').textContent=this.currentTime.toFixed(2);return this},
seek(t){this.currentTime=t;anchor=t;clock=performance.now();this.getState()},
play(){anchor=this.currentTime;clock=performance.now();this.playing=true},
pause(){this.getState();this.playing=false},setMuted(value){this.muted=value}};`),
  message: page(`let time=0,playing=false,muted=false,anchor=0,clock=performance.now();
const now=()=>{if(playing)time=Math.min(3,anchor+(performance.now()-clock)/1000);return time};
function status(){
  document.querySelector('#time').textContent=now().toFixed(2)
  parent.postMessage({channel:'cowart-film',type:'status',duration:3,currentTime:time,playing,muted},'*')}
addEventListener('message',event=>{
  if(event.source!==parent||event.data?.channel!=='cowart-film'||event.data.type!=='command')return
  const{command,value}=event.data
  if(command==='seek'){time=value;anchor=time;clock=performance.now()}
  if(command==='play'){anchor=time;clock=performance.now();playing=true}
  if(command==='pause'){now();playing=false}
  if(command==='mute')muted=value
  status()});
setInterval(()=>{if(playing)status()},100);status();`),
}
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'channel'), logLevel: 'warn',
  server: { port, strictPort: true, hmr: false, watch: null },
})
let browser
try {
  await server.listen()
  const url = `http://127.0.0.1:${port}`
  const api = async (path, body) => {
    const headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json' }
    const answer = await fetch(url + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) })
    assert.ok(answer.ok, `${path} ${answer.status}`)
    return answer.json()
  }
  const { contentHost } = await api('/api/health')
  browser = await launchWebKit()
  for (const [kind, htmlContent] of Object.entries(films)) {
    const { conversation } = await api('/api/conversations/open', { createNew: true, title: `合成影片通道检查 ${kind}` })
    const board = `?conversation=${conversation.id}`, { revision } = await api(`/api/canvas${board}`)
    const { shapeId } = await api(`/api/canvas/html${board}`, {
      expectedRevision: revision, htmlContent, fileName: `${kind}.html`, x: 150, y: 100, displayWidth: 640, displayHeight: 360, avoidOverlap: false,
      shapeMeta: { cowartFilm: true, cowartFilmDuration: 3 },
    })
    const opened = await newWebKitPage(browser), view = opened.playwright, blocked = [], errors = []
    try {
      await opened.context.route(() => true, route => {
        const { origin, hostname, port: at, href } = new URL(route.request().url())
        if (origin === url || /^[a-f0-9]{48}\.localhost$/.test(hostname) && Number(at) === contentHost.port) return route.continue()
        blocked.push(href)
        return route.abort()
      })
      opened.page.on('console-message', detail => { if (detail.level === 'error') errors.push(detail.message.slice(0, 500)) })
      // In 简体中文 whatever the computer's language (#548): the bar's buttons are found by their names.
      await view.goto(`${url}/${board}&lang=zh-cn`)
      const button = name => view.locator(`button[aria-label="${name}"]`), range = view.locator('input[aria-label="影片进度"]')
      // A step that never comes leaves the page's picture and says what the page asked and complained of.
      const at = async (done, what, within = 15000) => {
        for (const end = Date.now() + within; Date.now() < end; await view.waitForTimeout(50)) if (await done()) return
        await writeFile(join(output, `${kind}-failed.png`), await view.screenshot())
        const frames = view.frames().map(frame => frame.url().slice(0, 100))
        throw new Error(`${kind} 影片：等不到${what} ${JSON.stringify({ errors, blocked, frames })}`)
      }
      const time = () => range.evaluate(input => input.valueAsNumber)
      // The first page of a dev server waits for its modules to be made, long on a busy machine.
      await at(() => button('播放影片').isEnabled().catch(() => false), '播放按钮可按', 90000)
      // By its address: asking a cross-origin frame for its document writes an error in WebKit.
      const frame = view.locator('iframe[data-embed-content]')
      assert.deepEqual(await frame.evaluate(element => [new URL(element.src).origin === location.origin, element.hasAttribute('srcdoc')]),
        [false, false], `${kind} 影片页应当跨来源`)
      await button('播放影片').click()
      await at(async () => await time() > 0.15, '影片走起来')
      await button('暂停影片').click()
      await at(() => button('播放影片').isVisible(), '暂停')
      // Where the film stopped arrives a moment after the click; a film still running never holds still.
      await at(async () => {
        const before = await time()
        await view.waitForTimeout(300)
        return await time() === before
      }, '暂停后停住')
      const box = await range.boundingBox()
      await view.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await at(async () => await time() > 1.1 && await time() < 1.9, '定位到中间')
      await button('静音影片').click()
      await at(async () => await button('取消静音').getAttribute('aria-pressed').catch(() => null) === 'true', '静音')
      await at(async () => (await api(`/api/canvas${board}`)).snapshot.store[shapeId].meta.cowartFilmMuted === true, '静音写进画板')
      await writeFile(join(output, `${kind}.png`), await view.screenshot())
      assert.deepEqual(blocked, [], `${kind} 影片不该请求外面的地址`)
      assert.deepEqual(errors, [], `${kind} 影片页面报了错`)
    } finally { await opened.close() }
  }
  console.log(JSON.stringify({ output, films: Object.keys(films) }))
} finally {
  await browser?.close()
  await server.close()
}
