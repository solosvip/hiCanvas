import { mediaPartsOf, mediaShown } from '../media-parts.js'

// Which bar stands over what is chosen (#948), by what the editing layer says of it: `chosen` is each
// thing's kind (getChosen), `media` what the toolbar over a picture, video, page or slide set works
// on (getMediaToolbar), and `panel` what there is to write an AI frame's request in
// (getGenerationPanel). Null where there is none, and over what is locked: the board keeps a locked choice only while
// the right-click menu is open (#482), and that menu unlocks it. An AI frame with nothing in it is 'ai'. It draws
// nothing.
const styled = new Set(['geo', 'arrow', 'line', 'draw', 'highlight', 'text', 'note'])
export function barKind(chosen, media, panel) {
  if (!chosen?.length) return null
  if (chosen.length > 1) return 'many'
  const [one] = chosen
  // Slides with no page yet are asked for as any other AI frame is.
  if (panel && one.editable && (!media || panel.kind === 'slides')) return 'ai'
  if (media) return mediaShown(media) ? mediaPartsOf(media) : null
  if (!one.editable) return null
  if (styled.has(one.type)) return 'styled'
  if (one.type === 'frame' || one.type === 'group') return one.type
  return 'other'
}

// The colours as the approved prototype laid them out: eight to the first line, the pale four under them.
const colours = ['black', 'grey', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'light-red', 'light-green', 'light-blue', 'light-violet']
export const orderedColours = choices => [...colours.filter(colour => choices.includes(colour)), ...choices.filter(colour => !colours.includes(colour))]

// What the bar over a drawn thing or words offers, by its kind: the styles it has and, for a shape
// with words in it (`written`), the words' too. Words of their own have their size in a menu (`sizeMenu`);
// a drawn thing has it as the four weights, with words in it or not.
export function styledParts(type, written) {
  const text = type === 'text' || type === 'note'
  return {
    fill: type === 'geo' || type === 'draw' || type === 'arrow',
    dash: type === 'geo' || type === 'arrow' || type === 'line' || type === 'draw',
    words: text || written,
    sizeMenu: text,
    align: text || (type === 'geo' && written),
    upDown: type === 'note' || (type === 'geo' && written),
    shape: type === 'geo',
    arrow: type === 'arrow',
    spline: type === 'line',
  }
}
