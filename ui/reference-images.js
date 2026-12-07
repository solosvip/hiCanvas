import { createElement as h, useEffect, useRef, useState } from 'react'
import { ImageUp, X } from 'lucide-react'
import { Icon } from './kit/index.js'
import { useUiText } from './language.js'

// As many as the old panel takes.
export const referenceLimit = 10

// The pictures a generation panel sends with its prompt (#447), as the old one keeps them: chosen with
// 参考图 (its file chooser takes several, pictures only) or pasted into the prompt, never more than
// referenceLimit, each shown small with a button that takes it out. `say(message)` tells the panel what
// went wrong (a file that is not a picture, one too many), `say(null)` that adding went well; taking one
// out clears what it said. The files themselves go to the host when the panel sends.
export function useReferences(say) {
  const text = useUiText().generationPanel
  const [files, setFiles] = useState([])
  const [previews, setPreviews] = useState([])
  const input = useRef(null)
  useEffect(() => {
    const made = files.map((file, index) => ({ key: `${file.name}-${file.size}-${file.lastModified}-${index}`, url: URL.createObjectURL(file) }))
    setPreviews(made)
    return () => made.forEach(preview => URL.revokeObjectURL(preview.url))
  }, [files])
  const forget = () => { if (input.current) input.current.value = '' }
  // Pictures added up to the limit; past it, those that fit and a warning.
  const add = pictures => {
    const room = Math.max(0, referenceLimit - files.length)
    if (!room) { say(text.tooMany(referenceLimit)); return }
    setFiles(current => [...current, ...pictures.slice(0, room)].slice(0, referenceLimit))
    say(pictures.length > room ? text.tooMany(referenceLimit) : null)
  }
  return {
    files, previews, input,
    // Chosen in the file chooser: pictures only, or none of them.
    chosen(event) {
      const picked = Array.from(event.target.files || [])
      if (!picked.length) return
      if (picked.some(file => !file.type.startsWith('image/'))) say(text.notPicture)
      else add(picked)
      forget()
    },
    // Pasted into the prompt: its pictures, the paste then taken from the board; words paste as words.
    pasted(event) {
      const data = event.clipboardData
      const items = Array.from(data?.items || []).filter(item => item.kind === 'file' && item.type.startsWith('image/'))
        .map(item => item.getAsFile()).filter(Boolean)
      const pictures = items.length ? items : Array.from(data?.files || []).filter(file => file.type.startsWith('image/'))
      if (!pictures.length) return
      event.preventDefault()
      event.stopPropagation()
      add(pictures)
    },
    remove(index, wasWarning) {
      setFiles(current => current.filter((_file, i) => i !== index))
      forget()
      if (wasWarning) say(null)
    },
    clear() { setFiles([]); forget() },
  }
}

// The row of them above the prompt: each picture with its button, then 参考图 while there is room,
// and the file chooser it opens (unseen). Pressed, 参考图 opens the chooser.
export function ReferenceRow({ references, warning }) {
  const text = useUiText().generationPanel
  const { files, previews, input } = references
  return h('div', { className: 'ui-gen-references' },
    h('div', { className: 'ui-gen-strip' },
      previews.map((preview, index) => h('div', { className: 'ui-gen-preview', key: preview.key },
        h('img', { alt: text.preview(index + 1), src: preview.url }),
        h('button', { type: 'button', className: 'ui-gen-remove', 'aria-label': text.remove(index + 1), onClick: () => references.remove(index, warning) },
          h(Icon, { icon: X })))),
      files.length < referenceLimit && h('button', {
        type: 'button', className: 'ui-gen-reference', 'aria-label': text.choose, onClick: () => input.current?.click(),
      }, h(Icon, { icon: ImageUp }), h('span', null, text.reference))),
    h('input', { ref: input, type: 'file', accept: 'image/*', multiple: true, className: 'ui-gen-file', onChange: references.chosen }))
}
