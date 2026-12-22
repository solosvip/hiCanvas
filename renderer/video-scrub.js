// A quick click on the timeline of WebKit's own controls can land on the keyframe before the place
// clicked (#757). On the press they jump roughly there (fastSeek); on the release they jump exactly
// only if the time is not yet the place clicked, and while the rough jump is still on its way the
// time reads as that place. So the page makes that last jump itself: a release that leaves the video
// seeking notes where to, and a video that then ends up elsewhere is set there again. Nothing is
// done while the pointer is down, nor for a place no press on the video sent it to.

// Seconds: a landing this close needs no second jump, one playing on its way from there included.
const near = .25

export function landWherePressed(video) {
  const page = video.ownerDocument
  let target = null, press = null
  const down = () => {
    press = { seeking: video.seeking, time: video.currentTime, earlier: target }
    target = null
  }
  const up = () => {
    if (!press) return
    const { seeking, time, earlier } = press
    press = null
    if (!video.seeking) return
    const now = video.currentTime
    // Sent by this press, or sent again where the one before had sent it: not a seek already on its
    // way, such as a skip button's.
    if (!seeking || now !== time || now === earlier) target = now
  }
  const drop = () => { press = null }
  // A seek somewhere else since (a skip button, the arrow keys, the page's own) wins.
  const seeking = () => { if (target !== null && video.seeking && Math.abs(video.currentTime - target) > near) target = null }
  const seeked = () => {
    if (target === null || press || video.seeking) return
    const place = target
    target = null
    if (Math.abs(video.currentTime - place) > near) video.currentTime = place
  }
  // Before the controls' own listeners, in their shadow tree; the release wherever it happens.
  video.addEventListener('pointerdown', down, true)
  page.addEventListener('pointerup', up, true)
  page.addEventListener('pointercancel', drop, true)
  video.addEventListener('seeking', seeking)
  // In capture, so before the listeners that tell the board where the video is (video.js): told the
  // keyframe first, the board would set the video back there.
  video.addEventListener('seeked', seeked, true)
  return () => {
    target = null
    press = null
    video.removeEventListener('pointerdown', down, true)
    page.removeEventListener('pointerup', up, true)
    page.removeEventListener('pointercancel', drop, true)
    video.removeEventListener('seeking', seeking)
    video.removeEventListener('seeked', seeked, true)
  }
}
