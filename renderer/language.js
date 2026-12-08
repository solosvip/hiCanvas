import { createContext, createElement as h, useContext } from 'react'
import { useValue } from '@tldraw/state-react'
import { describeContent, recognizedSaid } from '../content-channel/index.js'
import { describeRender, renderWords } from './words.js'

// The 界面语言 the mounted board is drawn in (spec #536), like its theme (theme.js): a switch reaches
// what is drawn through the context, without a subscription in each part. Without a mount (an
// export drawing a card) it is the original, 简体中文.
const RenderLanguage = createContext('zh-cn')
export const useRenderLanguage = () => useContext(RenderLanguage)
export const useRenderWords = () => renderWords(useRenderLanguage())

export function LanguageProvider({ language, children }) {
  return h(RenderLanguage.Provider, { value: useValue(language) }, children)
}

// What a failure says in `language`: the renderer's own and the content channel's by their tables,
// anything else (what a page or the service said) as it is. Text alone (a film's status) is first
// known again as one of the content channel's sentences if it is one.
export function sayIn(language) {
  const content = (said, as) => describeContent(said, as)
  return said => describeRender(typeof said === 'string' ? recognizedSaid(said) : said, language, content)
}
export const useSay = () => sayIn(useRenderLanguage())
