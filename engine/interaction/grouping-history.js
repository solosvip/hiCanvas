// What to choose after an undo or redo that made or took apart groups (#460), read from what the
// step changed, since the choice is kept out of the history (ADR 0019): the groups that came back
// with their children moved into them, else the shapes moved out of groups that went, in their
// order on the board. As the old app does for ⌘G and ⇧⌘G and their undo. Null for any other step.
const isGroup = record => record?.typeName === 'shape' && record.type === 'group'

export function followGrouping({ added = {}, updated = {}, removed = {} } = {}) {
  const moved = Object.values(updated).filter(([before, after]) => before.parentId !== after.parentId)
  const made = Object.values(added).filter(isGroup).filter(group => moved.some(([, after]) => after.parentId === group.id))
  if (made.length) return made.map(group => group.id)
  const gone = new Set(Object.values(removed).filter(isGroup).map(group => group.id))
  const out = moved.filter(([before]) => gone.has(before.parentId)).map(([, after]) => after)
  return out.length ? out.sort((a, b) => a.index < b.index ? -1 : a.index > b.index ? 1 : 0).map(shape => shape.id) : null
}
