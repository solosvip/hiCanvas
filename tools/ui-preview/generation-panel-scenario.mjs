import { pointerSteps, still } from './steps.mjs'

// The panel under a chosen AI image frame (#447), met the way a person meets it, on the board
// readings-check.mjs lays out with `generationBoard`: the three shapes, an AI image frame right of
// them and a small one near the window's bottom right corner, and two made-up image models whose
// address is a closed port on this machine. Nothing chosen, no panel; the frame chosen, where the
// panel is placed under it and how each of its parts looks, under the pointer too; the models' menu
// opened, a row under the pointer, the other model chosen, Esc closing it; the prompt pressed and
// written in (a letter stays in it), Shift+Enter a new line; 参考图 pressed (the file chooser it opens is
// caught before it opens, and files are handed to it: pictures, then something else), pictures pasted
// into the prompt, one taken out, eleven at once; Enter sending, what is handed to the local service
// (caught on its way and answered here, so nothing is generated: the request with its ids left out,
// the references by their size and digest), 正在生成 while it waits and 已提交 once answered, until it
// goes; a refusal; the frame told it is generating by the board; Esc in the prompt; the board pressed
// and the frame chosen again (what was written stays); the frame dragged; the small frame chosen, the
// panel kept inside the window; 专注模式. In both themes. The same steps run on the old interface, for the
// readings kept in generation-panel-readings.json, and on the new editor, checked against them.
const frame = [840, 105], small = [1312, 545], away = [700, 60]

// The made-up board's AI frames and image models, added through the board's own routes with its
// revision (`api(path, method, body)` asks the service, `id` names the board); the models once, as the
// two boards share the service's settings.
export async function generationBoard(api, id, at) {
  if (!(await api('/api/image-models')).models.length) {
    for (const name of ['Probe model A', 'Probe model B']) {
      await api('/api/image-models', 'POST', { name, protocol: 'openai-images', baseUrl: 'http://127.0.0.1:9', model: 'probe' })
    }
  }
  const meta = { cowartAiImageHolder: true, cowartAiImageHolderVersion: 1 }
  const frames = [['shape:probe-ai-image', 820, 120, 240, 320], ['shape:probe-ai-small', 1300, 560, 100, 130]]
  const answer = await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: at, operations: frames.map(([shape, x, y, w, h]) =>
    ({ type: 'create_shape', id: shape, shapeType: 'frame', x, y, meta, props: { w, h, name: 'AI 图片', color: 'blue' } })) })
  if (!answer.revision) throw new Error(`生图面板画板没建成：${JSON.stringify(answer)}`)
  return answer.revision
}

// Runs in the page: what the panel shows. Its parts are found by their names, the same in both (an AI
// web page frame's panel has its own, draft-panel-scenario.mjs).
export const imageNames = { form: 'AI 图片生成', prompt: '自定义 prompt', send: '发送生成请求' }
export const panelLook = (names = { form: 'AI 图片生成', prompt: '自定义 prompt', send: '发送生成请求' }) => {
  const round = v => Math.round(v * 10000) / 10000
  const form = document.querySelector(`form[aria-label="${names.form}"]`)
  if (!form) return null
  const box = e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(round) }
  const style = (e, names) => { const s = getComputedStyle(e); return Object.fromEntries(names.map(n => [n, s.getPropertyValue(n)])) }
  const f = box(form)
  const from = e => { const b = box(e); return [round(b[0] - f[0]), round(b[1] - f[1]), b[2], b[3]] }
  const looks = ['color', 'background-color', 'border', 'border-radius', 'box-shadow', 'font-family', 'font-size', 'line-height', 'font-weight', 'padding',
    'outline', 'cursor', 'opacity']
  // An icon, drawn as SVG or cut out of the text's colour (the old app's own and the kit's).
  const icon = e => { const i = e.querySelector('svg, .tlui-icon, .ui-icon'); return i && { at: from(i), color: getComputedStyle(i).color } }
  const part = e => e && { at: from(e), ...style(e, looks), text: e.textContent.trim(), disabled: e.disabled ?? null, icon: icon(e) }
  const named = name => form.querySelector(`[aria-label="${name}"]`)
  const focused = document.activeElement, prompt = named(names.prompt), menu = document.querySelector('[role="listbox"][aria-label="生图模型"]')
  const previews = [...form.querySelectorAll('img')].map(img => {
    const tile = img.parentElement, remove = tile.querySelector('button')
    return { tile: { at: from(tile), ...style(tile, ['border-radius', 'overflow']) },
      img: { at: from(img), ...style(img, ['object-fit', 'border-radius', 'background-color']), alt: img.alt },
      remove: remove && { ...part(remove), label: remove.getAttribute('aria-label') } }
  })
  const strip = previews.length ? form.querySelector('img').parentElement.parentElement : named('选择参考图')?.parentElement
  return {
    box: f, ...style(form, ['color', 'background-color', 'border', 'border-radius', 'box-shadow', 'padding', 'backdrop-filter', 'font-size', 'font-weight',
      '-webkit-font-smoothing', 'text-rendering']),
    trigger: part(named('生图模型')), reference: part(named('选择参考图')), strip: strip && { at: from(strip), ...style(strip, ['gap', 'overflow-x', 'padding']) },
    previews, prompt: prompt && { ...part(prompt), value: prompt.value, placeholder: prompt.placeholder,
      placeholderColor: getComputedStyle(prompt, '::placeholder').color },
    status: part(form.querySelector('[aria-live="polite"]')), send: part(named(names.send)),
    menu: menu && { box: box(menu), ...style(menu, ['background-color', 'border', 'border-radius', 'box-shadow', 'padding']),
      rows: [...menu.querySelectorAll('[role="option"]')].map(row => ({ ...part(row), selected: row.getAttribute('aria-selected'),
        tick: getComputedStyle(row.querySelector('svg')).visibility })) },
    focus: focused === document.body ? 'body' : focused?.getAttribute('aria-label') || focused?.tagName.toLowerCase(),
  }
}

// Runs in the page: requests for a picture caught on their way and answered here (`answer` the next
// one's: { status, body }, a refusal said in both languages, `body.said`, in the one the request
// reads, as the local service does, #544), the first held until `window.__release()`; the file
// chooser caught before it opens; pictures made here to hand to the panel (a small PNG, the same
// bytes each time, in every engine).
export const catchRequests = (names = { form: 'AI 图片生成', prompt: '自定义 prompt' }) => {
  window.__jobs = []
  window.__answer = { status: 200, body: { jobId: 'probe-job' } }
  window.__hold = new Promise(release => { window.__release = release })
  const real = window.__realFetch ??= window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const path = new URL(String(input?.url ?? input), location.href).pathname
    if (path !== '/api/images/jobs') return real(input, init)
    const body = JSON.parse(init.body)
    const digest = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
      .map(b => b.toString(16).padStart(2, '0')).join('')
    const { models, activeModelId } = await (await real('/api/image-models', { headers: { 'x-hicanvas-client': '1' } })).json()
    const model = id => models.find(m => m.id === (id ?? activeModelId))?.name ?? null
    window.__jobs.push({
      model: model(body.modelId), anchor: body.anchorShapeId, page: typeof body.pageId, revision: typeof body.expectedRevision,
      size: [body.displayWidth, body.displayHeight], at: [body.x ?? null, body.y ?? null],
      requests: await Promise.all(body.requests.map(async r => ({ prompt: r.prompt, aspectRatio: r.aspectRatio,
        references: await Promise.all(r.references.map(async ref => [ref.slice(0, ref.indexOf(',')), ref.length, await digest(ref)])) }))),
    })
    await window.__hold
    const { status, body: answer } = window.__answer
    const language = new Headers(init.headers).get('x-hicanvas-language') === 'en' ? 'en' : 'zh-cn'
    const said = answer.said ? { error: answer.said[language] } : answer
    return new Response(JSON.stringify(said), { status, headers: { 'content-type': 'application/json' } })
  }
  window.__chooser = []
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file') window.__chooser.push([this.accept, this.multiple])
    else HTMLElement.prototype.click.call(this)
  }
  // The picture, 24×16 with a yellow square on blue, is a PNG of fixed bytes: each engine packs the
  // same drawing into bytes of its own, and what a request carries is compared by its digest (#716).
  const png = 'iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAMJL+VAAAAT0lEQVR4AeyQwQkAMAgDg/N0QgdwlS7UR7dp/z4UKfqQCnkI'
    + 'gSRHPPfJFCH5GgbwEFiKEm2IKIrA839EHiHUI5LFsORWVob6BarA85u+4AIAAP//T3sm9QAAAAZJREFUAwCzoF9hZ0vHLwAAAABJRU5ErkJggg=='
  window.__pictures = async (count, kind = 'image/png') => {
    const bytes = kind === 'image/png' ? Uint8Array.from(atob(png), c => c.charCodeAt(0)) : 'not a picture'
    const blob = new Blob([bytes], { type: kind })
    return Array.from({ length: count }, (_, i) => new File([blob], `probe-ref-${i + 1}.${kind === 'image/png' ? 'png' : 'txt'}`, { type: kind }))
  }
  // Pasted into the prompt, as the window hands a paste of pictures.
  window.__paste = async count => {
    const data = new DataTransfer()
    for (const file of await window.__pictures(count)) data.items.add(file)
    const paste = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    document.querySelector(`[aria-label="${names.prompt}"]`).dispatchEvent(paste)
  }
  // Chosen in the file chooser 参考图 opened.
  window.__choose = async (count, kind) => {
    const data = new DataTransfer(), input = document.querySelector(`form[aria-label="${names.form}"] input[type="file"]`)
    for (const file of await window.__pictures(count, kind)) data.items.add(file)
    input.files = data.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
}

export async function readGenerationPanel(driver, { theme, out = {} }) {
  const steps = pointerSteps(driver, { letter: 150, key: 150 })
  const look = () => driver.run(`(${panelLook})(${JSON.stringify(imageNames)})`)
  const settle = async () => { await still(driver); return look() }
  const type = async text => { await driver.cdp('Input.insertText', { text }); return settle() }
  const point = async name => driver.run(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])(
    document.querySelector('[aria-label="${name}"]').getBoundingClientRect())`)
  const hover = async name => { await steps.move(await point(name)); return settle() }
  await steps.start(theme, away)
  await driver.run(`(${catchRequests})(${JSON.stringify(imageNames)})`)
  out.none = await look()
  // Chosen: where it is and how it looks, its parts under the pointer.
  await steps.choose(frame)
  out.shown = await settle()
  out.hover = { reference: await hover('选择参考图'), trigger: await hover('生图模型'), send: await hover('发送生成请求') }
  // The models' menu: opened, a row under the pointer, the other chosen; opened again and shut by Esc.
  await steps.choose(await point('生图模型'))
  out.menu = await settle()
  const row = async name => driver.run(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])([...document.querySelectorAll('[role="option"]')]
    .find(e => e.textContent.trim() === '${name}').getBoundingClientRect())`)
  await steps.move(await row('Probe model B'))
  out.menuHover = await settle()
  await steps.choose(await row('Probe model B'))
  out.picked = await settle()
  await steps.choose(await point('生图模型'))
  await steps.key('Escape')
  out.menuEscaped = await settle()
  // (The old one lets the frame go too, this one keeps it: let go and chosen again, so that a press
  // on the chosen frame's name does not rename it.)
  await steps.choose(away)
  await steps.choose(frame)
  // The prompt: pressed, written in, a letter that is a tool's key, a new line.
  await steps.choose(await point('自定义 prompt'))
  out.focused = await settle()
  out.typed = await type('A red fox')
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
  await steps.choose(await point('移除参考图 1'))
  out.removed = await settle()
  await driver.run('window.__choose(1, "text/plain")')
  out.notPicture = await settle()
  // Pasted: one, taken out; then eleven at once, one more than it holds; a letter clears the warning.
  const off = await point('移除参考图 1')
  await steps.choose(off)
  await driver.run('window.__paste(1)')
  await steps.move(off)
  out.pasted = await settle()
  await driver.run('window.__paste(11)')
  out.tooMany = await settle()
  await steps.choose(await point('自定义 prompt'))
  out.cleared = await type('!')
  // Sent with Enter: held while the service has not answered, then answered; its words go after a while.
  await steps.key('Enter')
  out.sending = await settle()
  await driver.run('window.__release()')
  out.sent = await settle()
  out.jobs = await driver.run('window.__jobs')
  await driver.wait(2600)
  out.afterSent = await settle()
  // Refused by the service: what it says, and the frame's 生成 again once written in.
  await driver.run(`window.__answer = { status: 400, body: { said: {
    'zh-cn': '模拟：请先在“设置”中添加并选择生图模型。', en: 'Simulated: Add and choose an image model in Settings first.' } } }`)
  await steps.choose(await point('自定义 prompt'))
  await type('A blue bird')
  await steps.key('Enter')
  out.refused = await settle()
  out.refusedJobs = await driver.run('window.__jobs.length')
  out.refusedTyped = await type('.')
  // The frame told it is generating, as the service tells it, and then that it is done.
  const generation = async status => driver.run(`(async () => {
    const query = location.search.match(/conversation=[^&]+/)[0], headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json' }
    const { revision } = await (await window.__realFetch('/api/canvas?' + query, { headers })).json()
    const changes = { meta: { hicanvasGeneration: ${JSON.stringify(status)} } }
    const answer = await window.__realFetch('/api/canvas/operations?' + query, { method: 'POST', headers,
      body: JSON.stringify({ expectedRevision: revision, operations: [{ type: 'update', id: 'shape:probe-ai-image', changes }] }) })
    return answer.status
  })()`)
  out.runningWritten = await generation({ status: 'running', jobId: 'probe-job' })
  await driver.wait(800)
  out.running = await settle()
  out.doneWritten = await generation({ status: 'done', jobId: 'probe-job' })
  await driver.wait(800)
  out.done = await settle()
  // Esc in the prompt; the board pressed and the frame chosen again; the frame dragged by its name.
  await steps.choose(await point('自定义 prompt'))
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
  // The model chosen as at the start, for the next theme.
  await steps.choose(await point('生图模型'))
  await steps.choose(await row('Probe model A'))
  await steps.choose(away)
  return out
}
