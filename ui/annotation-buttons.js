import { createElement as h, Fragment, useEffect, useState } from 'react'
import { AppWindow, Check, Highlighter, TriangleAlert } from 'lucide-react'
import { Icon, IconButton } from './kit/index.js'
import { uiText } from './text.js'

const text = uiText.imageToolbar.annotations
// Once sent, or once it was not, a button says so this long, then is as it was, as the old one's.
export const ANNOTATION_STATUS_TIME = 2200
const icons = { edit: Highlighter, html: AppWindow }

// 按标注修改 and 按标注生成网页 at the end of the image toolbar (#443), as the old one's on 2026-12-05: an
// icon and its name, at least ui-annotation-edit and ui-annotation-html wide. Pressed, it is greyed
// and cannot be pressed again until `send(kind, id)` is done; it then shows a tick (sent) or a warning
// (not sent), coloured, for ANNOTATION_STATUS_TIME, or nothing when nothing was sent and a notice
// already says why. Its hint and name say which. The host tells what went wrong; nothing more here.
// A new picture starts both afresh.
export function AnnotationButtons({ imageId, send }) {
  return h(Fragment, null, ['edit', 'html'].map(kind => h(AnnotationButton, { key: `${kind} ${imageId}`, kind, imageId, send })))
}

function AnnotationButton({ kind, imageId, send }) {
  const [status, setStatus] = useState('idle')
  useEffect(() => {
    if (status === 'idle' || status === 'sending') return undefined
    const timer = setTimeout(() => setStatus('idle'), ANNOTATION_STATUS_TIME)
    return () => clearTimeout(timer)
  }, [status])
  const press = async () => {
    if (status === 'sending') return
    setStatus('sending')
    try { setStatus(await send(kind, imageId) === 'sent' ? 'sent' : 'idle') } catch { setStatus('error') }
  }
  const icon = status === 'sent' ? Check : status === 'error' ? TriangleAlert : icons[kind]
  return h(IconButton, {
    'data-testid': `tool.cowart-annotation-${kind}`, 'data-kind': kind, 'data-status': status, className: 'ui-tool-labelled ui-annotation',
    label: text[kind][status], tooltipSide: 'top', tabIndex: -1, disabled: status === 'sending', onClick: press,
  }, h(Icon, { icon, small: true }), h('span', { className: 'ui-annotation-name' }, text[kind].idle))
}
