import { createContext, createElement as h, useContext } from 'react'
import { appText } from './text.js'
import { appTextEn } from './text-en.js'

// The app's own words in the 界面语言 (spec #536, ADR 0023): the table of the language in use. The
// host learns the language from the editing layer's preference; nothing here keeps one of its own.
export const appWords = language => language === 'en' ? appTextEn : appText

// What a failure or a notice says, kept apart from how it is said: its sentence's place in the table
// (`errors.serviceSilent`) and the values to fill in. A value that is itself something said (an
// error with its own wording, or a message) is said in the same language, a list item by item.
export const wording = (key, values = []) => Object.freeze({ key, values: Object.freeze([...values]) })
const at = (table, key) => key.split('.').reduce((part, name) => part?.[name], table)

// What `said` (an error, the editing layer's copy of one, a notice) says in `language`: in the app's
// words when it has a wording the table knows, else its own message (the editing layer's and the
// service's own, until they are worded too, #542–#544).
export function describe(said, language) {
  if (said == null) return ''
  if (typeof said !== 'object') return String(said)
  const sentence = said.wording && at(appWords(language), said.wording.key)
  if (sentence === undefined || sentence === null) return String(said.message ?? '')
  if (typeof sentence !== 'function') return sentence
  const fill = value => Array.isArray(value) ? value.map(fill) : isSaid(value) ? describe(value, language) : value
  return sentence(...said.wording.values.map(fill))
}
// Whether a value is something said rather than a value as it is (a number, a name, a record of counts).
const isSaid = value => Boolean(value) && typeof value === 'object' && ('wording' in value || typeof value.message === 'string')

// A failure in the app's words: its message in 简体中文 for what reads it as it is (logs, the old
// app, the editing layer's copy), its wording for where it is shown. `extra` adds fields such as the
// `code` the editing layer reads (engine/runtime: `unreachable`) and the `cause`.
export function appError(key, values = [], { cause, ...extra } = {}) {
  const said = { wording: wording(`errors.${key}`, values) }
  return Object.assign(new Error(describe(said, 'zh-cn'), cause === undefined ? undefined : { cause }), extra, said)
}

// A failure only a fault in the program can make: one sentence with which (spec #536); what went
// wrong in full, in English, for the logs.
export const appFault = (code, detail) => Object.assign(appError('fault', [code]), { detail })

// The language for the app's React parts below it: `useAppWords()` gives its table.
const Language = createContext('zh-cn')
export const AppLanguage = ({ language, children }) => h(Language.Provider, { value: language }, children)
export const useAppLanguage = () => useContext(Language)
export const useAppWords = () => appWords(useContext(Language))
