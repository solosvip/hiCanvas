// A paused board video shows its frame in either engine (#661). Asked only for its metadata
// (preload=metadata), Chromium goes on to draw the frame where the video is; WebKit (the Swift
// shell's) stops there, idle with nothing drawn, and the shape stays blank. Asking such a video
// for where it already is makes WebKit fetch and draw that frame, as a seek does. Only a video in
// that state is asked, once: one still loading, one with a frame, one playing or seeking is left
// alone, so Chromium's (Electron's) are never touched. WebKit fetches the file from the local
// service whether asked or not, so this adds no reading, only the one frame drawn.
const HAVE_METADATA = 1, NETWORK_IDLE = 1

export function drawPausedFrame(video) {
  let asked = false
  const ask = () => {
    if (asked || !video.paused || video.seeking || video.readyState !== HAVE_METADATA || video.networkState !== NETWORK_IDLE) return
    asked = true
    video.currentTime = video.currentTime
  }
  ask()
  video.addEventListener('loadedmetadata', ask)
  video.addEventListener('suspend', ask)
  return () => {
    video.removeEventListener('loadedmetadata', ask)
    video.removeEventListener('suspend', ask)
  }
}
