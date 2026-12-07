import { createElement as h, useEffect, useState } from 'react'
import { Check, Type } from 'lucide-react'
import { Icon, IconButton } from './kit/index.js'
import { useUiText } from './language.js'


// 编辑文本 on a chosen web page or film, and 完成编辑 alone while its words are edited (#443), as the
// old one's on 2026-12-05: an icon and its name. 编辑文本 has the host's `editPage(id)` hand the page the
// pointer, as a double press does, and the keys; 完成编辑 has its `finishPageEdit(id)` save what was
// written and end the editing (it alone in the order of Tab, as the old one's). While it saves it is
// greyed and its name says so; when it could not,
// its colour and name say so until it is pressed again. Pressing it does not end the editing first,
// as a press anywhere else off the board does (data-embed-action).
export function PageEditButton({ chosen, media }) {
  const text = useUiText().pageEdit
  const [status, setStatus] = useState('idle')
  useEffect(() => { setStatus('idle') }, [chosen.id, chosen.editing])
  const press = async () => {
    if (!chosen.editing) { media.editPage(chosen.id); return }
    if (status === 'saving') return
    setStatus('saving')
    try {
      await media.finishPageEdit(chosen.id)
      setStatus('idle')
    } catch { setStatus('error') }
  }
  const name = chosen.editing ? text.done : text.start
  return h(IconButton, {
    'data-testid': 'tool.cowart-html-draft-dom-edit', 'data-status': status, className: 'ui-tool-labelled ui-page-edit',
    ...(chosen.editing && { 'data-embed-action': 'finish-interaction' }),
    label: status === 'saving' ? text.saving : status === 'error' ? text.failed : name,
    tooltipSide: 'top', tabIndex: chosen.editing ? 0 : -1, disabled: status === 'saving', onClick: press,
  }, h(Icon, { icon: chosen.editing ? Check : Type, small: true }), h('span', { className: 'ui-page-edit-name' }, name))
}
