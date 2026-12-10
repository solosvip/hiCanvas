// Space on a board video whose controls are showing plays or pauses it, in either engine (#651).
// Chromium's own controls do that; WebKit's (the Swift shell's) do nothing. So the press is left to
// the engine first, and only one that changed nothing is answered here: the video still as it was,
// no button of its controls pressed (their click reaches the video), its sound untouched. The answer
// comes after the release, when a button of the controls would have answered too.
const changes = ['play', 'pause', 'click', 'volumechange', 'seeking']

export function playOnSpace(video, later = callback => setTimeout(callback)) {
  let press = null
  const changed = () => { if (press) press.changed = true }
  const plain = event => event.key === ' ' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
  const down = event => {
    if (!plain(event) || event.repeat) return
    press = { paused: video.paused, muted: video.muted, volume: video.volume, changed: false }
  }
  const up = event => {
    if (!plain(event) || !press) return
    const pressed = press
    later(() => {
      if (press !== pressed) return
      press = null
      if (pressed.changed || video.paused !== pressed.paused || video.muted !== pressed.muted || video.volume !== pressed.volume) return
      if (video.paused) void video.play().catch(() => {})
      else video.pause()
    })
  }
  video.addEventListener('keydown', down)
  video.addEventListener('keyup', up)
  for (const type of changes) video.addEventListener(type, changed)
  return () => {
    press = null
    video.removeEventListener('keydown', down)
    video.removeEventListener('keyup', up)
    for (const type of changes) video.removeEventListener(type, changed)
  }
}
