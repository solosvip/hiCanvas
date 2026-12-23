import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { pngPixels } from '../png-pixels.mjs'
import { launchWebKit } from '../webkit-page.mjs'
import { previewCacheDir } from './native-lane.mjs'

// Controls a part leaves to the defaults, in WebKit with the app's own sheets, look as the old kernel
// drew them (#772, #773, #779; src/styles/controls.css). The values here were read off the old one.
const root = fileURLToPath(new URL('../../', import.meta.url))
const server = await createServer({
  root, configFile: false, cacheDir: previewCacheDir(root, 'controls'), logLevel: 'error',
  server: { host: '127.0.0.1', port: Number(process.env.HICANVAS_CONTROLS_PORT || 43389), strictPort: true, hmr: false, watch: null },
})
const body = `
  <button id="bare">按钮</button> <button id="off" disabled>按钮</button>
  <div class="hicanvas-conflict-notice"><button id="backup">备份当前修改</button><button id="load" disabled>加载最新画布</button></div>
  <div class="hc-model-dialog" style="position: static"><input id="name" placeholder="给这组配置起个名字"></div>
  <p><input id="length" type="number" value="15" style="width: 80px"> <input id="stuck" type="number" value="15" style="width: 80px" disabled></p>`

const looks = id => {
  const style = getComputedStyle(document.getElementById(id))
  return {
    font: `${style.fontSize} ${style.fontFamily}`, color: style.color, face: style.backgroundColor,
    edge: `${style.borderTopWidth} ${style.borderTopStyle}`, lit: style.borderTopColor, shade: style.borderBottomColor,
    pad: `${style.paddingTop} ${style.paddingLeft}`,
  }
}
let browser
try {
  await server.listen()
  const base = `http://127.0.0.1:${server.config.server.port}`
  browser = await launchWebKit()
  const page = await browser.newPage({ viewport: { width: 420, height: 260 } })
  await page.goto(`${base}/package.json`)
  const sheet = `<link rel="stylesheet" href="${base}/src/styles.css?direct">`
  await page.setContent(`<!doctype html><html lang="zh-CN">${sheet}<body>${body}</body>`, { waitUntil: 'load' })
  const read = id => page.evaluate(looks, id)

  const bare = {
    font: '13.3333px Arial', color: 'rgb(0, 0, 0)', face: 'rgb(239, 239, 239)', edge: '2px solid',
    lit: 'rgb(68, 68, 68)', shade: 'rgb(0, 0, 0)', pad: '1px 6px',
  }
  assert.deepEqual(await read('bare'), bare, '没写样式的按钮该是旧版的样子')
  const off = await read('off')
  assert.deepEqual([off.font, off.lit, off.shade], ['13.3333px Arial', 'rgb(210, 210, 210)', 'rgb(182, 182, 182)'], '按不了的按钮')
  assert.match(off.color, /^rgba\(16, 16, 16, 0\.3/)
  const backup = await read('backup')
  assert.deepEqual([backup.font, backup.edge, backup.lit, backup.shade], ['13.3333px Arial', '2px solid', bare.lit, bare.shade], '提示条按钮的字和四边框（#772）')
  const load = await read('load')
  assert.deepEqual([load.font, load.lit, load.shade], ['13.3333px Arial', off.lit, off.shade], '提示条上按不了的按钮（#772）')

  // The darkest pixel of an empty field's words is their colour (#773): 117 as the old one, 169 by default.
  const darkest = async id => {
    const { data } = pngPixels(await page.locator(`#${id}`).screenshot()), edge = 4
    const { width, height } = await page.locator(`#${id}`).boundingBox()
    const inside = []
    for (let y = edge; y < height - edge; y++) {
      for (let x = edge; x < width - edge; x++) inside.push(data[(y * Math.round(width) + x) * 4])
    }
    return Math.min(...inside)
  }
  const placeholder = await darkest('name')
  assert.ok(placeholder >= 108 && placeholder <= 126, `占位字该是旧版的灰（117 上下），现在最深处是 ${placeholder}`)

  // What is drawn where a number field's arrows stand, at its right end (#779).
  const arrows = async id => {
    const { data, width, height } = pngPixels(await page.locator(`#${id}`).screenshot())
    for (let y = 4; y < height - 4; y++) {
      for (let x = width - 22; x < width - 4; x++) if (data[(y * width + x) * 4] < 200) return true
    }
    return false
  }
  assert.equal(await arrows('length'), false, '停着不动时数字框不该露出上下箭头')
  await page.locator('#length').hover()
  assert.equal(await arrows('length'), true, '指针停上时该露出上下箭头')
  await page.mouse.move(400, 250)
  await page.locator('#length').focus()
  assert.equal(await arrows('length'), true, '正在填时该露出上下箭头')
  await page.locator('#length').blur()
  await page.locator('#stuck').hover({ force: true })
  assert.equal(await arrows('stuck'), false, '按不了的数字框停上也不露箭头')
  console.log('没写样式的按钮、占位字、数字框箭头和旧版一样。')
} finally {
  await browser?.close()
  await server.close()
}
