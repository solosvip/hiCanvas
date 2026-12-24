import { createElement as h, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useValue } from '@tldraw/state-react'
import { genHeight } from './kit/index.js'
import { screenBox } from './context-toolbar-place.js'
import { placeGenerationPanel } from './generation-panel-place.js'
import { ModelPicker } from './model-select.js'
import { FilmLength, FilmStyles } from './film-options.js'
import { ReferenceRow, useReferences } from './reference-images.js'
import { SlidesPages, freshPages, pageCount } from './slides-pages.js'
import { press } from './after-close.js'
import { useDescribe, useUiText } from './language.js'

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

// The panel under a chosen AI image frame (#447), as the old one was read on 2026-12-06: the image
// model, the reference pictures (reference-images.js) and the prompt, then a line saying how sending
// went and 生成. Under an AI web page frame (#447 part 2) the same panel, lower, without the model, in
// its own words (发送), handing the prompt and the pictures to the host's `generation.submitDraft`, which
// asks the Agent for the page; 等待连接 while the board says the request waits for one. Under an AI film
// frame the web page frame's panel, higher, with the film's styles under the pictures and its length
// at the start of the foot (film-options.js), in its own words. Under an AI slide set with no pages yet
// (#447 part 3) the web page frame's panel, how many pages chosen before 发送 (slides-pages.js, 5 again
// whenever a set is chosen), handed to `generation.submitSlides`. Placed by
// placeGenerationPanel, following the frame wherever it goes (dragged too),
// in 专注模式 as well. What was written and chosen stays while other things are chosen, for whichever
// frame is chosen next; how sending went is forgotten then, unless it is still being sent. 生成 (or
// Enter in the prompt) hands the prompt and the pictures to the host's `generation.submitImage`, which
// saves the board and asks the local service for the picture; until it answers the panel cannot be
// written in, and once it has, what was written is cleared and 已提交生成任务 is said for a while.
// While the board says the frame is generating, it cannot send either. Esc in the prompt lets the
// frame go, as the old one. `generation.models` is the models' list (model-select.js).
export function GenerationPanel({ interaction, generation, onError }) {
  const text = useUiText().generationPanel, describe = useDescribe()
  const shown = useValue('generation panel', () => {
    const panel = interaction.getGenerationPanel()
    if (!panel) return null
    const { camera, viewport } = interaction.state.get()
    return JSON.stringify({ ...panel, box: screenBox(panel.bounds, panel.rotation, camera), view: viewport })
  }, [interaction])
  const panel = shown && JSON.parse(shown)
  const known = useSyncExternalStore(generation.models.subscribe, generation.models.get, generation.models.get)
  const form = useRef(null)
  const [height, setHeight] = useState(genHeight)
  const [prompt, setPrompt] = useState('')
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const inFlight = useRef(false), unsent = useRef(false)
  const say = problem => { setStatus(problem ? 'error' : 'idle'); setMessage(problem || '') }
  const references = useReferences(say)
  const id = panel?.id, image = panel?.kind === 'image', slides = panel?.kind === 'slides'
  // How many pages: 5 again whenever a set is chosen (before what is drawn for it, as the old one's).
  const [pages, setPages] = useState(freshPages)
  const [pagesOf, setPagesOf] = useState(id)
  if (pagesOf !== id) { setPagesOf(id); setPages(freshPages) }
  // A frame chosen: how sending went is forgotten (unless it is still being sent), an image frame's
  // models read again.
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
  // Its own height, read once it is drawn and whenever it changes: its foot is kept off the toolbar.
  useLayoutEffect(() => {
    const element = form.current, view = element?.ownerDocument.defaultView
    if (!element || !view?.ResizeObserver) return undefined
    const watch = new view.ResizeObserver(() => setHeight(element.getBoundingClientRect().height))
    watch.observe(element)
    return () => watch.disconnect()
  }, [id])
  if (!panel) return null
  const film = panel.kind === 'film' && panel.film
  const words = image ? text : { ...text, ...text.page, ...(film && text.film), ...(slides && text.slides) }
  const sending = status === 'sending' || panel.generating
  const canSend = prompt.trim().length > 0 || references.files.length > 0
  const place = placeGenerationPanel(panel.box, height, panel.view)
  async function send(event) {
    event?.preventDefault()
    if (!canSend || sending || inFlight.current) return
    inFlight.current = true
    setStatus('sending'); setMessage('')
    try {
      const asked = { id: panel.id, prompt, references: references.files }
      if (image) await generation.submitImage(asked)
      else if (slides) await generation.submitSlides({ ...asked, pageCount: pageCount(pages) })
      else await generation.submitDraft(asked)
      setPrompt('')
      references.clear()
      setStatus('sent')
    } catch (error) {
      unsent.current = true
      say(error instanceof Error && error.message ? error : words.failed)
    } finally { inFlight.current = false }
  }
  const keyDown = event => {
    if (event.key === 'Escape') { press(() => interaction.select('clear'), onError); return }
    if (!sends(event)) return
    event.preventDefault()
    send(event)
  }
  // A failure of the host's is said when shown, in the 界面语言 then (useDescribe).
  const said = status === 'sending' ? words.sending : status === 'sent' ? words.sent : describe(message)
  const label = panel.generation === 'waiting' && !image ? words.waiting : sending ? words.generating : words.generate
  // How sending went; under a web page or film frame it is as wide as its words, at the start of the foot.
  const told = h('div', { className: 'ui-gen-status', 'aria-live': 'polite' }, said)
  const submit = h('button', {
    type: 'submit', className: 'ui-gen-send', 'aria-label': words.send,
    disabled: !canSend || sending || (image && (known.loading || !known.activeModelId)),
  }, h('span', null, label))
  const options = film && { interaction, id: panel.id, film, disabled: sending, onError }
  return h('form', {
    ref: form, className: image ? 'ui-gen' : film ? 'ui-gen ui-gen-film' : 'ui-gen ui-gen-page', 'aria-label': words.name, 'data-status': status,
    onSubmit: send,
    style: { '--ui-gen-x': `${place.x}px`, '--ui-gen-y': `${place.y}px`, '--ui-gen-w': `${place.w}px`, '--ui-gen-most': `${place.most}px` },
  },
  image && h(ModelPicker, { models: generation.models, disabled: sending }),
  h(ReferenceRow, { references, warning: status === 'error' }),
  film && h(FilmStyles, options),
  h('textarea', {
    className: 'ui-gen-prompt', 'aria-label': words.prompt, placeholder: words.placeholder, rows: 3, value: prompt, disabled: sending,
    onChange: event => { setPrompt(event.target.value); if (status === 'error') say(null) },
    onKeyDown: keyDown, onPaste: references.pasted,
  }),
  h('div', { className: 'ui-gen-footer' },
    image || slides ? told : h('div', { className: 'ui-gen-footer-start' }, film && h(FilmLength, options), told),
    slides ? h('div', { className: 'ui-gen-slides-actions' }, h(SlidesPages, { pages, onChange: setPages, disabled: sending }), submit) : submit))
}
