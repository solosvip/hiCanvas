import { languages } from './language.js'

// What the address asks of this opening only, read before the page takes the board's address
// (ConversationApp): `?ui=minimal` the minimal interface in place of the default one (#444),
// `?ui=studio` the studio one being built (#946), `?lang=en` (or zh-cn) the interface in that
// language before it is released (#537).
export function openingOptions({ search = '' } = {}) {
  const asked = new URLSearchParams(search), language = asked.get('lang')
  const ui = asked.get('ui')
  return Object.freeze({ minimalUi: ui === 'minimal', studioUi: ui === 'studio', previewLanguage: languages.includes(language) ? language : null })
}
