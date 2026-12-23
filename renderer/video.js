import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { videoSource } from './video-source.js'
import { MediaPlaceholder } from './media-placeholder.js'
import { useRenderWords } from './language.js'
import { playOnSpace } from './video-space.js'
import { drawPausedFrame, retryStuckSeek } from './video-frame.js'
import { landWherePressed } from './video-scrub.js'

export function Video({ scene, shape }) {
  const words = useRenderWords()
  const asset = useValue('video asset', () => scene.store.get(shape.props.assetId), [scene, shape.props.assetId])
  const interacting = useValue('video interaction', () => scene.videoState?.get()?.interactingVideoId === shape.id, [scene, shape.id])
  const playback = useValue('video playback', () => scene.videoState?.get()?.videoPlayback?.[shape.id], [scene, shape.id])
  const src = asset?.type === 'video' ? videoSource(asset.props.src) : null
  const [failed, setFailed] = useState(null), ref = useRef(null), applied = useRef(null)
  // Saved playing/autoplay flags never start playback. A saved progress value
  // is only an initial position; ownership belongs to the editing session.
  const current = playback && playback.assetId === shape.props.assetId ? playback : { time: Number.isFinite(shape.props.time) && shape.props.time >= 0 ? shape.props.time : 0, playing: false }
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const apply = () => {
      if (node.readyState >= 1 && (applied.current?.src !== src || applied.current.time !== current.time)) {
        // A pause-only update must not seek back to an older timeupdate value.
        if (Math.abs(node.currentTime - current.time) > .1) node.currentTime = Math.min(current.time, Number.isFinite(node.duration) ? node.duration : current.time)
        applied.current = { src, time: current.time }
      }
      if (current.playing && node.paused) void node.play().catch(() => {})
      else if (!current.playing && !node.paused) node.pause()
    }
    apply(); node.addEventListener('loadedmetadata', apply)
    return () => node.removeEventListener('loadedmetadata', apply)
  }, [src, current.time, current.playing])
  // A paused video shows its frame in WebKit too, as in Chromium (#661).
  const kept = useRef(current.time)
  kept.current = current.time
  useEffect(() => ref.current ? drawPausedFrame(ref.current, () => kept.current) : undefined, [src])
  // A seek that never finishes leaves it blank: asked once more (#802).
  useEffect(() => ref.current ? retryStuckSeek(ref.current) : undefined, [src])
  // A quick click on WebKit's own timeline lands where it was clicked (#757).
  useEffect(() => ref.current ? landWherePressed(ref.current) : undefined, [src])
  // With its controls showing, Space plays and pauses it in WebKit too (#651).
  useEffect(() => interacting && ref.current ? playOnSpace(ref.current) : undefined, [interacting, src])
  const report = event => scene.onVideoInput?.({ type: 'playback', event: event.type, id: shape.id, assetId: shape.props.assetId, time: event.currentTarget.currentTime, playing: !event.currentTarget.paused })
  const broken = !src || failed === src
  return h('div', { 'data-video-state': broken ? 'missing' : 'ready', ...(interacting && { 'data-canvas-input-owner': 'video' }), style: { position: 'relative', width: shape.props.w, height: shape.props.h, overflow: 'hidden', pointerEvents: interacting ? 'auto' : 'none', background: broken ? undefined : 'var(--color-placeholder-surface)' } },
    broken ? h(MediaPlaceholder, { kind: 'video', label: words.media.videoMissing, w: shape.props.w, h: shape.props.h }) : h('video', {
      key: src, ref, src, muted: true, loop: true, playsInline: true, controls: interacting, preload: 'metadata',
      disablePictureInPicture: true, disableRemotePlayback: true, 'aria-label': shape.props.altText || asset.props.name || words.kinds.video,
      style: { display: 'block', width: '100%', height: '100%', objectFit: 'cover' },
      onError: () => setFailed(src), onPlay: report, onPause: report, onSeeked: report, onTimeUpdate: report,
    }))
}
