import { createElement as h, Fragment, useEffect, useRef } from 'react'
import { useValue } from '@tldraw/state-react'
import { Check, Crop, Download, FlipHorizontal2, FlipVertical2, Replace, RotateCw, ScanText, ZoomIn, ZoomOut } from 'lucide-react'
import { Slider as S } from 'radix-ui'
import { canvasShortcutFor } from '../../engine/index.js'
import { useAfterClose } from '../after-close.js'
import { useCropZoom } from '../crop-zoom.js'
import { Menu } from '../kit/index.js'
import { useUiText } from '../language.js'
import { annotationsOf, cropAspects } from '../media-parts.js'
import { BarMenu, line, LinkRow, More, SendRow } from './bar-parts.js'
import { useStudioText } from './language.js'
import { Row, Rows } from './menu-parts.js'
import { Button, caret, keyText } from './parts.js'

// The bar of a picture, the one while it is cropped, and the line its description is written in (#948).

const turns = [['flip-x', FlipHorizontal2, 'flipX'], ['flip-y', FlipVertical2, 'flipY'], ['rotate-quarter', RotateCw, 'turn']]

export function Picture({ interaction, chosen, media, run, onError }) {
  const text = useStudioText().bar
  const can = useValue('studio picture can', () => turns.filter(([id]) => interaction.canRunAction(id)).map(([id]) => id).join(' '), [interaction]).split(' ')
  const opener = useRef(null), after = useAfterClose(opener, onError)
  const key = id => {
    const shortcut = canvasShortcutFor(`action-${id}`)
    return shortcut ? keyText(shortcut) : undefined
  }
  return h(Fragment, null,
    h(Button, {
      icon: Crop, label: text.crop, 'data-testid': 'tool.image-crop', onClick: () => run(() => interaction.cropImage({ type: 'start', id: chosen.id })),
    }),
    line('more'),
    h(More, { label: text.more, opener, onCloseAutoFocus: after.onCloseAutoFocus },
      h(Rows, null,
        h(Row, { icon: Replace, label: text.replace, 'data-testid': 'tool.image-replace', onPick: () => run(() => media.replace(chosen.id)) }),
        h(Row, {
          icon: ScanText, label: text.alt, 'data-testid': 'tool.image-alt-text',
          onPick: () => after.later(() => interaction.imageAlt({ type: 'start', id: chosen.id })),
        }),
        annotationsOf('image').map(kind => h(SendRow, { key: kind, kind, id: chosen.id, send: media.annotate }))),
      h(LinkRow, { interaction, id: chosen.id, after }),
      h(Rows, null, turns.map(([id, icon, name]) => h(Row, {
        key: id, icon, label: text[name], keys: key(id), disabled: !can.includes(id), 'data-testid': `bar.${id}`,
        onPick: () => run(() => interaction.runAction(id)),
      }))),
      h(Rows, null, h(Row, {
        icon: Download, label: text.download, disabled: !chosen.file, 'data-testid': 'tool.image-download',
        onPick: () => run(() => media.download(chosen.file)),
      }))))
}

// The view's zoom while cropping, which takes the keys as cropping starts, as the old one's; the
// proportions and shapes, in a menu that stays open as one is chosen (Esc there ends cropping too);
// 还原 and 完成.
export function Cropping({ interaction, chosen, run }) {
  const text = useStudioText().bar
  const { value, slide, keys, step } = useCropZoom(interaction, run)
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
  const ratio = text.ratios[chosen.aspect] ?? text.ratio
  return h(Fragment, null,
    h('div', { className: 'st-crop-zoom' },
      h(Button, { icon: ZoomOut, label: text.zoomOut, size: 'small', quiet: true, disabled: value <= 0, onClick: () => step(-10) }),
      h(S.Root, { className: 'st-slider', 'data-testid': 'tool.image-zoom', min: 0, max: 100, step: 1, value: [value], ...slide },
        h(S.Track, { className: 'st-slider-track' }, h(S.Range, { className: 'st-slider-range' })),
        h(S.Thumb, { ref: thumb, className: 'st-slider-thumb', 'aria-label': text.zoom, onKeyDown: keys })),
      h(Button, { icon: ZoomIn, label: text.zoomIn, size: 'small', quiet: true, disabled: value >= 100, onClick: () => step(10) })),
    line('ratio'),
    h(Menu, {
      side: 'bottom', align: 'start', modal: false, updatePositionStrategy: 'always',
      onEscapeKeyDown: () => { escaped.current = true }, onCloseAutoFocus: closed,
      trigger: h(Button, { label: text.ratio, 'aria-label': text.named(text.ratio, ratio), 'data-testid': 'tool.image-aspect-ratio' }, ratio, caret()),
    }, cropAspects.map(id => h(Row, {
      key: id, label: text.ratios[id], ticked: chosen.aspect === id, stays: true, 'data-testid': `bar.ratio.${id}`,
      onPick: () => run(() => interaction.cropImage({ type: 'aspect', preset: id })),
    }))),
    h(Button, {
      label: text.reset, tip: false, 'data-testid': 'bar.crop-reset', onClick: () => run(() => interaction.cropImage({ type: 'reset' })),
    }, text.reset),
    line('done'),
    h(Button, {
      icon: Check, label: text.done, tone: 'brand', tip: false, 'data-testid': 'tool.image-crop-confirm',
      onClick: () => run(() => interaction.cropImage({ type: 'finish', toBoard: true })),
    }, text.done))
}

// A picture's or video's description, written straight into the editing layer's draft; the field takes
// the keys with what is written in it selected, so that typing replaces it.
export function Describing({ interaction, chosen, run }) {
  const text = useStudioText().bar, all = useUiText()
  const field = useRef(null)
  useEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [])
  return h(Fragment, null,
    h('input', {
      ref: field, className: 'st-field st-alt-field', 'data-testid': 'media-toolbar.alt-text-input', value: chosen.alt,
      placeholder: (chosen.kind === 'video' ? all.videoToolbar : all.imageToolbar).altField, 'aria-label': text.alt,
      onChange: event => run(() => interaction.imageAlt({ type: 'update', text: event.target.value })),
    }),
    h(Button, {
      label: text.done, tone: 'brand', size: 'small', tip: false, 'data-testid': 'tool.media-alt-text-confirm',
      onClick: () => run(() => interaction.imageAlt({ type: 'finish' })),
    }, text.done))
}
