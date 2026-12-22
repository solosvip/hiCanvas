import { pointerSteps, still } from './steps.mjs'
import { catchRequests, panelLook } from './generation-panel-scenario.mjs'
import { catchAgent } from './draft-panel-scenario.mjs'

// The panel under a chosen AI slide set with no pages yet (#447 part 3), met the way a person meets it,
// on the board readings-check.mjs lays out with `slidesBoard`: the three shapes, an empty AI slide set
// right of them and a small one near the window's bottom right corner. As the web page frame's
// (draft-panel-scenario.mjs), and the set's own: how many pages, chosen from a list above its button (3,
// 5, 10 or 自定义, which adds a field for any number), the list under the pointer, shut by Esc, by a
// press elsewhere and by a choice; the number written, one too many; sent, what is asked of the Agent
// (the number of pages goes with it, at most 50); the number back to 5 once another set is chosen. In
// both themes. The same steps run on the old interface, for the readings kept in
// slides-panel-readings.json, and on the new editor, checked against them.
const frame = [840, 105], small = [1312, 545], away = [700, 60]
const names = { form: 'AI 幻灯片生成', prompt: '自定义幻灯片提示词', send: '发送幻灯片生成请求' }
const meta = { cowartAiSlides: true, cowartAiSlidesVersion: 1, cowartAiSlidesFlow: 'horizontal', cowartAiSlidesGap: 32, cowartAiSlidesPadding: 12 }

// The made-up board's empty AI slide sets, as the old toolbar makes them, through the board's own routes.
export async function slidesBoard(api, id, at) {
  const sets = [['shape:probe-ai-slides', 820, 120, 320, 180], ['shape:probe-ai-slides-small', 1300, 560, 100, 56]]
  const answer = await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: at, operations: sets.map(([shape, x, y, w, h]) =>
    ({ type: 'create_shape', id: shape, shapeType: 'frame', x, y, meta, props: { w, h, name: 'AI 幻灯片', color: 'blue' } })) })
  if (!answer.revision) throw new Error(`幻灯片面板画板没建成：${JSON.stringify(answer)}`)
  return answer.revision
}

// Runs in the page: the set's own parts of the panel, found by what they say (their classes differ).
const pagesParts = () => {
  const round = v => Math.round(v * 10000) / 10000
  const form = document.querySelector('form[aria-label="AI 幻灯片生成"]')
  if (!form) return null
  const box = e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(round) }
  const f = box(form)
  const from = e => { const b = box(e); return [round(b[0] - f[0]), round(b[1] - f[1]), b[2], b[3]] }
  const style = (e, names) => { const s = getComputedStyle(e); return Object.fromEntries(names.map(n => [n, s.getPropertyValue(n)])) }
  const looks = ['color', 'background-color', 'border', 'border-radius', 'box-shadow', 'font-size', 'line-height', 'font-weight', 'padding', 'outline',
    'outline-offset', 'cursor', 'opacity', 'gap', 'height', 'width', 'text-align']
  const icon = e => { const i = e?.querySelector('svg'); return i && { at: from(i), ...style(i, ['color', 'opacity', 'transform', 'transition']) } }
  const trigger = form.querySelector('button[aria-haspopup="listbox"]')
  const menu = form.querySelector('[role="listbox"][aria-label="幻灯片页数"]')
  const field = form.querySelector('[aria-label="自定义幻灯片页数"]')
  const focused = document.activeElement
  return {
    actions: trigger && { at: from(trigger.parentElement.parentElement), ...style(trigger.parentElement.parentElement, ['gap']) },
    trigger: trigger && { at: from(trigger), ...style(trigger, looks), text: trigger.textContent, expanded: trigger.getAttribute('aria-expanded'),
      disabled: trigger.disabled, label: style(trigger.querySelector('span'), ['color']), icon: icon(trigger) },
    menu: menu && { at: from(menu), ...style(menu, [...looks, 'min-width', 'z-index']), options: [...menu.querySelectorAll('[role="option"]')].map(o => ({
      at: from(o), ...style(o, looks), text: o.textContent, selected: o.getAttribute('aria-selected'), icon: icon(o) })) },
    field: field && { at: from(field), ...style(field, looks), value: field.value, min: field.min, max: field.max, inputMode: field.inputMode,
      disabled: field.disabled, focused: focused === field, chosen: focused === field ? [field.selectionStart, field.selectionEnd] : null },
  }
}

export async function readSlidesPanel(driver, { theme, out = {} }) {
  const steps = pointerSteps(driver, { letter: 150, key: 150 })
  const look = () => driver.run(`({ ...(${panelLook})(${JSON.stringify(names)}), pages: (${pagesParts})() })`)
  const settle = async () => { await still(driver); return look() }
  const type = async text => { await driver.cdp('Input.insertText', { text }); return settle() }
  const point = async selector => driver.run(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])(
    document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
  const named = name => point(`[aria-label="${name}"]`)
  const trigger = () => point('form button[aria-haspopup="listbox"]')
  const option = index => driver.run(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])(
    document.querySelectorAll('[role="listbox"][aria-label="幻灯片页数"] [role="option"]')[${index}].getBoundingClientRect())`)
  const hover = async at => { await steps.move(await at); return settle() }
  await steps.start(theme, away)
  await driver.run(`(${catchRequests})(${JSON.stringify(names)})`)
  await driver.run(`(${catchAgent})()`)
  out.none = await look()
  // Chosen: where it is and how it looks, its parts under the pointer.
  await steps.choose(frame)
  out.shown = await settle()
  out.hover = { reference: await hover(named('选择参考图')), pages: await hover(trigger()), send: await hover(named(names.send)) }
  // The list of how many pages: opened, a row under the pointer, shut by Esc (the old one lets the set go
  // too, this one keeps it: let go and chosen again, so that a press on its name does not rename it).
  await steps.choose(await trigger())
  out.opened = await settle()
  out.optionHover = await hover(option(2))
  await steps.key('Escape')
  out.escaped = await settle()
  await steps.choose(away)
  await steps.choose(frame)
  // 10 页 chosen; opened and shut by a press on the prompt; 自定义, its field written in, one too many.
  await steps.choose(await trigger())
  await steps.choose(await option(2))
  out.ten = await settle()
  await steps.choose(await trigger())
  await steps.choose(await named(names.prompt))
  out.outside = await settle()
  await steps.choose(await trigger())
  await steps.choose(await option(3))
  out.custom = await settle()
  out.customTyped = await type('12')
  for (const _ of [1, 2, 3]) await steps.key('Backspace')
  out.customLong = await type('80')
  // The prompt, a picture, then sent with Enter: held while the Agent's request is not answered.
  await steps.choose(await named(names.prompt))
  out.typed = await type('A deck about tides')
  const add = await named('选择参考图')
  await steps.choose(add)
  await driver.run('window.__choose(1, "image/png")')
  // The row has moved under a still pointer: stirred where it is, as the old one showed that at once and WebKit
  // does only now and then until the pointer moves (#716).
  await steps.move(add)
  out.chosen = await settle()
  await steps.choose(await named(names.prompt))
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
    const changes = { meta: { ...${JSON.stringify(meta)}, hicanvasGeneration: ${JSON.stringify(status)} } }
    const answer = await window.__realFetch('/api/canvas/operations?' + query, { method: 'POST', headers,
      body: JSON.stringify({ expectedRevision: revision, operations: [{ type: 'update', id: 'shape:probe-ai-slides', changes }] }) })
    return answer.status
  })()`)
  for (const status of ['waiting', 'running', 'done']) {
    out[`${status}Written`] = await generation({ status })
    await driver.wait(800)
    out[status] = await settle()
  }
  // Another set chosen: the number back to 5; the panel inside the window; 专注模式.
  await steps.choose(away)
  await steps.choose(small)
  out.small = await settle()
  await driver.key('.', 'Period', 4, { vk: 190 }); await still(driver)
  out.focusMode = await look()
  await driver.key('.', 'Period', 4, { vk: 190 }); await still(driver)
  await steps.choose(away)
  return out
}
