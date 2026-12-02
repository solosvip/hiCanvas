import { nativePart } from './native-part.mjs'

// What the browser regression (tools/renderer-smoke.mjs) is made of, so that it can run
// as shares at the same time (#321). The galleries are read by electron.mjs from here.
export const elementCounts = [500, 2000, 5000]
export const galleryCounts = { images: 6, shapes: 20, styles: 82, metrics: 22, 'metrics-long': 22, 'metrics-curves': 10, embeds: null, bookmarks: null, external: null, arrows: null, routes: null, lines: null, bindings: null, 'bound-elbows': null, draw: 16, 'draw-filled': 16, 'note-colors': 13, 'note-text': 12, 'note-layout': 15, 'note-fonts': 4, 'note-whitespace': 4, 'frame-titles': 7 }
export const editingGalleries = ['creation', 'connection-editing', 'note-editing', 'videos']
export const strokeGalleries = ['stroke-styles', 'stroke-details', 'stroke-highlights', 'stroke-transforms']

// Seconds each took on the Mac, 2026-12-02; the rest took about 4.
const seconds = { content: 3, export: 46, flatten: 29, 'count-500': 38, 'count-2000': 10, 'count-5000': 25, styles: 27, images: 8, embeds: 8, 'note-editing': 8, creation: 6, 'connection-editing': 6 }

export function smokeSections() {
  const ids = ['content', 'export', 'flatten', ...elementCounts.map(count => `count-${count}`), ...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries]
  return ids.map(id => ({ id, seconds: seconds[id] ?? 4 }))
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

// What the share runs: the three smokes outside the gallery window, and which counts and
// galleries the window opens. The whole check, when it is not shared.
export function smokeShare() {
  const { part, parts } = nativePart()
  const mine = sectionsOf(part, parts), has = id => mine.has(id)
  const galleries = [...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries].filter(has)
  const counts = elementCounts.filter(count => has(`count-${count}`))
  return { content: has('content'), export: has('export'), flatten: has('flatten'), window: counts.length + galleries.length > 0, manifest: parts > 1 ? { counts, galleries } : {} }
}
