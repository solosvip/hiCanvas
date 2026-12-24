import { createElement as h, useEffect, useState } from 'react'
import { ArrowDownToLine, Images, SquarePlus } from 'lucide-react'
import { useDescribe } from '../language.js'
import { ago } from './ago.js'
import { useStudioText } from './language.js'
import { useSeen, useSmallPicture } from './look.js'
import { Button, glyph } from './parts.js'
import { Window } from './window.js'

// As large as a card of this window is (DESIGN.md, ui-studio-card-library-tall).
const points = 208

function Kept({ picture, hold, busy, onPut, onSave }) {
  const studio = useStudioText(), text = studio.library, [ref, seen] = useSeen()
  const file = useSmallPicture(hold, seen ? picture.src : null, points)
  return h('div', { ref, className: 'st-kept' },
    h('button', { type: 'button', className: 'st-kept-picture', 'aria-label': text.put, disabled: busy, onClick: onPut },
      file && h('img', { src: file, alt: '', draggable: false })),
    h('div', { className: 'st-kept-tools' },
      h(Button, { icon: SquarePlus, label: text.put, size: 'small', disabled: busy, onClick: onPut }),
      h(Button, { icon: ArrowDownToLine, label: text.download, size: 'small', onClick: onSave })),
    h('p', null, h('span', null, ago(picture.createdAt, studio.ago))))
}

// The pictures made for this board (#947), to be put on it or downloaded: also those that could not be put on it when
// they came. `results` is the host's: `list()`, `put(picture)` and `save(picture)`.
export function Library({ results, hold, onClose }) {
  const text = useStudioText().library, say = useDescribe()
  const [pictures, setPictures] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null)
  useEffect(() => {
    let wanted = true
    results.list().then(found => { if (wanted) setPictures(found) }, reason => { if (wanted) setError(reason) })
    return () => { wanted = false }
  }, [results])
  const put = async picture => {
    setBusy(true)
    setError(null)
    try {
      await results.put(picture)
      onClose()
    } catch (reason) {
      setError(reason)
      setBusy(false)
    }
  }
  const save = picture => results.save(picture).catch(setError)
  return h(Window, { title: text.title, className: 'st-library', onClose },
    error && h('p', { className: 'st-wrong', role: 'alert' }, say(error)),
    pictures?.length > 0 && h('div', { className: 'st-library-grid' },
      pictures.map(picture => h(Kept, { key: picture.src, picture, hold, busy, onPut: () => put(picture), onSave: () => save(picture) }))),
    pictures?.length === 0 && h('div', { className: 'st-none' }, glyph(Images, 22), h('b', null, text.none), h('span', null, text.noneHint)))
}
