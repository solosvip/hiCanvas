import { getSlidesPages, isSlidesContainer } from '../slides-layout.js'

// A slide set as its show presents it (#447, the old one's 演示幻灯片): its name as saved and its pages in
// their order, each its id, whether it is a picture or a page hiCanvas made ('image', 'page') and its
// size, as the old one measures a page it shows (16 by 9 for one without a size). null for anything that
// is not a slide set (taken away while it is shown, too). Read where the show is drawn, it follows the
// board: a page added, taken out or moved shows at once.
export function describeSlidesShow({ session, targets }, id) {
  const shape = typeof id === 'string' ? session.store.get(id) : null
  if (!isSlidesContainer(shape)) return null
  const children = targets.records.childIds(shape.id).map(child => session.store.get(child)).filter(Boolean)
  const size = (value, fallback) => Math.max(1, Number(value) || fallback)
  const pages = getSlidesPages(shape, children).map(page => Object.freeze({
    id: page.id, kind: page.type === 'image' ? 'image' : 'page', w: size(page.props.w, 16), h: size(page.props.h, 9),
  }))
  return Object.freeze({ id: shape.id, name: shape.props.name ?? '', pages: Object.freeze(pages) })
}
