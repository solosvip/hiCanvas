import { canvasApiUrl } from '../conversations/client.js'

// The old app sets no time limit on its saves (src/cowartClient.js, fetchJson). A save to
// the local service takes well under a second; a minute only catches a service that hangs,
// and the work then stays in the window as unsaved instead of blocking every later save.
const REQUEST_TIMEOUT_MS = 60_000

const noAnswer = cause => Object.assign(new Error('本机服务没有回应，改动先留在窗口里。', { cause }), { code: 'unreachable' })

// How the editor runtime reads failures (ADR 0018): only `unreachable` keeps a gesture as
// unsaved, so everything that may succeed when tried again later is labelled so: no
// connection, no answer in time, the service failing to save (5xx).
function refusal(status, data, onDeleted) {
  if (status === 410 || data.storage === 'conversation-deleted') onDeleted()
  const code = status === 409 ? 'conflict' : status >= 500 ? 'unreachable'
    : typeof data.code === 'string' && data.code ? data.code : 'rejected'
  return Object.assign(new Error(data.error || `本机服务拒绝了这次请求（${status}）。`), { code, status })
}

// The product's read/write channel for the editor runtime (engine/runtime): the board as
// the local service keeps it, written only by commands with the version they were based on.
export function createCanvasChannel({
  url = canvasApiUrl, fetch = (...args) => globalThis.fetch(...args), EventSource = globalThis.EventSource,
  onDeleted = () => window.dispatchEvent(new Event('hicanvas:board-deleted')), timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  async function request(path, { method = 'GET', body, actor } = {}) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      let response
      try {
        response = await fetch(url(path), {
          method, signal: controller.signal, body: body === undefined ? undefined : JSON.stringify(body),
          headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json', ...(actor && { 'x-hicanvas-actor': actor }) },
        })
      } catch (cause) { throw noAnswer(cause) }
      let data
      try { data = await response.json() } catch (cause) {
        // A reply that came but cannot be read carries no code: the runtime reads the
        // board back to see whether the write landed.
        if (response.ok) throw new Error('本机服务的回执读不出来。', { cause })
        if (controller.signal.aborted) throw noAnswer(cause)
        data = {}
      }
      if (!response.ok) throw refusal(response.status, data, onDeleted)
      return data
    } finally { clearTimeout(timer) }
  }
  return {
    read: () => request('/api/canvas'),
    commit: ({ expectedRevision, commands, actor, recordBasis }) => commands.some(command => command.type === 'paste_content')
      ? request('/api/canvas/clipboard/paste', { method: 'POST', body: { expectedRevision, commands, recordBasis }, actor })
      : request('/api/canvas/operations', { method: 'POST', body: { expectedRevision, operations: commands, recordBasis }, actor }),
    undo: ({ expectedRevision, actor }) => request('/api/canvas/undo', { method: 'POST', body: { expectedRevision }, actor }),
    redo: ({ expectedRevision, actor }) => request('/api/canvas/redo', { method: 'POST', body: { expectedRevision }, actor }),
    copyContent: ({ ids, expectedRevision, recordBasis }) =>
      request('/api/canvas/clipboard/copy', { method: 'POST', body: { ids, expectedRevision, recordBasis } }),
    // Every change the service saves, from this window or anyone else; the first event
    // only says the connection is up.
    subscribe(listener) {
      const events = new EventSource(url('/api/canvas-events'))
      const changed = event => { if (!JSON.parse(event.data).connected) listener() }
      events.addEventListener('canvas-changed', changed)
      return () => { events.removeEventListener('canvas-changed', changed); events.close() }
    },
  }
}
