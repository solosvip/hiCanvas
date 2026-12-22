import { appeared, pointerSteps, still } from './steps.mjs'
import { catchRequests, panelLook } from './generation-panel-scenario.mjs'
import { catchAgent } from './draft-panel-scenario.mjs'

// The panel under a chosen AI film frame (#447 part 2), met the way a person meets it, on the board
// readings-check.mjs lays out with `filmBoard`: the three shapes, an AI film frame right of them and a
// small one near the window's bottom right corner. As the web page frame's (draft-panel-scenario.mjs),
// and the film's own: each style under the pointer (its icon's gesture stopped at three moments), one
// pressed, then undone from the board; the length written and kept with Enter, one too long, one
// rounded, one it cannot take, Esc in it; what is asked of the Agent (the style, the length and the
// size go with it). In both themes. The same steps run on the old interface, for the readings kept in
// film-panel-readings.json, and on the new editor, checked against them.
const frame = [840, 105], small = [1312, 545], away = [700, 60]
const names = { form: 'AI 影片生成', prompt: '自定义提示词', send: '发送影片生成请求' }

// The made-up board's AI film frames, as the old toolbar makes them, through the board's own routes.
export async function filmBoard(api, id, at) {
  const meta = { cowartAiDraftHolder: true, cowartAiDraftHolderVersion: 1, cowartAiFilmHolder: true, cowartFilmStyle: 'product-launch',
    cowartFilmDuration: 15, cowartFilmMuted: false }
  const frames = [['shape:probe-ai-film', 820, 120, 320, 180], ['shape:probe-ai-film-small', 1300, 560, 100, 56]]
  const answer = await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: at, operations: frames.map(([shape, x, y, w, h]) =>
    ({ type: 'create_shape', id: shape, shapeType: 'frame', x, y, meta, props: { w, h, name: 'AI 影片', color: 'blue' } })) })
  if (!answer.revision) throw new Error(`影片面板画板没建成：${JSON.stringify(answer)}`)
  return answer.revision
}

// Runs in the page: the film's own parts of the panel, found by their names (their classes differ).
const filmParts = () => {
  const round = v => Math.round(v * 10000) / 10000
  const form = document.querySelector('form[aria-label="AI 影片生成"]')
  if (!form) return null
  const box = e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(round) }
  const f = box(form)
  const from = e => { const b = box(e); return [round(b[0] - f[0]), round(b[1] - f[1]), b[2], b[3]] }
  const style = (e, names) => { const s = getComputedStyle(e); return Object.fromEntries(names.map(n => [n, s.getPropertyValue(n)])) }
  const looks = ['color', 'background-color', 'border', 'border-radius', 'font-size', 'line-height', 'font-weight', 'padding', 'outline', 'outline-offset',
    'cursor', 'opacity', 'gap', 'min-height', 'white-space', 'transition']
  const group = form.querySelector('[role="group"][aria-label="影片风格"]')
  const icon = i => i && { at: from(i), color: getComputedStyle(i).color, parts: [...i.querySelectorAll('g[class]')].map(g => g.querySelectorAll('*').length),
    rest: [...i.querySelectorAll('g[class]')].map(g => style(g, ['transform', 'opacity', 'offset-distance', 'transform-origin'])) }
  const styles = group && [...group.querySelectorAll('button')].map(b => ({
    at: from(b), ...style(b, looks), text: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), title: b.title, disabled: b.disabled,
    icon: icon(b.querySelector('svg')),
  }))
  const field = form.querySelector('input[type="number"]'), label = field?.closest('label'), row = label?.parentElement
  return {
    rows: getComputedStyle(form).gridTemplateRows,
    group: group && { at: from(group), ...style(group, ['gap', 'flex-wrap']) }, styles,
    row: row && { at: from(row), ...style(row, ['gap', 'color', 'font-size']) },
    label: label && { at: from(label), text: label.textContent.trim(), ...style(label, ['gap']) },
    field: field && { at: from(field), ...style(field, [...looks, 'width']), value: field.value, min: field.min, max: field.max, step: field.step,
      disabled: field.disabled, focused: document.activeElement === field },
  }
}

// The parts of a gesture held from the moment they start, so that on a busy machine it has not run out before it
// is read (#733): each is read at the same moments of it as before.
const held = 'form[aria-label="AI 影片生成"] [role="group"] button svg g[class] { animation-play-state: paused !important }'
const hold = css => { const style = document.createElement('style'); style.id = 'gesture-held'; style.textContent = css; document.head.append(style) }
const begun = index => document.querySelectorAll('form[aria-label="AI 影片生成"] [role="group"] button')[index]
  .querySelector('svg g[class]').getAnimations().length > 0

// Runs in the page: the gesture of the style button under the pointer, each moving part stopped at
// these moments of it (the old one's classes are not this one's: the parts are taken in order).
const gesture = index => {
  const button = document.querySelectorAll('form[aria-label="AI 影片生成"] [role="group"] button')[index]
  const parts = [...button.querySelectorAll('svg g[class]')]
  return [100, 270, 400].map(time => parts.map(g => g.getAnimations().map(animation => {
    animation.pause()
    animation.currentTime = time
    const s = getComputedStyle(g), seen = { transform: s.transform, opacity: s.opacity, offset: s.offsetDistance }
    animation.finish()
    return seen
  })))
}

export async function readFilmPanel(driver, { theme, out = {} }) {
  const steps = pointerSteps(driver, { letter: 150, key: 150 })
  const look = () => driver.run(`({ ...(${panelLook})(${JSON.stringify(names)}), film: (${filmParts})() })`)
  const settle = async () => { await still(driver); return look() }
  const type = async text => { await driver.cdp('Input.insertText', { text }); return settle() }
  const point = async name => driver.run(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])(
    document.querySelector('[aria-label="${name}"]').getBoundingClientRect())`)
  const stylePoint = async index => driver.run(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])(
    document.querySelectorAll('form[aria-label="AI 影片生成"] [role="group"] button')[${index}].getBoundingClientRect())`)
  await steps.start(theme, away)
  await driver.run(`(${catchRequests})(${JSON.stringify(names)})`)
  await driver.run(`(${catchAgent})()`)
  out.none = await look()
  // Chosen: where it is and how it looks.
  await steps.choose(frame)
  out.shown = await settle()
  // Each style under the pointer: how it looks once its gesture has settled, and the gesture itself.
  out.styles = []
  for (const index of [0, 1, 2, 3, 4]) {
    await driver.run(`(${hold})(${JSON.stringify(held)})`)
    await driver.mouse('mouseMoved', ...await stylePoint(index))
    await appeared(driver, () => driver.run(`(${begun})(${index})`), `第 ${index + 1} 个影片风格按钮的动效没起来`)
    const moving = await driver.run(`(${gesture})(${index})`)
    await driver.run(`document.getElementById('gesture-held').remove()`)
    out.styles.push({ moving, settled: await settle() })
  }
  // One pressed; the board pressed (the frame let go), ⌘Z twice (the old one first chooses the frame
  // again, its choice being a step to undo; this one's is not, ADR 0019), the board pressed, the frame
  // chosen again: the press undone.
  await steps.choose(await stylePoint(1))
  out.pressed = await settle()
  await steps.choose(away)
  for (const _ of [1, 2]) { await driver.key('z', 'KeyZ', 4, { vk: 90 }); await still(driver) }
  await steps.choose(away)
  await steps.choose(frame)
  out.undone = await settle()
  // The length: pressed, emptied with Backspace, written and kept with Enter; one too long kept as 120
  // when the prompt is pressed; one with a fraction rounded; one it cannot take put back; Esc in it, the
  // frame let go (then chosen again).
  const field = await point('影片时长（秒）')
  const write = async text => {
    await steps.choose(field)
    for (const _ of [1, 2, 3, 4]) await steps.key('Backspace')
    return type(text)
  }
  await steps.choose(field)
  out.lengthFocused = await settle()
  out.lengthTyped = await write('45')
  await steps.key('Enter')
  out.lengthKept = await settle()
  await write('500')
  await steps.choose(await point(names.prompt))
  out.lengthLong = await settle()
  await write('7.6')
  await steps.key('Enter')
  out.lengthRounded = await settle()
  await write('0')
  await steps.key('Enter')
  out.lengthWrong = await settle()
  await steps.choose(field)
  await steps.key('Escape')
  out.lengthEscaped = await settle()
  await steps.choose(frame)
  // The prompt, a picture, then sent with Enter: held while the Agent's request is not answered.
  await steps.choose(await point(names.prompt))
  out.typed = await type('A launch film')
  const add = await point('选择参考图')
  await steps.choose(add)
  await driver.run('window.__choose(1, "image/png")')
  // The row has moved under a still pointer: stirred where it is, as the old one showed that at once and WebKit
  // does only now and then until the pointer moves (#716).
  await steps.move(add)
  out.chosen = await settle()
  await steps.choose(await point(names.prompt))
  await steps.key('Enter')
  out.sending = await settle()
  await driver.run('window.__agentRelease()')
  out.sent = await settle()
  out.kept = await driver.run('window.__kept')
  out.asked = await driver.run('window.__asked')
  await driver.wait(2600)
  out.afterSent = await settle()
  // The board says the request waits for a connection, is under way, then done.
  const generation = async status => driver.run(`(async () => {
    const query = location.search.match(/conversation=[^&]+/)[0], headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json' }
    const { revision } = await (await window.__realFetch('/api/canvas?' + query, { headers })).json()
    const changes = { meta: { hicanvasGeneration: ${JSON.stringify(status)} } }
    const answer = await window.__realFetch('/api/canvas/operations?' + query, { method: 'POST', headers,
      body: JSON.stringify({ expectedRevision: revision, operations: [{ type: 'update', id: 'shape:probe-ai-film', changes }] }) })
    return answer.status
  })()`)
  for (const status of ['waiting', 'running', 'done']) {
    out[`${status}Written`] = await generation({ status })
    await driver.wait(800)
    out[status] = await settle()
  }
  // The small frame near the window's corner: the panel inside the window; 专注模式.
  await steps.choose(away)
  await steps.choose(small)
  out.small = await settle()
  await driver.key('.', 'Period', 4, { vk: 190 }); await still(driver)
  out.focusMode = await look()
  await driver.key('.', 'Period', 4, { vk: 190 }); await still(driver)
  await steps.choose(away)
  return out
}
