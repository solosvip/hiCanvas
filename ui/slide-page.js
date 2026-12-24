import { createElement as h } from 'react'
import { useUiText } from './language.js'
import { useSlideFit } from './slide-fit.js'

// One page of a slide set in the default interface's show (#447), filling this box as ./slide-fit.js fits it.
export function SlidePage({ media, id, w, h: height, title, className, onUnhandledClick = null }) {
  const loading = useUiText().slidesShow.loading
  const { box, place, style } = useSlideFit({ media, id, w, h: height, title, loading, onUnhandledClick })
  return h('span', { ref: box, className: `ui-show-page ${className}` }, style && h('span', { ref: place, className: 'ui-show-page-canvas', style }))
}
