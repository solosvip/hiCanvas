import { createElement as h } from 'react'
import { Dialog as D } from 'radix-ui'
import { X } from 'lucide-react'
import { Icon } from './icon.js'
import { usePortalContainer } from './portal.js'

// A dialog in the middle of the window over a dimmed board (#437): a title bar with a close
// button, which takes the focus when it opens, and a body that scrolls. The close button has
// no hint, as in the old one, so one Escape closes the dialog even from the keyboard. A body
// that `scrolls` is next for Tab, to be scrolled by the keys, as the browser lets the old one's
// (#459); the close button keeps the old one's test id. A short dialog of a few fields draws no line
// under its title (`line: false`, as the old 编辑链接's), its buttons in a `footer` row at the
// bottom right; where the focus goes on opening and closing is the dialog's to say
// (`onOpenAutoFocus`, `onCloseAutoFocus`, as Radix's), and whether an Escape is its own or that of
// something in it (`onEscapeKeyDown`, as Radix's: heard first, prevented it stays open).
export function Dialog({
  open, onOpenChange, title, closeLabel, className, bodyClassName, scrolls = false, line = true, footer,
  onOpenAutoFocus, onCloseAutoFocus, onEscapeKeyDown, children,
}) {
  const container = usePortalContainer()
  const names = ['ui-dialog', !line && 'ui-dialog-lineless', className].filter(Boolean).join(' ')
  return h(D.Root, { open, onOpenChange },
    h(D.Portal, { container },
      h(D.Overlay, { className: 'ui-dialog-overlay' },
        h(D.Content, { className: names, 'aria-describedby': undefined, onOpenAutoFocus, onCloseAutoFocus, onEscapeKeyDown },
          h('div', { className: 'ui-dialog-header' },
            h(D.Title, { className: 'ui-dialog-title' }, title),
            h(D.Close, { className: 'ui-button', 'aria-label': closeLabel, 'data-testid': 'dialog.close' }, h(Icon, { icon: X, small: true }))),
          h('div', { className: bodyClassName ? `ui-dialog-body ${bodyClassName}` : 'ui-dialog-body', ...scrolls && { tabIndex: 0 } }, children),
          footer && h('div', { className: 'ui-dialog-footer' }, footer)))))
}
