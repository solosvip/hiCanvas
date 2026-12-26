import { createElement as h } from 'react'
import { computed, react } from '@tldraw/state'
import { createEditorSession, createCanvasInteraction, canvasToolRegistry } from '../../engine/index.js'
import { mountCanvasRenderer, mountSlidePage, prepareCanvasFonts, checkTextCalibration, loadGeneratedFrame, measureFrameTitle } from '../../renderer/index.js'
import { describeService } from '../../server/words.mjs'
import { mountCanvasUi } from '../../ui/index.js'
import { mountMinimalUi } from '../../ui/minimal/index.js'
import { canvasHandleMetrics } from './handle-metrics.js'
import { drawInteraction } from './draw-interaction.js'
import { attachCanvasInput, controlClickIsRight, isRightPress } from './input.js'
import { keepSideState, readSavedView, openingCamera } from './side-state.js'
import { createAsPressed } from './as-pressed.js'
import { createWindowClipboard } from './clipboard.js'
import { createBookmarkMediaClient } from './bookmark-media-client.js'
import { createMediaIntake } from './media-intake.js'
import { saveOriginal } from './save-original.js'
import { createPageExport } from './page-export.js'
import { createSlidesExport } from './slides-export.js'
import { createExportJobs } from './export-jobs.js'
import { guardSaves, noticeShows } from './save-guard.js'
import { offerConflictBackup } from './conflict-backup.js'
import { createToasts } from './toasts.js'
import { attachMinimap } from './minimap.js'
import { followRequests } from './request-feedback.js'
import { createCanvasOutputPort } from './output.js'
import { createFlattenUpload } from './flatten-upload.js'
import { createAnnotationSend } from './annotation-send.js'
import { keepPreferences } from './preferences.js'
import { showTheme } from './window-theme.js'
import { languageReleased, pageStorage, showLanguage, startingLanguage, systemLanguages, tellDesktop } from './language.js'
import { createPageEditing } from './page-edit.js'
import { createResultInsert, measureInWindow } from './image-results.js'
import { MenuExtras } from './MenuExtras.jsx'
import { createImageGeneration } from './image-generation.js'
import { appError, appSaid, appWords, describe } from '../app-language.js'
import { askServiceIn } from '../service-language.js'

// The page's own storage, or none where it is refused.

// The new editor on one board (#395): the runtime on the product's channel, the
// window-free interaction, the renderer and the window's input. The board's element is
// added to `host` here; the function this resolves to takes all of it down again. Once
// `signal` is aborted it stops at its next step and takes down what it had built (React
// mounts twice in development and drops the first).
// `onStatus` hears what went wrong or what the editor wants to say, as { error, notice }; the
// notice of what is not saved yet goes into `notices`, short notices into the list `toasts`.
// Files dropped anywhere on `dropArea` (the whole editor, its notices too) come onto the board.
// `minimalUi` lays the minimal interface over the board in place of the default one (#444), and
// `mountStudio`, where given, the studio one (#946, studio.js), which takes what the default does;
// `previewLanguage` shows the interface in that language before it is released (language.js);
// `onLanguage` hears the 界面语言 as it starts and changes, for the words around the editor.
export async function mountNewEditor(host, {
  channel, actor, boardId, signal, notices = host, toasts = host, dropArea = host, minimalUi = false, mountStudio = null,
  previewLanguage = null, onStatus = () => {}, onLanguage = () => {},
}) {
  const document = host.ownerDocument, view = document.defaultView, disposers = []
  const dispose = () => {
    for (const release of disposers.splice(0).reverse()) { try { release() } catch { /* 其余的照样收掉。 */ } }
  }
  const stillWanted = () => { if (signal?.aborted) throw signal.reason }
  // Only when what to say changes: the interaction's state moves with every pointer move.
  let said = { error: null, notice: null }
  const say = next => { if (next.error !== said.error || next.notice !== said.notice) onStatus(said = next) }
  // What the window's input or the text view reported stays up until the next save lands.
  let hostError = null, savedAt = null
  // That the words pressed in a page are the page's own work, while they are the ones chosen (page-edit.js).
  let madeWords = null
  try {
    await prepareCanvasFonts(document)
    stillWanted()
    const [session, savedView] = await Promise.all([createEditorSession({ transport: channel, actor }), readSavedView(channel)])
    disposers.push(() => session.dispose())
    stillWanted()
    const canvas = document.createElement('div')
    canvas.className = 'hicanvas-new-editor-canvas'
    // Focused by a press or by the editor, but no stop of Tab, as the old board (#498): the keys reach it by 将焦点移至画布.
    canvas.tabIndex = -1
    host.append(canvas)
    disposers.push(() => canvas.remove())
    const pageId = session.store.allRecords().find(record => record.typeName === 'page')?.id
    const dark = view.matchMedia('(prefers-color-scheme: dark)'), system = () => dark.matches ? 'dark' : 'light'
    const reduceMotion = view.matchMedia('(prefers-reduced-motion: reduce)').matches
    const openLink = url => { view.open(url, '_blank', 'noopener,noreferrer') }
    const mac = controlClickIsRight(view)
    const camera = openingCamera(savedView, pageId)
    // The system clipboard (#404): copying asks the local service for the content, pasting goes
    // through its paste route (both on the channel). The Swift shell's bridge pastes for the page (#635).
    const shellPaste = view.hiCanvasDesktop?.paste, asPressed = createAsPressed(view)
    const clipboard = createWindowClipboard({ host: canvas, transport: channel, shellPaste, asPressed, onError: error => report(error) })
    // A pasted web address's card reads the page's title, description and pictures through the
    // local service, the pictures saved with the board (#410, ADR 0016; what the old app fetches
    // was seen on synthetic pages for #203 and #204, feature list F11). Temporary files left
    // behind are told by the editor's own notice (engine/interaction/bookmark-jobs.js).
    const bookmarkMetadata = createBookmarkMediaClient({ boardId, actor, document })
    // Pictures and videos dropped, pasted or chosen with ⌘U (#400); made once the editor is.
    let media = null
    // What the image toolbar's annotation buttons send with, made once the short notices are.
    let annotations = null
    // The interface over the board, made once the editor is.
    let ui = null
    // The board as a picture: copied as an image (⌘⇧C), downloaded (#463) and printed (⌘P, #531).
    const output = createCanvasOutputPort({ canvas })
    disposers.push(() => output.dispose())
    // What media and flattened pictures are saved under: this board, by this window.
    const metadata = { persistent: true, conversationId: boardId, actor, viewState: { currentPageId: pageId } }
    // The chosen objects made into one picture saved with the board (⇧F, #465), a PNG as on the
    // preview page.
    const flatten = createFlattenUpload({ metadata, document, host: canvas, format: 'png' })
    const interaction = createCanvasInteraction({
      session, camera, pageId, toolIds: Object.keys(canvasToolRegistry), boardId, reduceMotion, measureFrameTitle, clipboard: clipboard.port, bookmarkMetadata,
      handleMetrics: canvasHandleMetrics, viewport: { w: canvas.clientWidth, h: canvas.clientHeight },
      // The studio interface lets a plain press choose what is locked (#981); the default and minimal do not.
      selectLocked: Boolean(mountStudio) && !minimalUi,
      theme: { preference: 'system', system: system() }, openLink,
      onRequestFocus: target => { if (target === 'canvas') canvas.focus({ preventScroll: true }) },
      chooseMedia: point => media?.choose(point), output: output.port, flatten,
    })
    disposers.push(() => interaction.dispose())
    // The preferences kept on this machine, before anything is drawn (#458), and the 界面语言 (#537).
    const start = kept => startingLanguage({ kept, system: systemLanguages(view), preview: previewLanguage })
    disposers.push(keepPreferences({ interaction, storage: pageStorage(view), language: { start, keep: languageReleased } }))
    disposers.push(showLanguage(interaction, document))
    // The host's own words follow it (app-language.js): the board's name here, and what reads `language`.
    const languageNow = computed('new editor language', () => interaction.state.get().language)
    const language = () => languageNow.get()
    disposers.push(tellDesktop(language, view))
    disposers.push(react('new editor language', () => {
      canvas.setAttribute('aria-label', appWords(language()).editor.canvas)
      // The local service answers in it from now on (service-language.js, #544).
      askServiceIn(language())
      onLanguage(language())
    }))
    output.attach(session, interaction)
    const speak = () => {
      const state = interaction.state.get(), runtime = session.state.get()
      // Why work is held back is the save notice's to show (save-guard.js).
      const error = state.lastError || (noticeShows(runtime) ? null : runtime.lastError) || hostError || null
      say({ error, notice: madeWords || state.lastNotice || null })
    }
    const followSystem = () => interaction.setTheme({ system: system() })
    dark.addEventListener('change', followSystem)
    disposers.push(() => dark.removeEventListener('change', followSystem))
    const report = error => { hostError = error; speak() }
    const renderer = mountCanvasRenderer(canvas, {
      store: session.store, camera, pageId, loadGeneratedFrame, theme: interaction.state.get().theme, language: interaction.state.get().language,
      // What the local service kept on a frame with how to say it (a generation's failure, #547).
      describe: describeService,
      reduceMotion: interaction.state.get().reduceMotion,
      onVideoInput: value => interaction.videoInput(value), onEmbedInput: value => interaction.embed(value),
      textEditing: {
        onChange: (content, selection) => interaction.editText({ type: 'update', content, selection }),
        onSelection: selection => interaction.editText({ type: 'selection', selection }),
        onInputContext: value => interaction.setInputContext(value),
        onOpenLink: openLink,
        onError: report,
        isBoardPress: event => isRightPress(event, mac),
      },
    })
    disposers.push(() => renderer.unmount())
    const input = attachCanvasInput(canvas, interaction, { onError: report, mac, leavesKey: clipboard.leavesKey })
    disposers.push(() => input.dispose())
    // A page's words edited in place and saved (#443); how its saves go is the save notice's.
    let saveGuard = null
    const pageEdit = createPageEditing({
      session, interaction, renderer, canvas, channel, actor,
      onFailed: error => saveGuard?.report('html', error), onSaved: () => saveGuard?.report('html', null), onDropped: report,
      onRefused: refused => { madeWords = refused ? appSaid('pageWordsMade') : null; speak() },
    })
    disposers.push(() => pageEdit.dispose())
    // The default interface over the board (ADR 0021): its toolbar drags tools on through the input (#438),
    // its navigation moves the view on the input's clock and has the minimap drawn into its place (#442).
    // hiCanvas's own buttons in the row at the top left (#446): the board menu waits for the board to be saved first.
    // The panel under an AI image frame: the image models and its prompt sent (#447); the settings' changes
    // to the models have its list read again (#446).
    const generation = createImageGeneration({ session, channel, pageId })
    // The short notices at the bottom right (#399): what became of the board's requests to the Agent,
    // of 按标注修改 and of an export whose button is gone (#907).
    const shortNotices = createToasts(toasts, { language })
    disposers.push(() => shortNotices.dispose())
    // 导出 on the toolbar over a page, film or slide set, carried on whether or not its button shows (#907).
    const exporting = createExportJobs({
      session, toasts: shortNotices, page: createPageExport({ session, document, host: canvas }),
      slides: createSlidesExport({ session, channel, document, host: canvas, theme: () => interaction.state.get().theme, language }),
    })
    const own = {
      language,
      onModelsChanged: () => generation.models.refresh(),
      prepareNavigation: () => saveGuard ? saveGuard.prepareNavigation() : Promise.reject(appError('notReady')),
      insertImage: createResultInsert({ session, interaction, pageId, measure: measureInWindow(view) }),
    }
    // What goes over the board beside the interface's own: the default's buttons, or what the studio makes its own of.
    const beside = mountStudio ? { own: { ...own, boardId, focusBoard: () => canvas.focus({ preventScroll: true }) } } : { menuExtras: h(MenuExtras, own) }
    // Or the minimal one (#444): the same interaction, nothing else of the host's.
    ui = minimalUi ? mountMinimalUi(host, { interaction, onError: report }) : (mountStudio ?? mountCanvasUi)(host, {
      interaction, onError: report, ...beside, describe,
      beginToolDrag: (event, options) => input.beginToolDrag(event, options),
      navigate: action => input.navigate(action, null, view.performance.now()),
      attachMinimap: place => attachMinimap(place, interaction, { store: session.store, pageId, host: canvas, dispatch: input.dispatch }),
      // The media toolbar's 替换, 下载原图, 按标注修改 and 按标注生成网页, a page's or film's 导出 and 完成编辑,
      // a slide set's 导出 (#443), and the pages of its show drawn as the board draws them (#447).
      media: {
        replace: id => media?.chooseReplacement(id), download: file => saveOriginal(document, file),
        annotate: (kind, id) => annotations[kind](id), exports: exporting,
        editPage: id => pageEdit.begin(id), finishPageEdit: id => pageEdit.finish(id),
        slidePage: (place, options) => {
          const page = mountSlidePage(place, { ...options, store: session.store, loadGeneratedFrame, language: interaction.state.get().language })
          // A new 界面语言 says the page's words again in place, without loading it again (#545).
          const stop = react('slide page language', () => page.update({ language: interaction.state.get().language }))
          return { update: page.update, unmount() { stop(); page.unmount() } }
        },
      },
      generation,
    })
    disposers.push(() => ui.unmount())
    disposers.push(() => exporting.stop())
    media = createMediaIntake({ area: dropArea, canvas, session, interaction, metadata, onError: report })
    disposers.push(() => media.dispose())
    disposers.push(clipboard.attach(interaction, { onFiles: media.paste }))
    disposers.push(react('new editor view', () => {
      const runtime = session.state.get()
      showTheme(document, drawInteraction(renderer, interaction).theme)
      if (runtime.revision !== savedAt) { savedAt = runtime.revision; hostError = null }
      speak()
    }))
    // What is not saved yet, its retry and the guards before leaving (#397).
    let sideState = null
    saveGuard = guardSaves({
      host, notices, session, onRetry: () => { sideState?.saveNow(); pageEdit.retry() }, alsoUnsaved: pageEdit.unsaved, language,
      exporting: () => exporting.running() > 0, breakOff: exporting.breakOff,
    })
    disposers.push(() => saveGuard.dispose())
    // Work the service will not take: back it up, then load the latest board (#398).
    disposers.push(offerConflictBackup({ notices, session, forgetHistory: () => channel.forgetHistory(actor), language }))
    // What became of the board's requests to the Agent (#399).
    disposers.push(followRequests({ read: channel.agentRequests, toasts: shortNotices }))
    // The picture and its annotations sent to the image model or the Agent (#443).
    annotations = createAnnotationSend({ session, interaction, channel, pageId, document, host: canvas, toasts: shortNotices })
    disposers.push(() => annotations.dispose())
    sideState = keepSideState({ interaction, store: session.store, channel, pageId, keepView: savedView.unread, onStatus: saveGuard.report })
    disposers.push(() => sideState.stop())
    canvas.focus({ preventScroll: true })
    void checkTextCalibration(document)
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
