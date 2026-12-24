import { channel, subscribe } from 'node:diagnostics_channel'

// How the app stood when a step of its check failed (#974). The same check fails now and then on a cloud Mac, each time at
// another step, so the step alone says little: with it, whether the page still gets its frames and counts as seen, how
// long it has been open (a page loaded again looks like a lost button), what it shows, and which requests were asked of this
// process's servers, the board's and the pages', and never answered.
const asked = [], LAST = 14
const start = 'http.server.request.start', finish = 'http.server.response.finish'

// Every request from now on is noted, by when it came and when its answer was out.
export function noteRequests() {
  if (channel(start).hasSubscribers) return
  subscribe(start, ({ request, server }) => {
    asked.push({ request, at: Date.now(), port: server.address()?.port, what: `${request.method} ${request.url.slice(0, 90)}` })
  })
  subscribe(finish, ({ request }) => {
    const one = asked.find(entry => entry.request === request)
    if (one) Object.assign(one, { took: Date.now() - one.at, request: null })
  })
}
const line = now => ({ at, port, what, took }) => `${((at - now) / 1000).toFixed(1)} 秒 :${port} ${what} ${took === undefined ? '没答完' : `${took} 毫秒`}`

export async function standing(it) {
  const page = await it.shell.evaluate(`const from = performance.now()
    const frame = await Promise.race([new Promise(done => requestAnimationFrame(() => done(Math.round(performance.now() - from)))),
      new Promise(done => setTimeout(done, 1000, null))])
    const words = selector => [...document.querySelectorAll(selector)].map(element => element.textContent.trim().slice(0, 80))
    return {
      seen: document.visibilityState, frame, open: Math.round(from / 1000), ready: document.readyState,
      tools: Boolean(document.querySelector('[data-testid="tools.hand"]')), shapes: document.querySelectorAll('[data-shape-id]').length,
      menus: words('[role=menu], [role=dialog], [role=alertdialog]'), notices: words('.hicanvas-toast-title'),
      exporting: document.querySelector('[data-testid^="tool.cowart-export-slides"]')?.dataset.status,
      focus: document.activeElement?.outerHTML.slice(0, 120),
    }`).catch(error => error.message)
  const windows = await it.shell.windows().catch(error => error.message), now = Date.now(), never = asked.filter(entry => entry.took === undefined)
  return [`页面：${JSON.stringify(page)}`, `窗口：${JSON.stringify(windows)}`,
    `没答完的请求 ${never.length} 个：`, ...never.slice(-LAST).map(line(now)), '最后的请求：', ...asked.slice(-LAST).map(line(now))].join('\n')
}
