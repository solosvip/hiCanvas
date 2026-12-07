import { appText } from './text.js'
import { appTextEn } from './text-en.js'
import { describeEdit, isEditWording } from '../engine/words.js'

// The app's own words in the 界面语言 (spec #536, ADR 0023): the table of the language in use. The
// host learns the language from the editing layer's preference; nothing here keeps one of its own.
// The React parts' side is app-language-react.js; saying again what shows when it changes,
// src/new-editor/language.js. Nothing here depends on more than the two tables, so the old editor's
// code can say its failures through it too.
export const appWords = language => language === 'en' ? appTextEn : appText

// What a failure or a notice says, kept apart from how it is said: its sentence's place in the table
// (`errors.serviceSilent`) and the values to fill in. A value that is itself something said (an
// error with its own wording, or a message) is said in the same language, a list item by item.
export const wording = (key, values = []) => Object.freeze({ key, values: Object.freeze([...values]) })
// The table's own entries only: a key can come back through the editing layer.
const at = (table, key) => key.split('.').reduce((part, name) => part && typeof part === 'object' && Object.hasOwn(part, name) ? part[name] : undefined, table)

// What `said` (an error, the editing layer's copy of one, a notice) says in `language`: in the
// editing layer's words when it is one of its own (engine/words.js, its light entry), in the app's
// when it has a wording the table has a sentence for, else its own message (the service's, #544).
export function describe(said, language) {
  if (said == null) return ''
  if (typeof said !== 'object') return String(said)
  if (isEditWording(said.wording)) return describeEdit(said, language, describe)
  const sentence = typeof said.wording?.key === 'string' ? at(appWords(language), said.wording.key) : undefined
  if (typeof sentence === 'string') return sentence
  if (typeof sentence !== 'function') return String(said.message ?? '')
  const fill = value => Array.isArray(value) ? value.map(fill) : isSaid(value) ? describe(value, language) : value
  return sentence(...(Array.isArray(said.wording.values) ? said.wording.values : []).map(fill))
}
// Whether a value is something said rather than a value as it is (a number, a name, a record of counts).
const isSaid = value => Boolean(value) && typeof value === 'object' && ('wording' in value || typeof value.message === 'string')

// Words, or how to say them: `(words, language)` with the app's table of the language.
export const say = (words, language) => typeof words === 'function' ? words(appWords(language), language) : words

// Something said in the app's words that is not a failure of its own: a notice, or part of another
// sentence. Its message is in 简体中文 for what reads it as it is (logs, the old app, the editing
// layer's copy); a key the table does not have says the key, so it is never silent
// (tools/app-language.test.mjs holds every key the host names to both tables).
export function appSaid(key, values = []) {
  const said = { wording: wording(`errors.${key}`, values) }
  return Object.freeze({ message: describe(said, 'zh-cn') || said.wording.key, ...said })
}

// A failure in the app's words (appSaid). `extra` adds fields such as the `code` the editing layer
// reads (engine/runtime: `unreachable`) and the `cause`.
export function appError(key, values = [], { cause, ...extra } = {}) {
  const { message, wording: worded } = appSaid(key, values)
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), extra, { wording: worded })
}

// A failure only a fault in the program can make: one sentence with which (spec #536); what went
// wrong in full, in English, goes to the window's log and stays on it as `detail`.
export function appFault(code, detail) {
  globalThis.console?.warn?.(`hiCanvas ${code}: ${detail}`)
  return Object.assign(appError('fault', [code]), { detail })
}
