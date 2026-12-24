import { react } from '@tldraw/state'
import { describeEmbed, loadEmbedHtml, EMBED_FRAME_ATTRIBUTES } from './embed-content.js'
import { loadGeneratedFrame as hostFrame } from './content-host.js'
import { contentTurns } from './content-turns.js'
import { sayIn } from './language.js'
import { checkedLanguage, renderFault, renderWords } from './words.js'

// One page of a slide set as its show draws it (#447, the old one's 演示幻灯片), filling `element` (which the
// show sizes and scales to the page's own size): a picture from its file, or a page hiCanvas made, from the
// content host, as the board draws it. `title` names it; while it is played, `onUnhandledClick(direction)`
// is told of a press on the page that nothing in it took ('next' or 'previous'), as the old one's. Until
// the page has loaded, or when it cannot, `loading` or why it failed is written in its place. It follows
// the board (a page given a new file shows it) and never changes it. What it writes is in `language`
// (the 界面语言), and again in another one given by update, without loading the page again. Returns
// update({ title, onUnhandledClick, loading, language }) and unmount().
export function mountSlidePage(element, {
  store, id, title = '', onUnhandledClick = null, loading = '', loadGeneratedFrame = hostFrame, language = 'zh-cn',
} = {}) {
  if (!element?.ownerDocument || !store?.get) throw renderFault('slides', 'A slide page needs a page element and a model store.')
  const document = element.ownerDocument
  let options = { title, onUnhandledClick, loading, language: checkedLanguage(language) }, shown = null, key = null, load = null, unsubscribe = null
  // What the page's place says while it shows no page: how to say it, so a new language says it again.
  let saying = null
  const fill = node => Object.assign(node.style, { display: 'block', width: '100%', height: '100%', border: '0', background: 'var(--color-surface)' })
  const show = node => { shown?.remove(); shown = node; element.append(node) }
  const said = () => saying({ words: renderWords(options.language), say: sayIn(options.language), loading: options.loading })
  const status = how => {
    const node = document.createElement('div')
    fill(node); Object.assign(node.style, { display: 'grid', placeItems: 'center' })
    saying = how; node.dataset.slideStatus = ''; node.textContent = said(); show(node)
  }
  const named = () => { if (shown?.tagName === 'IMG') shown.alt = options.title; else if (shown?.tagName === 'IFRAME') shown.title = options.title }
  function stopLoading() { load?.abort(); load = null; unsubscribe?.(); unsubscribe = null }
  function page(source) {
    const controller = new AbortController()
    let frame = null
    load = { abort() { controller.abort(); frame?.dispose() } }
    status(({ loading: text }) => text)
    const failed = error => { if (!controller.signal.aborted) status(({ say }) => say(error)) }
    const asking = { signal: controller.signal, onWaiting: failed }
    contentTurns.take(async () => {
      const html = await loadEmbedHtml(source, asking)
      return loadGeneratedFrame(html, { sourceUrl: source.startsWith('/') ? source : undefined, signal: asking.signal })
    }, asking)
      .then(made => {
        frame = made
        if (controller.signal.aborted) { made.dispose(); return }
        const iframe = document.createElement('iframe')
        for (const [name, value] of Object.entries({ ...EMBED_FRAME_ATTRIBUTES, ...made.attributes })) iframe[name] = value
        iframe.tabIndex = -1; fill(iframe)
        // While played, a press nothing on the page took turns the page, as the content host tells it.
        iframe.addEventListener('load', () => {
          unsubscribe?.()
          const channel = made.bind(iframe, { slides: Boolean(options.onUnhandledClick) })
          unsubscribe = channel.subscribeNavigation(direction => options.onUnhandledClick?.(direction))
        })
        show(iframe); named()
      })
      .catch(failed)
  }
  const stop = react('slide page', () => {
    const shape = store.get(id), asset = shape?.type === 'image' && shape.props.assetId ? store.get(shape.props.assetId) : null
    const source = shape?.type === 'embed' ? describeEmbed(shape).source : null
    const next = shape?.type === 'image' ? `image ${asset?.props.src}` : `page ${source} ${shape?.meta?.cowartHtmlDraftContentHash}`
    if (next === key) return
    key = next; stopLoading()
    if (shape?.type !== 'image') { if (source) page(source); else status(({ words }) => words.media.pageMissing); return }
    if (!asset?.props.src) { status(({ words }) => words.media.pictureMissing); return }
    const image = document.createElement('img')
    image.src = asset.props.src; image.draggable = false; fill(image); image.style.objectFit = 'contain'
    show(image); named()
  })
  return {
    update(next) {
      if (next.language !== undefined) checkedLanguage(next.language)
      options = { ...options, ...next }; named()
      if (shown?.dataset.slideStatus !== undefined) shown.textContent = said()
    },
    unmount() { stop(); stopLoading(); shown?.remove(); shown = null },
  }
}
