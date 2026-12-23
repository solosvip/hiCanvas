import { nativePart, shareOut } from './native-part.mjs'

// What the browser regression (tools/renderer-smoke.mjs) is made of, so that it can run
// as shares at the same time (#321). The galleries are read by gallery-smoke.mjs from here.
export const elementCounts = [500, 2000, 5000]
export const galleryCounts = { images: 6, shapes: 20, styles: 82, metrics: 22, 'metrics-long': 22, 'metrics-curves': 10, embeds: null, bookmarks: null, external: null, arrows: null, routes: null, lines: null, bindings: null, 'bound-elbows': null, draw: 16, 'draw-filled': 16, 'note-colors': 13, 'note-text': 12, 'note-layout': 15, 'note-fonts': 4, 'note-whitespace': 4, 'frame-titles': 7 }
export const editingGalleries = ['creation', 'connection-editing', 'note-editing', 'videos']
export const strokeGalleries = ['stroke-styles', 'stroke-details', 'stroke-highlights', 'stroke-transforms']
export const allGalleries = [...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries]

// Seconds each took on a cloud Mac with another check beside it: the middle of six green rounds on
// 2026-12-22 (#793), each section printing its own (NATIVE-CASE renderer-smoke). A new one counts as 6
// until it is measured.
const seconds = {
  'count-5000': 187, export: 99, 'count-500': 93, flatten: 79, 'note-editing': 49, styles: 40, 'connection-editing': 25, creation: 17,
  'count-2000': 15, images: 11, 'stroke-highlights': 11, external: 11, embeds: 10, shapes: 9, videos: 9, bookmarks: 8, draw: 8, 'frame-titles': 8,
  content: 7, metrics: 7, arrows: 7, 'note-text': 7, 'note-layout': 7, 'note-fonts': 7, 'stroke-styles': 7, 'stroke-transforms': 7,
  'metrics-long': 6, 'metrics-curves': 6, bindings: 6, 'bound-elbows': 6, routes: 6, 'draw-filled': 6, 'note-colors': 6, 'note-whitespace': 6,
  'stroke-details': 6, lines: 5,
}

export function smokeSections() {
  const ids = ['content', 'export', 'flatten', ...elementCounts.map(count => `count-${count}`), ...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries]
  return ids.map(id => ({ id, seconds: seconds[id] ?? 6 }))
}

// The sections of this share: longest first, each to the share with the least so far.
export function sectionsOf(part, parts) {
  return new Set(shareOut(smokeSections(), part, parts).ids)
}

// How long a share takes: its sections, and about 8 s to start its processes and window.
export function shareSeconds(part, parts) {
  const times = new Map(smokeSections().map(section => [section.id, section.seconds]))
  return [...sectionsOf(part, parts)].reduce((total, id) => total + times.get(id), 8)
}

// What the share runs: the three smokes outside the gallery window, and which counts and
// galleries the window opens. The whole check, when it is not shared.
export function smokeShare() {
  const { part, parts } = nativePart()
  const mine = sectionsOf(part, parts), has = id => mine.has(id)
  const galleries = allGalleries.filter(has)
  const counts = elementCounts.filter(count => has(`count-${count}`))
  return { content: has('content'), export: has('export'), flatten: has('flatten'), window: counts.length + galleries.length > 0, manifest: parts > 1 ? { counts, galleries } : {} }
}
