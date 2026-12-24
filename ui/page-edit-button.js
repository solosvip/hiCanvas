import { createElement as h } from 'react'
import { Check, Type } from 'lucide-react'
import { Icon, IconButton } from './kit/index.js'
import { useUiText } from './language.js'
import { usePageEdit } from './page-edit.js'

// 编辑文本 on a chosen web page or film, and 完成编辑 alone while its words are edited (#443), as the
// old one's on 2026-12-05: an icon and its name. 完成编辑 is alone in the order of Tab, as the old
// one's. Pressing it does not end the editing first, as a press anywhere else off the board does
// (data-embed-action). What it does: page-edit.js.
export function PageEditButton({ chosen, media }) {
  const text = useUiText().pageEdit
  const { status, press, name, label } = usePageEdit(chosen, media, text)
  return h(IconButton, {
    'data-testid': 'tool.cowart-html-draft-dom-edit', 'data-status': status, className: 'ui-tool-labelled ui-page-edit',
    ...(chosen.editing && { 'data-embed-action': 'finish-interaction' }),
    label, tooltipSide: 'top', tabIndex: chosen.editing ? 0 : -1, disabled: status === 'saving', onClick: press,
  }, h(Icon, { icon: chosen.editing ? Check : Type, small: true }), h('span', { className: 'ui-page-edit-name' }, name))
}
