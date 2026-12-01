// Distances and insides of drawn paths, in a shape's own coordinates.
export function pathDistance(point, points, closed = false) {
  let nearest = points.length === 1 ? Math.hypot(point.x - points[0].x, point.y - points[0].y) : Infinity
  for (let i = closed ? 0 : 1; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length], b = points[i]
    const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0
    nearest = Math.min(nearest, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy))
  }
  return nearest
}

export function pointInPolygon(point, points) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j]
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function polygonArea(points) {
  return Math.abs(points.reduce((sum, a, i) => { const b = points[(i + 1) % points.length]; return sum + a.x * b.y - b.x * a.y }, 0)) / 2
}

// How a point lies to a box from 0,0 to w,h; its edges belong to it.
export function measureBox(point, { w, h }) {
  const { x, y } = point, inside = x >= 0 && y >= 0 && x <= w && y <= h
  return { inside, distance: inside ? Math.min(x, w - x, y, h - y) : Math.hypot(Math.max(-x, 0, x - w), Math.max(-y, 0, y - h)) }
}
