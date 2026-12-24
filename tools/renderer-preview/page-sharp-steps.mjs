import assert from 'node:assert/strict'
import { newWebKitPage } from '../webkit-page.mjs'

// #847: zoomed in, the page is asked to do without layers for what moves in it (renderer/sharp-pages.js), before
// 100% it is what it was to the letter, and neither its picture nor what is saved of it while zoomed in tells of it.
export async function pageSharpSteps({ api, url, browser }) {
  const { conversation } = await api('/api/conversations/open', { createNew: true, title: '放大时的网页检查' })
  const board = `?conversation=${conversation.id}`, { revision } = await api(`/api/canvas${board}`)
  const style = '.m{width:50px;height:30px;background:red;animation:go 1s infinite alternate}@keyframes go{to{transform:translateX(70px)}}'
  const htmlContent = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>会动的网页</title><style>${style}</style></head>`
    + '<body><h1 style="margin:0;font-size:40px">会动的网页</h1><div class="m"></div></body></html>'
  const { shapeId } = await api(`/api/canvas/html${board}`, {
    expectedRevision: revision, htmlContent, fileName: 'moving.html', x: 150, y: 100, displayWidth: 640, displayHeight: 360, avoidOverlap: false,
  })
  const opened = await newWebKitPage(browser), view = opened.playwright
  try {
    await view.goto(`${url}/${board}&lang=zh-cn`)
    const frame = view.frameLocator('iframe[data-embed-content]'), drawn = frame.locator('[data-hicanvas-flat]')
    const whole = () => frame.locator('html').evaluate(element => element.outerHTML)
    const until = async (count, what) => {
      for (const end = Date.now() + 30000; Date.now() < end; await view.waitForTimeout(100)) if (await drawn.count().catch(() => -1) === count) return
      throw new Error(`会动的网页：等不到${what}，这样画着的有 ${await drawn.count()} 个`)
    }
    const zoom = deltaY => view.evaluate(async deltaY => {
      const { left, top, width, height } = document.querySelector('iframe[data-embed-content]').getBoundingClientRect()
      const at = { bubbles: true, cancelable: true, ctrlKey: true, clientX: left + width / 2, clientY: top + height / 2, deltaY }
      for (let step = 0; step < 6; step++) {
        document.querySelector('.hicanvas-new-editor-canvas').dispatchEvent(new WheelEvent('wheel', at))
        await new Promise(requestAnimationFrame)
      }
      return document.querySelector('iframe[data-embed-content]').getBoundingClientRect().width / 640
    }, deltaY)
    await frame.locator('h1').waitFor({ timeout: 90000 })
    await view.waitForTimeout(1000)
    const original = await whole()
    assert.equal(await drawn.count(), 0, '没放大的网页不该动它')
    const near = await zoom(-8)
    assert.ok(near > 1.3, `没放大：${near}`)
    await until(1, '放大后换画法')
    assert.ok(await zoom(8) < 1.05, '没缩回去')
    await until(0, '缩回后放回原样')
    assert.equal(await whole(), original, '缩回后网页该一个字不差')
    await zoom(-8)
    await until(1, '再放大后换画法')
    const picture = await view.evaluate(async () => {
      const channel = await import('/content-channel/index.js'), shown = document.querySelector('iframe[data-embed-content]')
      const { width } = await channel.renderContentCapture(shown, { width: 640, height: 360, pixelRatio: 1 }, { signal: new AbortController().signal })
      return width
    })
    assert.equal(picture, 640, '放大着也能截图')
    await until(1, '截完图接着换画法')
    const at = await view.locator('iframe[data-embed-content]').boundingBox()
    await view.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    const edit = view.locator('[data-testid="tool.cowart-html-draft-dom-edit"]')
    await edit.click()
    await until(0, '改字之前放回原样')
    await frame.locator('h1').click()
    await view.keyboard.type('改')
    await edit.click()
    const saved = async () => {
      const meta = (await api(`/api/canvas${board}`)).snapshot.store[shapeId].meta
      return (await fetch(url + meta.cowartHtmlDraftAssetUrl.replace(/^https?:\/\/cowart\.local/, ''))).text()
    }
    let file = ''
    for (const end = Date.now() + 15000; Date.now() < end && !file.includes('改'); await view.waitForTimeout(100)) file = await saved()
    assert.ok(file.includes('改') && file.includes(style) && !/hicanvas/.test(file), `存回的网页不该带着换过的画法：${file.slice(0, 400)}`)
    await until(1, '改完字接着换画法')
  } finally { await opened.close() }
}
