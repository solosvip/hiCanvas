// Legacy readings, 2026-11-30: buttons of 40 that overlap by 4 and a tile 4 inside
// the button. Icons are 16 instead of 15, so they sit on whole pixels. Every value
// is a design token.
const bar = '[data-text-toolbar]'
export const textToolbarStyle = `${bar} {
  position: absolute;
  left: var(--spacing-none);
  top: var(--spacing-none);
  pointer-events: auto;
  user-select: none;
  color: var(--color-text-toolbar-ink);
  background: var(--color-text-toolbar-surface);
  border-radius: var(--radius-text-toolbar);
  box-shadow:
    var(--spacing-none) var(--spacing-text-toolbar-shadow-near-y) var(--spacing-text-toolbar-shadow-near-blur) var(--color-text-toolbar-shadow-near),
    var(--spacing-none) var(--spacing-text-toolbar-shadow-far-y) var(--spacing-text-toolbar-shadow-far-blur) var(--color-text-toolbar-shadow-far),
    inset var(--spacing-none) var(--spacing-none) var(--spacing-none) var(--spacing-text-toolbar-rim) var(--color-text-toolbar-rim);
}
${bar}[hidden], ${bar} [hidden] { display: none !important; }
[data-text-formats], [data-text-link-panel] { display: flex; }
${bar} button {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: var(--spacing-text-toolbar-button);
  height: var(--spacing-text-toolbar-button);
  margin: var(--spacing-none);
  padding: var(--spacing-none);
  color: inherit;
  background: none;
  border: none;
  cursor: pointer;
  outline: none;
}
${bar} button:not(:first-child) { margin-left: calc(var(--spacing-text-toolbar-overlap) * -1); }
${bar} button::after {
  content: '';
  position: absolute;
  inset: var(--spacing-xs);
  border-radius: var(--radius-sm);
  background: var(--color-text-toolbar-tile);
  opacity: 0;
}
${bar} button:hover:not(:disabled)::after, ${bar} button[aria-pressed='true']::after { opacity: 1; }
${bar} button:focus-visible::after { opacity: 1; outline: var(--spacing-overlay-selection-stroke) solid var(--color-primary); }
${bar} button:disabled { color: var(--color-text-toolbar-disabled); cursor: default; }
${bar} svg {
  width: var(--spacing-text-toolbar-icon);
  height: var(--spacing-text-toolbar-icon);
  fill: none;
  stroke: currentColor;
  stroke-width: var(--spacing-text-toolbar-icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
[data-text-link-input] {
  box-sizing: border-box;
  width: var(--spacing-text-toolbar-link-input);
  height: var(--spacing-text-toolbar-button);
  margin: var(--spacing-none) var(--spacing-none) var(--spacing-none) var(--spacing-md);
  padding: var(--spacing-none) var(--spacing-md) var(--spacing-none) var(--spacing-none);
  font-family: var(--font-label-md);
  font-size: var(--text-label-md);
  color: inherit;
  background: none;
  border: none;
  outline: none;
}
[data-text-link-input]::placeholder { color: var(--color-text-toolbar-placeholder); opacity: 1; }
[data-text-link-input][aria-invalid='true'] { color: var(--color-canvas-error); }
::highlight(canvas-text-link-target) { background-color: var(--color-text-link-target); }
`
