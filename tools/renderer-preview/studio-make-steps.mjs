// The parts of the studio interface's check (./studio-check.mjs) for AI frames (#963): made from the dock, the line over
// one written in, its size, style, length and pages, sent, and what shows while it is filled. The image service is one
// made up here, on this machine, and nothing outside is asked for the pages, the film or the slides.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { hands, tool } from './studio-hands.mjs'

const bar = '[data-testid="studio.bar"]', made = '[data-testid="making"]', prompt = '[data-testid="make.prompt"]'
const button = id => `[data-testid="${id}"]`
// Orange over blue, 12 by 12.
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAGUlEQVR4nGP4tCmNIGIYsorsEqYRRENWEQClqOlxwlM+iwAAAABJRU5ErkJggg=='

// An image service that answers when it is let: with a picture, or that it cannot.
async function service() {
  const asked = [], waiting = []
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const part of request) body += part
    asked.push(body)
    const fine = await new Promise(resolve => waiting.push(resolve))
    response.writeHead(fine ? 200 : 500, { 'content-type': 'application/json' })
    response.end(JSON.stringify(fine ? { data: [{ b64_json: png }] } : { error: { message: '合成的失败' } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    asked, waiting, address: `http://127.0.0.1:${server.address().port}/v1`,
    close: () => { for (const answer of waiting) answer(false); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)) },
  }
}

function making(it) {
  const hand = hands(it)
  const type = words => it.playwright.keyboard.insertText(words)
  const focused = () => it.run(`document.activeElement?.dataset.testid ?? document.activeElement?.className ?? ''`)
  const writes = what => it.until(focused, id => id === 'make.prompt', `${what}：光标进了那一行`)
  const box = selector => it.run(`(r => [r.left, r.top, r.right, r.bottom].map(n => Math.round(n)))(
    document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
  const text = selector => it.run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`)
  const shape = id => hand.shapes().then(list => list.find(one => one.id === id))
  // Made from the dock: the frame, chosen, with its line there to be written in.
  const make = async (id, what) => {
    const frame = await hand.added(() => hand.click(tool(id)), what)
    await hand.there(bar)
    await writes(what)
    return frame
  }
  const nameless = () => it.run(`[...document.querySelectorAll('${bar} :is(button, textarea)')].filter(one => !one.getAttribute('aria-label')).length`)
  return { ...hand, type, writes, focused, box, text, shape, make, nameless }
}

const image = {
  async steps(it, report) {
    await it.open()
    const hand = making(it), answers = await service()
    try {
      // No model yet: the way to add one stands where the model would.
      const frame = await hand.make('ai-image', 'AI 图片框')
      assert.deepEqual([frame.props.w, frame.props.h, frame.meta.cowartAiImageHolder], [512, 683, true])
      await hand.there(button('make.add-model'))
      assert.equal(await it.run(`document.querySelector('${button('make.send')}').disabled`), true, '没写字、没模型时发不出去')
      await hand.click(button('make.add-model'))
      await hand.there('[role="dialog"]')
      assert.match(await hand.text('[role="dialog"]'), /还没有模型/)
      hand.key('Escape')
      await hand.there('[role="dialog"]', 0)
      // Esc in the line gives the board the keys, and the frame stays chosen; another thing chosen, then the frame again.
      await it.api('/api/image-models', 'POST', { name: '合成模型', protocol: 'openai-images', baseUrl: answers.address, model: 'made-up', apiKey: 'none' })
      const [left, top] = await hand.box('[data-shape-id="shape:a"]')
      it.press([left + 30, top + 1])
      await it.until(() => it.count(prompt), count => count === 0, '换选别的，那一行走了')
      await hand.click(`[data-shape-id="${frame.id}"] [data-frame-title]`)
      await hand.writes('再选中它')
      await hand.there(button('make.model'))
      assert.match(await hand.text(button('make.model')), /合成模型/)
      assert.equal(await hand.nameless(), 0, '条上的钮和框都有名字')
      // Once written in, ⌘Z is the line's own: the frame stays. (Before that it is the board's: the part `create`.)
      await hand.type('字')
      it.undo()
      await it.settle()
      assert.ok(await hand.shape(frame.id), '写过字以后 ⌘Z 不撤框')
      assert.equal(await hand.focused(), 'make.prompt', '键盘还在那一行')
      hand.key('a', ['meta'])
      hand.key('Backspace')
      hand.key('Escape')
      await it.until(hand.focused, id => id !== 'make.prompt', 'Esc 把键盘还给画板')
      await hand.there(bar)
      await it.picture('make-rest')

      // One row at rest, two where the words are longer, its foot staying where it was; back to one when they are not.
      await hand.click(prompt)
      const rest = await hand.box(bar)
      assert.equal(rest[3] - rest[1], 40)
      await hand.type('窗边的一只橘猫')
      await it.settle()
      assert.deepEqual(await hand.box(bar), rest, '一行放得下时，条不变')
      await hand.type('，午后的光从左边进来，桌上有一杯还冒着热气的茶，远处是下过雨的街道')
      const tall = await it.steady(() => hand.box(bar), '写长了，条变成两排')
      assert.ok(tall[3] - tall[1] > 60, `两排：${tall}`)
      await it.playwright.setInputFiles('.st-make input[type="file"]', { name: '参考.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
      await hand.there('.st-make-picture')
      await it.picture('make-tall')
      await hand.click('.st-make-drop')
      await hand.there('.st-make-picture', 0)

      // The size: a proportion in one press, one step to undo; a number typed and left with Esc is put back.
      await hand.click(button('make.size'))
      await hand.there('.st-size')
      await it.steady(() => it.run(`getComputedStyle(document.querySelector('.st-size')).opacity`), '尺寸那块完全出来')
      await it.picture('make-size')
      await hand.click(button('make.ratio-1:1'))
      const square = await it.until(() => hand.shape(frame.id), one => one.props.w === one.props.h, '改成 1:1')
      await hand.click(button('make.w'))
      await it.run(`document.activeElement.select()`)
      await hand.type('300')
      hand.key('Escape')
      await hand.there('.st-size', 0)
      await it.settle()
      assert.equal((await hand.shape(frame.id)).props.w, square.props.w, 'Esc 不留打到一半的数')

      // Sent with Enter: light over the frame and its words there, the frame's own not shown; then the picture.
      await hand.click(prompt)
      hand.key('Return')
      await it.until(() => answers.waiting.length, count => count === 1, '请求到了生图服务')
      await hand.there(`${made}[data-status="running"]`)
      assert.match(await hand.text(made), /AI 图片.*正在生成/)
      assert.equal(await it.run(`getComputedStyle(document.querySelector('[data-generation-status]')).visibility`), 'hidden')
      assert.match(answers.asked[0], /窗边的一只橘猫/)
      const over = await hand.box(made), under = await hand.box(`[data-shape-id="${frame.id}"]`)
      report.cover = { over, under }
      assert.ok([0, 1].every(i => Math.abs(over[i] - under[i]) <= 1), `扫光盖在框上：${over} ${under}`)
      assert.equal(await it.run(`document.querySelector('${button('make.send')}').getAttribute('aria-busy')`), 'true')
      await it.picture('make-running')
      await it.run(`window.__uncovered = 0; new MutationObserver(() => { if (document.querySelector('${made}[data-done]')) window.__uncovered++ })
        .observe(document.querySelector('.st-stage'), { subtree: true, childList: true, attributes: true }); 0`)
      answers.waiting.shift()(true)
      await it.until(async () => (await hand.shapes()).filter(one => one.type === 'image').length, count => count === 1, '图到了画板上')
      await it.until(() => it.run('window.__uncovered'), Boolean, '从上往下揭开')
      await hand.there(made, 0)

      // One that fails says so on the frame, with nothing uncovered.
      await hand.make('ai-image', '第二个 AI 图片框')
      await hand.type('第二张')
      await hand.click(button('make.send'))
      await it.until(() => answers.waiting.length, count => count === 1, '第二个请求')
      await hand.there(made)
      await it.run('window.__uncovered = 0; 0')
      answers.waiting.shift()(false)
      await hand.there('[data-generation-status="failed"]')
      await hand.there(made, 0)
      assert.equal(await it.run('window.__uncovered'), 0, '没画成就不揭开')
      await it.picture('make-failed')
    } finally { await answers.close() }
  },
}

const agent = {
  async steps(it) {
    await it.open()
    const hand = making(it)
    const requests = async () => (await it.api('/api/agent/requests')).requests ?? []
    const page = await hand.make('ai-draft', 'AI 网页框')
    assert.equal(page.meta.cowartAiDraftHolder, true)
    await it.settle()
    await it.picture('make-page')
    await hand.type('一个咖啡馆的首页')
    await hand.click(button('make.send'))
    await it.until(requests, list => list.length === 1, '网页的请求')
    await hand.there(made)
    assert.match(await hand.text(made), /AI 网页.*(等 AI 接上|已经交给 AI)/)

    // A film: its style from a menu, its length one's own, each kept on the frame.
    const film = await hand.make('ai-film', 'AI 影片框')
    await hand.click(button('make.style'))
    await it.steady(() => it.run(`getComputedStyle(document.querySelector('[role="menu"]')).opacity`), '风格菜单完全出来')
    await it.picture('make-film-style')
    await hand.click(button('make.style-data-flow'))
    await it.until(() => hand.shape(film.id), one => one.meta.cowartFilmStyle === 'data-flow', '换了风格')
    // Put where the page being made is, it is seen: the light on the page leaves its place free.
    assert.match(await it.run(`document.querySelector('${made}').style.clipPath`), /^path\(evenodd/)
    await hand.click(button('make.length'))
    await hand.click(button('make.length-own'))
    await hand.type('24')
    hand.key('Return')
    await it.until(() => hand.shape(film.id), one => one.meta.cowartFilmDuration === 24, '自己填的秒数')
    await it.picture('make-length')
    hand.key('Escape')
    await hand.there('.st-count', 0)
    assert.match(await hand.text(button('make.length')), /24 秒/)

    // Slides: how many pages goes with the request.
    await hand.make('ai-slides', 'AI 幻灯片')
    await hand.click(button('make.pages'))
    await hand.click(button('make.pages-own'))
    await hand.type('7')
    // Shut by a press beside it, the number written is kept.
    it.press(await it.centre(prompt))
    await hand.there('.st-count', 0)
    assert.match(await hand.text(button('make.pages')), /7 页/)
    await hand.click(prompt)
    await hand.type('讲讲雨水花园')
    const asked = it.playwright.waitForRequest(request => request.method() === 'POST' && request.url().includes('/api/agent/requests'))
    await hand.click(button('make.send'))
    const body = (await asked).postData()
    assert.match(body, /雨水花园/)
    assert.match(body, /7/)
    await it.until(requests, found => found.length === 2, '幻灯片的请求')
    await it.until(() => it.count(made), count => count === 2, '两个框上都有扫光')
    await it.picture('make-agent')
  },
}

export const studioMakeParts = { 'make-image': image, 'make-agent': agent }
