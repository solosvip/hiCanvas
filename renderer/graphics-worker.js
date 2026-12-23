// Off the page's own thread, for outline-warm-up.js: one small stroke, read back, so that the page's graphics
// process is up before the page itself has to wait for it. Says whether it is.
let up = false
try {
  const context = new OffscreenCanvas(64, 64).getContext('2d')
  context.fillRect(0, 0, 9, 9)
  up = context.getImageData(0, 0, 1, 1).data[3] === 255
} catch { /* An engine without such a canvas: the page goes on without this. */ }
postMessage(up)
