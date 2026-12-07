// Input has already passed normalizeInput (#122). Keep its key / code / modifier
// contract: ordinary bindings compare lower-case key; explicit Alt bindings use
// code when present, because macOS Option+A produces key="å", code="KeyA".
// No DOM, platform sniffing or second input normalization lives here.
import { canvasActions } from '../actions/index.js'
import { editFault } from '../words.js'
const binding = (id, keys, options = {}) => Object.freeze({ id, keys: Object.freeze(keys), phase: 'down', ...options })
const plain = { mod: false, alt: false, shift: false, repeat: false }
const notPanning = state => state.temporaryTool !== 'hand'
// What the view's keys do (#442); of an action's keys the first is the one a name shows. With
// Shift a keyboard sends _ for -, so both zoom out (at the pointer, with Shift); zooming is
// written with ⌘, as the old menu does, though the keys alone zoom too.
const zoomKeys = Object.freeze({ '=': 'zoom-in', '+': 'zoom-in', '-': 'zoom-out', _: 'zoom-out' })
const viewKeys = Object.freeze({ 0: 'reset-zoom', 1: 'fit-all', 2: 'fit-selection' })
export const canvasShortcutBindings = Object.freeze([
  // Selection/navigation historically fold case; crop/tools require the
  // canonical Escape spelling. Preserve both existing normalized-input contracts.
  binding('escape', ['Escape'], { phase: 'both', exact: true }),
  binding('escape-folded', ['escape'], { phase: 'both', aliasOf: 'escape' }),
  binding('space', [' '], { phase: 'both', codeAlias: 'Space' }),
  binding('comma', [','], { mod: false, alt: false, shift: false, codeAlias: 'Comma' }),
  binding('comma-release', [','], { phase: 'up', codeAlias: 'Comma', aliasOf: 'comma' }),
  binding('pan-key-gate', [], { phase: 'both', keyPrefix: 'Arrow', aliasOf: 'pan-direction', when: state => state.temporaryTool === 'hand' }),
  binding('pan-direction', ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'], { phase: 'both', when: state => state.temporaryTool === 'hand' }),
  binding('history', ['z'], { mod: true }),
  binding('theme-toggle', ['/'], { mod: true, alt: false, shift: false, repeat: false }),
  // 显示网格 and 专注模式 (#458, preferences.js).
  binding('grid-toggle', ["'"], { mod: true, alt: false, shift: false, repeat: false }),
  binding('focus-toggle', ['.'], { mod: true, alt: false, shift: false, repeat: false }),
  // ⌥/ types ÷ on a Mac, so the key is known by where it is (#459).
  binding('shortcuts-dialog', ['/'], { mod: true, alt: true, shift: false, repeat: false, codes: ['Slash'] }),
  // The right-click menu in the middle of what is chosen (#440, context-menu.js).
  binding('context-menu', ['enter'], { mod: true, alt: false, shift: true, repeat: false }),
  // The selection said again for a screen reader (I08, announcements.js).
  binding('announce-repeat', ['r'], { ...plain, alt: true, codes: ['KeyR'] }),
  // The focus to the style panel (I05, style-session.js); one image chosen, or being cropped, has
  // Enter with any keys for cropping (crop-enter).
  binding('style-panel', ['enter'], {
    mod: true, alt: false, shift: false, repeat: false, when: state => !state.croppingId && state.selectionType !== 'image',
  }),
  binding('embed-open', ['i'], { mod: true, alt: false, shift: false, repeat: false }),
  binding('media-choose', ['u'], { mod: true, alt: false, shift: false, repeat: false }),
  binding('style-white', ['t'], { ...plain, alt: true, codes: ['KeyT'], group: 'style', patch: Object.freeze({ color: 'white' }) }),
  binding('style-fill', ['f'], { ...plain, alt: true, codes: ['KeyF'], group: 'style', patch: Object.freeze({ fill: 'fill' }) }),
  binding('style-lined-fill', ['f'], { ...plain, alt: true, shift: true, codes: ['KeyF'], group: 'style', patch: Object.freeze({ fill: 'lined-fill' }) }),
  binding('selection-cycle', ['tab'], { phase: 'both', mod: false, alt: false }),
  binding('selection-enter', ['enter'], { phase: 'both', mod: false, alt: false, shift: false, when: state => !state.croppingId && state.selectionType === 'group' }),
  binding('selection-all', ['a'], { mod: true, alt: false, shift: false }),
  // Modifier presses mid-gesture re-run the move: Shift axis lock, Alt duplicate
  // (#125), Control/Meta snapping inversion (#128).
  binding('selection-modifiers', ['Control', 'Meta', 'Shift', 'Alt'], { phase: 'both', exact: true }),
  binding('selection-neighbor', ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'], { mod: true, alt: false, shift: false, when: notPanning }),
  binding('selection-parent', ['arrowup'], { mod: true, alt: false, shift: true, when: notPanning }),
  binding('selection-child', ['arrowdown'], { mod: true, alt: false, shift: true, when: notPanning }),
  binding('draw', ['d'], { ...plain, group: 'draw', tool: 'draw' }),
  binding('draw-alias', ['b', 'x'], { ...plain, shift: undefined, group: 'draw', tool: 'draw' }),
  binding('highlight', ['d'], { ...plain, shift: true, group: 'draw', tool: 'highlight' }),
  binding('tool-eraser', ['e'], { ...plain, tool: 'eraser' }),
  binding('tool-laser', ['k'], { ...plain, tool: 'laser' }),
  binding('create-rectangle', ['r'], { ...plain, group: 'creation', tool: 'geo', geo: 'rectangle' }),
  binding('create-ellipse', ['o'], { ...plain, group: 'creation', tool: 'geo', geo: 'ellipse' }),
  binding('create-geo', ['g'], { ...plain, group: 'creation', tool: 'geo' }),
  binding('create-frame', ['f'], { ...plain, group: 'creation', tool: 'frame' }),
  binding('flatten', ['f'], { ...plain, shift: true }),
  binding('create-text', ['t'], { ...plain, group: 'creation', tool: 'text' }),
  binding('create-annotation', ['c'], { ...plain, group: 'creation', tool: 'annotation' }),
  binding('create-note', ['n'], { ...plain, group: 'creation', tool: 'note' }),
  binding('create-line', ['l'], { ...plain, group: 'creation', tool: 'line' }),
  binding('create-ai-image', ['a'], { ...plain, group: 'creation', tool: 'ai-image' }),
  binding('creation-lock', ['q'], { ...plain, group: 'creation' }),
  binding('toolbar-slot', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], { ...plain }),
  binding('tool-hand', ['h'], { ...plain, group: 'camera-tool', tool: 'hand' }),
  binding('tool-select', ['v'], { ...plain, group: 'camera-tool', tool: 'select' }),
  binding('camera-zoom', Object.keys(zoomKeys), { repeat: false, navigate: zoomKeys, written: { mod: true },
    except: input => Boolean(input.metaKey || input.ctrlKey) && input.altKey && input.shiftKey }),
  binding('camera-view', Object.keys(viewKeys), { shift: true, repeat: false, navigate: viewKeys }),
  binding('zoom-hold', ['z'], { mod: false, alt: false }),
  binding('zoom-release', ['z'], { phase: 'up' }),
  // Enter with any keys but the right-click menu's ⌘⇧ (the old one opens the menu on an image, #440).
  binding('crop-enter', ['Enter'], {
    exact: true, except: input => Boolean(input.metaKey || input.ctrlKey) && input.shiftKey && !input.altKey,
    when: state => Boolean(state.croppingId || state.selectionType === 'image'),
  }),
  ...canvasActions.filter(action => action.binding).map(action => {
    const { keys, ...options } = action.binding
    // Legacy native arrows with retained selection do nothing in hand, draw
    // and highlight; Space+Arrow continues to belong to camera panning.
    return binding(`action-${action.id}`, keys, { ...options, group: 'action', action: action.id, ...(action.id.startsWith('nudge-') && { when: state => notPanning(state) && state.toolId === 'select' }) })
  }),
])
const byId = new Map(canvasShortcutBindings.map(value => [value.id, value]))

// The move of the view a key of `bindingId` makes, null where it makes none.
export const cameraActionFor = (bindingId, key) => byId.get(bindingId)?.navigate?.[key] ?? null
const cameraShortcut = action => {
  const value = canvasShortcutBindings.find(entry => entry.navigate && Object.values(entry.navigate).includes(action))
  const key = value && Object.keys(value.navigate).find(name => value.navigate[name] === action)
  return key && { keys: [key], mod: Boolean(value.written?.mod ?? value.mod), shift: Boolean(value.shift) }
}

// The keys of the text formats while words are edited (#459): TipTap's own (StarterKit, Highlight)
// and the link panel's (renderer/text-schema.js). The text editor handles them, not this table; it
// tells the interface what to write, and the text format test holds it to what the editor does.
const textKeys = new Map([
  ['bold', 'b'], ['italic', 'i'], ['code', 'e'], ['highlight', 'h', 'shift'], ['strike', 's', 'shift'], ['link', 'k', 'shift'],
  ['heading', '1-6', 'alt'], ['orderedList', '7', 'shift'], ['bulletList', '8', 'shift'],
].map(([name, key, held]) => [name, { keys: [key], mod: true, alt: held === 'alt', shift: held === 'shift' }]))
export const textFormatShortcutNames = Object.freeze([...textKeys.keys()])

// The key the interface writes beside a name (#438): the binding that does what `target` does, a
// toolbar button (toolbar-buttons.js; a shape of the geometry tool only where it has its own key),
// a move of the view ({ navigate: action }, #442), undo or redo ({ history: 'undo' | 'redo' }, #439),
// a text format ({ text: name }, #459) or a binding's id, as { keys: [key], mod, alt, shift }, or
// with `every` all the keys that do it (the four arrows); null where nothing does. Read from the
// same tables as the keys themselves, so a name never tells of a key that does something else.
export function canvasShortcutFor(target, { every = false } = {}) {
  const value = typeof target === 'string' ? byId.get(target)
    : target?.navigate ? cameraShortcut(target.navigate)
    // Undo and redo share a key, redo with Shift (#439).
    : target?.history ? { ...byId.get('history'), shift: target.history === 'redo' }
    : target?.media === true ? byId.get('media-choose')
    : target?.text ? textKeys.get(target.text)
    : canvasShortcutBindings.find(entry => entry.tool === target?.toolId && !entry.aliasOf
      && (entry.geo ?? null) === (target.toolId === 'geo' ? target.geo : null))
  if (!value) return null
  const keys = Object.freeze(every ? [...value.keys] : [value.keys[0]])
  return Object.freeze({ keys, mod: Boolean(value.mod), alt: Boolean(value.alt), shift: Boolean(value.shift) })
}
export function matchesCanvasShortcut(id, input, context) {
  const value = byId.get(id)
  if (!value) throw editFault(`Unknown canvas shortcut: ${id}`, 'interaction')
  return matches(value, input, context)
}
export function findCanvasShortcut(group, input, context) {
  return canvasShortcutBindings.find(value => value.group === group && matches(value, input, context)) || null
}
export function matchingCanvasShortcuts(input, context) {
  return canvasShortcutBindings.filter(value => matches(value, input, context))
}
function matches(value, input, context) {
  if (!['key_down', 'key_up'].includes(input.type) || value.phase !== 'both' && input.type !== `key_${value.phase}`) return false
  if (value.except?.(input) || context && value.when && !value.when(context)) return false
  for (const [field, actual] of [['mod', Boolean(input.metaKey || input.ctrlKey)], ['alt', Boolean(input.altKey)], ['shift', Boolean(input.shiftKey)], ['repeat', Boolean(input.repeat)]]) {
    if (value[field] !== undefined && value[field] !== actual) return false
  }
  if (value.codeAlias && input.code === value.codeAlias || value.keyPrefix && input.key.startsWith(value.keyPrefix)) return true
  if (value.alt === true && input.code) return value.codes?.includes(input.code) || false
  return value.keys.includes(value.exact ? input.key : input.key.toLowerCase())
}
