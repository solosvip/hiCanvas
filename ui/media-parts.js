// What the toolbar over a chosen image, video, web page, film or slide set offers (#443, #948), by what
// the editing layer says of it (getMediaToolbar). It draws nothing: each interface draws its own.

// Which of its parts: the description while it is written, a slide set's, a video's, a web page's or
// film's, the crop's while cropping, else the image's.
export const mediaPartsOf = chosen => chosen.alt != null ? 'alt'
  : chosen.kind === 'slides' ? 'slides'
  : chosen.kind === 'video' ? 'video'
  : chosen.kind === 'web' || chosen.kind === 'film' ? 'page'
  : chosen.cropping ? 'crop'
  : 'image'

// Only over one that may be changed; a slide set's shows locked too (chosen with the right button),
// as the old one's.
export const mediaShown = chosen => Boolean(chosen) && (chosen.editable || chosen.kind === 'slides')

// The ways of 按标注 each kind has (annotation-send.js): a film has none.
export const annotationsOf = kind => ({ image: ['edit', 'html'], web: ['page-edit', 'page-image'], slides: ['slides-edit'] })[kind] ?? []

// What a page, a film or a slide set exports to, in the old menu's order.
export const exportFormats = kind => kind === 'film' ? ['film', 'html'] : ['image', 'html']

// The proportions and shapes a picture is cropped to, in the old menu's order.
export const cropAspects = Object.freeze(['original', 'square', 'circle', 'landscape', 'portrait', 'wide'])
