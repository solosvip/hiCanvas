import { useEffect, useRef, useState } from 'react'
import { useDescribe, useUiText } from './language.js'
import { useReferences } from './references.js'

// What is asked for under or over a chosen AI frame, and how sending it goes (#447), apart from how it
// is drawn: the default interface's panel (generation-panel.js) and the studio's bar say the same.

// How long 已提交生成任务 stays, as the old one's.
const sentFor = 2200

// Enter sends; Shift or Option with it, a key held while words are being composed, or one held down
// and repeating, does not (the old one's rule).
export const sends = event => event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.isComposing && event.keyCode !== 229 && !event.repeat

// Nothing sent: the prompt takes the keys again. It could not be written in while it was being sent and so
// let go of them (the old one's too), and the board had what was typed next, an R choosing its rectangle
// (#712). What was pressed meanwhile keeps them.
export function keysToPrompt(form) {
  const page = form?.ownerDocument, active = page?.activeElement
  if (form && (!active || active === page.body)) form.querySelector('textarea').focus({ preventScroll: true })
}

// `panel` is what the editing layer says there is to ask for (getGenerationPanel), or null, and
// `generation` the host's side. What was written and chosen stays while other things are chosen, for
// whichever frame is chosen next; how sending went is forgotten then, unless it is still being sent.
// `send(pages)` hands the prompt and the pictures to the host's `generation.submitImage`, `submitDraft`
// (a page's or a film's) or `submitSlides` with so many pages; until it answers it cannot be written in
// (`status` 'sending'), and once it has, what was written is cleared and `status` is 'sent' for a while.
// While the board says the frame is generating, it cannot send either. `said` is why it could not be sent,
// or what a picture chosen is wrong with, in the 界面语言 then (useDescribe).
export function useGenerationRequest({ panel, generation }) {
  const text = useUiText().generationPanel, describe = useDescribe()
  const id = panel?.id, kind = panel?.kind, image = kind === 'image'
  const form = useRef(null)
  const [prompt, setPrompt] = useState('')
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const inFlight = useRef(false), unsent = useRef(false)
  const say = problem => { setStatus(problem ? 'error' : 'idle'); setMessage(problem || '') }
  const references = useReferences(say)
  const words = !kind || image ? text : { ...text, ...text.page, ...(kind === 'film' && text.film), ...(kind === 'slides' && text.slides) }
  // A frame chosen: an image frame's models are read again too.
  useEffect(() => {
    if (!inFlight.current) say(null)
    if (id && image) generation.models.refresh?.()
  }, [id])
  useEffect(() => {
    if (status !== 'sent') return undefined
    const timer = setTimeout(() => setStatus('idle'), sentFor)
    return () => clearTimeout(timer)
  }, [status])
  useEffect(() => {
    if (status === 'error' && unsent.current) keysToPrompt(form.current)
    unsent.current = false
  }, [status])
  const sending = status === 'sending' || Boolean(panel?.generating)
  const canSend = prompt.trim().length > 0 || references.files.length > 0
  async function send(pages) {
    if (!panel || !canSend || sending || inFlight.current) return
    inFlight.current = true
    setStatus('sending'); setMessage('')
    try {
      const asked = { id, prompt, references: references.files }
      if (image) await generation.submitImage(asked)
      else if (kind === 'slides') await generation.submitSlides({ ...asked, pageCount: pages })
      else await generation.submitDraft(asked)
      setPrompt('')
      references.clear()
      setStatus('sent')
    } catch (error) {
      unsent.current = true
      say(error instanceof Error && error.message ? error : words.failed)
    } finally { inFlight.current = false }
  }
  const write = next => { setPrompt(next); if (status === 'error') say(null) }
  return { form, prompt, write, references, status, sending, canSend, send, words, said: status === 'error' ? describe(message) : '' }
}
