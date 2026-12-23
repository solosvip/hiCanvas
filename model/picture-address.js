// A picture of a board, as its address is written out in a page, wherever in it (markup, a style, a script): with or
// without the old virtual origin before it and the board it is of in it (/c/<board>/), and what follows ? or #.
export const PICTURE_ADDRESS =
  /(?:https?:\/\/cowart\.local)?\/(?:c\/[^/]+\/)?(?:page-assets|assets)\/[^"'()\s<>?#]+\.(?:apng|avif|gif|jpe?g|png|svg|webp)(?:[?#][^"'()\s<>]*)?/gi
