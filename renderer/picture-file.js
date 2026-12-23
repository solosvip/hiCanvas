// What the beginning of a picture's file says of it, read before a smaller copy is made (./picture-worker.js).
// `head` holds the first bytes, a letter each.
export const headLength = 512 * 1024

// One that moves is left as it is, whatever the board says of it: a copy would stand still.
export const moves = head => /^GIF8|^.PNG[^]*acTL|^RIFF[^]{4}WEBP[^]*ANIM|^[^]{4}ftypavis/.test(head)

// The colours to make the copy in, those the picture is in itself: where thin red and white meet, their middle in the
// wide colours of the screen is not what the browser makes of them when it draws the picture, but paler (#809). A
// file of these kinds that says nothing of its colours has the usual ones. Any other may have more of them than the
// usual ones hold, and none is to be lost.
export const coloursOf = head => /^.PNG|^\xff\xd8|^RIFF[^]{4}WEBP/.test(head) && !/iCCP|cICP|cHRM|ICC_PROFILE|ICCP/.test(head)
  ? 'srgb' : 'display-p3'
