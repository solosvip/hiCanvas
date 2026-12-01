import { getTextLinkAt, pointInShape, screenToCanvas } from '../../renderer/geometry.js'
import { normalizeTextLink } from '../../model/index.js'

// Links inside displayed text. Legacy native clicks, 2026-11-30: with the select
// tool a link opens when the pointer is released without dragging, whether the
// object is selected, grouped, locked, rotated or zoomed; it is selected as by
// any click. Other tools, the right button and text being edited never open it.
// Differences kept on purpose: an object covering the link hides it, Shift and
// Alt clicks only select, a double click edits and opens once, not twice, and
// only http(s), mailto and tel addresses are opened.
export function createTextLinks({ index, targets, pick, read, report, openLink }) {
  function at(position) {
    const point = screenToCanvas(position, read().camera)
    for (const id of pick.within(point)) {
      const shape = index.getRecord(id), local = index.toLocal(id, point)
      const link = getTextLinkAt(shape, local, targets.records)
      if (link !== null) return normalizeTextLink(link)
      // A hollow outline reports its inside too; only what is painted covers.
      if (pointInShape(shape, local, 0, targets.records)) return null
    }
    return null
  }
  function open(input) {
    if (input.shiftKey || input.altKey || input.clickCount > 1) return false
    const url = at(input.point)
    try { if (url) openLink?.(url) } catch (error) { report(error) }
    return Boolean(url)
  }
  return { at, open }
}
