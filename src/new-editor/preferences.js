import { react } from '@tldraw/state'

// The editor's preferences kept on this machine between visits (#458), where the old interface
// keeps them: one record in the page's storage under its key, in its form, so that what was chosen
// in either carries over to the other (read off the old app on a synthetic board, 2026-12-05). Tool
// lock, the grid and 专注模式 the old one does not keep, so each visit starts without them. It throws
// away a record without its `id`, and the language kept with it, so the record is only ever changed
// field by field, and one made on a machine that has none gets an id of its own.
const key = 'TLDRAW_USER_DATA_v3', version = 13

// Each kept preference: its field in the record, and how a value is written there and read back.
const same = value => value
const fields = Object.freeze({
  snapMode: ['isSnapMode', same, same], wrapMode: ['isWrapMode', same, same], dynamicSize: ['isDynamicSizeMode', same, same],
  pasteAtCursor: ['isPasteAtCursorMode', same, same], enhancedAccessibility: ['enhancedA11yMode', same, same],
  shortcuts: ['areKeyboardShortcutsEnabled', same, same], invertZoom: ['isZoomDirectionInverted', same, same], inputDevice: ['inputMode', same, same],
  theme: ['colorScheme', same, same],
  edgeScrolling: ['edgeScrollSpeed', on => on ? 1 : 0, speed => typeof speed === 'number' ? speed > 0 : speed],
  reduceMotion: ['animationSpeed', on => on ? 0 : 1, speed => typeof speed === 'number' ? speed === 0 : speed],
})

function record(storage) {
  try {
    const value = JSON.parse(storage?.getItem(key) ?? 'null')
    return value && typeof value.user === 'object' && value.user && typeof value.user.id === 'string' ? value : null
  } catch { return null }
}

// Where the old one starts when its record does not say: light, whatever the computer uses.
const oldDefaults = Object.freeze({ theme: 'light' })

// What the record holds, as preferences, over where the old one starts.
export function readKeptPreferences(storage) {
  const user = record(storage)?.user ?? {}
  const kept = { ...oldDefaults }
  for (const [name, [field, , read]] of Object.entries(fields)) if (Object.hasOwn(user, field)) kept[name] = read(user[field])
  return kept
}

// Gives the interaction what is kept, each one alone so that a value it will not take (written by
// another version) leaves that one where the old one starts, then writes back every change it
// makes. Returns the stop.
export function keepPreferences({ interaction, storage, newId = () => globalThis.crypto.randomUUID() }) {
  interaction.setPreferences(oldDefaults)
  for (const [name, value] of Object.entries(readKeptPreferences(storage))) {
    try { interaction.setPreferences({ [name]: value }) } catch { /* 这一项照默认。 */ }
  }
  let written = interaction.getPreferences()
  return react('kept preferences', () => {
    const now = interaction.getPreferences()
    if (now === written) return
    const changed = Object.keys(fields).filter(name => now[name] !== written[name])
    written = now
    if (!changed.length) return
    const saved = record(storage) ?? { version, user: { id: newId() } }
    for (const name of changed) { const [field, write] = fields[name]; saved.user[field] = write(now[name]) }
    try { storage?.setItem(key, JSON.stringify(saved)) } catch { /* 存不下时只在这次打开里记得。 */ }
  })
}
