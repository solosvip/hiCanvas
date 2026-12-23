import { nativePart, shareOut } from './native-part.mjs'

// What the browser regression (tools/renderer-smoke.mjs) is made of, so that it can run
// as shares at the same time (#321). The galleries are read by gallery-smoke.mjs from here.
// The boards of so many elements: each of these opens one and asks one thing of it (gallery-smoke.mjs `asked`), so that
// the long ones can run at once too (#883).
export const countSections = Object.freeze({
  'count-500': [500, 'board'], 'count-500-scaling': [500, 'scaling'], 'count-500-words': [500, 'words'],
  'count-500-layout': [500, 'layout'], 'count-500-camera': [500, 'camera'], 'count-500-selection': [500, 'selection'],
  'count-500-keys': [500, 'keys'],
  'count-2000': [2000, 'board'],
  'count-5000': [5000, 'board'], 'count-5000-still': [5000, 'still'], 'count-5000-selected': [5000, 'selected'],
  'count-5000-painting': [5000, 'painting'], 'count-5000-titles': [5000, 'titles'],
})
export const galleryCounts = { images: 6, shapes: 20, styles: 82, metrics: 22, 'metrics-long': 22, 'metrics-curves': 10, embeds: null, bookmarks: null, external: null, arrows: null, routes: null, lines: null, bindings: null, 'bound-elbows': null, draw: 16, 'draw-filled': 16, 'note-colors': 13, 'note-text': 12, 'note-layout': 15, 'note-fonts': 4, 'note-whitespace': 4, 'frame-titles': 7 }
export const editingGalleries = ['creation', 'connection-editing', 'note-editing', 'videos']
export const strokeGalleries = ['stroke-styles', 'stroke-details', 'stroke-highlights', 'stroke-transforms']
const allGalleries = [...Object.keys(galleryCounts), ...editingGalleries, ...strokeGalleries]

// Seconds each took on a Linux machine with four other checks beside it, on 2026-12-23 (#883), each section printing its
// own (NATIVE-CASE renderer-smoke). A new one counts as 6 until it is measured.
const seconds = {
  styles: 50, 'count-5000': 36, 'count-5000-titles': 27, 'note-editing': 25, 'count-2000': 24, 'count-500-keys': 21, 'count-5000-selected': 18,
  'connection-editing': 16, 'count-500': 16, 'count-500-camera': 15, 'count-5000-painting': 15, 'count-500-layout': 14, 'count-5000-still': 13,
  embeds: 13, images: 13, content: 11, 'count-500-selection': 10, shapes: 10, bindings: 9, creation: 9, draw: 9, 'count-500-words': 8, external: 8,
  'metrics-long': 8, 'note-fonts': 8, routes: 8, arrows: 7, 'count-500-scaling': 7, 'note-text': 7, 'metrics-curves': 5, 'note-whitespace': 5,
  'stroke-details': 5, 'stroke-highlights': 4,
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
