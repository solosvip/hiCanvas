import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// A slide set's page at its own size `w` by `h`, scaled down or up to fit inside a box and centred in it, as the old
// one's (#447); both interfaces' shows draw with it. The host draws the page into the place (`media.slidePage(place,
// { id, title, onUnhandledClick, loading })`, the board's own picture or page) and is told when its name, what a press
// on it does or its words (another 界面语言) change. `box` goes on what it fits in, `place` on where it is drawn, with
// `style`, which is null until the box is measured.
export function useSlideFit({ media, id, w, h: height, title, loading, onUnhandledClick = null }) {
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
  // Drawn again only for another page; its name, what a press does and its words change through update.
  useEffect(() => {
    if (!shown) return undefined
    const page = media.slidePage(place.current, { id, title, onUnhandledClick, loading })
    drawn.current = page
    return () => { drawn.current = null; page.unmount() }
  }, [media, id, shown])
  useEffect(() => { drawn.current?.update({ title, onUnhandledClick, loading }) }, [title, onUnhandledClick, loading])
  const style = shown ? { width: w, height, left: (size.w - w * scale) / 2, top: (size.h - height * scale) / 2, transform: `scale(${scale})` } : null
  return { box, place, style }
}
