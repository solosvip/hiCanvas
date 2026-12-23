import { filmBarBreakpoint } from './text-tokens.js'

// The play bar under a film (#510), as the old app's on 2026-12-06: a card the film's width, 8 below
// it, its buttons 30 by 32 with an 18 icon, the progress taking what is left, the time in small
// figures of one width; the buttons greyed by opacity, the progress greyed as the old one's. A window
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

// The progress is drawn here in both themes: the browser's own is, on a Mac's WebKit, a white knob that can
// hardly be seen on the white card (#815). As the old app's (measured 2026-12-06): 16 high, an 8 track
// with a 1 edge and a 15 thumb (its box 15 wide, so it travels as the old one's, and 16 high, which
// the browser centres on whole pixels where it would set a 15 one half a pixel low; inset by padding,
// as a border that thin is rounded up to a whole pixel), the played part up to the thumb's centre
// (--film-progress, 0 to 1, set by the bar);
// one that cannot be dragged is grey. In the dark the part not yet played is a quiet line with no edge,
// as the dark sliders of the interface (ui-slider-line-dark), and greyed by opacity as the buttons.
const progress = '[data-film-progress]', dark = `[data-canvas-theme="dark"] ${progress}`
const played = 'calc(var(--spacing-film-bar-thumb) / 2 + (100% - var(--spacing-film-bar-thumb)) * var(--film-progress, 0))'
const upTo = (before, after) => `linear-gradient(to right, var(${before}) ${played}, var(${after}) ${played})`
const progressStyle = `${progress} {
  flex: 1;
  min-width: var(--spacing-film-bar-progress-min);
  width: var(--spacing-film-bar-progress-width);
  height: var(--spacing-film-bar-range);
  appearance: none;
  background: transparent;
  accent-color: var(--color-film-bar-progress);
  cursor: pointer;
  outline: none;
  --film-played: var(--color-film-bar-progress);
  --film-played-edge: var(--color-film-bar-progress-edge);
  --film-track: var(--color-film-bar-track);
  --film-edge: var(--color-film-bar-track-edge);
}
${progress}:disabled {
  --film-played: var(--color-film-bar-thumb-disabled);
  --film-played-edge: var(--color-film-bar-track-edge-disabled);
  --film-track: var(--color-film-bar-track-disabled);
  --film-edge: var(--color-film-bar-track-edge-disabled);
}
${progress}::-webkit-slider-runnable-track {
  box-sizing: border-box;
  height: var(--spacing-film-bar-track);
  border: var(--spacing-film-bar-track-edge) solid transparent;
  border-radius: var(--radius-full);
  background: ${upTo('--film-played', '--film-track')} padding-box, ${upTo('--film-played-edge', '--film-edge')} border-box;
}
${progress}::-webkit-slider-thumb {
  appearance: none;
  box-sizing: border-box;
  width: var(--spacing-film-bar-thumb);
  height: var(--spacing-film-bar-range);
  margin-top: calc((var(--spacing-film-bar-track) - var(--spacing-film-bar-range)) / 2 - var(--spacing-film-bar-track-edge));
  padding: calc((var(--spacing-film-bar-range) - var(--spacing-film-bar-thumb)) / 2) var(--spacing-none);
  border: none;
  border-radius: 50%;
  background: var(--film-played) content-box;
  /* The browser keeps the thumb inside the track's edge, a pixel short at each end: put back. */
  transform: translateX(calc((var(--film-progress, 0) * 2 - 1) * var(--spacing-film-bar-track-edge)));
}
${dark} {
  --film-played: var(--color-film-bar-progress);
  --film-track: var(--color-film-bar-track-dark);
}
${dark}::-webkit-slider-runnable-track { border: none; background: ${upTo('--film-played', '--film-track')}; }
${dark}::-webkit-slider-thumb { margin-top: calc((var(--spacing-film-bar-track) - var(--spacing-film-bar-range)) / 2); transform: none; }
${dark}:disabled { opacity: var(--opacity-film-bar-disabled); }
`
export const filmBarStyle = `${barStyle}${progressStyle}`
