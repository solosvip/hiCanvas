import { canvasApiUrl, currentConversationId } from '../conversations/client.js'
import { appError } from '../app-language.js'
import { serviceLanguageHeader } from '../service-language.js'

// The old app sets no time limit on its saves (src/cowartClient.js, fetchJson). Moving one
// shape saves in about 60 ms on a board of 500 shapes and 580 ms on one of 5000 (#395,
// synthetic boards on the real local service); a minute only catches a service that hangs,
// and the work then stays in the window as unsaved instead of holding up every later save.
const REQUEST_TIMEOUT_MS = 60_000

const noAnswer = cause => appError('serviceSilent', [], { cause, code: 'unreachable' })

// How the editor runtime reads failures (ADR 0018): only `unreachable` keeps a gesture as
// unsaved, so everything that may succeed when tried again later is labelled so: no
// connection, no answer in time, the service failing to save (5xx). The service answers
// every failure it did not expect with 500 and「本机资料无法完整读取或保存；已保留原文件」, so
// a 500 is taken as the save not landing, not as the change being refused: the stroke stays
// on screen as unsaved (the save status, #397, offers to retry; #398 to back it up) rather
// than vanishing on a passing disk error.
function refusal(status, data, onDeleted) {
  if (status === 410 || data.storage === 'conversation-deleted') onDeleted()
  // The service's own code first: a 409 may also say there is nothing left to undo (#415).
  const code = status >= 500 ? 'unreachable' : typeof data.code === 'string' && data.code ? data.code
    : status === 409 ? 'conflict' : 'rejected'
  return data.error ? Object.assign(new Error(data.error), { code, status }) : appError('serviceRefused', [status], { code, status })
}

// The product's read/write channel for the editor runtime (engine/runtime): the board as
// the local service keeps it, written only by commands with the version they were based on.
export function createCanvasChannel({
  url = canvasApiUrl, board = currentConversationId, fetch = (...args) => globalThis.fetch(...args), EventSource = globalThis.EventSource,
  onDeleted = () => window.dispatchEvent(new Event('hicanvas:board-deleted')), timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  async function request(path, { method = 'GET', body, actor } = {}) {
    const address = url(path), controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      let response
      try {
        response = await fetch(address, {
          method, signal: controller.signal, body: body === undefined ? undefined : JSON.stringify(body),
          // Naming the editor, it also asks whether it has anything left to undo and redo (#439). The
          // service says why it turns one down in the language the page asks in (#544).
          headers: {
            'x-hicanvas-client': '1', 'content-type': 'application/json', ...serviceLanguageHeader(),
            ...(actor && { 'x-hicanvas-actor': actor, 'x-hicanvas-history': '1' }),
          },
        })
      } catch (cause) { throw noAnswer(cause) }
      let data
      try { data = await response.json() } catch (cause) {
        // A refusal is told by its status alone. A success whose receipt stopped coming
        // is no answer; one that came but cannot be read carries no code. Either way the
        // runtime first reads the board back to see whether the write landed.
        if (response.ok) throw controller.signal.aborted ? noAnswer(cause) : appError('receiptUnreadable', [], { cause })
        data = {}
      }
      if (!response.ok) throw refusal(response.status, data, onDeleted)
      return data
    } finally { clearTimeout(timer) }
  }
  return {
    // Named, the service also says whether this editor has anything left to undo and redo (#439).
    read: ({ actor } = {}) => request('/api/canvas', { actor }),
    commit: ({ expectedRevision, commands, actor, recordBasis }) => commands.some(command => command.type === 'paste_content')
      ? request('/api/canvas/clipboard/paste', { method: 'POST', body: { expectedRevision, commands, recordBasis }, actor })
      : request('/api/canvas/operations', { method: 'POST', body: { expectedRevision, operations: commands, recordBasis }, actor }),
    undo: ({ expectedRevision, actor }) => request('/api/canvas/undo', { method: 'POST', body: { expectedRevision }, actor }),
    redo: ({ expectedRevision, actor }) => request('/api/canvas/redo', { method: 'POST', body: { expectedRevision }, actor }),
    // Once work the service would not take is given up (#398).
    forgetHistory: actor => request('/api/canvas/history', { method: 'DELETE', actor }),
    copyContent: ({ ids, expectedRevision, recordBasis }) =>
      request('/api/canvas/clipboard/copy', { method: 'POST', body: { ids, expectedRevision, recordBasis } }),
    // Beside the board, not in it (ADR 0010): the view it was left at and what is selected.
    readView: async () => (await request('/api/view-state')).viewState ?? null,
    saveView: view => request('/api/view-state', { method: 'PUT', body: view }),
    saveSelection: selection => request('/api/selection', { method: 'PUT', body: selection }),
    // The board's latest requests to the Agent and what became of them (#399).
    agentRequests: async () => (await request('/api/agent/requests')).requests ?? [],
    // What the image toolbar's annotation buttons send (#443): pictures made by the image model, a
    // screenshot kept with the board, a request to the Agent.
    submitImageJob: body => request('/api/images/jobs', { method: 'POST', body }),
    // The image models the generation panel sends with (#447), and the one chosen for every panel.
    imageModels: () => request('/api/image-models'),
    selectImageModel: modelId => request('/api/image-models/active', { method: 'PUT', body: { modelId } }),
    saveReference: body => request('/api/canvas/reference', { method: 'POST', body }),
    // A web page's or film's words edited in place (#443), saved as a new file of it, only on the
    // version of the board it was based on.
    savePage: ({ id, html, expectedRevision, actor }) =>
      request('/api/html-draft', { method: 'PUT', body: { draftShapeId: id, htmlContent: html, expectedRevision }, actor }),
    askAgent: body => request('/api/agent/requests', { method: 'POST', body }),
    // A slide set's 导出 (#443): a file of it saved among the board's exports; and its pages with what
    // they use put in them by the service, one at a time, for 导出为 HTML (named by the board, as the old app does).
    saveExport: body => request('/api/exports/file', { method: 'POST', body }),
    prepareSlide: page => request('/api/content-host/slides-export', { method: 'POST', body: { page, conversationId: board() || 'legacy' } }),
    // Every change the service saves, from this window or anyone else. The service also
    // says so each time the connection is (re)made: what changed before the editor
    // listened, or while it was cut off, is read then (the old app reloads on it too,
    // src/conversations/canvasLifecycle.js). The board deleted while listening is said at
    // once; when the connection is lost (as it is for a board deleted meanwhile), reading the
    // board tells whether it is gone, like the old app's check (#399).
    subscribe(listener) {
      const events = new EventSource(url('/api/canvas-events'))
      let closed = false, checking = false, again = false
      const changed = () => listener()
      const deleted = () => { if (!closed) onDeleted() }
      // One read at a time, and one more if the connection was lost again meanwhile; none once
      // the window stops listening.
      const lost = () => {
        if (closed) return
        if (checking) { again = true; return }
        checking = true
        void request('/api/canvas').catch(() => {}).finally(() => {
          checking = false
          if (again) { again = false; lost() }
        })
      }
      events.addEventListener('canvas-changed', changed)
      events.addEventListener('canvas-deleted', deleted)
      events.addEventListener('error', lost)
      return () => {
        closed = true
        events.removeEventListener('canvas-changed', changed)
        events.removeEventListener('canvas-deleted', deleted)
        events.removeEventListener('error', lost)
        events.close()
      }
    },
  }
}
