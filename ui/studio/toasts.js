import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { Button, glyph } from './parts.js'

const icons = { good: CircleCheck, warn: TriangleAlert }
// Short notices, over the dock; while a window is open, in it, for only there can what they offer be pressed.
export function Toasts({ studio, inWindow = false }) {
  const list = useValue('notices', () => (Boolean(studio.ui.dialog.get()) === inWindow ? studio.ui.toasts.get() : null), [studio, inWindow])
  return (
    list &&
    h(
      'div',
      { className: 'st-toasts', 'data-window': inWindow || undefined, role: 'status', 'aria-live': 'polite' },
      list.map(one =>
        h(
          'div',
          { key: one.id, className: 'st-toast', 'data-tone': one.tone, 'data-leaving': one.leaving ? '' : undefined },
          icons[one.tone] && glyph(icons[one.tone], 16),
          h('span', null, one.text),
          one.action &&
            h(
              Button,
              {
                label: one.label,
                tip: false,
                size: 'small',
                onClick: () => {
                  studio.dismiss(one.id)
                  one.action()
                },
              },
              one.label,
            ),
        ),
      ),
    )
  )
}
