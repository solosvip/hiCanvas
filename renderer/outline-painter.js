const empty = Object.freeze([])

export function createOutlinePainter(canvas) {
  const context = canvas.getContext('2d')
  let paint = null, size = { w: 0, h: 0, ratio: 1 }, last = null, joined = { visible: empty, path: null, origin: null }, blank = true
  // Read when there is something to draw: hosts which only show boards load no
  // editing tokens.
  function tokens() {
    const style = canvas.ownerDocument.defaultView.getComputedStyle(canvas), length = name => parseFloat(style.getPropertyValue(`--spacing-overlay-outline-${name}`))
    const value = { color: style.getPropertyValue('--color-overlay-selection').trim(), stroke: length('stroke'), dash: length('dash'), period: length('period') }
    if (!value.color || ![value.stroke, value.dash, value.period].every(n => n > 0)) throw new Error('描边缺少有效的颜色和线宽设计令牌。')
    return value
  }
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
  const place = (view, { x, y, rotation = 0 }) => {
    const k = view.z * size.ratio, cos = Math.cos(rotation) * k, sin = Math.sin(rotation) * k
    context.setTransform(cos, sin, -sin, cos, (x + view.x) * k, (y + view.y) * k)
    context.lineWidth = paint.stroke / view.z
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
  function draw({ view, entries, groups, box }) {
    const something = (entries.length || groups.length || box) && size.w > 0 && size.h > 0
    if (!something) {
      if (blank) return
      blank = true; context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height); canvas.style.visibility = 'hidden'
      return
    }
    paint ||= tokens()
    if (blank) { blank = false; canvas.style.visibility = '' }
    context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height)
    Object.assign(context, { strokeStyle: paint.color, fillStyle: paint.color, lineJoin: 'round', lineCap: 'round' })
    const { visible, path, origin } = join(entries, view)
    if (visible.length) { place(view, origin); context.stroke(path) }
    for (const frame of groups) dashed(view, frame)
    if (box) edges(view, box)
  }
  return {
    paint(next) {
      if (last && last.view === next.view && last.entries === next.entries && last.groups === next.groups && last.box === next.box) return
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
