import { createContext, createElement as h, useContext } from 'react'
import { useValue } from '@tldraw/state-react'
import { describeEdit, isEditWording } from '../engine/index.js'
import { uiText } from './text.js'
import { uiTextEn } from './text-en.js'

// The interface's words in the 界面语言 (spec #536): the editing layer's `language` preference
// picks the table, `UiLanguage` (at the root of an interface) follows it and `useUiText` gives a
// part its words. What the host's ports fail with is said by the host (`describe(error, language)`,
// ADR 0023): `useDescribe` gives a part that, words as they are, nothing as nothing. Without a
// host's, the editing layer's own failures are still said in its words, others by their message.
const tables = Object.freeze({ 'zh-cn': uiText, en: uiTextEn })
const textFor = language => tables[language] ?? uiText

const Language = createContext('zh-cn')
const ownMessage = (said, language) => isEditWording(said?.wording) ? describeEdit(said, language) : said?.message ?? ''
const Describe = createContext(ownMessage)

export function UiLanguage({ interaction, describe = ownMessage, children }) {
  const language = useValue('ui language', () => interaction.state.get().language, [interaction])
  return h(Language.Provider, { value: language }, h(Describe.Provider, { value: describe }, children))
}

export const useUiText = () => textFor(useContext(Language))
export function useDescribe() {
  const language = useContext(Language), describe = useContext(Describe)
  return said => typeof said === 'string' ? said : said == null ? '' : String(describe(said, language) ?? '')
}
