// A picture of a board, as its address is written out in a page, wherever in it (markup, a style, a script): with or
// without the old virtual origin or this computer's service before it and the board it is of in it (/c/<board>/), and
// what follows ? or #. Never the end of a longer address: another site's, or one a script puts together (#873).
export const PICTURE_ADDRESS = new RegExp([
  /(?<![\w.:/}-])(?:https?:\/\/(?:cowart\.local|(?:127\.0\.0\.1|localhost|\[::1\]):\d+))?/,
  /\/(?:c\/[^/"'()\s<>]+\/)?(?:page-assets|assets)\/[^"'()\s<>?#]+\.(?:apng|avif|gif|jpe?g|png|svg|webp)(?:[?#][^"'()\s<>]*)?/,
].map(part => part.source).join(''), 'gi')
