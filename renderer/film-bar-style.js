import { filmBarBreakpoint } from './text-tokens.js'

// The play bar under a film (#510), as the old app's on 2026-12-06: a card the film's width, 8 below
// it, its buttons 30 by 32 with an 18 icon, the progress taking what is left, the time in small
// figures of one width; the buttons greyed by opacity, the progress as the browser greys it. A window
// no wider than the breakpoint leaves the time out and closes the gaps up, as the old one's. In the
// dark it turns dark, where the old one's stays white (an intentional difference, as the dark 导出
// menu's); a button reached by Tab is ringed, where the old one's shows nothing, and one that has the
// focus from a press (film-bar.js) is not. Every value is a design token.
const bar = '[data-film-bar]'
const barStyle = `${bar} {
  position: absolute;
  top: calc(100% + var(--spacing-film-bar-offset));
  left: var(--spacing-none);
  box-sizing: border-box;
  width: 100%;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--spacing-film-bar-gap);
  padding: var(--spacing-film-bar-padding-y) var(--spacing-film-bar-padding-x);
  border: var(--spacing-film-bar-border) solid var(--color-film-bar-border);
  border-radius: var(--radius-md);
  background: var(--color-film-bar-surface);
  box-shadow: var(--spacing-none) var(--spacing-film-bar-shadow-y) var(--spacing-film-bar-shadow-blur) var(--spacing-none) var(--color-film-bar-shadow);
  color: var(--color-film-bar-ink);
  color-scheme: light;
  font-family: var(--font-film-bar-time);
  pointer-events: auto;
  user-select: none;
}
[data-canvas-theme="dark"] ${bar} { color-scheme: dark; }
${bar} button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: var(--spacing-film-bar-button-width);
  height: var(--spacing-film-bar-button-height);
  margin: var(--spacing-none);
  padding: var(--spacing-none);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  cursor: pointer;
  outline: none;
}
${bar} button:hover { background: var(--color-film-bar-hover); }
${bar} button:focus-visible:not([data-film-pressed]) { outline: var(--spacing-overlay-selection-stroke) solid var(--color-primary); }
${bar} button:disabled { opacity: var(--opacity-film-bar-disabled); cursor: default; }
${bar} svg { width: var(--spacing-film-bar-icon); height: var(--spacing-film-bar-icon); }
[data-film-progress] {
  flex: 1;
  min-width: var(--spacing-film-bar-progress-min);
  width: var(--spacing-film-bar-progress-width);
  accent-color: var(--color-film-bar-progress);
  cursor: pointer;
  outline: none;
}
[data-film-time] { font-size: var(--text-film-bar-time); font-variant-numeric: tabular-nums; white-space: nowrap; }
[data-film-error] {
  flex-basis: 100%;
  max-width: var(--spacing-film-bar-error-width);
  color: var(--color-film-bar-error);
  font-size: var(--text-film-bar-time);
}
@media (max-width: ${filmBarBreakpoint}px) {
  [data-film-time] { display: none; }
  ${bar} { gap: var(--spacing-film-bar-gap-narrow); }
}
`

// In the dark the progress is drawn here, the browser's own being a near-white track on the dark card:
// the same 16 high, an 8 track and a 15 thumb (drawn inside a 16 box, which the browser centres
// on whole pixels where it would set a 15 one half a pixel low; inset by padding, as a border that
// thin is rounded up to a whole pixel), the part not yet played a quiet line as the dark sliders of
// the interface (ui-slider-line-dark), the played part up to the thumb's centre (--film-progress,
// 0 to 1, set by the bar), greyed by opacity as the buttons.
const dark = `[data-canvas-theme="dark"] [data-film-progress]`
const played = 'calc(var(--spacing-film-bar-thumb) / 2 + (100% - var(--spacing-film-bar-thumb)) * var(--film-progress, 0))'
export const filmBarStyle = `${barStyle}
${dark} { appearance: none; height: var(--spacing-film-bar-range); background: transparent; }
${dark}::-webkit-slider-runnable-track {
  height: var(--spacing-film-bar-track);
  border-radius: var(--radius-full);
  background: linear-gradient(to right, var(--color-film-bar-progress) ${played}, var(--color-film-bar-track) ${played});
}
${dark}::-webkit-slider-thumb {
  appearance: none;
  box-sizing: border-box;
  width: var(--spacing-film-bar-range);
  height: var(--spacing-film-bar-range);
  margin-top: calc((var(--spacing-film-bar-track) - var(--spacing-film-bar-range)) / 2);
  padding: calc((var(--spacing-film-bar-range) - var(--spacing-film-bar-thumb)) / 2);
  border: none;
  border-radius: var(--radius-full);
  background: var(--color-film-bar-progress) content-box;
}
${dark}:disabled { opacity: var(--opacity-film-bar-disabled); }
`
