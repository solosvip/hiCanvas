// The studio interface's side of the host (#946): the interface, its tokens and styles, and the
// board's look under it, all loaded only when the address asks for it (opening.js).
import '../styles/ui-tokens-studio.css'
import '../../ui/studio/studio.css'
import './studio.css'

export { mountStudioUi } from '../../ui/studio/index.js'
