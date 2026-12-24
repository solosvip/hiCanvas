import { actionSelection, pageShapes, expandedSelection } from './selection.js'
import { engineText } from '../text.js'

const plain = { mod: false, alt: false, shift: false, repeat: false }
const shortcut = (keys, options = {}) => Object.freeze({ keys: Object.freeze(keys), ...plain, ...options, ...(options.codes && { codes: Object.freeze(options.codes) }) })
const altLetter = (key, shift = false) => shortcut([key], { alt: true, shift, codes: [`Key${key.toUpperCase()}`] })
const command = (type, args = {}) => context => ({ commands: [{ type, ids: context.ids, ...args }], selectedIds: context.ids })
// Each action is named in the editing layer's table (actions); getActions() says it in the 界面语言.
const entry = (id, minimum, build, binding = null, eligible = () => true) => Object.freeze({
  id, label: engineText.actions[id], minimum, build, binding, eligible,
})
const layout = (id, type, args, binding = null, minimum = 2) => entry(id, minimum, command(type, args), binding)
const frameCenter = frame => ({ x: frame.x + frame.w / 2 * Math.cos(frame.rotation || 0) - frame.h / 2 * Math.sin(frame.rotation || 0), y: frame.y + frame.w / 2 * Math.sin(frame.rotation || 0) + frame.h / 2 * Math.cos(frame.rotation || 0) })
const rotatable = context => Boolean(context.frame && context.canRotate !== false)
const scalable = context => Boolean(context.frame && context.canScale !== false)

// 2026-11-26 legacy black-box observations: offscreen native key down/up and
// real menu clicks on synthetic shapes. Arrows move 1 world unit (also at z=2),
// Shift moves 10; real CDP autoRepeat previews 4 steps, one keyup / undo commits
// the whole hold. Rotation advances to the next 15° tick, Alt to 15°/16; scale
// is 1.1 / its reciprocal. Menu stack/pack gap=10 and frame padding=50.
// Two-selection menu has stretch/pack; stack/distribute first appear at three.
export const canvasActions = Object.freeze([
  // Copying reads: what is locked, itself or by what it is in, is copied as well, as the old menu
  // offers it for what the right press chose (#482).
  ...[['copy', 'c'], ['cut', 'x'], ['paste', 'v']].map(([id, key]) => Object.freeze({
    ...entry(id, id === 'paste' ? 0 : 1, context => ({ clipboard: id, selectedIds: context.ids }),
      shortcut([key], { mod: true, ...(id === 'paste' && { shift: undefined }) })),
    ...(id === 'copy' && { allowLocked: 'any' }),
  })),
  // #211 legacy v0.0.106: offscreen native input and a private clipboard
  // recorded two PNG writes on key repeat. Keep the binding and write once.
  ...['svg', 'png'].map(format => Object.freeze({ ...entry(`copy-as-${format}`, 0,
    () => ({ output: { destination: 'clipboard', format, scope: 'selection' } }), format === 'png' ? shortcut(['c'], { mod: true, shift: true }) : null,
    context => pageShapes(context.records, context.pageId).length > 0), allowLocked: true })),
  // The main menu's 导出为 (what is chosen, or the whole page) and 全部导出为 (the whole page)
  // download the picture, as the old app's on 2026-12-05; no keys (#463).
  ...[['export-as', 'selection'], ['export-all-as', 'all']].flatMap(([name, scope]) => ['svg', 'png'].map(format => Object.freeze({
    ...entry(`${name}-${format}`, 0, () => ({ output: { destination: 'download', format, scope } }), null,
      context => pageShapes(context.records, context.pageId).length > 0), allowLocked: true }))),
  // #212 legacy v0.0.106: offscreen native Mod+P with a recording window.print.
  // Meta or Control prints the selection, or the whole page without one; Shift
  // and Alt variants, forms and text editing do not. The main menu has no item.
  Object.freeze({ ...entry('print', 0, () => ({ output: { destination: 'print', format: 'svg', scope: 'selection' } }), shortcut(['p'], { mod: true }),
    context => pageShapes(context.records, context.pageId).length > 0), allowLocked: true }),
  entry('paste-at-cursor', 0, () => ({ clipboard: 'paste-at-cursor' })),
  entry('duplicate', 1, context => {
    const offset = context.duplicateOffset || { x: Math.abs(context.frame.w * Math.cos(context.frame.rotation || 0)) + Math.abs(context.frame.h * Math.sin(context.frame.rotation || 0)) + 10, y: 0 }
    return { commands: [{ type: 'duplicate_shapes', ids: context.ids, offset }], selectedIds: context.ids, selectDuplicateResult: true, duplicateOffset: offset }
  }, shortcut(['d'], { mod: true }), context => Boolean(context.frame)),
  ...[
    ['left', 'a'], ['center-horizontal', 'h'], ['right', 'd'],
    ['top', 'w'], ['center-vertical', 'v'], ['bottom', 's'],
  ].map(([alignment, key]) => layout(`align-${alignment}`, 'align_shapes', { alignment }, altLetter(key))),
  ...['x', 'y'].flatMap(axis => [
    layout(`stretch-${axis}`, 'stretch_shapes', { axis }),
    layout(`distribute-${axis}`, 'distribute_shapes', { axis }, altLetter(axis === 'x' ? 'h' : 'v', true), 3),
    layout(`stack-${axis}`, 'stack_shapes', { axis, gap: 10 }, null, 3),
    layout(`flip-${axis}`, 'flip_shapes', { axis }, shortcut([axis === 'x' ? 'h' : 'v'], { shift: true }), 1),
  ]),
  layout('pack', 'pack_shapes', { gap: 10 }),
  ...['front', 'forward', 'backward', 'back'].map(operation => entry(`reorder-${operation}`, 1,
    command('reorder_shapes', { operation, ...(['forward', 'backward'].includes(operation) && { mode: 'overlapping' }) }),
    shortcut([['front', 'forward'].includes(operation) ? ']' : '['], { alt: ['forward', 'backward'].includes(operation), codes: [['front', 'forward'].includes(operation) ? 'BracketRight' : 'BracketLeft'] }))),
  ...[1, -1].flatMap(direction => [false, true].map(fine => entry(`rotate-${direction === 1 ? 'clockwise' : 'counterclockwise'}${fine ? '-fine' : ''}`, 1,
    context => ({ commands: [{ type: 'rotate_shapes', ids: context.ids, origin: frameCenter(context.frame), step: Math.PI / (fine ? 192 : 12), direction, referenceAngle: context.frame.rotation || 0 }], selectedIds: context.ids, resetRotation: true }),
    shortcut(direction === 1 ? ['.', '>'] : [',', '<'], { shift: true, alt: fine, codes: [direction === 1 ? 'Period' : 'Comma'] }), rotatable))),
  // 转 90° (#948): a quarter turn clockwise, one step to undo.
  entry('rotate-quarter', 1, context => ({ commands: [{ type: 'rotate_shapes', ids: context.ids, origin: frameCenter(context.frame), angle: Math.PI / 2 }],
    selectedIds: context.ids, resetRotation: true }), null, rotatable),
  ...[true, false].map(enlarge => entry(enlarge ? 'enlarge' : 'shrink', 1,
    context => ({ commands: [{ type: 'scale_shapes', ids: context.ids, origin: frameCenter(context.frame), scale: { x: enlarge ? 1.1 : 1 / 1.1, y: enlarge ? 1.1 : 1 / 1.1 } }], selectedIds: context.ids }),
    shortcut(enlarge ? ['=', '+'] : ['-', '_'], { mod: true, alt: true, shift: true, codes: [enlarge ? 'Equal' : 'Minus'] }), scalable)),
  // A single group chosen, ⌘G takes it apart; its plan says which it does (`grouping`), for a
  // button to show itself as the one or the other (#439).
  entry('group', 1, context => context.shapes.length === 1 && context.shapes[0].type === 'group'
    ? {
      grouping: 'ungroup', commands: [{ type: 'ungroup_shapes', ids: context.ids }], selectedIds: expandedSelection(context.records, context.shapes, 'group'),
    }
    : { grouping: 'group', commands: [{ type: 'group_shapes', ids: context.ids }], selectGroupResult: true }, shortcut(['g'], { mod: true }),
  context => context.shapes.length >= 2 || context.shapes[0]?.type === 'group'),
  entry('ungroup', 1, context => ({
    commands: [{ type: 'ungroup_shapes', ids: context.shapes.filter(r => r.type === 'group').map(r => r.id) }],
    selectedIds: expandedSelection(context.records, context.shapes, 'group'),
  }), shortcut(['g'], { mod: true, shift: true }), context => context.shapes.some(r => r.type === 'group')),
  Object.freeze({
    ...entry('toggle-lock', 1, context => ({ ...command('toggle_lock')(context), selectedIds: context.shapes.every(r => r.isLocked) ? context.ids : [] }),
      shortcut(['l'], { shift: true })),
    allowLocked: true,
  }),
  entry('unlock-all', 0, context => ({ commands: [{ type: 'unlock_all' }], selectedIds: context.ids }), null,
    context => pageShapes(context.records, context.pageId).some(r => r.isLocked)),
  entry('delete', 1, context => ({ commands: [{ type: 'delete', ids: context.ids }], selectedIds: [] }), shortcut(['backspace', 'delete'])),
  // Only frames with something in them, as the old menus offer it (#440).
  entry('fit-frame', 1, command('fit_frame_to_content', { padding: 50 }), null,
    context => context.shapes.every(r => r.type === 'frame' && context.records.childIds(r.id).length)),
  entry('remove-frame', 1, context => ({
    commands: [{ type: 'remove_frames', ids: context.shapes.filter(r => r.type === 'frame').map(r => r.id) }],
    selectedIds: expandedSelection(context.records, context.shapes, 'frame'),
  }), shortcut(['f'], { mod: true, shift: true }), context => context.shapes.some(r => r.type === 'frame')),
  // One text of fixed width chosen, its width follows its words again; only then, as the old
  // menus offer their 切换自动大小 (#549, E07), not for one already doing so or for more than one.
  entry('auto-size', 1, context => ({
    commands: [{ type: 'update', id: context.ids[0], changes: { props: { autoSize: true } } }], selectedIds: context.ids,
  }), null, context => context.selectedIds.length === 1 && context.shapes[0]?.type === 'text' && context.shapes[0].props?.autoSize === false),
  ...[['left', -1, 0], ['right', 1, 0], ['up', 0, -1], ['down', 0, 1]].map(([direction, x, y]) => entry(`nudge-${direction}`, 1,
    context => command('nudge_shapes', { delta: { x: x * (context.largeStep ? 10 : 1), y: y * (context.largeStep ? 10 : 1) } })(context), shortcut([`arrow${direction}`], { alt: undefined, shift: undefined, repeat: undefined, phase: 'both' }))),
])
const byId = new Map(canvasActions.map(action => [action.id, action]))

// context = { records:{getRecord,childIds}, pageId, selectedIds, frame?,
// canRotate?, canScale? }. Callers supply the already computed selection frame.
// Planning never writes records, generates IDs, or opens a transaction.
export function planCanvasAction(id, context, options = {}) {
  const action = byId.get(id)
  if (!action) return { available: false, reason: 'unknown-action' }
  const shapes = actionSelection(context, action.allowLocked), value = { ...context, largeStep: options?.largeStep === true, shapes, ids: shapes.map(r => r.id) }
  if (shapes.length < action.minimum || !action.eligible(value)) return { available: false, reason: 'unavailable' }
  return { available: true, id, ...action.build(value) }
}
