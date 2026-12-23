import { createElement as h } from 'react';
import { renderFault } from './words.js'
const style = Object.freeze({
  position: 'absolute',
  left: 'var(--spacing-none)',
  top: 'var(--spacing-none)',
  transformOrigin: '0 0',
  pointerEvents: 'none'
});
// A line 1.5 pixels wide, centred. WebKit paints a box in whole pixels (one 1.5 high is painted 2 high, and
// -50% of it is 1), so the box is made four times as high as the line and scaled down to it.
const thickness = 'var(--spacing-overlay-outline-stroke)', boxHeight = `calc(${thickness} * 4)`;
const centred = `translateY(calc(${thickness} / -2)) scaleY(.25)`;
const point = p => {
  if (!p || ![p.x, p.y].every(Number.isFinite)) throw renderFault('overlays', 'Snap guides need finite canvas coordinates.');
  return Object.freeze({
    x: p.x,
    y: p.y
  });
};
export function checkedSnapGuides(item) {
  const b = item.bounds;
  if (!b || ![b.x, b.y, b.w, b.h].every(Number.isFinite) || b.w < 0 || b.h < 0 || !Array.isArray(item.lines)) {
    throw renderFault('overlays', 'Snap guides need valid bounds and a list of segments.');
  }
  const lines = item.lines.map(line => {
    if (!line || !Array.isArray(line.points) || line.ticks !== undefined && !Array.isArray(line.ticks)
      || line.gap !== undefined && typeof line.gap !== 'boolean') throw renderFault('overlays', 'Snap guides need lists of anchors and ticks.');
    const start = point(line.start), end = point(line.end);
    if (!Number.isFinite(Math.hypot(end.x - start.x, end.y - start.y))) throw renderFault('overlays', 'A snap guide needs a finite length.');
    return Object.freeze({
      start,
      end,
      points: Object.freeze(line.points.map(point)),
      ticks: Object.freeze((line.ticks || []).map(point)),
      gap: Boolean(line.gap)
    });
  });
  return Object.freeze({
    kind: 'snap-guides',
    bounds: Object.freeze({
      ...b
    }),
    lines: Object.freeze(lines)
  });
}
// Drawn at the size it shows, in a layer of its own: the overlays are scaled by the camera, and what WebKit
// paints into a layer under that scale is a drawing at 100% magnified, a soft band for a line (#846).
export function SnapGuides({
  item,
  zoom
}) {
  const marks = new Map();
  for (const line of item.lines) for (const p of line.points) marks.set(`${p.x}:${p.y}`, p);
  const bar = (key, angle) => h('div', {
    key,
    style: {
      ...style,
      width: 'var(--spacing-xs)',
      height: boxHeight,
      backgroundColor: 'var(--color-error)',
      transform: `rotate(${angle}rad) translateX(-50%) ${centred}`
    }
  });
  return h('div', {
    'data-overlay-kind': 'snap-guides',
    style: {
      ...style,
      transform: `translate3d(0,0,0) scale(${1 / zoom})`
    }
  }, item.lines.map((line, i) => {
    const dx = line.end.x - line.start.x,
      dy = line.end.y - line.start.y,
      angle = Math.atan2(dy, dx);
    return h('div', {
      key: i,
      style,
      'data-snap-measurement': line.gap || undefined
    }, h('div', {
      'data-snap-guide': '',
      style: {
        ...style,
        width: Math.hypot(dx, dy) * zoom,
        height: boxHeight,
        backgroundColor: 'var(--color-error)',
        transform: `translate(${line.start.x * zoom}px,${line.start.y * zoom}px) rotate(${angle}rad) ${centred}`
      }
    }), (line.ticks || []).map((p, n) => h('div', {
      key: n,
      'data-snap-tick': '',
      style: {
        ...style,
        transform: `translate(${p.x * zoom}px,${p.y * zoom}px)`
      }
    }, bar('tick', angle + Math.PI / 2))));
  }), [...marks.values()].map((p, i) => h('div', {
    key: `mark:${i}`,
    'data-snap-marker': '',
    style: {
      ...style,
      transform: `translate(${p.x * zoom}px,${p.y * zoom}px)`
    }
  }, bar('a', Math.PI / 4), bar('b', -Math.PI / 4))));
}
