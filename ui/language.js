import { createContext, createElement as h, useContext } from 'react'
import { useValue } from '@tldraw/state-react'
import { uiText } from './text.js'
import { uiTextEn } from './text-en.js'

// The interface's words in the 界面语言 (spec #536): the editing layer's `language` preference
// picks the table, `UiLanguage` (at the root of an interface) follows it and `useUiText` gives a
// part its words. A part the English table does not have yet (#538) stays in Chinese.
const tables = Object.freeze({ 'zh-cn': uiText, en: Object.freeze({ ...uiText, ...uiTextEn }) })
export const textFor = language => tables[language] ?? uiText

const Language = createContext('zh-cn')

export function UiLanguage({ interaction, children }) {
  const language = useValue('ui language', () => interaction.state.get().language, [interaction])
  return h(Language.Provider, { value: language }, children)
}

export const useUiText = () => textFor(useContext(Language))
