import { createElement as h, useRef, useState } from 'react'
import { ImagePlus, Lock, LockOpen, X } from 'lucide-react'
import { ratioMark, useAiFrame, useSizeField } from '../ai-frame-edit.js'
import { filmSeconds } from '../generation-counts.js'
import { Popover } from '../kit/index.js'
import { useUiText } from '../language.js'
import { useModelChoice } from '../model-choice.js'
import { referenceLimit } from '../references.js'
import { BarMenu } from './bar-parts.js'
import { Segments } from './form-parts.js'
import { useStudioText } from './language.js'
import { Row, Rows } from './menu-parts.js'
import { Button, caret, glyph } from './parts.js'

// What goes with the line written over an AI frame (#963): the pictures to go by, the model, a film's
// style and length, how many pages, and the frame's size. Each says what it is at and opens to be changed.

// 参考图: chosen here, or pasted into the line. The chooser itself is unseen.
export function AddPicture({ references, disabled }) {
  const words = useUiText().generationPanel, full = references.files.length >= referenceLimit
  return h('span', { className: 'st-make-add' },
    h(Button, {
      icon: ImagePlus, label: words.reference, disabled: disabled || full, 'data-testid': 'make.reference', onClick: () => references.input.current?.click(),
    }),
    h('input', { ref: references.input, type: 'file', accept: 'image/*', multiple: true, hidden: true, onChange: references.chosen }))
}

// Those chosen, small, each with a button that takes it out.
export function Pictures({ references, failed, disabled }) {
  const words = useUiText().generationPanel
  return h('div', { className: 'st-make-pictures' }, references.previews.map((preview, index) => h('span', { key: preview.key, className: 'st-make-picture' },
    h('img', { src: preview.url, alt: words.preview(index + 1), draggable: false }),
    !disabled && h('button', {
      type: 'button', className: 'st-make-drop st-focus', 'aria-label': words.remove(index + 1), onClick: () => references.remove(index, failed),
    }, glyph(X, 12)))))
}

// The image model: a menu of those there are, or, where there is none yet, the way to add one.
export function Model({ models, disabled, onSettings }) {
  const text = useStudioText().make, { known, busy, choose, message } = useModelChoice(models)
  const chosen = known.models.find(model => model.id === known.activeModelId)
  if (!known.loading && !known.models.length && !message) {
    return h(Button, { label: text.addModel, tip: false, disabled: !onSettings, 'data-testid': 'make.add-model', onClick: onSettings }, text.addModel)
  }
  return h('span', { className: 'st-make-model' },
    h(BarMenu, {
      label: text.model, said: text.named(text.model, chosen?.name ?? text.loading), testId: 'make.model', disabled: disabled || busy || !known.models.length,
      now: h('span', { className: 'st-cut' }, chosen?.name ?? (known.loading ? text.loading : text.model)),
    }, h(Rows, null, known.models.map(model => h(Row, {
      key: model.id, label: model.name, ticked: model.id === known.activeModelId, onPick: () => choose(model.id),
    })))),
    message && h('span', { className: 'st-bar-alert', role: 'alert' }, message))
}

// A film's style, each saying what it is good for.
export function FilmStyle({ interaction, id, film, disabled, onError }) {
  const text = useStudioText().make, styles = useUiText().generationPanel.filmStyles
  return h(BarMenu, { label: text.style, now: styles[film.style][0], said: text.named(text.style, styles[film.style][0]), testId: 'make.style', disabled },
    h(Rows, null, Object.entries(styles).map(([style, [name, good]]) => h(Row, {
      key: style, className: 'st-make-style', label: name, note: good, ticked: style === film.style, 'data-testid': `make.style-${style}`,
      onPick: () => interaction.setFilmOptions({ id, style }).catch(onError),
    }))))
}

// A panel under one of the buttons that is left as it was with Esc, and kept however else it is shut:
// `onShut(kept)`.
function Drop({ label, said, now, testId, disabled, className, onShut, children }) {
  const [open, setOpen] = useState(false), escaped = useRef(false)
  return h(Popover, {
    side: 'bottom', align: 'start', updatePositionStrategy: 'always', className, open, 'aria-label': label,
    onOpenChange: next => {
      if (!next) onShut?.(!escaped.current)
      escaped.current = false
      setOpen(next)
    },
    onEscapeKeyDown: () => { escaped.current = true },
    trigger: h(Button, { label, 'aria-label': said, 'data-testid': testId, disabled }, now, caret()),
  }, children)
}

// How many: a few to pick from, or a number of one's own (`read` makes one of what is written).
function Count({ label, value, few, say, read, onPick, testId, disabled }) {
  const text = useStudioText().make, [written, setWritten] = useState('')
  const keep = kept => {
    if (kept && written.trim()) {
      const next = read(written)
      if (next !== value) onPick(next)
    }
    setWritten('')
  }
  return h(Drop, { label, said: text.named(label, say(value)), now: say(value), testId, disabled, className: 'st-count', onShut: keep },
    h(Segments, { label, value: String(value), options: few.map(n => [String(n), String(n)]), onPick: n => { setWritten(''); onPick(Number(n)) } }),
    h('label', { className: 'st-count-own' }, h('span', null, text.own),
      h('input', {
        className: 'st-field', inputMode: 'numeric', 'data-testid': `${testId}-own`, value: written, placeholder: few.includes(value) ? '' : String(value),
        onChange: event => setWritten(event.target.value.replace(/\D/g, '').slice(0, 3)),
        onKeyDown: event => { if (event.key === 'Enter') keep(true) },
      })))
}

export const FilmLength = ({ interaction, id, film, disabled, onError }) => {
  const text = useStudioText().make
  return h(Count, {
    label: text.length, value: film.duration, few: [5, 10, 15, 30, 60], say: text.seconds, disabled, testId: 'make.length',
    read: written => filmSeconds(written, film.duration), onPick: duration => { interaction.setFilmOptions({ id, duration }).catch(onError) },
  })
}

const mostPages = 50
export const Pages = ({ pages, onPick, disabled }) => {
  const text = useStudioText().make
  return h(Count, {
    label: text.pages, value: pages, few: [3, 5, 10, 20], say: text.count, disabled, testId: 'make.pages', onPick,
    read: written => Math.min(mostPages, Math.max(1, Number(written))),
  })
}

// The frame's size: its width and height with the lock between them, and the seven proportions. The
// button says the proportion it has, or, having none of them, its size.
export function FrameSize({ interaction, disabled, onError }) {
  const text = useStudioText().make, words = useUiText().stylePanel.aiFrame
  const { q, marked, edit } = useAiFrame(interaction, onError)
  if (!q) return null
  const now = marked ?? `${Math.round(q.w)} × ${Math.round(q.h)}`, off = disabled || !q.available
  return h(Drop, {
    label: text.size, said: text.named(text.size, now), now, testId: 'make.size', disabled: off, className: 'st-size',
    onShut: kept => edit({ type: kept ? 'finish' : 'cancel' }),
  },
  h('div', { className: 'st-size-sides' },
    h(Side, { axis: 'w', q, edit, label: words.w }),
    h(Button, {
      icon: q.locked ? Lock : LockOpen, size: 'small', label: q.locked ? words.unlock : words.lock, on: q.locked, 'data-testid': 'make.lock',
      onClick: () => edit({ type: 'lock', locked: !q.locked }),
    }),
    h(Side, { axis: 'h', q, edit, label: words.h })),
  h('div', { className: 'st-size-ratios' }, q.presets.map(preset => h('button', {
    key: preset.id, type: 'button', className: 'st-size-ratio st-focus', 'aria-pressed': preset.id === marked, 'data-testid': `make.ratio-${preset.id}`,
    onClick: () => edit({ type: 'preset', preset: preset.id }),
  }, h('i', { style: ratioMark(preset) }), h('span', null, preset.id)))))
}

const Side = ({ axis, q, edit, label }) => h('label', { className: 'st-size-side' }, h('span', null, axis.toUpperCase()),
  h('input', { className: 'st-field', inputMode: 'numeric', 'aria-label': label, 'data-testid': `make.${axis}`, ...useSizeField(axis, q, edit) }))
