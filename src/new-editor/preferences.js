import { react } from '@tldraw/state'

// The editor's preferences kept on this machine between visits (#458): one record in the page's
// storage under hiCanvas's own key (#587), in the form the old interface wrote under its key (read off
// the old app on a synthetic board, 2026-12-05). Tool lock, the grid and 专注模式 the old one did not
// keep, so each visit starts without them. A record without its `id` is thrown away, as the old one
// did, and the language kept with it, so the record is only ever changed field by field, and one made
// on a machine that has none gets an id of its own.
const key = 'hicanvas:preferences', version = 13
// Where the old interface kept them. The first time a machine opens without a record of its own, the
// old one is copied over and left where it is for one more version, so the version before still finds
// it (#587); only the new key is written after.
const oldKey = 'TLDRAW_USER_DATA_v3'

// Each kept preference: its field in the record and, where the record holds it otherwise, how a
// value is written there and read back (else as it is).
const asIs = value => value
const fields = Object.freeze({
  snapMode: ['isSnapMode'], wrapMode: ['isWrapMode'], dynamicSize: ['isDynamicSizeMode'], pasteAtCursor: ['isPasteAtCursorMode'],
  enhancedAccessibility: ['enhancedA11yMode'], shortcuts: ['areKeyboardShortcutsEnabled'], invertZoom: ['isZoomDirectionInverted'],
  inputDevice: ['inputMode'], theme: ['colorScheme'],
  edgeScrolling: ['edgeScrollSpeed', on => on ? 1 : 0, speed => typeof speed === 'number' ? speed > 0 : speed],
  reduceMotion: ['animationSpeed', on => on ? 0 : 1, speed => typeof speed === 'number' ? speed === 0 : speed],
})

function stored(storage, name) {
  try {
    const value = JSON.parse(storage?.getItem(name) ?? 'null')
    return value && typeof value.user === 'object' && value.user && typeof value.user.id === 'string' ? value : null
  } catch { return null }
}

function record(storage) {
  const own = stored(storage, key)
  if (own) return own
  const old = stored(storage, oldKey)
  if (old) try { storage.setItem(key, JSON.stringify(old)) } catch { /* 存不下时这次照旧记录读。 */ }
  return old
}

// Where the old one started when its record did not say: light, whatever the computer uses.
const oldDefaults = Object.freeze({ theme: 'light' })

// What the record holds, as preferences, over where the old one starts.
export function readKeptPreferences(storage) {
  const user = record(storage)?.user ?? {}
  const kept = { ...oldDefaults }
  for (const [name, [field, , read = asIs]] of Object.entries(fields)) if (Object.hasOwn(user, field)) kept[name] = read(user[field])
  return kept
}

// The 界面语言 the record keeps (its `locale`), as written there.
export const readKeptLanguage = storage => record(storage)?.user.locale

// Gives the interaction what is kept, each one alone so that a value it will not take (written by
// another version) leaves that one where the old one starts, then writes back every change it
// makes. The 界面语言 starts where `language.start` says from the record's `locale` (language.js),
// and is written back to it only while `language.keep` (#537). Returns the stop.
export function keepPreferences({ interaction, storage, newId = () => globalThis.crypto.randomUUID(), language = {} }) {
  const { start: startLanguage = () => 'zh-cn', keep: keepLanguage = false } = language
  interaction.setPreferences(oldDefaults)
  for (const [name, value] of Object.entries(readKeptPreferences(storage))) {
    try { interaction.setPreferences({ [name]: value }) } catch { /* 这一项照默认。 */ }
  }
  try { interaction.setPreferences({ language: startLanguage(record(storage)?.user.locale) }) } catch { /* 照默认的简体中文。 */ }
  const kept = keepLanguage ? { ...fields, language: ['locale'] } : fields
  let written = interaction.getPreferences()
  return react('kept preferences', () => {
    const now = interaction.getPreferences()
    if (now === written) return
    const changed = Object.keys(kept).filter(name => now[name] !== written[name])
    written = now
    if (!changed.length) return
    const saved = record(storage) ?? { version, user: { id: newId() } }
    for (const name of changed) { const [field, write = asIs] = kept[name]; saved.user[field] = write(now[name]) }
    try { storage?.setItem(key, JSON.stringify(saved)) } catch { /* 存不下时只在这次打开里记得。 */ }
  })
}
