import { createElement as h, Fragment, useEffect, useRef } from 'react'
import { Check, Crop, Download, ImageUp, Scan } from 'lucide-react'
import { Slider as S } from 'radix-ui'
import { contextToolbarGap, Icon, IconButton, Menu, MenuCheckItem } from './kit/index.js'
import { AnnotationButtons } from './annotation-buttons.js'
import { useCropZoom } from './crop-zoom.js'
import { annotationsOf, cropAspects } from './media-parts.js'
import { useUiText } from './language.js'

const stayOpen = event => event.preventDefault()
// A button on a media toolbar, left out of Tab's order, as the old one's (Tab there goes from shape to shape).
export const toolbarButton = (testId, props, ...children) => h(IconButton, {
  key: testId, 'data-testid': testId, tooltipSide: 'top', tabIndex: -1, ...props,
}, ...children)
const button = toolbarButton

// The image's parts of the toolbar over it (#443, media-toolbar.js), as the old one's on 2026-12-05:
// 替换, 裁剪, 下载原图 and 替代文本 (a 文 for its icon), then 按标注修改 and 按标注生成网页; while
// cropping, the view's zoom, the proportions and 确定. `media.replace(id)` asks for a picture to put
// in its place, `download(file)` saves its own, `annotate(kind, id)` sends it with its annotations
// (annotation-buttons.js).
export function ImageParts({ interaction, image, media, run }) {
  const text = useUiText().imageToolbar
  return h(Fragment, null,
    button('tool.image-replace', { icon: ImageUp, label: text.replace, onClick: () => run(() => media.replace(image.id)) }),
    button('tool.image-crop', { icon: Crop, label: text.crop, onClick: () => run(() => interaction.cropImage({ type: 'start', id: image.id })) }),
    button('tool.image-download', { icon: Download, label: text.download, disabled: !image.file, onClick: () => run(() => media.download(image.file)) }),
    button('tool.image-alt-text', { label: text.alt, onClick: () => run(() => interaction.imageAlt({ type: 'start', id: image.id })) },
      h('span', { className: 'ui-image-alt-mark', 'aria-hidden': true }, text.altMark)),
    h(AnnotationButtons, { targetId: image.id, shown: annotationsOf('image'), send: media.annotate }))
}

// The view's zoom while cropping (crop-zoom.js), which takes the keys as cropping starts, as the old
// one's. The proportions, in a menu opened over its button that stays open as one is chosen (its tick
// moves to it), as the old one's; Esc there ends cropping too, the keys going back to the board, as the
// old one's. Before 确定 a line, drawn as its left edge.
export function CropParts({ interaction, image, run }) {
  const text = useUiText().imageToolbar
  const { value, slide, keys } = useCropZoom(interaction, run)
  const thumb = useRef(null), escaped = useRef(false)
  // The slider shows its thumb once it has counted it, a moment after it is drawn.
  useEffect(() => {
    const view = thumb.current?.ownerDocument.defaultView
    const frame = view?.requestAnimationFrame(() => thumb.current?.focus({ preventScroll: true }))
    return () => view?.cancelAnimationFrame(frame)
  }, [])
  const closed = event => {
    if (!escaped.current) return
    escaped.current = false
    event.preventDefault()
    run(() => interaction.cropImage({ type: 'finish', toBoard: true }))
  }
  const aspect = button('tool.image-aspect-ratio', { label: text.aspect, className: 'ui-crop-aspect' }, h(Icon, { icon: Scan }))
  return h(Fragment, null,
    h('div', { className: 'ui-crop-zoom-box' },
      h(S.Root, {
        className: 'ui-slider ui-crop-zoom', 'data-testid': 'tool.image-zoom', min: 0, max: 100, step: 1, value: [value],
        ...slide,
      },
      h(S.Track, { className: 'ui-slider-track' }, h(S.Range, { className: 'ui-slider-range' })),
      h(S.Thumb, { ref: thumb, className: 'ui-slider-thumb', 'aria-label': text.zoom, onKeyDown: keys }))),
    h(Menu, {
      trigger: aspect, side: 'top', align: 'center', sideOffset: contextToolbarGap,
      onEscapeKeyDown: () => { escaped.current = true }, onCloseAutoFocus: closed,
    }, cropAspects.map(id => h(MenuCheckItem, {
      key: id, label: text.aspects[id], mark: 'tick', checked: image.aspect === id, onSelect: stayOpen,
      onCheckedChange: () => run(() => interaction.cropImage({ type: 'aspect', preset: id })),
    }))),
    button('tool.image-crop-confirm', {
      icon: Check, label: text.done, className: 'ui-crop-confirm', onClick: () => run(() => interaction.cropImage({ type: 'finish' })),
    }))
}
