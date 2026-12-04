import { createElement as h } from 'react'
import { Image as Picture, SquarePlay } from 'lucide'
import { placeholderPaints } from './text-tokens.js'
import { Icon } from './icon-element.js'

// What stands for a picture or a video that is not there. 2026-11-30 在隔离旧版读：
// 冷灰底、1 宽的边（画在里面，随画布缩放）、正中 15×15 的图标。图标是 Lucide 的（#359）。
const ICON = 15
const icons = { image: Picture, video: SquarePlay }
const pagePaint = { surface: 'var(--color-placeholder-surface)', border: 'var(--color-placeholder-border)', ink: 'var(--color-placeholder-ink)' }

// A box too small for the icon shrinks it. Nothing here is moved to whole pixels,
// so the icon stays in the middle and a picture of the board shows the same.
function drawing(kind, { w, h: height }, paint) {
  const size = Math.max(0, Math.min(ICON, w - 2, height - 2))
  return [
    h('rect', { key: 'surface', width: w, height, fill: paint.surface }),
    h('rect', { key: 'border', x: .5, y: .5, width: Math.max(0, w - 1), height: Math.max(0, height - 1), fill: 'none', stroke: paint.border }),
    size ? h(Icon, { key: 'icon', icon: icons[kind], x: (w - size) / 2, y: (height - size) / 2, width: size, height: size, stroke: paint.ink }) : null,
  ]
}

export const MediaPlaceholder = ({ kind, label, w, h: height }) => h('svg', { role: 'img', 'aria-label': label, 'data-media-placeholder': kind, width: w, height, style: { display: 'block' } }, drawing(kind, { w, h: height }, pagePaint))

export const exportPlaceholder = (kind, box, theme) => h('g', { 'data-media-placeholder': kind }, drawing(kind, box, placeholderPaints[theme]))
