import { languages } from './language.js'

// What the address asks of this opening only, read before the page takes the board's address
// (ConversationApp): `?ui=minimal` the minimal interface in place of the default one (#444),
// `?ui=studio` the studio one being built (#946), `?lang=en` (or zh-cn) the interface in that
// language before it is released (#537). The studio stays for what the window opens next (#947), as its
// menu goes to other boards by their own addresses: `storage` is the window's; any other `?ui=` ends it.
const keptAt = 'hicanvas:ui'
export function openingOptions({ search = '', storage = null } = {}) {
  const asked = new URLSearchParams(search), language = asked.get('lang')
  const ui = asked.get('ui') ?? keptUi(storage)
  if (asked.has('ui')) keepUi(storage, ui)
  return Object.freeze({ minimalUi: ui === 'minimal', studioUi: ui === 'studio', previewLanguage: languages.includes(language) ? language : null })
}
// A window may refuse to keep anything: then the switch is for one board, as the others are.
function keptUi(storage) { try { return storage?.getItem(keptAt) ?? null } catch { return null } }
function keepUi(storage, ui) {
  try {
    if (ui === 'studio') storage?.setItem(keptAt, ui)
    else storage?.removeItem(keptAt)
  } catch { /* 存不下就只管这一次打开。 */ }
}
