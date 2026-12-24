import { inkBox, union } from './ink-box.js'

// How far each shape is painted, for the board to be cut into bands where one lies over a video or a page and nowhere
// else (./paint-bands.js): the edges of the box round all of it, in the coordinates of its parent. Rather too far than
// not far enough: two that are taken to lie apart may be painted the other way round.

// A letter's tail may stick out of the box its line has.
const loose = 8
// A frame's title and its line have one size on the screen, so they are the larger on the board the smaller it is
// shown: taken as they are at the least zoom there is.
const leastZoom = .05, title = { left: 7, top: 28, right: 9 }, line = 2
const framed = ({ w, h }) => {
  const left = title.left / leastZoom, top = title.top / leastZoom
  return { x: -left, y: -top, w: left + w + title.right / leastZoom, h: top + h + line / leastZoom }
}

function edges({ x: left, y: top, rotation = 0, props }, box) {
  const c = Math.cos(rotation), s = Math.sin(rotation), by = loose * (props.scale || 1)
  const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]]
  const xs = corners.map(([x, y]) => left + x * c - y * s), ys = corners.map(([x, y]) => top + x * s + y * c)
  return { left: Math.min(...xs) - by, top: Math.min(...ys) - by, right: Math.max(...xs) + by, bottom: Math.max(...ys) + by }
}
const box = ({ left, top, right, bottom }) => ({ x: left, y: top, w: right - left, h: bottom - top })
const same = (a, b) => a === b || Boolean(a && b) && ['left', 'top', 'right', 'bottom'].every(edge => a[edge] === b[edge])

export function createPaintReach({ store, ids }) {
  const ends = ['fromId', 'toId'].map(end => store.query.index('binding', end))
  const [bindingsFrom, bindingsTo] = ends.map(index => id => [...index.get().get(id) ?? []].map(one => store.get(one)).filter(one => one?.type === 'arrow'))
  const read = id => store.get(id), connections = { getRecord: read, childIds: ids, bindingsFrom, bindingsTo }
  const reach = store.createComputedCache('paint reach', shape => {
    const painted = shape.type === 'group' ? union(ids(shape.id).map(id => reach.get(id)).filter(Boolean).map(box))
      : shape.type === 'frame' ? framed(shape.props) : inkBox(shape, connections, read)
    return painted && edges(shape, painted)
  }, { areResultsEqual: same })
  return id => reach.get(id) ?? null
}
