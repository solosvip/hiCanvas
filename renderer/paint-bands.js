// The board cut into bands where WebKit draws something in a layer of its own (#836). WebKit draws a video, or a page
// in a frame that moves, apart from what is around it; an element with a transform that holds one is then drawn apart
// too, at the size it was laid out at, and magnified after: all of it turns soft, text and pictures alike. So each of
// them has a band of its own, that no transformed world with other things in it holds one.
//
// A band is as large as the window and drawn anew at each zoom, so there are to be few (#853). What is beside a video
// may be painted before it or after, nobody can tell: it stays at the bottom, wherever it stands in the paint order.
// Only what lies over a video or a page goes into the band above them, and with it what lies over that. So one band
// more does for a board of any number of pages with notes on them, and it takes a page on a note on a page for another.
// What is inside a framed page cannot be seen from outside: every embed counts.
const layered = ['video', 'embed']
export function layersOf(store) {
  const queries = layered.map(type => store.query.ids('shape', () => ({ type: { eq: type } })))
  return () => {
    const sets = queries.map(query => query.get())
    return sets.some(set => set.size) ? id => sets.some(set => set.has(id)) : null
  }
}

// Whether there is a layer somewhere inside a shape. One that has any (a frame with a video in it) is drawn in a box
// of its own as a layer is.
const holding = (ids, isLayer) => {
  const known = new Map(), holds = id => {
    if (!known.has(id)) known.set(id, ids(id).some(one => isLayer(one) || holds(one)))
    return known.get(id)
  }
  return holds
}

// How many bands up a shape is painted, for each that is not at the bottom of its box or of the board: over what it
// covers, a layer or a box one more. `ids(parent)` gives a shape's children in paint order; `reach(id)` how far one of
// them is painted, in the coordinates of its parent (./paint-reach.js), null for nothing at all. It is asked of a layer
// and of what is above one only.
const everywhere = Object.freeze({ left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity })
const meet = (a, b) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
export function levelsOf(ids, isLayer, root, reach = () => everywhere) {
  const levels = new Map(), holds = holding(ids, isLayer)
  const walk = parent => {
    // What may be covered: the layers, and all that is above the bottom. `least`: how high up what covers one goes.
    const under = []
    let most = 0
    for (const id of ids(parent)) {
      const box = holds(id), apart = box || isLayer(id)
      if (box) walk(id)
      if (!apart && !under.length) continue
      const place = reach(id)
      if (!place) continue
      let level = 0
      for (let i = under.length - 1; i >= 0 && level < most; i--) {
        const one = under[i], least = apart ? one.level : one.least
        if (least > level && meet(place, one.place)) level = least
      }
      if (level) levels.set(id, level)
      if (!level && !apart) continue
      under.push({ place, level, least: apart ? level + 1 : level })
      most = Math.max(most, under.at(-1).least)
    }
  }
  walk(root)
  return levels
}
export const sameLevels = (a, b) => a === b || Boolean(a && b) && a.size === b.size && [...a].every(([id, level]) => b.get(id) === level)

// The first band inside a box: the body of the shape the box is for, and what in it is below its first layer.
const firstIn = id => `in:${id}`

// `bands` are all the bands from the bottom up; a box is one of them, with the `bands` of what is in it: what fades
// the shape fades the box, once. Faded in each band apart, what is below would show through what is above it. The box
// is there whatever the opacity, so that a change of that moves nothing to another place. `own` says for each shape
// the band its own body is in; for one that has a box, `span` has every band that it or anything inside it is in, and
// `last` the topmost of those. A band's key says how high up it is, so that a layer added to the board leaves the
// others as they are. A layer that is not shown leaves its band empty.
export function paintBands(ids, isLayer, root, levels = levelsOf(ids, isLayer, root)) {
  const own = new Map(), span = new Map(), last = new Map(), holds = holding(ids, isLayer)
  const draw = (id, band, boxes) => {
    own.set(id, band)
    for (const box of boxes) span.get(box).add(band)
  }
  const whole = (id, band, boxes) => {
    draw(id, band, boxes)
    for (const child of ids(id)) whole(child, band, boxes)
  }
  const walk = (parent, first, boxes) => {
    const plain = [{ key: first }], apart = []
    for (const id of ids(parent)) {
      const level = levels.get(id) ?? 0
      if (isLayer(id)) {
        (apart[level] ??= []).push({ key: id, layer: true })
        draw(id, id, boxes)
      } else if (holds(id)) {
        const inside = [...boxes, id]
        span.set(id, new Set())
        draw(id, firstIn(id), inside);
        (apart[level] ??= []).push({ key: id, bands: walk(id, firstIn(id), inside) })
      } else {
        plain[level] ??= { key: `above:${level}${parent === root ? '' : `:${parent}`}` }
        whole(id, plain[level].key, boxes)
      }
    }
    return plain.flatMap((band, level) => [band, ...apart[level] ?? []])
  }
  const bands = walk(root, 'below', []), order = inOrder(bands)
  for (const [id, inside] of span) last.set(id, order.findLast(key => inside.has(key)))
  return { bands, own, span, last }
}

// The keys of the bands from the bottom up, those inside the boxes too.
export const inOrder = bands => bands.flatMap(band => band.bands ? inOrder(band.bands) : [band.key])
export const sameBands = (a = [], b = []) => a.length === b.length && a.every((one, i) => one.key === b[i].key && sameBands(one.bands, b[i].bands))

// Whether anything of a shape is drawn in a band.
export const isIn = (cut, id, band) => cut.span.get(id)?.has(band) ?? cut.own.get(id) === band

// What of a shape is drawn in a band: `mine`, its own body; `last`, what goes over its children (a frame's
// state); `fades`, its opacity, unless its box has that. One object for each answer: only another one is heard.
const both = [true, false]
const answers = both.flatMap(mine => both.flatMap(last => both.map(fades => Object.freeze({ mine, last, fades }))))
export function partIn(cut, id, band) {
  const own = cut?.own.get(id), mine = !own || own === band, last = !own || (cut.last.get(id) ?? own) === band, fades = own !== firstIn(id)
  return answers.find(one => one.mine === mine && one.last === last && one.fades === fades)
}
