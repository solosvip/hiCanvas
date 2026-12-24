import { createElement as h } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import { useAiFrame, useSizeField } from './ai-frame-edit.js'
import { Icon, aiMark, aiMarkMin, unmasked } from './kit/index.js'
import { useUiText } from './language.js'

const letters = Object.freeze({ w: 'W', h: 'H' })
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
  return h('label', { className: 'ui-ai-field' },
    h('span', { className: 'ui-ai-letter' }, letters[axis]),
    h('input', {
      'aria-label': text[axis], 'data-testid': `style.ai.${axis}`, inputMode: 'numeric', disabled,
      ...useSizeField(axis, size, edit),
    }))
}

// The AI frame's part of the style panel (#441, 功能清单 C05), as the old one's: shown while one AI
// image, page or film frame is chosen, below a line. 尺寸: the width and the height, the lock of
// the proportion between them; 比例: the seven proportions, the one the frame has marked. Each
// change is one step to undo; the editing layer keeps the sizes in bounds (#195).
export function AiFrameSize({ interaction, onError }) {
  const text = useUiText().stylePanel.aiFrame
  const { q, marked, edit } = useAiFrame(interaction, onError)
  if (!q) return null
  const disabled = !q.available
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
