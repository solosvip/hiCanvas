import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny'
import { waitForFilmTask } from './film-frame-ready.js'
import { contentAbort, contentError } from './words.js'

function position(value, space) {
  if (value?.endsWith('%')) return parseFloat(value) / 100 * space
  if (value?.endsWith('px')) return parseFloat(value)
  if (value === 'left' || value === 'top') return 0
  if (value === 'right' || value === 'bottom') return space
  return space / 2
}

// Mirrors object-fit before HTML capture; never asks <video> to play or decode.
export function drawFittedVideo(sample, canvas, style, pixelRatio = 1) {
  const width = canvas.width / pixelRatio, height = canvas.height / pixelRatio
  const sw = sample.displayWidth, sh = sample.displayHeight
  const fit = style.objectFit
  let dw = width, dh = height
  if (fit !== 'fill') {
    const scale = fit === 'cover' ? Math.max(width / sw, height / sh)
      : fit === 'none' ? 1 : fit === 'scale-down' ? Math.min(1, width / sw, height / sh) : Math.min(width / sw, height / sh)
    dw = sw * scale; dh = sh * scale
  }
  const offsets = (style.objectPosition || '50% 50%').split(/\s+/)
  sample.draw(canvas.getContext('2d'), position(offsets[0], width - dw) * pixelRatio,
    position(offsets[1] || '50%', height - dh) * pixelRatio, dw * pixelRatio, dh * pixelRatio)
}

// On a busy machine the decoder the system has just given falls over now and then (EncodingError, 「Decoder
// failure」 in WebKit), or it has none to give (NotSupportedError). Every frame is decoded by one of its own
// (getSample), so the same frame is asked for again, resting this long in between (milliseconds) (#931).
const RESTS = [100, 500]
const LOST = ['EncodingError', 'NotSupportedError']

export async function decodeFrame(sink, seconds, cancelled, rests = RESTS) {
  for (let times = 0; ; times++) {
    let sample, failure
    try {
      sample = await sink.getSample(seconds)
    } catch (error) {
      failure = error
    }
    if (cancelled()) {
      sample?.close()
      throw contentAbort('film.cancelled')
    }
    if (!failure) return sample
    if (!LOST.includes(failure.name)) throw failure
    if (times === rests.length) throw contentError('film.videoDecoderLost')
    await new Promise(done => setTimeout(done, rests[times]))
  }
}

export function createFilmVideoFrames(options = {}) {
  const sources = new Map()
  const pixelRatio = options.pixelRatio ?? 1
  let disposed = false
  async function sourceFor(video,active) {
    const url = video.currentSrc || video.src || video.querySelector('source')?.src
    if (!url || video.srcObject) throw contentError('film.videoUnreadable')
    if (!sources.has(url)) {
      const record = { input: null }
      record.ready = (async () => {
        const response = await fetch(url, { signal: active.signal })
        if (!response.ok) throw contentError('film.videoReadFailed')
        if (disposed) throw contentAbort('film.cancelled')
        const blob = await response.blob()
        if (disposed) throw contentAbort('film.cancelled')
        record.input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
        const track = await record.input.getPrimaryVideoTrack()
        if (!track || !await track.canDecode()) throw contentError('film.videoUndecodable')
        return { sink: new VideoSampleSink(track), duration: await track.computeDuration() }
      })()
      sources.set(url, record)
    }
    return waitForFilmTask(sources.get(url).ready, { ...active, step: 'videoReady' })
  }
  return {
    async render(doc,renderOptions={}) {
      const active={...options,...renderOptions}
      const frames = new Map()
      try {
        // Validate even hidden new nodes. Process the declared set in its stable
        // order: seek may reorder existing DOM nodes to change their stacking.
        const videos=Array.from(doc.querySelectorAll('video'),video=>({video,media:active.mediaIndex?.(video)}))
        if(active.mediaIndex)videos.sort((a,b)=>a.media-b.media)
        for (const {video,media} of videos) {
          const style = doc.defaultView.getComputedStyle(video)
          if (style.display === 'none' || style.visibility === 'hidden') continue
          active.onStage?.('video-source',media)
          const { sink, duration } = await sourceFor(video,active)
          if (disposed) throw contentAbort('film.cancelled')
          const seconds = video.loop ? video.currentTime % duration : video.currentTime
          active.onStage?.('video-decode',media)
          const decoding = decodeFrame(sink, Math.max(0, Math.min(seconds, duration - 0.000001)),
            () => disposed || active.signal?.aborted)
          const sample = await waitForFilmTask(decoding,
            { ...active, step: 'videoFrame' })
          if (!sample) throw contentError('film.videoFrameMissing')
          try {
            // Mediabunny checks the context's realm. Decode/draw in the host
            // realm, then copy the bitmap into the iframe capture clone.
            const canvas = document.createElement('canvas')
            canvas.width = Math.max(1, Math.round((video.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)) * pixelRatio))
            canvas.height = Math.max(1, Math.round((video.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) * pixelRatio))
            drawFittedVideo(sample, canvas, style, pixelRatio)
            frames.set(video, canvas)
          } finally { sample.close() }
        }
        return frames
      } catch (error) {
        for (const canvas of frames.values()) canvas.width = canvas.height = 0
        throw error
      }
    },
    dispose() {
      disposed = true
      for (const record of sources.values()) record.input?.dispose()
      sources.clear()
    }
  }
}
