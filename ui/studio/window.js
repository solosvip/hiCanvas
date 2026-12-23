import { createElement as h } from 'react'
import { Dialog } from '../kit/index.js'
import { Edges } from './parts.js'
import { Toasts } from './toasts.js'
import { words } from './words.js'

// A window over everything; what is said while it is open is said in it.
export const Window = ({ studio, title, className, shut, children }) =>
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
      onCloseAutoFocus: event => event.preventDefault(),
    },
    children,
    h(Toasts, { studio, inWindow: true }),
    h(Edges),
  )
