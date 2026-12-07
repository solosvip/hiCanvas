import { createElement as h, Fragment, useEffect, useRef } from 'react'
import { useValue } from '@tldraw/state-react'
import { Check, Download, ImageUp, Play, ScanText } from 'lucide-react'
import { AnnotationButtons } from './annotation-buttons.js'
import { ContextToolbar } from './context-toolbar.js'
import { ExportMenu } from './export-menu.js'
import { PageEditButton } from './page-edit-button.js'
import { CropParts, ImageParts, toolbarButton as button } from './image-toolbar.js'
import { press } from './row-button.js'
import { Icon, IconButton, unmasked } from './kit/index.js'
import { useUiText } from './language.js'

// Each kind's toolbar words in the table `all`.
const wordsOf = all => ({ image: all.imageToolbar, video: all.videoToolbar, web: all.webToolbar, film: all.filmToolbar, slides: all.slidesToolbar })

// The toolbar over a chosen image, video, web page, film or slide set (#443), whichever the editing layer
// says is chosen: the image's (image-toolbar.js), a page's or film's 导出, a slide set's, or the video's, as the old one on
// 2026-12-05: 替换, 下载原图 and 替代文本 (its icon the old one's); while an image's or video's
// description is written, the field and 确定 (Enter keeps it, Esc leaves it as it was, a press on
// the board keeps it), the same for both. Only over one that
// may be changed. `media` is the host's: `replace(id)` asks for a file of its kind to put in its place,
// `download(file)` saves its own, `annotate(kind, id)` sends an image or web page with its annotations,
// `exportPage(id, format, options)` exports a page or film, `editPage(id)` starts editing its words and
// `finishPageEdit(id)` saves them and ends the editing; `exportSlides(id, format, options)` exports a
// slide set; `onPresent(id)` opens a slide set's show. A slide set's shows locked too (chosen with the right button),
// as the old one's.
export function MediaToolbar({ interaction, media, onPresent, onError }) {
  const words = wordsOf(useUiText())
  const shown = useValue('media toolbar', () => JSON.stringify(interaction.getMediaToolbar()), [interaction])
  const chosen = JSON.parse(shown)
  if (!chosen || !chosen.editable && chosen.kind !== 'slides') return null
  const run = act => press(act, onError)
  const parts = chosen.alt != null ? h(AltParts, { interaction, chosen, run })
    : chosen.kind === 'slides' ? h(SlidesParts, { chosen, media, onPresent })
    : chosen.kind === 'video' ? h(VideoParts, { interaction, chosen, media, run })
    : chosen.kind === 'web' || chosen.kind === 'film' ? h(PageParts, { chosen, media })
    : chosen.cropping ? h(CropParts, { interaction, image: chosen, run })
    : h(ImageParts, { interaction, image: chosen, media, run })
  return h(ContextToolbar, { interaction, label: words[chosen.kind].name, testId: `${chosen.kind}-toolbar` }, parts)
}

function VideoParts({ interaction, chosen, media, run }) {
  const text = useUiText().imageToolbar
  return h(Fragment, null,
    button('tool.video-replace', { icon: ImageUp, label: text.replace, onClick: () => run(() => media.replace(chosen.id)) }),
    button('tool.video-download', { icon: Download, label: text.download, disabled: !chosen.file, onClick: () => run(() => media.download(chosen.file)) }),
    button('tool.video-alt-text', { icon: ScanText, label: text.alt, onClick: () => run(() => interaction.imageAlt({ type: 'start', id: chosen.id })) }))
}

// A web page's or film's parts (#443), as the old one's on 2026-12-05: 导出 (export-menu.js), to a
// picture or, for a film, an MP4, or to HTML; the host's `exportPage(id, format, options)` makes and
// saves it. Its button named as the old one's, by what it exports. Then 编辑文本, and while the
// page's words are edited, 完成编辑 alone (page-edit-button.js). A web page's end with 按标注修改 and
// 按标注生图 (annotation-buttons.js), a film's not.
function PageParts({ chosen, media }) {
  const edit = h(PageEditButton, { key: `edit ${chosen.id}`, chosen, media })
  if (chosen.editing) return edit
  return h(Fragment, null, h(ExportMenu, {
    key: chosen.id, testId: `tool.cowart-export-html-${chosen.id}`, formats: chosen.kind === 'film' ? ['film', 'html'] : ['image', 'html'],
    run: (format, options) => media.exportPage(chosen.id, format, options),
  }), edit, chosen.kind === 'web' && h(AnnotationButtons, { targetId: chosen.id, shown: ['page-edit', 'page-image'], send: media.annotate }))
}

// A slide set's parts (#443), as the old one's on 2026-12-05: 导出, to pictures or HTML, its pages
// in their order; greyed while the set has no pages. The host's `exportSlides(id, format, options)`
// saves them among the board's exports. Then 演示幻灯片, there with no pages too (#447, its show says
// how to add them), a labelled tool as 按标注修改 is, with the old one's icon drawn as SVG; and once it
// has pages, 按标注修改 (annotation-buttons.js).
function SlidesParts({ chosen, media, onPresent }) {
  const words = wordsOf(useUiText())
  return h(Fragment, null, h(ExportMenu, {
    key: chosen.id, testId: `tool.cowart-export-slides-${chosen.id}`, formats: ['image', 'html'], disabled: !chosen.pages,
    run: (format, options) => media.exportSlides(chosen.id, format, options),
  }), h(IconButton, {
    'data-testid': 'tool.cowart-slides-present', className: 'ui-tool-labelled ui-slides-present', label: words.slides.present, tooltipSide: 'top',
    tabIndex: -1, onClick: () => onPresent(chosen.id),
  }, h(Icon, { icon: present, small: true }), h('span', { className: 'ui-annotation-name' }, words.slides.present)),
  chosen.pages > 0 && h(AnnotationButtons, { targetId: chosen.id, shown: ['slides-edit'], send: media.annotate }))
}
const present = unmasked(Play)

// The description, written straight into the editing layer's draft; the field takes the focus with
// what is written in it selected, as the old one's, so that typing replaces it.
function AltParts({ interaction, chosen, run }) {
  const all = useUiText()
  const text = all.imageToolbar
  const words = wordsOf(all)
  const field = useRef(null)
  useEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [])
  return h(Fragment, null,
    h('div', { className: 'ui-image-alt' }, h('input', {
      ref: field, className: 'ui-image-alt-field', 'data-testid': 'media-toolbar.alt-text-input', value: chosen.alt,
      placeholder: words[chosen.kind].altField, 'aria-label': text.alt,
      onChange: event => run(() => interaction.imageAlt({ type: 'update', text: event.target.value })),
    })),
    button('tool.media-alt-text-confirm', { icon: Check, label: text.done, onClick: () => run(() => interaction.imageAlt({ type: 'finish' })) }))
}
