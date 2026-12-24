import { createElement as h, Fragment } from 'react'
import { AppWindow, Check, Highlighter, ImagePlus, ImageUp, TriangleAlert } from 'lucide-react'
import { Icon, IconButton } from './kit/index.js'
import { useUiText } from './language.js'
import { ANNOTATION_STATUS_TIME, annotationKinds, useAnnotationSend } from './annotation-send.js'

export { ANNOTATION_STATUS_TIME }
// Each kind's icon: the old one's; a web page's 按标注生图 gives way to the media tool's (ImageUp, as the
// toolbar's) while it is sent, as the old one's.
const kinds = {
  edit: { icon: Highlighter }, html: { icon: AppWindow }, 'page-edit': { icon: Highlighter },
  'page-image': { icon: ImagePlus, sending: ImageUp }, 'slides-edit': { icon: Highlighter },
}

// The annotation buttons at the end of the image toolbar, a web page's or a slide set's (#443), as the old ones on
// 2026-12-05: an icon and its name, at least ui-annotation-edit, ui-annotation-html or ui-page-tool
// wide. Pressed, it is greyed and cannot be pressed again until `send(kind, id)` is done; it then shows
// a tick (sent) or a warning (not sent), coloured, for ANNOTATION_STATUS_TIME, or nothing when nothing
// was sent and a notice already says why. Its hint says which. What each does: annotation-send.js.
// `shown` lists the kinds; a new picture or page starts them afresh.
export function AnnotationButtons({ targetId, shown, send }) {
  return h(Fragment, null, shown.map(kind => h(AnnotationButton, { key: `${kind} ${targetId}`, kind, targetId, send })))
}

function AnnotationButton({ kind, targetId, send }) {
  const { testId, words: wordsFor } = annotationKinds[kind], icons = kinds[kind]
  const words = wordsFor(useUiText())
  const { status, press } = useAnnotationSend(kind, targetId, send)
  const icon = status === 'sent' ? Check : status === 'error' ? TriangleAlert : status === 'sending' && icons.sending || icons.icon
  return h(IconButton, {
    'data-testid': testId, 'data-kind': kind, 'data-status': status, className: 'ui-tool-labelled ui-annotation',
    label: words[status], tooltipSide: 'top', tabIndex: -1, disabled: status === 'sending', onClick: press,
  }, h(Icon, { icon, small: true }), h('span', { className: 'ui-annotation-name' }, words.idle))
}
