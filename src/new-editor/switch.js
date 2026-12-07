import { languages } from './language.js'

// Development switch for the new editor (#395): `?editor=new` opens boards in it until
// `?editor=old`. Only development builds ask (src/conversations/ConversationApp.jsx); the
// installed app always opens the old editor.
const KEY = 'hicanvas:editor'

export function wantsNewEditor({ search = '', storage = null } = {}) {
  const asked = new URLSearchParams(search).get('editor')
  try {
    if (asked === 'new') storage?.setItem(KEY, 'new')
    else if (asked === 'old') storage?.removeItem(KEY)
    return asked === 'new' || asked !== 'old' && storage?.getItem(KEY) === 'new'
  } catch { return asked === 'new' }
}

// What the address asks of this opening only, read before the page takes the board's address
// (ConversationApp): `?ui=minimal` the minimal interface in place of the default one (#444),
// `?lang=en` (or zh-cn) the interface in that language before it is released (#537).
export function openingOptions({ search = '' } = {}) {
  const asked = new URLSearchParams(search), language = asked.get('lang')
  return Object.freeze({ minimalUi: asked.get('ui') === 'minimal', previewLanguage: languages.includes(language) ? language : null })
}
