// The studio interface's side of the host (#946): the interface, its tokens and styles, and the
// board's look under it, all loaded only when the address asks for it (opening.js).
import { mountStudioUi } from '../../ui/studio/index.js'
import { currentConversationName } from '../conversations/client.js'
import { createStudioApp } from './studio-app.js'
import '../styles/ui-tokens-studio.css'
import '../../ui/studio/studio.css'
import './studio.css'

// In place of the default interface, with the same options and `own`, the host's part of what is beside the board. The
// mark at the top left is the one the page itself carries (index.html).
export function mountStudio(host, { own, ...options }) {
  const document = host.ownerDocument, logo = document.querySelector('link[rel="icon"]').href
  const { app, stop } = createStudioApp({ ...own, document, logo, boardName: currentConversationName() })
  const ui = mountStudioUi(host, { ...options, app })
  return { unmount() { stop(); ui.unmount() } }
}
