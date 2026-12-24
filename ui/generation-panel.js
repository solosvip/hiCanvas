import { createElement as h, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { useValue } from '@tldraw/state-react'
import { genHeight } from './kit/index.js'
import { screenBox } from './context-toolbar-place.js'
import { placeGenerationPanel } from './generation-panel-place.js'
import { ModelPicker } from './model-select.js'
import { FilmLength, FilmStyles } from './film-options.js'
import { ReferenceRow } from './reference-images.js'
import { SlidesPages } from './slides-pages.js'
import { press } from './after-close.js'
import { freshPages, pageCount } from './generation-counts.js'
import { sends, useGenerationRequest } from './generation-request.js'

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
  const shown = useValue('generation panel', () => {
    const panel = interaction.getGenerationPanel()
    if (!panel) return null
    const { camera, viewport } = interaction.state.get()
    return JSON.stringify({ ...panel, box: screenBox(panel.bounds, panel.rotation, camera), view: viewport })
  }, [interaction])
  const panel = shown && JSON.parse(shown)
  const known = useSyncExternalStore(generation.models.subscribe, generation.models.get, generation.models.get)
  const [height, setHeight] = useState(genHeight)
  const { form, prompt, write, references, status, sending, canSend, send, words, said } = useGenerationRequest({ panel, generation })
  const id = panel?.id, image = panel?.kind === 'image', slides = panel?.kind === 'slides'
  // How many pages: 5 again whenever a set is chosen (before what is drawn for it, as the old one's).
  const [pages, setPages] = useState(freshPages)
  const [pagesOf, setPagesOf] = useState(id)
  if (pagesOf !== id) { setPagesOf(id); setPages(freshPages) }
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
  const place = placeGenerationPanel(panel.box, height, panel.view)
  const submitted = event => {
    event.preventDefault()
    send(pageCount(pages))
  }
  const keyDown = event => {
    if (event.key === 'Escape') { press(() => interaction.select('clear'), onError); return }
    if (sends(event)) submitted(event)
  }
  const told = status === 'sending' ? words.sending : status === 'sent' ? words.sent : said
  const label = panel.generation === 'waiting' && !image ? words.waiting : sending ? words.generating : words.generate
  // How sending went; under a web page or film frame it is as wide as its words, at the start of the foot.
  const line = h('div', { className: 'ui-gen-status', 'aria-live': 'polite' }, told)
  const submit = h('button', {
    type: 'submit', className: 'ui-gen-send', 'aria-label': words.send,
    disabled: !canSend || sending || (image && (known.loading || !known.activeModelId)),
  }, h('span', null, label))
  const options = film && { interaction, id: panel.id, film, disabled: sending, onError }
  return h('form', {
    ref: form, className: image ? 'ui-gen' : film ? 'ui-gen ui-gen-film' : 'ui-gen ui-gen-page', 'aria-label': words.name, 'data-status': status,
    onSubmit: submitted,
    style: { '--ui-gen-x': `${place.x}px`, '--ui-gen-y': `${place.y}px`, '--ui-gen-w': `${place.w}px`, '--ui-gen-most': `${place.most}px` },
  },
  image && h(ModelPicker, { models: generation.models, disabled: sending }),
  h(ReferenceRow, { references, warning: status === 'error' }),
  film && h(FilmStyles, options),
  h('textarea', {
    className: 'ui-gen-prompt', 'aria-label': words.prompt, placeholder: words.placeholder, rows: 3, value: prompt, disabled: sending,
    onChange: event => write(event.target.value),
    onKeyDown: keyDown, onPaste: references.pasted,
  }),
  h('div', { className: 'ui-gen-footer' },
    image || slides ? line : h('div', { className: 'ui-gen-footer-start' }, film && h(FilmLength, options), line),
    slides ? h('div', { className: 'ui-gen-slides-actions' }, h(SlidesPages, { pages, onChange: setPages, disabled: sending }), submit) : submit))
}
