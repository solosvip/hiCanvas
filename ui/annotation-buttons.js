import { createElement as h, Fragment, useEffect, useState } from 'react'
import { AppWindow, Check, Highlighter, ImagePlus, ImageUp, TriangleAlert } from 'lucide-react'
import { Icon, IconButton } from './kit/index.js'
import { uiText } from './text.js'

// Once sent, or once it was not, a button says so this long, then is as it was, as the old one's.
export const ANNOTATION_STATUS_TIME = 2200
// Each kind's name as the old one's, its icon and its words. The image's: 按标注修改 and 按标注生成网页;
// a web page's (#443 part 4c): 按标注修改 and 按标注生图, whose icon gives way to the media tool's
// (ImageUp, as the toolbar's) while it is sent, as the old one's; a slide set's (part 5b): 按标注修改,
// which says it was sent rather than done.
const image = uiText.imageToolbar.annotations, web = uiText.webToolbar.annotations, slides = uiText.slidesToolbar.annotations
const kinds = {
  edit: { testId: 'tool.cowart-annotation-edit', icon: Highlighter, words: image.edit },
  html: { testId: 'tool.cowart-annotation-html', icon: AppWindow, words: image.html },
  'page-edit': { testId: 'tool.cowart-html-draft-edit', icon: Highlighter, words: web.edit },
  'page-image': { testId: 'tool.cowart-html-draft-image', icon: ImagePlus, sending: ImageUp, words: web.image },
  'slides-edit': { testId: 'tool.cowart-slides-annotation-edit', icon: Highlighter, words: slides.edit },
}

// The annotation buttons at the end of the image toolbar, a web page's or a slide set's (#443), as the old ones on
// 2026-12-05: an icon and its name, at least ui-annotation-edit, ui-annotation-html or ui-page-tool
// wide. Pressed, it is greyed and cannot be pressed again until `send(kind, id)` is done; it then shows
// a tick (sent) or a warning (not sent), coloured, for ANNOTATION_STATUS_TIME, or nothing when nothing
// was sent and a notice already says why. Its hint says which. The host tells what went wrong;
// nothing more here. `shown` lists the kinds; a new picture or page starts them afresh.
export function AnnotationButtons({ targetId, shown, send }) {
  return h(Fragment, null, shown.map(kind => h(AnnotationButton, { key: `${kind} ${targetId}`, kind, targetId, send })))
}

function AnnotationButton({ kind, targetId, send }) {
  const [status, setStatus] = useState('idle')
  useEffect(() => {
    if (status === 'idle' || status === 'sending') return undefined
    const timer = setTimeout(() => setStatus('idle'), ANNOTATION_STATUS_TIME)
    return () => clearTimeout(timer)
  }, [status])
  const press = async () => {
    if (status === 'sending') return
    setStatus('sending')
    try { setStatus(await send(kind, targetId) === 'sent' ? 'sent' : 'idle') } catch { setStatus('error') }
  }
  const { testId, words, ...icons } = kinds[kind]
  const icon = status === 'sent' ? Check : status === 'error' ? TriangleAlert : status === 'sending' && icons.sending || icons.icon
  return h(IconButton, {
    'data-testid': testId, 'data-kind': kind, 'data-status': status, className: 'ui-tool-labelled ui-annotation',
    label: words[status], tooltipSide: 'top', tabIndex: -1, disabled: status === 'sending', onClick: press,
  }, h(Icon, { icon, small: true }), h('span', { className: 'ui-annotation-name' }, words.idle))
}
