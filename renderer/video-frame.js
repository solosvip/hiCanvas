// A paused board video shows its frame in either engine (#661). Asked only for its metadata
// (preload=metadata), Chromium goes on to draw the frame where the video is; WebKit (the Swift
// shell's) stops there, idle with nothing drawn, and the shape stays blank. Asking such a video
// for where it already is makes WebKit fetch and draw that frame, as a seek does. Only a video in
// that state is asked, once: one still loading, one with a frame, one playing or seeking is left
// alone, so Chromium's are never touched. WebKit fetches the file from the local
// service whether asked or not, so this adds no reading, only the one frame drawn.
// `place` says where the board keeps the video (#802): asked for there at once, so it is sent once.
// WebKit can report it has stopped loading before it reports the metadata, and asking for where it
// was then would send it there and, a moment later, on to the kept place.
const HAVE_METADATA = 1, HAVE_FUTURE_DATA = 3, NETWORK_IDLE = 1
// Seconds apart are a different place; closer than this the video is already there.
const there = .1

export function drawPausedFrame(video, place) {
  let asked = false
  const ask = () => {
    if (asked || !video.paused || video.seeking || video.readyState !== HAVE_METADATA || video.networkState !== NETWORK_IDLE) return
    asked = true
    const now = video.currentTime, kept = place?.() ?? now
    const end = Number.isFinite(video.duration) ? video.duration : kept
    video.currentTime = Math.abs(kept - now) > there ? Math.min(kept, end) : now
  }
  ask()
  video.addEventListener('loadedmetadata', ask)
  video.addEventListener('suspend', ask)
  return () => {
    video.removeEventListener('loadedmetadata', ask)
    video.removeEventListener('suspend', ask)
  }
}

// A seek of a paused video can stay under way for ever, the shape blank (#802: seen once, its data
// all there). One still going after `wait` with nothing left to wait for, the data there or loading
// stopped, is asked for again, once for each place.
export function retryStuckSeek(video, { wait = 3000, later = setTimeout, forget = clearTimeout } = {}) {
  let timer = null, retried = null
  const arm = () => { timer ??= later(look, wait) }
  const look = () => {
    timer = null
    if (!video.seeking || video.error || video.currentTime === retried) return
    // Playing, or still being read: not stuck as far as one can tell. Looked at again later.
    if (!video.paused || video.readyState < HAVE_FUTURE_DATA && video.networkState !== NETWORK_IDLE) return arm()
    retried = video.currentTime
    video.currentTime = retried
  }
  const done = () => {
    forget(timer)
    timer = null
    retried = null
  }
  video.addEventListener('seeking', arm)
  video.addEventListener('seeked', done)
  if (video.seeking) arm()
  return () => {
    done()
    video.removeEventListener('seeking', arm)
    video.removeEventListener('seeked', done)
  }
}
