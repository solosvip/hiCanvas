import { renderFault } from './words.js'
// The camera: where the page is on the screen. A camera is { x, y, z }: the page point at
// the screen's corner, negated, and the zoom; the public geometry entry (./geometry.js)
// passes these on.
export function checkedCamera(camera = { x: 0, y: 0, z: 1 }) {
  if (![camera.x, camera.y, camera.z].every(Number.isFinite) || camera.z <= 0) {
    throw renderFault('camera', 'The camera needs finite coordinates and a positive zoom.')
  }
  return { x: camera.x, y: camera.y, z: camera.z }
}

export function canvasToScreen(point, camera) {
  const { x, y, z } = checkedCamera(camera)
  return { x: (point.x + x) * z, y: (point.y + y) * z }
}

export function screenToCanvas(point, camera) {
  const { x, y, z } = checkedCamera(camera)
  return { x: point.x / z - x, y: point.y / z - y }
}
