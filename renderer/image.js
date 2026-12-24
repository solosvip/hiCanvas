import { createElement as h, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { FittedPicture } from './fitted-picture.js'
import { MediaPlaceholder } from './media-placeholder.js'
import { canCopy, worthCopies } from './picture-copies.js'
import { sharePicture } from './shared-picture.js'
import { useRenderWords } from './language.js'

// The pictures that have loaded once. A picture drawn again in another place (another band of the board,
// ./paint-bands.js) is then put there with its pixels, not a frame or two after.
const loaded = new Set()

export function StaticFrame({ src, alt, width, height, style, onError }) {
  const ref = useRef(null), report = useRef(onError)
  report.current = onError
  useLayoutEffect(() => {
    const canvas = ref.current, [image, letGo] = sharePicture(canvas.ownerDocument, src)
    // Clear immediately on a new source, including while it loads or fails.
    canvas.width = canvas.height = 0
    canvas.dataset.imageStatic = 'loading'
    const draw = () => {
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      // HTML canvas drawImage uses an animation's default/first frame, even
      // when the source element is already playing. This also works for a
      // cross-origin image: painting is allowed; reading/exporting is not used.
      // https://html.spec.whatwg.org/multipage/canvas.html#image-sources-for-2d-rendering-contexts
      // Kept in memory, not on the graphics card: a canvas there is a layer of its own, and a board with one
      // of those on it is drawn magnified and soft when zoomed in (./paint-bands.js).
      canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0)
      canvas.dataset.imageStatic = 'ready'
    }
    const fail = () => report.current?.()
    if (image.complete && image.naturalWidth) draw()
    else {
      image.addEventListener('load', draw)
      image.addEventListener('error', fail)
    }
    return () => {
      image.removeEventListener('load', draw)
      image.removeEventListener('error', fail)
      letGo()
    }
  }, [src])
  return h('canvas', { ref, role: 'img', 'aria-label': alt, 'data-image-static': 'loading', style: { width, height, ...style } })
}

// 2026-11-26, offscreen native input in tldraw 5.1.1 with a synthetic
// 240×180 colour grid: Shift-H/V preserve the box and reflect its pixels.
// Cropping the left edge by 60 stores .25..1 even after a horizontal flip:
// crop coordinates address the already reflected full image, not the bitmap.
export function ImageShape({ scene, props }) {
  const asset = useValue('image asset', () => props.assetId ? scene.store.get(props.assetId) : undefined, [scene, props.assetId])
  const reduceMotion = useValue('image motion', () => scene.reduceMotion?.get() || false, [scene])
  const crop = props.crop, a = crop?.topLeft || { x: 0, y: 0 }, b = crop?.bottomRight || { x: 1, y: 1 }
  const width = props.w / (b.x - a.x), height = props.h / (b.y - a.y)
  const reflected = props.flipX || props.flipY
  const style = { ...(crop && { position: 'absolute', left: -a.x * width, top: -a.y * height }), ...(reflected && { transform: `scale(${props.flipX ? -1 : 1},${props.flipY ? -1 : 1})` }) }
  const source = asset?.props.src, alt = props.altText || '', [failed, setFailed] = useState(null), { media } = useRenderWords()
  const decoding = useMemo(() => loaded.has(source) ? 'sync' : 'async', [source])
  // Nothing to show: the box is drawn as it is, without the picture's crop or turn.
  const missing = !source || failed === source
  if (missing) return h(MediaPlaceholder, { kind: 'image', label: source ? media.imageFailed(alt) : alt || media.imageMissing, w: props.w, h: props.h })
  const picture = { alt, width, height, onError: () => setFailed(source) }
  let image
  if (asset?.props.isAnimated && (reduceMotion || !props.playing)) image = h(StaticFrame, { src: source, style, ...picture })
  else if (scene.pictureScale && canCopy() && worthCopies(asset?.props)) image = h(FittedPicture, {
    scale: scene.pictureScale, source, own: Math.max(asset.props.w, asset.props.h), style, ...picture,
  })
  else image = h('img', { src: source, draggable: false, decoding, onLoad: () => loaded.add(source), ...picture, ...((crop || reflected) && { style }) })
  // The ordinary-image path retains the old element and attributes byte for
  // byte, so enabling crop support does not change its baseline/border pixels.
  // This is document geometry: each radius is half its own viewport axis.
  // A fixed decorative radius would turn non-square legacy crops into pills.
  return crop ? h('div', { 'data-image-crop': '', style: { position: 'relative', width: props.w, height: props.h, overflow: 'hidden', ...(crop.isCircle && { borderRadius: `${props.w / 2}px / ${props.h / 2}px` }) } }, image) : image
}
