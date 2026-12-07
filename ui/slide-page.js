import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useUiText } from './language.js'

// One page of a slide set in its show (#447): the page at its own size `w` by `h`, scaled down or up
// to fit inside this box and centred in it, as the old one's. The host draws the page into it
// (`media.slidePage(place, { id, title, onUnhandledClick, loading })`, the board's own picture or page)
// and is told when its name or what a press on it does changes.
export function SlidePage({ media, id, w, h: height, title, className, onUnhandledClick = null }) {
  const loading = useUiText().slidesShow.loading
  const box = useRef(null), place = useRef(null), drawn = useRef(null)
  const [size, setSize] = useState(null)
  useLayoutEffect(() => {
    const element = box.current, view = element.ownerDocument.defaultView
    const measure = () => {
      const { width, height: tall } = element.getBoundingClientRect()
      setSize(now => now?.w === width && now?.h === tall ? now : { w: width, h: tall })
    }
    measure()
    if (!view.ResizeObserver) return undefined
    const watch = new view.ResizeObserver(measure)
    watch.observe(element)
    return () => watch.disconnect()
  }, [])
  const scale = size ? Math.min(size.w / w, size.h / height) : 0
  const shown = scale > 0
  useEffect(() => {
    if (!shown) return undefined
    const page = media.slidePage(place.current, { id, title, onUnhandledClick, loading })
    drawn.current = page
    return () => { drawn.current = null; page.unmount() }
  }, [media, id, shown, loading])
  useEffect(() => { drawn.current?.update({ title, onUnhandledClick }) }, [title, onUnhandledClick])
  return h('span', { ref: box, className: `ui-show-page ${className}` }, shown && h('span', {
    ref: place, className: 'ui-show-page-canvas',
    style: { width: w, height, left: (size.w - w * scale) / 2, top: (size.h - height * scale) / 2, transform: `scale(${scale})` },
  }))
}
