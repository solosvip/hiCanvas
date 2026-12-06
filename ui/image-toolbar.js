import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Check, Crop, Download, ImageUp, Scan } from 'lucide-react'
import { Slider as S } from 'radix-ui'
import { contextToolbarGap, Icon, IconButton, Menu, MenuCheckItem } from './kit/index.js'
import { AnnotationButtons } from './annotation-buttons.js'
import { ContextToolbar } from './context-toolbar.js'
import { press } from './row-button.js'
import { useSliderSteps } from './slider-steps.js'
import { uiText } from './text.js'

const text = uiText.imageToolbar
const aspects = ['original', 'square', 'circle', 'landscape', 'portrait', 'wide']
const stayOpen = event => event.preventDefault()
// Its buttons are left out of Tab's order, as the old one's (Tab there goes from shape to shape).
const button = (testId, props, ...children) => h(IconButton, { key: testId, 'data-testid': testId, tooltipSide: 'top', tabIndex: -1, ...props }, ...children)

// The toolbar over a chosen image (#443), as the old one on 2026-12-05: 替换, 裁剪, 下载原图 and
// 替代文本 (a 文 for its icon), then 按标注修改 and 按标注生成网页; while cropping, the view's zoom,
// the proportions and 确定; while its description is written, the field and 确定 (Enter keeps it,
// Esc leaves it as it was, a press on the board keeps it). Only over an image that may be changed.
// `media` is the host's: `replace(id)` asks for a picture to put in its place, `download(file)`
// saves its own, `annotate(kind, id)` sends it with its annotations (annotation-buttons.js).
export function ImageToolbar({ interaction, media, onError }) {
  const shown = useValue('image toolbar', () => JSON.stringify(interaction.getImageToolbar()), [interaction])
  const image = JSON.parse(shown)
  if (!image?.editable) return null
  const run = act => press(act, onError)
  const parts = image.alt != null ? h(AltParts, { interaction, image, run })
    : image.cropping ? h(CropParts, { interaction, image, run })
    : h(ImageParts, { interaction, image, media, run })
  return h(ContextToolbar, { interaction, label: text.name, testId: 'image-toolbar' }, parts)
}

function ImageParts({ interaction, image, media, run }) {
  return h(Fragment, null,
    button('tool.image-replace', { icon: ImageUp, label: text.replace, onClick: () => run(() => media.replace(image.id)) }),
    button('tool.image-crop', { icon: Crop, label: text.crop, onClick: () => run(() => interaction.cropImage({ type: 'start', id: image.id })) }),
    button('tool.image-download', { icon: Download, label: text.download, disabled: !image.file, onClick: () => run(() => media.download(image.file)) }),
    button('tool.image-alt-text', { label: text.alt, onClick: () => run(() => interaction.imageAlt({ type: 'start', id: image.id })) },
      h('span', { className: 'ui-image-alt-mark', 'aria-hidden': true }, text.altMark)),
    h(AnnotationButtons, { imageId: image.id, send: media.annotate }))
}

// The view's zoom while cropping, 0 to 100, which takes the keys as cropping starts, as the old one's:
// one step to undo for each drag of it or each key (the old one lets the first change after cropping
// starts go by: here each one counts); Enter there ends cropping, and so does Esc, the keys then going
// back to the board (the old one also lets the picture go: here Esc ends one thing). The proportions,
// in a menu opened over its button that stays open as one is chosen (its tick moves to it), as the
// old one's; Esc there ends cropping too, the keys going back to the board, as the old one's. Before
// 确定 a line, drawn as its left edge.
function CropParts({ interaction, image, run }) {
  const zoom = useValue('crop zoom', () => interaction.state.get().cropZoom, [interaction])
  const [moving, setMoving] = useState(null)
  const zooming = useRef(false), thumb = useRef(null), escaped = useRef(false)
  // The slider shows its thumb once it has counted it, a moment after it is drawn.
  useEffect(() => {
    const view = thumb.current?.ownerDocument.defaultView
    const frame = view?.requestAnimationFrame(() => thumb.current?.focus({ preventScroll: true }))
    return () => view?.cancelAnimationFrame(frame)
  }, [])
  // Each change is shown at once; settled (a key's change, or a drag let go) it is one step to undo.
  const move = ([value]) => {
    if (!zooming.current) { zooming.current = true; interaction.cropImage({ type: 'zoom_begin' }) }
    setMoving(value)
    interaction.cropImage({ type: 'zoom', value })
  }
  const stop = type => {
    zooming.current = false
    setMoving(null)
    return interaction.cropImage({ type })
  }
  // Let go where it started, the zoom it opened is put away (cancel, with one open, ends only that).
  const slide = useSliderSteps(value => run(() => move(value)), value => run(() => { move(value); return stop('zoom_end') }),
    () => zooming.current && run(() => stop('cancel')))
  const closed = event => {
    if (!escaped.current) return
    escaped.current = false
    event.preventDefault()
    run(() => interaction.cropImage({ type: 'finish', toBoard: true }))
  }
  const keys = event => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    run(() => interaction.cropImage({ type: 'finish', toBoard: event.key === 'Escape' }))
  }
  const aspect = button('tool.image-aspect-ratio', { label: text.aspect, className: 'ui-crop-aspect' }, h(Icon, { icon: Scan }))
  return h(Fragment, null,
    h('div', { className: 'ui-crop-zoom-box' },
      h(S.Root, {
        className: 'ui-slider ui-crop-zoom', 'data-testid': 'tool.image-zoom', min: 0, max: 100, step: 1, value: [moving ?? zoom],
        ...slide,
      },
      h(S.Track, { className: 'ui-slider-track' }, h(S.Range, { className: 'ui-slider-range' })),
      h(S.Thumb, { ref: thumb, className: 'ui-slider-thumb', 'aria-label': text.zoom, onKeyDown: keys }))),
    h(Menu, {
      trigger: aspect, side: 'top', align: 'center', sideOffset: contextToolbarGap,
      onEscapeKeyDown: () => { escaped.current = true }, onCloseAutoFocus: closed,
    }, aspects.map(id => h(MenuCheckItem, {
      key: id, label: text.aspects[id], mark: 'tick', checked: image.aspect === id, onSelect: stayOpen,
      onCheckedChange: () => run(() => interaction.cropImage({ type: 'aspect', preset: id })),
    }))),
    button('tool.image-crop-confirm', {
      icon: Check, label: text.done, className: 'ui-crop-confirm', onClick: () => run(() => interaction.cropImage({ type: 'finish' })),
    }))
}

// The description, written straight into the editing layer's draft; the field takes the focus with
// what is written in it selected, as the old one's, so that typing replaces it.
function AltParts({ interaction, image, run }) {
  const field = useRef(null)
  useEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [])
  return h(Fragment, null,
    h('div', { className: 'ui-image-alt' }, h('input', {
      ref: field, className: 'ui-image-alt-field', 'data-testid': 'media-toolbar.alt-text-input', value: image.alt, placeholder: text.altField,
      'aria-label': text.alt, onChange: event => run(() => interaction.imageAlt({ type: 'update', text: event.target.value })),
    })),
    button('tool.media-alt-text-confirm', { icon: Check, label: text.done, onClick: () => run(() => interaction.imageAlt({ type: 'finish' })) }))
}
