import { isEqual } from '@tldraw/utils'
import { assertUnchanged } from './changes.js'

// Gestures finished but not yet answered by the server (ADR 0026): what is shown is the confirmed
// copy with these on top, so the next gesture can start at once. Pure functions over their
// changes; the runtime keeps the list and sends them one at a time, in order.

// More than this and nothing new is taken until the server catches up: at the slowest save
// measured (5000 elements, under a second) that is some fifteen seconds of work.
export const MAX_WAITING = 20

// `changes` written straight into `store`, which holds the very records they were made on. The
// store is the caller's own copy: on a large board a copy for each waiting gesture would cost.
export function layOnto(store, changes) {
  assertUnchanged(store, changes)
  for (const record of [...Object.values(changes.added), ...Object.values(changes.updated).map(([, after]) => after)]) store[record.id] = record
  for (const id of Object.keys(changes.removed)) delete store[id]
}

// Undoes one gesture on the shown records, back to what it found.
export function revert(store, changes) {
  const back = [...Object.values(changes.updated).map(([before]) => before), ...Object.values(changes.removed)].map(record => structuredClone(record))
  store.atomic(() => {
    if (Object.keys(changes.added).length) store.remove(Object.keys(changes.added))
    if (back.length) store.put(back)
  }, false)
}

// What the server made different from what was sent to it (arrow layers, group and slide
// tidying, asset addresses), for the records named: what was sent and what came back.
export function serverDelta(before, sent, after, ids) {
  const delta = new Map()
  for (const id of ids) {
    const expected = Object.hasOwn(sent.removed, id) ? undefined : sent.added[id] ?? sent.updated[id]?.[1] ?? before.store[id]
    if (!isEqual(expected, after.store[id])) delta.set(id, [expected, after.store[id]])
  }
  return delta
}

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
// The server's part of a value taken over, the person's own later change to the same field kept.
function taken(value, from, to) {
  if (isEqual(value, from)) return to
  if (!plain(value) || !plain(from) || !plain(to)) return value
  const merged = {}
  for (const key of new Set([...Object.keys(value), ...Object.keys(to)])) {
    const next = taken(value[key], from[key], to[key])
    if (next !== undefined) merged[key] = next
  }
  return merged
}

// Later changes, made on what was sent, moved onto what the server saved: the person's own save
// coming back tidied is not somebody else's change.
export function rebased(changes, delta) {
  if (!delta.size) return changes
  const moved = (record, id) => delta.has(id) ? taken(record, ...delta.get(id)) : record
  const next = { added: { ...changes.added }, updated: {}, removed: {} }
  for (const [id, [before, after]] of Object.entries(changes.updated)) {
    // Gone at the server's own hand: there is nothing left to change.
    if (delta.has(id) && delta.get(id)[1] === undefined) continue
    next.updated[id] = [moved(before, id), moved(after, id)]
  }
  for (const [id, record] of Object.entries(changes.removed)) {
    if (!(delta.has(id) && delta.get(id)[1] === undefined)) next.removed[id] = moved(record, id)
  }
  return next
}
