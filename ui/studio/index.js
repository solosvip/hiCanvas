import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app.js'
import { createKeys } from './keys.js'
import { readSizes } from './sizes.js'
import { createStudio } from './state.js'

// The studio interface (a third one beside the default and the minimal, ADR 0021): the board edge to edge,
// tools at its foot, what one says to the agent at its right, and marks on pictures that join the two.
// `app` is the element that fills the window, `slot` the one in it the host puts boards in, `host` what the
// interface asks of the product beyond the editing layer (docs: the plan's table). Styles: the host's
// (tools/studio-preview/studio.css until the look is settled and its values are in DESIGN.md).
export function mountStudioUi(app, { host, slot, logo }) {
  const studio = createStudio(host),
    element = app.ownerDocument.createElement('div')
  app.classList.add('st-app')
  app.append(element)
  const sizes = readSizes(app)
  studio.sizes = sizes
  let timer = 0
  // The board given its room, at once or when a panel has slid in over it.
  studio.makeRoom = room => {
    clearTimeout(timer)
    const board = host.board.get(),
      now = studio.room ?? { left: 0, right: 0 }
    if (!board) return undefined
    const grows = room.left > now.left || room.right > now.right
    const set = () => {
      studio.room = room
      host.board.get()?.setRoom(room)
    }
    if (grows && !studio.calm() && studio.settled === board.id) timer = setTimeout(set, sizes.slide)
    else set()
    studio.settled = board.id
    return () => clearTimeout(timer)
  }
  const root = createRoot(element)
  root.render(h(App, { studio, app, slot, logo }))
  return {
    studio,
    toast: studio.toast,
    takesKey: createKeys(studio),
    // A board just put in place, before it is shown.
    room: board => {
      const open = { left: studio.ui.layers.get() ? sizes.drawer : 0, right: studio.ui.agent.get() ? sizes.agent : 0 }
      studio.room = open
      studio.settled = board.id
      board.setRoom(open)
    },
    unmount() {
      clearTimeout(timer)
      root.unmount()
      element.remove()
      app.classList.remove('st-app')
    },
  }
}
