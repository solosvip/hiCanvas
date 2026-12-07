import { appWords } from '../src/app-language.js'

// A short notice as it shows in `language` (src/new-editor/toasts.js): its title and description are
// their words, or how to say them in the app's table of the language.
const say = (words, language) => typeof words === 'function' ? words(appWords(language), language) : words
export const sayNotice = (notice, language = 'zh-cn') => ({ ...notice, title: say(notice.title, language), description: say(notice.description, language) })
export const sayNotices = (notices, language = 'zh-cn') => notices.map(notice => sayNotice(notice, language))
