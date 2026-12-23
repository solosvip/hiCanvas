import { createElement as h } from 'react'
import { Dialog } from '../kit/index.js'
import { Edges } from './parts.js'
import { Toasts } from './toasts.js'
import { words } from './words.js'

// A window over everything; what is said while it is open is said in it. `first`: what has the keys to begin with.
export const Window = ({ studio, title, className, shut, first = '.st-scroll', children }) =>
  h(
    Dialog,
    {
      open: true,
      onOpenChange: next => {
        if (!next) shut()
      },
      title,
      closeLabel: words.close,
      className,
      bodyClassName: 'st-scroll',
      onOpenAutoFocus: event => {
        const node = event.target.querySelector(first)
        if (!node) return
        event.preventDefault()
        if (node.matches('.st-scroll')) node.tabIndex = -1
        node.focus({ preventScroll: true })
      },
      onCloseAutoFocus: event => event.preventDefault(),
    },
    children,
    h(Toasts, { studio, inWindow: true }),
    h(Edges),
  )
