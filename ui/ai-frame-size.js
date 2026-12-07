import { createElement as h, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Lock, LockOpen } from 'lucide-react'
import { Icon, aiMark, aiMarkMin, unmasked } from './kit/index.js'
import { useUiText } from './language.js'

const letters = Object.freeze({ w: 'W', h: 'H' })
// A size typed into a field: a positive number, or null for anything else (nothing, words, zero).
export const typedSize = typed => { const n = Number(typed); return typed.trim() && Number.isFinite(n) && n > 0 ? n : null }
// What leaving a field does with its draft: Esc, or something typed that is not a size, puts it back;
// otherwise it is kept (nothing typed keeps nothing).
export const leaving = (typed, putBack) => putBack || (typed !== null && typedSize(typed) === null) ? 'cancel' : 'finish'
// A proportion's mark: its frame drawn in at most ui-ai-mark, its shorter side at least ui-ai-mark-min.
const mark = ({ w, h: height }) => {
  const scale = Math.min(aiMark / w, aiMark / height), side = n => `${Math.max(aiMarkMin, Math.round(n * scale))}px`
  return { width: side(w), height: side(height) }
}

// One of the frame's sizes: its letter, then the number. Pressed, it starts a draft the frame shows
// as it is typed (the other size follows while the proportion is locked); Enter or leaving it keeps
// the draft, Esc puts it back, as does leaving it with something that is not a size in it.
function SizeField({ axis, size, disabled, edit }) {
  const text = useUiText().stylePanel.aiFrame
  const [typed, setTyped] = useState(null)
  const putBack = useRef(false)
  const leave = () => {
    const type = leaving(typed, putBack.current)
    putBack.current = false
    setTyped(null)
    return edit({ type })
  }
  return h('label', { className: 'ui-ai-field' },
    h('span', { className: 'ui-ai-letter' }, letters[axis]),
    h('input', {
      'aria-label': text[axis], 'data-testid': `style.ai.${axis}`, inputMode: 'numeric', disabled,
      value: typed ?? String(Math.round(size[axis])),
      onFocus: () => edit({ type: 'start' }),
      onChange: event => {
        setTyped(event.target.value)
        const n = typedSize(event.target.value)
        if (n !== null) edit({ type: 'update', [axis]: n })
      },
      onBlur: leave,
      onKeyDown: event => {
        if (event.key === 'Escape') putBack.current = true
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
      },
    }))
}

// The AI frame's part of the style panel (#441, 功能清单 C05), as the old one's: shown while one AI
// image, page or film frame is chosen, below a line. 尺寸: the width and the height, the lock of
// the proportion between them; 比例: the seven proportions, the one the frame has marked. Each
// change is one step to undo; the editing layer keeps the sizes in bounds (#195).
export function AiFrameSize({ interaction, onError }) {
  const text = useUiText().stylePanel.aiFrame
  const shown = useValue('ai frame size', () => {
    const q = interaction.getAiFrameSize()
    return JSON.stringify(q.id ? { w: q.w, h: q.h, locked: q.locked, ratio: q.ratio, available: q.available, presets: q.presets } : null)
  }, [interaction])
  // One edit after another: pressing a proportion while typing first leaves the field, whose size
  // is still being kept when the press comes, and the editing layer takes one at a time.
  const queue = useRef(Promise.resolve())
  const q = JSON.parse(shown)
  if (!q) return null
  const edit = action => {
    const next = queue.current.then(() => interaction.editAiFrameSize(action)).catch(onError)
    queue.current = next
    return next
  }
  const disabled = !q.available
  // The proportion the frame has, within a hundredth, as the old one finds it.
  const marked = q.presets.find(preset => Math.abs(q.w / q.h - preset.ratio) < 0.01)?.id
  return h('section', { className: 'ui-ai', 'data-testid': 'style.ai', 'aria-label': text.name },
    h('div', { className: 'ui-ai-section' },
      h('div', { className: 'ui-ai-heading' }, h('span', null, text.size)),
      h('div', { className: 'ui-ai-sizes' },
        h(SizeField, { axis: 'w', size: q, disabled, edit }),
        h('button', {
          type: 'button', className: 'ui-ai-lock', 'data-testid': 'style.ai.lock', 'aria-label': q.locked ? text.unlock : text.lock,
          'aria-pressed': q.locked, disabled, onClick: () => edit({ type: 'lock', locked: !q.locked }),
        }, h(Icon, { icon: unmasked(q.locked ? Lock : LockOpen) })),
        h(SizeField, { axis: 'h', size: q, disabled, edit }))),
    h('div', { className: 'ui-ai-section' },
      h('div', { className: 'ui-ai-heading' }, h('span', null, text.ratio)),
      h('div', { className: 'ui-ai-presets' }, q.presets.map(preset => h('button', {
        key: preset.id, type: 'button', className: 'ui-ai-preset', 'data-testid': `style.ai.${preset.id}`, 'aria-pressed': preset.id === marked,
        disabled, onClick: () => edit({ type: 'preset', preset: preset.id }),
      }, h('span', { className: 'ui-ai-mark', style: mark(preset) }), h('span', null, preset.id))))))
}
