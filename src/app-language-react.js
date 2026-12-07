import { createContext, createElement as h, useContext } from 'react'
import { appWords, describe } from './app-language.js'

// The 界面语言 for the app's React parts below `AppLanguage` (app-language.js has the words):
// `useAppWords()` gives its table, `useAppLanguage()` the language, `useDescribe()` what something
// said (an error, a notice) says in it.
const Language = createContext('zh-cn')
export const AppLanguage = ({ language, children }) => h(Language.Provider, { value: language }, children)
export const useAppLanguage = () => useContext(Language)
export const useAppWords = () => appWords(useContext(Language))
export function useDescribe() {
  const language = useContext(Language)
  return said => describe(said, language)
}
