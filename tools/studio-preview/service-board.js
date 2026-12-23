import { atom } from '@tldraw/state'
import { createCanvasChannel } from '../../src/new-editor/channel.js'

// `?service=<id>`: a board the product's own local service keeps, read and written the way the product does it, in
// place of one in memory. It shows that the interface needs nothing else to lie over real boards (walks/service.mjs).
// The service keeps no words for its steps, so 「历史」 has none.
export function serviceBoard(id) {
  let last = { store: {} }
  const channel = createCanvasChannel({ url: path => `${path}?conversation=${encodeURIComponent(id)}`, board: () => id, onDeleted: () => {} })
  return {
    id,
    name: atom('name of the kept board', '本机服务里的画板'),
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
