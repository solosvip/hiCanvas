import { createElement as h } from 'react'
import { ImageUp, X } from 'lucide-react'
import { Icon } from './kit/index.js'
import { useUiText } from './language.js'
import { referenceLimit } from './references.js'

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
