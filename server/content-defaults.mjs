import {CONTENT_DEFAULT_MARK as mark} from '../content-channel/index.js'
import {authoredLanguage} from './content-references.mjs'

// What goes in before a generated page's own first line (after the host's one script), so it reads as in the old kernel (#774).
// That one picked fonts by the system's language and gave a bare form control 13.33 px; the system's
// WebKit goes by the language a page states and gives it 11 px. No weight (:where) and first: what
// the page writes wins. Only what is shown: edit.js takes it out of what is saved.
const controls=':where(button,input,select){font:13.3333px Arial}:where(textarea){font:13.3333px monospace}'
const chineseFont=':where(html){font-family:sans-serif}'
export function contentDefaults(html,language){
  const chinese=language==='zh-cn'
  // The language only where the page states none: a second <html> adds what the first one lacks.
  const root=chinese&&!authoredLanguage(html)?`<html lang="zh-CN" ${mark}>`:''
  return `${root}<style ${mark}>${controls}${chinese?chineseFont:''}</style>`
}
