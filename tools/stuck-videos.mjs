// On the cloud's Linux, WebKit now and then (1 page with videos in 40, #899) begins to read a video and never says
// anything of it again, neither its size nor an error, however long one waits. Asked to load it once more it answers in
// a tenth of a second, as it does otherwise. So in the pages and frames a check opens there, a video that has said
// nothing for a second is asked again, until it answers. The app's own WebKit, on a Mac, reads videos by other means and
// was never seen to do this.
//
// Run in the page before any script of its own (webkit-page.mjs): the timers are the page's real ones, whatever a script
// puts in their place later.
export function askStuckVideosAgain() {
  const { setTimeout, clearTimeout } = globalThis, waiting = new WeakMap()
  const watch = ({ target: video }) => {
    if (!(video instanceof HTMLVideoElement)) return
    clearTimeout(waiting.get(video))
    waiting.set(video, setTimeout(() => {
      if (video.readyState === 0 && video.networkState === HTMLMediaElement.NETWORK_LOADING) video.load()
    }, 1000))
  }
  document.addEventListener('loadstart', watch, true)
  // One on no page, where a file's size is read (src/new-editor/video-file.js), tells nobody but itself.
  const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')
  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    ...src,
    set(value) {
      this.addEventListener('loadstart', watch)
      src.set.call(this, value)
    },
  })
}
