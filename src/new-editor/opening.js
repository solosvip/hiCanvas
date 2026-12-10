import { languages } from './language.js'

// What the address asks of this opening only, read before the page takes the board's address
// (ConversationApp): `?ui=minimal` the minimal interface in place of the default one (#444),
// `?lang=en` (or zh-cn) the interface in that language before it is released (#537).
export function openingOptions({ search = '' } = {}) {
  const asked = new URLSearchParams(search), language = asked.get('lang')
  return Object.freeze({ minimalUi: asked.get('ui') === 'minimal', previewLanguage: languages.includes(language) ? language : null })
}
