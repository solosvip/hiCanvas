// The pictures that stopped animated ones are drawn from, each loaded once however many show it (./image.js).
// One moved to another band of the board (./paint-bands.js) is taken out of the page and put in again within
// one change, out first. Its picture is let go only after that change, for loading it anew takes a turn to the
// service and back, and the new one would show empty until then (#836).
const shared = new Map()

// The picture, loaded or on its way, and what to call once it is no longer drawn from.
export function sharePicture(document, src, later = setTimeout) {
  let one = shared.get(src)
  if (!one) {
    one = { image: document.createElement('img'), users: 0 }
    shared.set(src, one)
    // One that failed is not handed on: whoever asks next tries again, and hears of it.
    const forget = () => { if (shared.get(src) === one) shared.delete(src) }
    one.image.addEventListener('error', forget)
    one.leave = () => {
      if (--one.users) return
      forget()
      one.image.removeAttribute('src')
    }
    one.image.src = src
  }
  one.users++
  return [one.image, () => { later(one.leave) }]
}
