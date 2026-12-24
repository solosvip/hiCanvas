import {CONTENT_DEFAULT_MARK as mark,SYSTEM_FONT_FACES,shownCss,shownFontList} from '../content-channel/index.js'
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
  return `${root}<style ${mark}>${controls}${chinese?chineseFont+SYSTEM_FONT_FACES:''}</style>`
}

// Font lists stand in <style> blocks, style attributes and SVG's font-family; a page's text, comments and
// scripts may name the same fonts to talk about them, and are left as written (#848).
const INSIDE=`(?:"[^"]*"|'[^']*'|[^>"'])*`
// A comment, text no one styles, a style block (its opening, its CSS, its end), or any other tag.
const PART=new RegExp(['<!--[\\s\\S]*?(?:-->|$)',`<(script|textarea|title|xmp)\\b${INSIDE}>[\\s\\S]*?<\\/\\1\\s*>`,
  `(<style\\b${INSIDE}>)([\\s\\S]*?)(<\\/style\\s*>)`,`<[a-z]${INSIDE}>`].join('|'),'gi')
const ATTRIBUTE=/(\s)([^\s"'=<>\/]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/g
export function shownFontsIn(html,language){
  return html.replace(PART,(part,raw,open,css,close)=>{
    if(open)return open+shownCss(css,language)+close
    if(raw||part.startsWith('<!--'))return part
    return part.replace(ATTRIBUTE,(all,space,name,equals,value)=>{
      const rewrite={style:shownCss,'font-family':shownFontList}[name.toLowerCase()]
      if(!rewrite)return all
      const quote=/^["']/.test(value)?value[0]:''
      return space+name+equals+quote+rewrite(value.slice(quote.length,value.length-quote.length),language)+quote
    })
  })
}
