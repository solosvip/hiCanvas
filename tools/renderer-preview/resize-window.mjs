// Resizes an offscreen window and waits for its first frame in the new shape. Until then
// the window still holds the frame of the old size, and on Linux a capture in between
// fails now and then with UnknownVizError (#316); the page's own requestAnimationFrame
// does not wait for that frame. The shape is compared, not the size, since the frame is
// in device pixels.
export function resizeWindow(window, width, height, timeout = 5000) {
  const contents = window.webContents
  return new Promise((resolve, reject) => {
    const painted = (_event, _dirty, image) => {
      const size = image.getSize()
      if (Math.abs(size.width * height - size.height * width) > size.width + size.height) return
      clearTimeout(timer); contents.off('paint', painted); resolve()
    }
    const timer = setTimeout(() => { contents.off('paint', painted); reject(new Error(`窗口改成 ${width}×${height} 后 ${timeout} 毫秒内没画出新尺寸的画面。`)) }, timeout)
    contents.on('paint', painted)
    window.setContentSize(width, height)
    contents.invalidate()
  })
}
