import { CanvasEditError } from './errors.js'
import { engineText } from './text.js'
import { engineTextEn } from './text-en.js'

// The editing layer's words in the 界面语言 (spec #536, ADR 0023, 0024). What one of its failures or
// notices says is kept apart from how: its sentence's place in the table, under `edit.`, and the
// values to fill in; it is said where it is shown, through describeEdit. Its message stays the
// 简体中文 sentence, for what reads it as it is (the local service, logs). A public entry of its
// own, light on purpose: it holds only the two tables, so the app's words can say these too.
export const editWords = language => language === 'en' ? engineTextEn : engineText

const prefix = 'edit.'
export const editWording = (key, values = []) => Object.freeze({ key: prefix + key, values: Object.freeze([...values]) })
export const isEditWording = wording => typeof wording?.key === 'string' && wording.key.startsWith(prefix)

// The entry a dotted `key` names among `table`'s own (never one it inherits), or nothing.
export function sentenceAt(table, key) {
  const step = (part, name) => part && typeof part === 'object' && Object.hasOwn(part, name) ? part[name] : undefined
  return key.split('.').reduce(step, table)
}
// Whether a value is something said rather than a value as it is (a number, an id, a record of counts).
export const isSaid = value => Boolean(value) && typeof value === 'object' && ('wording' in value || typeof value.message === 'string')
const ownMessage = said => String(said?.message ?? '')

// What `said` says in `language`. The editing layer's own: its sentence, or 「这一步没做成（代码）」
// with its code when the table has none by that name. Anything else (a host's failure, a service's
// message) by `other`, its own message if none. A value that is itself something said is said the
// same way, in the same language.
export function describeEdit(said, language, other = ownMessage) {
  if (!isEditWording(said?.wording)) return other(said, language)
  const words = editWords(language), sentence = sentenceAt(words, said.wording.key.slice(prefix.length))
  if (typeof sentence === 'string') return sentence
  if (typeof sentence !== 'function') return words.fault(said?.code || 'error')
  const fill = value => Array.isArray(value) ? value.map(fill) : isSaid(value) ? describeEdit(value, language, other) : value
  return sentence(...(Array.isArray(said.wording.values) ? said.wording.values : []).map(fill))
}

// What an error says, to fill into another sentence or to keep: its message and how to say it, nothing more.
export const saidOf = error => Object.freeze({ message: String(error?.message ?? error), ...error?.wording && { wording: error.wording } })

// A notice, or part of another sentence, in the editing layer's words.
export function editSaid(key, values = []) {
  const wording = editWording(key, values)
  return Object.freeze({ message: describeEdit({ wording }, 'zh-cn'), wording })
}

// An error that says what `said` says; `code` is the kind the host acts on (conflict, busy, limit…).
export const saidError = (said, code, options = {}) => new CanvasEditError(said.message, code, { ...options, ...said.wording && { wording: said.wording } })

// A failure a person can meet, in the editing layer's words.
export function editError(key, values = [], { code = 'invalid-input', cause } = {}) {
  return saidError(editSaid(key, values), code, cause === undefined ? {} : { cause })
}

// Why something was stopped (an AbortController's reason), in the editing layer's words.
export function editReason(key, values = []) {
  const { message, wording } = editSaid(key, values)
  return Object.assign(new Error(message), { wording })
}

// A failure only a fault in the program makes (a host passing what it never should): one sentence
// with which part (`code`, as the host's appFault); what went wrong in full, in English, goes to the
// log and stays as `detail`.
export function editFault(code, detail) {
  globalThis.console?.warn?.(`hiCanvas ${code}: ${detail}`)
  return new CanvasEditError(engineText.fault(code), code, { wording: editWording('fault', [code]), detail })
}
