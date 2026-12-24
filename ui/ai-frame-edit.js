import { useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { aiMark, aiMarkMin } from './kit/index.js'

// How big a chosen AI frame is and how that is changed (#441, 功能清单 C05), apart from how it is drawn.

// A size typed into a field: a positive number, or null for anything else (nothing, words, zero).
export const typedSize = typed => { const n = Number(typed); return typed.trim() && Number.isFinite(n) && n > 0 ? n : null }
// What leaving a field does with its draft: Esc, or something typed that is not a size, puts it back;
// otherwise it is kept (nothing typed keeps nothing).
export const leaving = (typed, putBack) => putBack || (typed !== null && typedSize(typed) === null) ? 'cancel' : 'finish'

// A proportion's mark: its frame drawn in at most ui-ai-mark, its shorter side at least ui-ai-mark-min.
export const ratioMark = ({ w, h: height }) => {
  const scale = Math.min(aiMark / w, aiMark / height), side = n => `${Math.max(aiMarkMin, Math.round(n * scale))}px`
  return { width: side(w), height: side(height) }
}

// What a field of one of the sizes does: pressed, it starts a draft the frame shows as it is typed (the
// other size follows while the proportion is locked); Enter or leaving it keeps the draft, Esc puts it
// back, as does leaving it with something that is not a size in it.
export function useSizeField(axis, size, edit) {
  const [typed, setTyped] = useState(null)
  const putBack = useRef(false)
  return {
    value: typed ?? String(Math.round(size[axis])),
    onFocus: () => edit({ type: 'start' }),
    onChange: event => {
      setTyped(event.target.value)
      const n = typedSize(event.target.value)
      if (n !== null) edit({ type: 'update', [axis]: n })
    },
    onBlur: () => {
      const type = leaving(typed, putBack.current)
      putBack.current = false
      setTyped(null)
      return edit({ type })
    },
    onKeyDown: event => {
      if (event.key === 'Escape') putBack.current = true
      if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
    },
  }
}

// The chosen AI image, page or film frame's size (null where none is chosen alone), the proportion of the
// seven it has, within a hundredth, as the old one finds it, and `edit(action)`. One edit after another:
// pressing a proportion while typing first leaves the field, whose size is still being kept when the
// press comes, and the editing layer takes one at a time.
export function useAiFrame(interaction, onError) {
  const shown = useValue('ai frame size', () => {
    const q = interaction.getAiFrameSize()
    return JSON.stringify(q.id ? { w: q.w, h: q.h, locked: q.locked, ratio: q.ratio, available: q.available, presets: q.presets } : null)
  }, [interaction])
  const queue = useRef(Promise.resolve())
  const q = JSON.parse(shown)
  const edit = action => {
    const next = queue.current.then(() => interaction.editAiFrameSize(action)).catch(onError)
    queue.current = next
    return next
  }
  return { q, edit, marked: q?.presets.find(preset => Math.abs(q.w / q.h - preset.ratio) < 0.01)?.id }
}
