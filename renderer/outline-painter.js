import { paintAnchors } from './anchor-painter.js'
import { paintPlaces, paintPoints, paintSelectionHandles } from './handle-painter.js'
import { readOverlayTokens } from './overlay-tokens.js'

const empty = Object.freeze([])
const layers = ['view', 'entries', 'groups', 'box', 'handles', 'points', 'taking', 'places', 'anchors', 'marks', 'theme']

export function createOutlinePainter(canvas) {
  const context = canvas.getContext('2d')
  let paint = null, painted, size = { w: 0, h: 0, ratio: 1 }, last = null, joined = { visible: empty, path: null, origin: null }, blank = true
  // Where the canvas sits never changes while panning, and what is in view seldom
  // does: the joined path is kept until it would contain something else.
  function join(entries, view) {
    const margin = paint.stroke / view.z, left = -view.x - margin, top = -view.y - margin, right = left + size.w / view.z + margin * 2, bottom = top + size.h / view.z + margin * 2
    const visible = entries.filter(e => e.left <= right && e.right >= left && e.top <= bottom && e.bottom >= top)
    if (visible.length === joined.visible.length && visible.every((entry, i) => entry === joined.visible[i])) return joined
    const path = new Path2D(), origin = visible[0]?.origin
    for (const entry of visible) path.addPath(entry.path, { e: entry.origin.x - origin.x, f: entry.origin.y - origin.y })
    return (joined = { visible, path, origin })
  }
  const place = (view, { x, y, rotation = 0 }, width = paint.stroke) => {
    const k = view.z * size.ratio, cos = Math.cos(rotation) * k, sin = Math.sin(rotation) * k
    context.setTransform(cos, sin, -sin, cos, (x + view.x) * k, (y + view.y) * k)
    context.lineWidth = width / view.z
  }
  function dashed(view, frame) {
    place(view, frame)
    const corners = [[0, 0], [frame.w, 0], [frame.w, frame.h], [0, frame.h]]
    corners.forEach(([x, y], i) => {
      const [endX, endY] = corners[(i + 1) % 4], length = Math.hypot(endX - x, endY - y) * view.z, count = Math.floor(length / paint.period)
      context.setLineDash(count ? [paint.dash / view.z, (length / count - paint.dash) / view.z] : [])
      context.lineDashOffset = paint.dash / 2 / view.z
      context.beginPath(); context.moveTo(x, y); context.lineTo(endX, endY); context.stroke()
    })
    context.setLineDash([])
  }
  // Four bars, not a stroke: a GPU rounds a stroke's place to a fraction of a pixel
  // as soon as there is a curve elsewhere, and one row of the box would pale (223
  // for 239) whenever some ellipse is hovered. Bars are exact.
  function edges(view, { bounds: { x, y, w, h }, rotation = 0 }) {
    place(view, { x, y, rotation })
    const width = paint.stroke / view.z, half = width / 2, inner = Math.max(0, h - width)
    context.fillRect(-half, -half, w + width, width); context.fillRect(-half, h - half, w + width, width)
    context.fillRect(-half, half, width, inner); context.fillRect(w - half, half, width, inner)
  }
  function draw({ view, entries, groups, box, handles, points, taking = empty, places = null, anchors = empty, marks, theme }) {
    const something = (entries.length || groups.length || box || handles || points || taking.length || places || anchors.length) && size.w > 0 && size.h > 0
    if (!something) {
      if (blank) return
      blank = true; context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height); canvas.style.visibility = 'hidden'
      return
    }
    if (!paint || theme !== painted) { paint = readOverlayTokens(canvas); painted = theme }
    if (blank) { blank = false; canvas.style.visibility = '' }
    context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height)
    const step = { view, ratio: size.ratio, paint }
    if (anchors.length) paintAnchors(context, step, anchors, marks)
    Object.assign(context, { strokeStyle: paint.color, fillStyle: paint.color, lineJoin: 'round', lineCap: 'round' })
    const { visible, path, origin } = join(entries, view)
    if (visible.length) { place(view, origin); context.stroke(path) }
    for (const frame of groups) dashed(view, frame)
    for (const entry of taking) { place(view, entry.origin, paint.hint); context.stroke(entry.path) }
    if (box) edges(view, box)
    if (places) paintPlaces(context, step, places)
    if (handles) paintSelectionHandles(context, step, handles)
    if (points) paintPoints(context, step, points)
  }
  return {
    // For outline-warm-up.js: two frames with a clear stroke on it, nothing to see. Not needed once something is drawn.
    warmUp() {
      const { requestAnimationFrame } = canvas.ownerDocument.defaultView
      if (!blank || !(size.w > 0 && size.h > 0)) return
      canvas.style.visibility = ''
      context.fillStyle = 'transparent'; context.fillRect(0, 0, 1, 1)
      requestAnimationFrame(() => requestAnimationFrame(() => { if (blank) canvas.style.visibility = 'hidden' }))
    },
    paint(next) {
      if (last && layers.every(key => last[key] === next[key])) return
      last = next; draw(next)
    },
    resize(next) {
      if (next.w === size.w && next.h === size.h && next.ratio === size.ratio) return
      size = next
      // One canvas pixel is one screen pixel, whatever the scale of the screen. Not
      // left until there is something to draw: that can be while the board moves,
      // and it costs a layout.
      const width = Math.ceil(size.w * size.ratio), height = Math.ceil(size.h * size.ratio)
      canvas.width = width; canvas.height = height
      Object.assign(canvas.style, { width: `${width / size.ratio}px`, height: `${height / size.ratio}px` })
      if (last) draw(last)
    },
  }
}
