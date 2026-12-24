import { useEffect, useState } from 'react'

// Sending a picture, a web page or a slide set with its annotations (#443), as the old one's on
// 2026-12-05. It draws nothing: each interface draws its own button.

// Once sent, or once it was not, a button says so this long, then is as it was, as the old one's.
export const ANNOTATION_STATUS_TIME = 2200

// Each way of it: the old button's test id and where its words are in the table. The image's: 按标注修改
// and 按标注生成网页; a web page's (#443 part 4c): 按标注修改 and 按标注生图; a slide set's (part 5b):
// 按标注修改, which says it was sent rather than done.
export const annotationKinds = Object.freeze({
  edit: { testId: 'tool.cowart-annotation-edit', words: t => t.imageToolbar.annotations.edit },
  html: { testId: 'tool.cowart-annotation-html', words: t => t.imageToolbar.annotations.html },
  'page-edit': { testId: 'tool.cowart-html-draft-edit', words: t => t.webToolbar.annotations.edit },
  'page-image': { testId: 'tool.cowart-html-draft-image', words: t => t.webToolbar.annotations.image },
  'slides-edit': { testId: 'tool.cowart-slides-annotation-edit', words: t => t.slidesToolbar.annotations.edit },
})

// One button's state and press: 'sending' until `send(kind, id)` is done; then 'sent', 'error', or
// 'idle' again when nothing was sent and a notice already says why. The host tells what went wrong.
export function useAnnotationSend(kind, targetId, send) {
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
  return { status, press }
}
