import { appWords } from '../app-language.js'
import { conversationApi, conversationUrl } from './client.js'

// The name a new board is made with: what was typed, or, typed nothing, the 界面语言 `language`'s
// name for a new board (spec #536); a board keeps the name it was made with.
export const newBoardTitle = (typed, language) => typed.trim() || appWords(language).boards.untitled

// The boards on this computer for an interface to show (#947): which there are and what can be done with
// one. How it looks, and what is asked first, is the interface's; what goes wrong is thrown to it.
// - `currentId`: the board that is open, or null on the home page;
// - `beforeLeaving()`: waits for that board to be saved, and refuses when it cannot be;
// - `onRenamed(title)`: hears its new name;
// - `language()`: the 界面语言, which names a new board nobody named.
export function createBoards({
  currentId = null, beforeLeaving = async () => {}, onRenamed = () => {}, language = () => 'zh-cn', page = globalThis.window,
} = {}) {
  const go = id => page.location.assign(conversationUrl(id))
  return Object.freeze({
    currentId,
    // Newest first: { id, title, createdAt }.
    list: async () => (await conversationApi('/api/conversations')).conversations,
    // The same, the one changed last first: `changedAt` says when.
    recent: async () => (await conversationApi('/api/conversations/recent')).conversations,
    // What one looks like, small (server/board-look.mjs): { count, things: [{ type, x, y, w, h, … }] }, back to front.
    look: async id => (await conversationApi(`/api/conversations/${id}/look`)).look,
    async open(id) {
      await beforeLeaving()
      go(id)
    },
    // Made and opened. Waited for twice: what was drawn here while it was being made is saved as well.
    async create(typed = '') {
      await beforeLeaving()
      const { conversation } = await conversationApi('/api/conversations/open', 'POST', { title: newBoardTitle(typed, language()) })
      await beforeLeaving()
      go(conversation.id)
    },
    async rename(id, title) {
      const { conversation } = await conversationApi(`/api/conversations/${id}`, 'PUT', { title })
      if (conversation.id === currentId) {
        page.document.title = `${conversation.title} · hiCanvas`
        onRenamed(conversation.title)
      }
      return conversation
    },
    // The board as it is when one is asked whether to delete it: changed after that, the service will not.
    async revision(id) {
      if (id === currentId) await beforeLeaving()
      return (await conversationApi(`/api/canvas?conversation=${encodeURIComponent(id)}`)).revision
    },
    // Whether it was the open one, which is left for the next there is, or for the home page.
    async remove(id, expectedRevision) {
      const { nextConversationId: next } = await conversationApi(`/api/conversations/${id}`, 'DELETE', { expectedRevision })
      if (id !== currentId) return false
      page.location.replace(next ? conversationUrl(next) : '/')
      return true
    },
  })
}
