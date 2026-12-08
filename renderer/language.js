import { createContext, createElement as h, useContext } from 'react'
import { useValue } from '@tldraw/state-react'
import { describeContent, recognizedSaid } from '../content-channel/index.js'
import { describeRender, renderWords } from './words.js'

// The 界面语言 the mounted board is drawn in (spec #536), like its theme (theme.js): a switch reaches
// what is drawn through the context, without a subscription in each part. Without a mount (an
// export drawing a card) it is the original, 简体中文.
const RenderLanguage = createContext('zh-cn')
// How the host says what neither the renderer nor the content channel knows, `describe(said,
// language)`: what the local service kept in the board as its sentence's name and values (a
// generation's failure, #547). Without one, the message kept with it, as it is.
const HostWords = createContext(null)
export const useRenderLanguage = () => useContext(RenderLanguage)
export const useRenderWords = () => renderWords(useRenderLanguage())

export function LanguageProvider({ language, describe = null, children }) {
  return h(RenderLanguage.Provider, { value: useValue(language) }, h(HostWords.Provider, { value: describe }, children))
}

// What a failure says in `language`: the renderer's own and the content channel's by their tables,
// the host's by `describe`, anything else as it is. Text alone (a film's status) is first known
// again as one of the content channel's sentences if it is one.
export function sayIn(language, describe = null) {
  const other = describe ? (said, spoken) => describe(said, spoken) || String(said?.message ?? '') : undefined
  return said => describeRender(typeof said === 'string' ? recognizedSaid(said) : said, language,
    (inner, spoken) => describeContent(inner, spoken, other))
}
export const useSay = () => sayIn(useRenderLanguage(), useContext(HostWords))
