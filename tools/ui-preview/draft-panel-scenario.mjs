import { pointerSteps, still } from './steps.mjs'
import { catchRequests, panelLook } from './generation-panel-scenario.mjs'

// The panel under a chosen AI web page frame (#447 part 2), met the way a person meets it, on the board
// readings-check.mjs lays out with `draftBoard`: the three shapes, an AI web page frame right of them and
// a small one near the window's bottom right corner. Nothing chosen, no panel; the frame chosen, where
// the panel is placed under it and how each of its parts looks, under the pointer too; the prompt
// pressed and written in (a letter stays in it), Shift+Enter a new line; 参考图 pressed (the file chooser
// it opens is caught before it opens, and files are handed to it: pictures, then something else),
// pictures pasted into the prompt, one taken out, eleven at once; Enter sending: each picture kept with
// the board, then the request to the Agent (both caught on their way and answered here, so no Agent is
// asked: the request with its own id left out, the pictures by their size and digest), 正在发送 while it
// waits and 请求已保存 once answered, until it goes; a refusal; the board saying the request waits for a
// connection, then that it is under way, then done; Esc in the prompt; the board pressed and the frame
// chosen again (what was written stays); the frame dragged; the small frame chosen, the panel kept inside
// the window; 专注模式. In both themes. The same steps run on the old interface, for the readings kept in
// draft-panel-readings.json, and on the new editor, checked against them.
const frame = [840, 105], small = [1312, 545], away = [700, 60]
const names = { form: 'AI 网页生成', prompt: '自定义提示词', send: '发送草稿请求' }

// The made-up board's AI web page frames, added through the board's own routes with its revision.
export async function draftBoard(api, id, at) {
  const meta = { cowartAiDraftHolder: true, cowartAiDraftHolderVersion: 1 }
  const frames = [['shape:probe-ai-page', 820, 120, 320, 180], ['shape:probe-ai-page-small', 1300, 560, 100, 56]]
  const answer = await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: at, operations: frames.map(([shape, x, y, w, h]) =>
    ({ type: 'create_shape', id: shape, shapeType: 'frame', x, y, meta, props: { w, h, name: 'AI 网页', color: 'blue' } })) })
  if (!answer.revision) throw new Error(`网页面板画板没建成：${JSON.stringify(answer)}`)
  return answer.revision
}

// Runs in the page: the pictures kept with the board and the requests to the Agent caught on their way
// and answered here (`__agentAnswer` the next one's: { status, body }), the first held until
// `window.__agentRelease()`. A refusal said in both languages (`body.said`) is answered in the one
// the request reads, as the local service does (#544): the old app and MCP ask in none, so 简体中文.
export const catchAgent = () => {
  window.__kept = []
  window.__asked = []
  window.__agentAnswer = { status: 200, body: { id: 'probe-request' } }
  window.__agentHold = new Promise(release => { window.__agentRelease = release })
  const inner = window.fetch
  const digest = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map(b => b.toString(16).padStart(2, '0')).join('')
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  window.fetch = async (input, init) => {
    const path = new URL(String(input?.url ?? input), location.href).pathname
    if (path === '/api/canvas/reference') {
      const body = JSON.parse(init.body)
      window.__kept.push({ holder: body.holderShapeId, fileName: body.fileName, mimeType: body.mimeType ?? null,
        data: [body.dataUrl.slice(0, body.dataUrl.indexOf(',')), body.dataUrl.length, await digest(body.dataUrl)] })
      return answer(200, { assetPath: `canvas/pages/probe/assets/${body.fileName}`, fileName: body.fileName })
    }
    if (path !== '/api/agent/requests' || init?.method !== 'POST') return inner(input, init)
    const body = JSON.parse(init.body)
    window.__asked.push({
      prompt: body.prompt, request: typeof body.clientRequestId, context: body.context,
      content: await Promise.all(body.content.map(async part => part.type === 'text' ? { text: part.text === body.prompt }
        : { type: part.type, mimeType: part.mimeType, data: [part.data.length, await digest(part.data)], meta: part._meta })),
    })
    await window.__agentHold
    const { status, body: reply } = window.__agentAnswer
    const language = new Headers(init.headers).get('x-hicanvas-language') === 'en' ? 'en' : 'zh-cn'
    return answer(status, reply.said ? { error: reply.said[language] } : reply)
  }
}

export async function readDraftPanel(driver, { theme, out = {} }) {
  const steps = pointerSteps(driver, { letter: 150, key: 150 })
  const look = () => driver.run(`(${panelLook})(${JSON.stringify(names)})`)
  const settle = async () => { await still(driver); return look() }
  const type = async text => { await driver.cdp('Input.insertText', { text }); return settle() }
  const point = async name => driver.run(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])(
    document.querySelector('[aria-label="${name}"]').getBoundingClientRect())`)
  const hover = async name => { await steps.move(await point(name)); return settle() }
  await steps.start(theme, away)
  await driver.run(`(${catchRequests})(${JSON.stringify(names)})`)
  await driver.run(`(${catchAgent})()`)
  out.none = await look()
  // Chosen: where it is and how it looks, its parts under the pointer.
  await steps.choose(frame)
  out.shown = await settle()
  out.hover = { reference: await hover('选择参考图'), send: await hover(names.send) }
  // The prompt: pressed, written in, a letter that is a tool's key, a new line.
  await steps.choose(await point(names.prompt))
  out.focused = await settle()
  out.typed = await type('A landing page')
  await steps.letter('r')
  await steps.key('Enter', 8)
  out.letters = await settle()
  // 参考图: the file chooser it opens, pictures chosen in it, then something else.
  const add = await point('选择参考图')
  await steps.choose(add)
  out.chooser = await driver.run('window.__chooser')
  await driver.run('window.__choose(2, "image/png")')
  // The row has moved under a still pointer: stirred where it is, as the old one showed that at once and WebKit
  // does only now and then until the pointer moves (#716).
  await steps.move(add)
  out.chosen = await settle()
  out.hoverRemove = await hover('移除参考图 1')
  const off = await point('移除参考图 1')
  await steps.choose(off)
  out.removed = await settle()
  await driver.run('window.__choose(1, "text/plain")')
  out.notPicture = await settle()
  // Pasted: one; then eleven at once, more than it holds; a letter clears the warning.
  await driver.run('window.__paste(1)')
  await steps.move(off)
  out.pasted = await settle()
  await driver.run('window.__paste(11)')
  out.tooMany = await settle()
  await steps.choose(await point('移除参考图 3'))
  await steps.choose(await point(names.prompt))
  out.cleared = await type('!')
  // Sent with Enter: held while the Agent's request is not answered, then answered; its words go after a while.
  await steps.key('Enter')
  out.sending = await settle()
  await driver.run('window.__agentRelease()')
  out.sent = await settle()
  out.kept = await driver.run('window.__kept')
  out.asked = await driver.run('window.__asked')
  await driver.wait(2600)
  out.afterSent = await settle()
  // Refused by the service: what it says.
  await driver.run(`window.__agentAnswer = { status: 409, body: { said: {
    'zh-cn': '模拟：这个框已有请求在等 Agent。', en: 'Simulated: this frame already has a request waiting for the Agent.' } } }`)
  await steps.choose(await point(names.prompt))
  await type('A pricing page')
  await steps.key('Enter')
  out.refused = await settle()
  out.refusedAsked = await driver.run('window.__asked.length')
  out.refusedTyped = await type('.')
  // The board says the request waits for a connection, is under way, then done.
  const generation = async status => driver.run(`(async () => {
    const query = location.search.match(/conversation=[^&]+/)[0], headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json' }
    const { revision } = await (await window.__realFetch('/api/canvas?' + query, { headers })).json()
    const changes = { meta: { cowartAiDraftHolder: true, cowartAiDraftHolderVersion: 1, hicanvasGeneration: ${JSON.stringify(status)} } }
    const answer = await window.__realFetch('/api/canvas/operations?' + query, { method: 'POST', headers,
      body: JSON.stringify({ expectedRevision: revision, operations: [{ type: 'update', id: 'shape:probe-ai-page', changes }] }) })
    return answer.status
  })()`)
  for (const status of ['waiting', 'running', 'done']) {
    out[`${status}Written`] = await generation({ status })
    await driver.wait(800)
    out[status] = await settle()
  }
  // Esc in the prompt; the board pressed and the frame chosen again; the frame dragged by its name.
  await steps.choose(await point(names.prompt))
  await steps.key('Escape')
  out.escaped = await settle()
  await steps.choose(away)
  out.away = await settle()
  await steps.choose(frame)
  out.again = await settle()
  await driver.mouse('mouseMoved', ...frame); await driver.mouse('mousePressed', ...frame)
  for (const dx of [10, 30, 60]) await driver.mouse('mouseMoved', frame[0] - dx, frame[1] + dx / 2, { buttons: 1 })
  await driver.wait(300)
  out.dragging = await look()
  await driver.mouse('mouseReleased', frame[0] - 60, frame[1] + 30); await driver.wait(300)
  out.dropped = await settle()
  await driver.key('z', 'KeyZ', 4, { vk: 90 }); await still(driver)
  // The small frame near the window's corner: the panel inside the window.
  await steps.choose(small)
  out.small = await settle()
  // 专注模式 (⌘.), and out of it again.
  await driver.key('.', 'Period', 4, { vk: 190 }); await still(driver)
  out.focusMode = await look()
  await driver.key('.', 'Period', 4, { vk: 190 }); await still(driver)
  out.focusModeLeft = await look()
  await steps.choose(away)
  return out
}
