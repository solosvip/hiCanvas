import { createContext, useContext } from 'react'
import { studioText } from './text.js'
import { studioTextEn } from './text-en.js'

// The studio's words in the 界面语言, which its root says.
const tables = Object.freeze({ 'zh-cn': studioText, en: studioTextEn })
export const StudioLanguage = createContext('zh-cn')
export const useStudioText = () => tables[useContext(StudioLanguage)] ?? studioText
