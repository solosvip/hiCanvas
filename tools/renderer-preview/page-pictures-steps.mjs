import assert from 'node:assert/strict'
import { Server } from 'node:http'
import { crc32, deflateSync } from 'node:zlib'
import { newWebKitPage } from '../webkit-page.mjs'

// #859: a page with pictures, in WebKit, on the board content-channel-check.mjs serves. Its pictures are together more
// than a page's own HTML may be; one is another board's, one is only listed in the page's script, one is not there, and
// one an earlier version wrote into the page. All that are there show, and a picture taken of the page (导出为图片,
// 复制为, an annotation) has them. One word edited and saved, every address is as its author wrote it and no picture is
// in the HTML. And a film's frames, each drawn in a document of its own, have every picture read from disk once.
// #873: pasted on a third board, the page shows there what it showed, from files of that board.
const size = { width: 440, height: 320 }, side = 80
const colours = {
  bare: [230, 30, 30], host: [30, 180, 60], set: [40, 70, 230], css: [20, 190, 200], script: [240, 200, 20], other: [190, 40, 190], inside: [250, 130, 20],
}
const names = Object.keys(colours), corner = name => [20 + names.indexOf(name) % 4 * 100, 80 + Math.floor(names.indexOf(name) / 4) * 110]

// A PNG of one colour, as heavy as asked: what it weighs is in a chunk of noise that says nothing of how it looks.
function solidPng(colour, weight) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13), noise = Buffer.alloc(weight)
  head.writeUInt32BE(side); head.writeUInt32BE(side, 4); head.set([8, 2, 0, 0, 0], 8)
  for (let n = 0; n < weight; n++) noise[n] = Math.imul(n + colour[0] + 1, 2654435761) >>> 24
  const rows = Buffer.concat(Array(side).fill(Buffer.from([0, ...Array(side).fill(colour).flat()])))
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('noIz', noise),
    chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

const film = `window.CowartFilm={duration:1,currentTime:0,playing:false,getState(){return this},
seek(time){this.currentTime=time},play(){},pause(){},setMuted(){},
async renderAudio({sampleRate,numberOfChannels}){
  const context=new OfflineAudioContext(numberOfChannels,sampleRate,sampleRate),tone=context.createOscillator()
  tone.connect(context.destination);tone.start();return context.startRendering()}}`

function pageOf(address, extra = '') {
  const at = name => `left:${corner(name)[0]}px;top:${corner(name)[1]}px`
  return `<!doctype html><html><head><meta charset="utf-8"><title>带图的网页</title><style>
body{margin:0;background:#fff;font:24px sans-serif}p{margin:16px 20px}img,div{position:absolute;width:${side}px;height:${side}px}div img{left:0;top:0}
.sky{background:url("${address.css}")}</style></head><body><p>第一页</p>
<img src="${address.bare}" style="${at('bare')}"><img src="http://cowart.local${address.host}" style="${at('host')}">
<img srcset="${address.set} 1x" style="${at('set')}"><div class="sky" style="${at('css')}"></div>
<img src="${address.other}" style="${at('other')}"><img src="${address.inside}" style="${at('inside')}">
<img src="${address.gone}" alt="" style="left:420px;top:300px;width:16px;height:16px"><div id="by" style="${at('script')}"></div>
<script>const listed=["${address.script}"],picture=new Image();picture.src=listed[0];document.querySelector('#by').append(picture)
document.body.prepend(document.createElement('i'));${extra}</script></body></html>`
}

export async function pagePicturesSteps({ api, url, browser }) {
  const open = async title => (await api('/api/conversations/open', { createNew: true, title })).conversation.id
  const put = async (id, path, body) => {
    const { revision } = await api(`/api/canvas?conversation=${id}`)
    return api(`/api/canvas/${path}?conversation=${id}`, { expectedRevision: revision, avoidOverlap: false, ...body })
  }
  const picture = async (id, name, weight) => {
    const dataUrl = `data:image/png;base64,${solidPng(colours[name], weight).toString('base64')}`
    const { assetUrl } = await put(id, 'image', { fileName: `${name}.png`, dataUrl, x: 1500, y: 100, displayWidth: 40, displayHeight: 40 })
    return { address: assetUrl.replace(/^https?:\/\/cowart\.local/, ''), dataUrl }
  }
  const board = await open('带图的网页'), another = await open('另一块画板'), address = { gone: `/c/${board}/assets/gone.png` }
  for (const name of ['bare', 'host', 'set', 'css', 'script']) address[name] = (await picture(board, name, 1_100_000)).address
  address.other = (await picture(another, 'other', 1000)).address
  const written = await picture(board, 'inside', 1000)
  const { shapeId } = await put(board, 'html', {
    htmlContent: pageOf({ ...address, inside: written.dataUrl }), fileName: 'pictures.html',
    x: 150, y: 100, displayWidth: size.width, displayHeight: size.height,
  })
  // The pictures each page asks the content host for, whatever the browser itself keeps.
  const asked = [], emit = Server.prototype.emit
  Server.prototype.emit = function (type, request, ...rest) {
    if (type === 'request' && request.url.endsWith('.png')) asked.push({ host: request.headers.host, url: request.url })
    return emit.call(this, type, request, ...rest)
  }
  const opened = await newWebKitPage(browser), view = opened.playwright
  try {
    await view.goto(`${url}/?conversation=${board}&lang=zh-cn`)
    const frame = view.frameLocator('iframe[data-embed-content]')
    await frame.locator('#by img').waitFor({ timeout: 90000 })
    // Six are <img>s, the seventh a background; the one that is not there leaves its place blank.
    const allShown = async said => {
      const shown = () => frame.locator('body').evaluate(() => [...document.images].map(image => image.naturalWidth))
      for (const end = Date.now() + 15000; Date.now() < end && (await shown()).filter(Boolean).length < 6; await view.waitForTimeout(100));
      assert.deepEqual((await shown()).sort((a, b) => a - b), [0, ...Array(6).fill(side)], said)
    }
    await allShown('网页里的图该都出来，只空缺的那一张')
    const content = await put(board, 'clipboard/copy', { ids: [shapeId] })
    const taken = await view.evaluate(async ({ size, points }) => {
      const channel = await import('/content-channel/index.js')
      const canvas = await channel.renderContentCapture(document.querySelector('iframe[data-embed-content]'), { ...size, pixelRatio: 1 },
        { signal: new AbortController().signal })
      return points.map(([x, y]) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3)])
    }, { size, points: names.map(name => corner(name).map(edge => edge + side / 2)) })
    names.forEach((name, n) => assert.ok(taken[n].every((value, part) => Math.abs(value - colours[name][part]) < 12), `截图里少了图 ${name}：${taken[n]}`))

    const at = await view.locator('iframe[data-embed-content]').boundingBox()
    const edit = view.locator('[data-testid="tool.cowart-html-draft-dom-edit"]')
    await view.mouse.click(at.x + at.width / 2, at.y + 20)
    await edit.click()
    await frame.locator('p').click()
    await view.keyboard.type('改')
    await edit.click()
    let file = ''
    for (const end = Date.now() + 15000; Date.now() < end && !file.includes('改'); await view.waitForTimeout(100)) {
      const { meta } = (await api(`/api/canvas?conversation=${board}`)).snapshot.store[shapeId]
      file = await (await fetch(url + meta.cowartHtmlDraftAssetUrl.replace(/^https?:\/\/cowart\.local/, ''))).text()
    }
    assert.ok(file.includes('改'), '改过的字该存回网页文件')
    const wanted = [`src="${address.bare}"`, `src="http://cowart.local${address.host}"`, `srcset="${address.set} 1x"`, `url("${address.css}")`,
      `src="${address.other}"`, `src="${address.gone}"`, `["${address.script}"]`, `src="${written.address}"`]
    for (const one of wanted) assert.ok(file.includes(one), `存回的网页里该照原样写着 ${one}：${file.slice(0, 2500)}`)
    assert.ok(!file.includes('data:image/'), '存回的网页里不该有整张图')

    const host = await view.evaluate(async ({ html, sourceUrl, size }) => {
      const [{ openFilmExportSession }, { withFilmExportBootstrap }] = await Promise.all(
        [import('/src/filmExportSession.js'), import('/src/filmExport.js')])
      const session = await openFilmExportSession({ html: withFilmExportBootstrap(html, 1), ...size, duration: 1, sourceUrl },
        { signal: new AbortController().signal })
      try {
        const { host } = new URL([...document.querySelectorAll('body > iframe')].at(-1).src)
        await session.audio()
        for (let n = 0; n < 4; n++) { const canvas = await session.frame(n); canvas.width = canvas.height = 0 }
        return host
      } finally { await session.dispose() }
    }, { html: pageOf({ ...address, gone: address.bare, inside: address.bare }, film), sourceUrl: `/c/${board}/assets/film.html`, size })
    const read = asked.filter(one => one.host === host).map(one => one.url.split('-').at(-1)).sort()
    assert.deepEqual(read, ['bare.png', 'css.png', 'host.png', 'other.png', 'script.png', 'set.png'], '画影片的每一格时，每张图只该读一次')

    const third = await open('粘贴到的画板')
    await put(third, 'clipboard/paste', { commands: [{ type: 'paste_content', content }] })
    asked.length = 0
    await view.goto(`${url}/?conversation=${third}&lang=zh-cn`)
    await frame.locator('#by img').waitFor({ timeout: 90000 })
    await allShown('复制到别的画板，网页里的图该都在，还是只空缺的那一张')
    assert.deepEqual([...new Set(asked.map(one => one.url.split('/')[2]))], [third], '粘贴过来的网页只该用这块画板自己的图')
  } finally {
    Server.prototype.emit = emit
    await opened.close()
  }
}
