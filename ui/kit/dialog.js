import { createElement as h } from 'react'
import { Dialog as D } from 'radix-ui'
import { X } from 'lucide-react'
import { Icon } from './icon.js'
import { usePortalContainer } from './portal.js'

// A dialog in the middle of the window over a dimmed board (#437): a title bar with a close
// button, which takes the focus when it opens, and a body that scrolls. The close button has
// no hint, as in the old one, so one Escape closes the dialog even from the keyboard. A body
// that `scrolls` is next for Tab, to be scrolled by the keys, as the browser lets the old one's
// (#459); the close button keeps the old one's test id.
export function Dialog({ open, onOpenChange, title, closeLabel, className, bodyClassName, scrolls = false, children }) {
  const container = usePortalContainer()
  return h(D.Root, { open, onOpenChange },
    h(D.Portal, { container },
      h(D.Overlay, { className: 'ui-dialog-overlay' },
        h(D.Content, { className: className ? `ui-dialog ${className}` : 'ui-dialog', 'aria-describedby': undefined },
          h('div', { className: 'ui-dialog-header' },
            h(D.Title, { className: 'ui-dialog-title' }, title),
            h(D.Close, { className: 'ui-button', 'aria-label': closeLabel, 'data-testid': 'dialog.close' }, h(Icon, { icon: X, small: true }))),
          h('div', { className: bodyClassName ? `ui-dialog-body ${bodyClassName}` : 'ui-dialog-body', ...scrolls && { tabIndex: 0 } }, children)))))
}
