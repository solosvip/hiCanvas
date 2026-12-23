import { appFault } from '../app-language.js'

// What the page may do only as the person's input, such as put something on the clipboard, WebKit refuses a while
// after the key or the click (#835): a second for `execCommand`, a few for `navigator.clipboard`. That is too soon
// for a copy of large pictures, which the service packs first, for one that waits behind an undo, and for a picture
// of a large board, drawn first. A script the Swift shell runs in the page counts as such input whenever it is, so
// `act` is run in one, asked for through the bridge (`asPressed`, desktop/mac PageBridge). Where there is no shell it
// is run as it is. Returns what `act` does.
const pressed = 'hicanvas-pressed'

export function createAsPressed(view) {
  const ask = view.hiCanvasDesktop?.asPressed
  if (!ask) return act => act()
  return async act => {
    let done = null
    const run = () => { done = (async () => act())() }
    view.addEventListener(pressed, run, { once: true })
    try { await ask() } finally { view.removeEventListener(pressed, run) }
    if (!done) throw appFault('as-pressed', 'The shell did not run what the page asked for.')
    return done
  }
}
