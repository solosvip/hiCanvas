import { screenToCanvas } from '../../renderer/geometry.js'

// The second of two clicks, after the select tool or a handle took it as one. Read
// from the isolated legacy editor with native input, 2026-12-01 (J03, J10-J12): the
// words of an object are edited wherever on it the click was, with all of them
// selected; a picture is cropped, a video or web page taken in use. On what cannot
// be opened (a line, a drawing, a bookmark) and on nothing a text is made. A group
// inside of the one the click went into is entered, no more than that. With Shift
// an object is only selected.
// A selection handle opens the object it belongs to, not what lies under it: none
// for several or a group, and not the corners of a frame, which fit it (#135). Where
// a picture being cropped is turned, all of it is shown again (N07). An interface with a
// menu of its own for nothing takes that press over (#949).
const swapped = { rectangle: 'check-box', 'check-box': 'rectangle' }
export function createDoubleClick(context) {
  const { session, index, targets, pick, read, change, canCreate } = context
  function open(id, input) {
    const { type, props } = index.getRecord(id)
    if (input.altKey && type === 'geo' && swapped[props.geo]) {
      // A38 remained unconfirmed with Alt on key and pointer events, both
      // preselected/unselected boxes (2026-11-26). Follow inventory A38;
      // preserve identity and all other properties; user verification remains.
      session.beginGesture()
      session.preview([{ type: 'update', id, changes: { props: { geo: swapped[props.geo] } } }])
      return session.commitGesture()
    }
    if (type === 'image') return (read().croppingId === id ? context.crop.action({ type: 'reset' }) : context.crop.begin(id)) ?? true
    if (type === 'video') return context.video.begin(id)
    if (type === 'embed') return context.embeds.interact(id)
    return context.textEditing.begin(id)
  }
  let blank = null
  return {
    // `handler(point)`, the point on screen, stands for the text made on nothing until what this returns is called.
    takeBlank(handler) {
      blank = handler
      return () => { if (blank === handler) blank = null }
    },
    at(input) {
      const point = screenToCanvas(input.point, read().camera), id = pick.target(point), type = index.getRecord(id)?.type
      if (id && !targets.isSelectable(id)) return
      if (id && input.shiftKey) return
      if (type === 'group') {
        if (!context.select('enter')) return
        const inner = pick.target(point)
        if (inner) change({ selectedIds: [inner] })
      } else if (type === 'image' || type === 'video' || type === 'embed' || context.textEditing.canBegin(id)) return open(id, input)
      else if (!id && blank) return blank({ x: input.point.x, y: input.point.y })
      else if (canCreate()) return context.textEditing.create(point)
    },
    handle(input, ids, { id: name }) {
      const type = ids.length === 1 && index.getRecord(ids[0])?.type
      if (type && !(type === 'frame' && name.includes('_'))) return open(ids[0], input)
    },
  }
}
