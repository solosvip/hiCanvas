import { createElement as h } from 'react'
import { placeholderPaints } from './text-tokens.js'

// What stands for a picture or a video that is not there. 2026-11-30 在隔离旧版读：
// 冷灰底、1 宽的边（画在里面，随画布缩放）、正中 15×15 的图标。图标是自己画的。
const ICON = 15
const icons = {
  image: [h('rect', { key: 'frame', x: 1.5, y: 2.5, width: 12, height: 10, rx: 1.5 }), h('path', { key: 'hills', d: 'M1.5 11L5 7.75L8 10.5L10.5 8.25L13.5 11' }), h('circle', { key: 'sun', cx: 9.75, cy: 5.5, r: .5 })],
  video: [h('rect', { key: 'frame', x: 1.5, y: 2.5, width: 12, height: 10, rx: 1.5 }), h('path', { key: 'play', d: 'M6.25 5.5L9.75 7.5L6.25 9.5Z' })],
}
const pagePaint = { surface: 'var(--color-placeholder-surface)', border: 'var(--color-placeholder-border)', ink: 'var(--color-placeholder-ink)' }

// A box too small for the icon shrinks it. Nothing here is moved to whole pixels,
// so the icon stays in the middle and a picture of the board shows the same.
function drawing(kind, { w, h: height }, paint) {
  const size = Math.max(0, Math.min(ICON, w - 2, height - 2))
  return [
    h('rect', { key: 'surface', width: w, height, fill: paint.surface }),
    h('rect', { key: 'border', x: .5, y: .5, width: Math.max(0, w - 1), height: Math.max(0, height - 1), fill: 'none', stroke: paint.border }),
    size ? h('svg', { key: 'icon', x: (w - size) / 2, y: (height - size) / 2, width: size, height: size, viewBox: `0 0 ${ICON} ${ICON}`, fill: 'none', stroke: paint.ink, strokeLinecap: 'round', strokeLinejoin: 'round' }, icons[kind]) : null,
  ]
}

export const MediaPlaceholder = ({ kind, label, w, h: height }) => h('svg', { role: 'img', 'aria-label': label, 'data-media-placeholder': kind, width: w, height, style: { display: 'block' } }, drawing(kind, { w, h: height }, pagePaint))

export const exportPlaceholder = (kind, box, theme) => h('g', { 'data-media-placeholder': kind }, drawing(kind, box, placeholderPaints[theme]))
