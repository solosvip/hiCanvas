// Run inside the measured page (each function is sent as its own source text, so it uses
// nothing from outside). #181: both versions must carry the same video load while measured.

// How many videos the page has, how many show a frame, and how many are playing.
export function readVideos() {
  const videos = [...document.querySelectorAll('video')]
  return { total: videos.length, decoded: videos.filter(video => video.readyState >= 2).length,
    playing: videos.filter(video => !video.paused && !video.ended).length }
}

// Waits until every video shows a frame, then leaves `playing` of them running and pauses
// the rest (legacy starts them all; the new renderer starts one): the ones already running
// are kept first, so the one the new renderer chose stays on; too few running starts more. With
// `playing` null nothing is paused and the page's own count is kept. Playing ones must
// move on, so a stalled video does not pass for a playing one.
export function holdVideos({ expected, playing, timeoutMs = 10000 }) {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const list = () => [...document.querySelectorAll('video')]
  return (async () => {
    const end = performance.now() + timeoutMs
    while (list().length !== expected || list().some(video => video.readyState < 2)) {
      if (performance.now() >= end) throw new Error(`视频没有全部解出画面：应有 ${expected} 条，实有 ${list().length} 条。`)
      await wait(20)
    }
    if (playing === null) await wait(500)
    else {
      const ordered = [...list().filter(video => !video.paused), ...list().filter(video => video.paused)]
      ordered.forEach((video, i) => { if (i >= playing && !video.paused) video.pause() })
      await Promise.all(ordered.slice(0, playing).filter(video => video.paused).map(video => video.play()))
    }
    const want = playing ?? list().filter(video => !video.paused).length
    while (true) {
      const running = list().filter(video => !video.paused && !video.ended)
      const before = running.map(video => video.currentTime)
      await wait(150)
      const moved = running.filter((video, i) => video.currentTime !== before[i]).length
      if (running.length === want && moved === want) return { total: list().length, playing: want }
      if (performance.now() >= end) throw new Error(`在播的视频应为 ${want} 条，实为 ${running.length} 条（${moved} 条在走）。`)
    }
  })()
}
