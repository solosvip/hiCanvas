import { contentText } from './text.js'
import { contentTextEn } from './text-en.js'

// The content channel's words in the 界面语言 (spec #536, ADR 0023, 0024). What one of its failures
// says is kept apart from how: its sentence's name in the table, under `content.`, said where it
// is shown through describeContent. Its message stays the 简体中文 sentence. A public entry of its
// own, light on purpose (only the two tables), so the app's words can say these too. The channel
// depends on nothing outside its folder, so this is its own small copy of how a layer says its
// words (engine/words.js, renderer/words.js).
export const contentWords = language => language === 'en' ? contentTextEn : contentText

const prefix = 'content.'
const wording = (key, values = []) => Object.freeze({ key: prefix + key, values: Object.freeze([...values]) })
const step = (part, name) => part && typeof part === 'object' && Object.hasOwn(part, name) ? part[name] : undefined
const sentenceAt = (table, key) => key.split('.').reduce(step, table)
const ownMessage = said => String(said?.message ?? '')

// What `said` says in `language`: the channel's own by its table (「这一步没做成（代码）」 when the
// table has no sentence by that name), anything else by `other`, its own message if none.
export function describeContent(said, language, other = ownMessage) {
  const key = said?.wording?.key
  if (typeof key !== 'string' || !key.startsWith(prefix)) return other(said, language)
  const words = contentWords(language), sentence = sentenceAt(words, key.slice(prefix.length))
  if (typeof sentence === 'string') return sentence
  const values = Array.isArray(said.wording.values) ? said.wording.values : []
  // Only the fault takes a value, its code: nothing said is filled in here.
  return typeof sentence === 'function' ? sentence(...values) : words.fault(said?.code || 'error')
}

// A failure a person can meet, in the channel's words; `extra` are its other properties (a code).
// The channel's sentences take no values (but the fault's code), so they can be known again by
// their words alone when they come back over the port (recognizedSaid; a test holds it).
export function contentError(key, extra = {}) {
  return Object.assign(new Error(sentenceAt(contentText, key)), extra, { wording: wording(key) })
}
// Why something was stopped (an AbortController's reason, an AbortError), in the channel's words.
export function contentAbort(key) {
  return Object.assign(new DOMException(sentenceAt(contentText, key), 'AbortError'), { wording: wording(key) })
}
// A failure only a fault in the program makes: one sentence with which part (`code`); what went
// wrong in full, in English, goes to the log and stays as `detail`.
export function contentFault(code, detail) {
  globalThis.console?.warn?.(`hiCanvas ${code}: ${detail}`)
  return Object.assign(new Error(contentText.fault(code)), { code, detail, wording: wording('fault', [code]) })
}

// What the page's side said crosses to the board as its words only, so the messages between the
// two stay as they are; the board knows the channel's own sentences again by them. Anything else
// (what the page itself said) stays as it is. Made the first time it is needed, so that a bundle
// which never knows a sentence again (the offline slides player) leaves the tables out.
let sentences = null
function knownSentences() {
  if (sentences) return sentences
  const known = new Map()
  const collect = (table, path) => {
    for (const [name, value] of Object.entries(table)) {
      if (typeof value === 'string') known.set(value, path + name)
      else if (value && typeof value === 'object') collect(value, `${path}${name}.`)
    }
  }
  collect(contentText, '')
  // A fault's sentence with its code, as the table writes it.
  const [before, after] = contentText.fault('\0').split('\0'), literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return sentences = { known, fault: new RegExp(`^${literal(before)}([a-z0-9-]{1,40})${literal(after)}$`) }
}
export function recognizedSaid(text) {
  const { known, fault } = knownSentences()
  const words = String(text ?? ''), key = known.get(words), code = !key && fault.exec(words)?.[1]
  if (key) return Object.freeze({ message: words, wording: wording(key) })
  return Object.freeze({ message: words, ...code && { code, wording: wording('fault', [code]) } })
}
// The error the board makes of what the page's side said.
export function receivedError(text, extra = {}) {
  const { message: words, ...said } = recognizedSaid(text)
  return Object.assign(new Error(words), extra, said)
}
