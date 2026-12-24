// What Playwright's WebKit is told on Linux (webkit-page.mjs): the cloud's machines there have neither a screen nor a
// graphics card, and what the checks look at, pictures of the page and its canvases read back, needs neither (#918).
const noTextures = ['EXT_texture_format_BGRA8888', 'APPLE_texture_format_BGRA8888', 'EXT_read_format_bgra', 'EXT_bgra']
export const linuxSettings = Object.freeze({
  // The pages are painted by the processor itself: through a graphics library that imitates a card it cost half as much
  // again (#883).
  WEBKIT_SKIA_ENABLE_CPU_RENDERING: '1',
  // What is painted would still be put together on the screen nobody sees, frame by frame, by that library (Mesa), one
  // fifth of all the work there was: it takes every order and carries none out.
  GALLIUM_NOOP: 'true',
  // Canvases and the bitmaps made of pictures are kept in that library's textures, and would come out empty. Without the
  // kind of texture they need WebKit has the processor draw them, which is quicker too. The frames go on.
  MESA_GLES_VERSION_OVERRIDE: '2.0',
  MESA_EXTENSION_OVERRIDE: noTextures.map(name => `-GL_${name}`).join(' '),
  // Scripts are not compiled a second time for speed: a check's pages are closed long before that pays, one tenth.
  JSC_useDFGJIT: '0',
})
