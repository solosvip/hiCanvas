import { atom } from '@tldraw/state'
import { conversationApi } from '../../src/conversations/client.js'
import { createCanvasChannel } from '../../src/new-editor/channel.js'

// `?service=<id>`: a board the product's own local service keeps, read and written the way the product does it, in
// place of one in memory. It shows that the interface needs nothing else to lie over real boards (walks/service.mjs).
// The service keeps no words for its steps, so 「历史」 has none.
export function serviceBoard(id) {
  const name = atom('name of the kept board', '')
  conversationApi('/api/conversations').then(({ conversations }) => name.set(conversations.find(one => one.id === id).title))
  let last = { store: {} }
  const channel = createCanvasChannel({ url: path => `${path}?conversation=${encodeURIComponent(id)}`, board: () => id, onDeleted: () => {} })
  return {
    id,
    name,
    background: atom('background of the kept board', null),
    at: Date.now(),
    camera: null,
    memory: {
      steps: atom('steps of the kept board', { list: [], at: 0 }),
      snapshot: () => last,
      transport: {
        ...channel,
        async read(how) {
          const answer = await channel.read(how)
          last = answer.snapshot
          return answer
        },
      },
    },
  }
}
