import { connectionCoordinates } from './connection-coordinates.js'

// What a gesture is about to do, shown on the board. 2026-11-30 and 12-01, isolated
// legacy with native input, its overlay canvas read back, light and dark alike:
// - what an arrow would hold on to is lined like a hovered object: while the arrow
//   tool rests on it, and while an end is pressed or dragged over it;
// - a frame about to take in what is moved has a wider line, from the step that
//   takes it in until the pointer leaves the frame, and not while a child moves in
//   the frame it is in already;
// - from the tip of a single selected arrow to what it holds on to there are dashes,
//   at rest, while one of its points is pressed, and while it or its points move;
//   not while its body is pressed, or under any other tool. A mark at their end
//   shows only while something moves: at rest the point lies there.
const anchored = new Set(['idle', 'panning', 'pinching', 'minimap-panning', 'dragging'])

export function createHints({ index, targets, selection }) {
  let group = { key: [], value: null }
  const type = id => index.getRecord(id)?.type
  function anchorsId(state, pointPressed) {
    const { selectedIds: [id], selectedIds: { length }, toolId, mode } = state
    if (length !== 1 || state.temporaryTool === 'zoom') return null
    if (toolId === 'select' ? !anchored.has(mode) && !pointPressed : !(toolId === 'arrow' && mode === 'dragging')) return null
    return targets.records.bindingsFrom(id).length ? id : null
  }
  function describe(state, pointPressed) {
    const targetId = state.bindingTargetId || null, frameId = state.dropFrameId || null, arrowId = anchorsId(state, pointPressed)
    if (!targetId && !frameId && !arrowId) return null
    const box = targetId && type(targetId) === 'group' ? selection.get([targetId]) : null
    const groups = box ? [Object.freeze({ x: box.x, y: box.y, w: box.w, h: box.h, rotation: box.rotation })] : []
    return Object.freeze({ kind: 'hints', targetId, frameId, arrowId, marks: Boolean(arrowId && state.mode === 'dragging'), groups: Object.freeze(groups) })
  }
  // The group one is inside is framed by dashes of its own, drawn with the group and
  // so under its members, in every tool and while they move (I05). The frame is in
  // the group's own coordinates: it moves and turns with it.
  function focused({ focusedGroupId }, version) {
    if (type(focusedGroupId) !== 'group') return null
    const key = [focusedGroupId, version]
    if (group.value && key.every((value, i) => value === group.key[i])) return group.value
    const box = selection.get([focusedGroupId])
    if (!box) return null
    const { x, y } = connectionCoordinates(index, focusedGroupId).local(box), bounds = { x, y, w: box.w, h: box.h }
    if (group.value?.id !== focusedGroupId || JSON.stringify(group.value.bounds) !== JSON.stringify(bounds)) group.value = Object.freeze({ kind: 'focused-group', id: focusedGroupId, bounds: Object.freeze(bounds) })
    group.key = key
    return group.value
  }
  return { describe, focused }
}
