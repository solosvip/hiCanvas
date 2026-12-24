// What Playwright's WebKit is told on Linux (webkit-page.mjs): the cloud's machines there have neither a screen nor a
// graphics card, and what the checks look at, pictures of the page and its canvases read back, needs neither (#918).
export const linuxSettings = Object.freeze({
  // The pages are painted by the processor itself: through a graphics library that imitates a card it cost half as much
  // again (#883).
  WEBKIT_SKIA_ENABLE_CPU_RENDERING: '1',
  // What is painted would still be put together on the screen nobody sees, frame by frame, by that library (Mesa), one
  // fifth of all the work there was: it takes every order and carries none out.
  GALLIUM_NOOP: 'true',
  // Scripts are not compiled a second time for speed: a check's pages are closed long before that pays, one tenth.
  JSC_useDFGJIT: '0',
})

// Run in each page before its own scripts: canvases, which that library would draw as well, are drawn by the processor.
export function canvasesByProcessor() {
  for (const kind of [HTMLCanvasElement, OffscreenCanvas]) {
    const { getContext } = kind.prototype
    kind.prototype.getContext = function (type, given) {
      return getContext.call(this, type, type === '2d' ? { ...given, willReadFrequently: true } : given)
    }
  }
}
