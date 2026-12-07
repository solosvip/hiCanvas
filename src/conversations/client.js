import { appError } from '../app-language.js'

let conversationId = null
export function currentConversationId() { return conversationId }
export function conversationUrl(id) { return `/?conversation=${encodeURIComponent(id)}` }
export function canvasApiUrl(path) {
  if (!conversationId) throw appError('boardNotLoaded')
  const url = new URL(path, window.location.origin)
  url.searchParams.set('conversation', conversationId)
  return url.pathname + url.search
}
// A request to the local service, its answer read as JSON. What went wrong on the way is said in the
// app's words (app-language.js), as `failed` when the service gave no reason of its own; the
// service's own reasons as it said them (#544).
export async function serviceJson(path, method = 'GET', body, failed = 'failed') {
  let response
  try {
    const headers = { 'content-type': 'application/json', 'x-hicanvas-client': '1' }
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch (cause) { throw appError('serviceUnreachable', [], { cause }) }
  let data
  try { data = await response.json() } catch (cause) { throw appError('serviceGarbled', [], { cause }) }
  if (!response.ok) throw Object.assign(data.error ? new Error(data.error) : appError(failed), { status: response.status, storage: data.storage })
  return data
}
export const conversationApi = (path, method, body) => serviceJson(path, method, body, 'boardFailed')
export async function initializeConversation() {
  const health = await conversationApi('/api/health')
  if (health.canvasMode !== 'single') throw appError('oldService')
  let id = new URLSearchParams(window.location.search).get('conversation')
  if (!id) {
    try { id = localStorage.getItem('hicanvas:last-conversation') } catch { /* 浏览器可禁用本机偏好存储。 */ }
    const { conversations } = await conversationApi('/api/conversations')
    if (!conversations.some(c => c.id === id)) id = conversations[0]?.id
    if (!id) {
      conversationId = null
      document.title = 'hiCanvas'
      try { localStorage.removeItem('hicanvas:last-conversation') } catch { /* 本机偏好可禁用。 */ }
      return null
    }
  }
  const { conversation } = await conversationApi('/api/conversations/open', 'POST', { conversationId: id })
  conversationId = conversation.id
  history.replaceState(null, '', conversationUrl(conversationId))
  document.title = `${conversation.title} · hiCanvas`
  try { localStorage.setItem('hicanvas:last-conversation', conversationId) } catch { /* URL 仍可恢复。 */ }
  return conversation
}
