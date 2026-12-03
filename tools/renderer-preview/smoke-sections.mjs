import { nativePart } from './native-part.mjs'

// What the browser regression (tools/renderer-smoke.mjs) is made of, so that it can run
// as shares at the same time (#321). The galleries are read by electron.mjs from here.
export const elementCounts = [500, 2000, 5000]
export const galleryCounts = { images: 6, shapes: 20, styles: 82, metrics: 22, 'metrics-long': 22, 'metrics-curves': 10, embeds: null, bookmarks: null, external: null, arrows: null, routes: null, lines: null, bindings: null, 'bound-elbows': null, draw: 16, 'draw-filled': 16, 'note-colors': 13, 'note-text': 12, 'note-layout': 15, 'note-fonts': 4, 'note-whitespace': 4, 'frame-titles': 7 }
export const editingGalleries = ['creation', 'connection-editing', 'note-editing', 'videos']
export const strokeGalleries = ['stroke-styles', 'stroke-details', 'stroke-highlights', 'stroke-transforms']

// Seconds each took on the Mac (M1 Max) with the other local checks running beside it in
// 8 lanes, 2026-12-03 (#368): each section prints its own (NATIVE-CASE renderer-smoke).
// A new one counts as 6 until it is measured.
const seconds = {
  export: 87, flatten: 65, 'count-500': 61, 'count-5000': 44, styles: 31, 'note-editing': 22, 'count-2000': 15, images: 13,
  'connection-editing': 12, creation: 11, embeds: 10, shapes: 8, 'bound-elbows': 8, draw: 8, 'note-colors': 8, 'frame-titles': 8,
  content: 7, external: 7, bindings: 7, 'note-text': 7, 'note-layout': 7, 'note-fonts': 7, 'note-whitespace': 7,
  'stroke-styles': 7, 'stroke-details': 7, 'stroke-highlights': 7, 'stroke-transforms': 7, videos: 4,
}

export function smokeSections() {
  const ids = ['content', 'export', 'flatten', ...elementCounts.map(count => `count-${count}`), ...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries]
  return ids.map(id => ({ id, seconds: seconds[id] ?? 6 }))
}

// The sections of this share: longest first, each to the share with the least so far.
export function sectionsOf(part, parts) {
  const loads = Array.from({ length: parts }, () => ({ total: 0, ids: [] }))
  for (const section of [...smokeSections()].sort((a, b) => b.seconds - a.seconds || a.id.localeCompare(b.id))) {
    const least = loads.reduce((best, load) => load.total < best.total ? load : best)
    least.total += section.seconds; least.ids.push(section.id)
  }
  return new Set(loads[part - 1].ids)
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
  const galleries = [...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries].filter(has)
  const counts = elementCounts.filter(count => has(`count-${count}`))
  return { content: has('content'), export: has('export'), flatten: has('flatten'), window: counts.length + galleries.length > 0, manifest: parts > 1 ? { counts, galleries } : {} }
}
