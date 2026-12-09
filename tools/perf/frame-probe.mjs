// Shared frame clock, zoom sampling and input coverage for both page observers. A frame after
// the gesture's first pointer or wheel input that got none of its own has nothing new to draw;
// such frames are counted so input falling behind the frame clock is not read as slow drawing.
export function startFrames() {
  const capture = { start: performance.now(), times: [], active: true, zoomRange: { min: Infinity, max: -Infinity }, inputs: 0, began: false, withoutInput: 0 }
  window.__hiCanvasPerfCapture = capture
  capture.input = () => { capture.inputs++; capture.began = true }
  for (const type of ['pointermove', 'wheel']) window.addEventListener(type, capture.input, { capture: true, passive: true })
  function tick(time) {
    if (!capture.active) return
    capture.times.push(time)
    if (capture.began && !capture.inputs) capture.withoutInput++
    capture.inputs = 0
    const z = window.__hiCanvasPerfCamera().z
    capture.zoomRange.min = Math.min(capture.zoomRange.min, z)
    capture.zoomRange.max = Math.max(capture.zoomRange.max, z)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

export function stopFrames() {
  const capture = window.__hiCanvasPerfCapture
  capture.active = false
  for (const type of ['pointermove', 'wheel']) window.removeEventListener(type, capture.input, { capture: true })
  return { start: capture.start, end: performance.now(), times: capture.times, zoomRange: capture.zoomRange, withoutInput: capture.withoutInput }
}

// Runs in Node on stopFrames' result. Two frames at the gesture's edges plus 3% of the rest may go
// without new input (a stalled sender); more, and the sample measured the input cadence (#188).
export function assertInputCoverage(name, frames) {
  if (!(frames.withoutInput <= 2 + frames.times.length * .03)) {
    throw new Error(`${name}有${frames.withoutInput}/${frames.times.length}帧没收到新输入，测到的是输入节拍而不是绘制，样本作废。`)
  }
}
