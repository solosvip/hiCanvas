import { nativePart, shareOut } from './native-part.mjs'

// What the browser regression (tools/renderer-smoke.mjs) is made of, so that it can run
// as shares at the same time (#321). The galleries are read by gallery-smoke.mjs from here.
// The boards of so many elements: each of these opens one and asks one thing of it (gallery-smoke.mjs `asked`), so that
// the long ones can run at once too (#883).
export const countSections = Object.freeze({
  'count-500': [500, 'board'], 'count-500-scaling': [500, 'scaling'], 'count-500-words': [500, 'words'],
  'count-500-layout': [500, 'layout'], 'count-500-camera': [500, 'camera'], 'count-500-selection': [500, 'selection'],
  'count-500-keys': [500, 'keys'], 'count-500-minimap': [500, 'minimap'], 'count-500-cut': [500, 'cut'],
  'count-2000': [2000, 'board'],
  'count-5000': [5000, 'board'], 'count-5000-still': [5000, 'still'], 'count-5000-selected': [5000, 'selected'],
  // The titles' workload mounts five thousand of its own over the preview, hidden: the preview's own board is small (#918).
  'count-5000-painting': [5000, 'painting'], 'count-5000-titles': [500, 'titles'],
})
export const galleryCounts = { images: 6, shapes: 20, styles: 82, metrics: 22, 'metrics-long': 22, 'metrics-curves': 10, embeds: null, bookmarks: null, external: null, arrows: null, routes: null, lines: null, bindings: null, 'bound-elbows': null, draw: 16, 'draw-filled': 16, 'note-colors': 13, 'note-text': 12, 'note-layout': 15, 'note-fonts': 4, 'note-whitespace': 4, 'frame-titles': 7 }
// Two walks have a check of their own that runs all of them, `connection` and `note` (tools/run-native-checks.mjs): on
// Linux, where those are in the same round, the regression does not walk them a second time (#918). The Mac's round
// has no such checks, so there it still does.
export const walkedByOwnCheck = process.platform === 'linux' ? ['connection-editing', 'note-editing'] : []
export const editingGalleries = ['creation', 'connection-editing', 'note-editing', 'videos'].filter(id => !walkedByOwnCheck.includes(id))
export const strokeGalleries = ['stroke-styles', 'stroke-details', 'stroke-highlights', 'stroke-transforms']
const allGalleries = [...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries]

// Seconds each took on a Linux machine with four other checks beside it, on 2026-12-23 (#906), each section printing its
// own (NATIVE-CASE renderer-smoke). A new one counts as 6 until it is measured.
const seconds = {
  styles: 56, 'count-5000': 34, 'note-editing': 34, 'count-5000-titles': 33, 'count-2000': 20, 'count-5000-still': 18,
  'connection-editing': 16, 'count-5000-selected': 15, 'count-500-keys': 14, images: 14, 'count-500': 13, embeds: 13, 'count-5000-painting': 12,
  content: 11, 'count-500-camera': 10, 'count-500-layout': 10, creation: 10, 'note-fonts': 10, bindings: 9, 'count-500-selection': 9, shapes: 9,
  'stroke-styles': 9, external: 8, routes: 8, 'stroke-details': 8, 'stroke-transforms': 8, videos: 8, arrows: 7, 'frame-titles': 7, 'metrics-long': 7,
  'note-layout': 7, 'note-text': 7, 'count-500-words': 4, 'draw-filled': 4, 'metrics-curves': 4,
}

export function smokeSections() {
  const ids = ['content', ...Object.keys(countSections), ...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries]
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

// What the share runs: the smoke outside the gallery window, and which counts and galleries
// the window opens. The whole check, when it is not shared.
export function smokeShare() {
  const { part, parts } = nativePart()
  const mine = sectionsOf(part, parts), has = id => mine.has(id)
  const galleries = allGalleries.filter(has)
  const counts = Object.keys(countSections).filter(has)
  return { content: has('content'), window: counts.length + galleries.length > 0, manifest: { counts, galleries } }
}
