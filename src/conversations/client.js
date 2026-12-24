import { appError } from '../app-language.js'
import { serviceJson } from '../local-service.js'

let conversationId = null, conversationName = null
export function currentConversationId() { return conversationId }
// The open board's name as it was when it was opened.
export function currentConversationName() { return conversationName }
export function conversationUrl(id) { return `/?conversation=${encodeURIComponent(id)}` }
export function canvasApiUrl(path) {
  if (!conversationId) throw appError('boardNotLoaded')
  const url = new URL(path, window.location.origin)
  url.searchParams.set('conversation', conversationId)
  return url.pathname + url.search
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
  conversationName = conversation.title
  history.replaceState(null, '', conversationUrl(conversationId))
  document.title = `${conversation.title} · hiCanvas`
  try { localStorage.setItem('hicanvas:last-conversation', conversationId) } catch { /* URL 仍可恢复。 */ }
  return conversation
}
