import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { AppWindow, Check, Ellipsis, Highlighter, ImagePlus, Link, TriangleAlert } from 'lucide-react'
import { annotationKinds, useAnnotationSend } from '../annotation-send.js'
import { Menu } from '../kit/index.js'
import { useUiText } from '../language.js'
import { Row, Rows } from './menu-parts.js'
import { Button, caret } from './parts.js'

// What the bars over what is chosen have in common (#948).
export const line = key => h('i', { key, className: 'st-line-y' })

// Follows the bar, which follows the board, while it is open.
export const followed = { side: 'bottom', modal: false, updatePositionStrategy: 'always' }

// A button of the bar that says what something is at and opens a menu of the ways it may be.
export const BarMenu = ({ label, now, said, testId, disabled, children }) => h(Menu, {
  ...followed, align: 'start',
  trigger: h(Button, { label, 'aria-label': said, 'data-testid': testId, disabled }, now, caret()),
}, children)

// What does not fit on the bar.
export const More = ({ label, onCloseAutoFocus, opener, children }) => h(Menu, {
  ...followed, align: 'end', onCloseAutoFocus,
  trigger: h(Button, { ref: opener, icon: Ellipsis, label, 'data-testid': 'bar.more' }),
}, children)

// The link of the chosen, where it may carry one: a row that opens the link window once its menu has closed, when
// the keys are back where the editing layer takes it (`after`, from useAfterClose).
export function LinkRow({ interaction, id, after }) {
  const label = useUiText().actions.link
  const has = useValue('studio bar link', () => interaction.getLinks().target === id, [interaction, id])
  return has && h(Rows, null, h(Row, {
    icon: Link, label, 'data-testid': 'bar.link', onPick: () => after.later(() => interaction.link({ type: 'open' })),
  }))
}

const sendIcons = Object.freeze({ edit: Highlighter, html: AppWindow, 'page-edit': Highlighter, 'page-image': ImagePlus, 'slides-edit': Highlighter })

// A row that sends what is chosen with its annotations (annotation-send.js), saying how it goes. It
// stays in its menu, to be seen to the end.
export function SendRow({ kind, id, send }) {
  const { testId, words } = annotationKinds[kind], text = words(useUiText())
  const { status, press } = useAnnotationSend(kind, id, send)
  return h(Row, {
    icon: status === 'sent' ? Check : status === 'error' ? TriangleAlert : sendIcons[kind], label: text[status], stays: true,
    disabled: status === 'sending', onPick: press, 'data-testid': testId, 'data-status': status,
  })
}
