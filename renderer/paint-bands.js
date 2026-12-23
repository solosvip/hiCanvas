// The page cut into bands where WebKit draws something in a layer of its own (#836). WebKit draws a video, or
// a page in a frame that moves, apart from what is around it; an element with a transform that holds one is then
// drawn apart too, at the size it was laid out at, and magnified after: all of it turns soft, text and pictures
// alike. The page's paint order is cut at each of them: what is below it, itself, what is above it, each drawn in
// a band of its own, stacked in that order, so that no transformed world with other things in it holds one.
// What is inside a framed page cannot be seen from outside: every embed counts. Nothing here reads a record,
// so that changing one shape reads no other: the store's queries say which shapes are of these kinds, and hear
// of them coming and going only.
const layered = ['video', 'embed']
export function layersOf(store) {
  const queries = layered.map(type => store.query.ids('shape', () => ({ type: { eq: type } })))
  return () => {
    const sets = queries.map(query => query.get())
    return sets.some(set => set.size) ? id => sets.some(set => set.has(id)) : null
  }
}

// The first band inside a box: the body of the shape the box is for, and what in it is below its first layer.
const firstIn = id => `in:${id}`

// `ids(parent)` gives a shape's children in paint order. `bands` are all the bands from the bottom up. A shape
// that holds a layer (a frame with a video in it) is a box among them, with the `bands` of what is in it: what
// fades the shape fades the box, once. Faded in each band apart, what is below would show through what is above
// it. The box is there whatever the opacity, so that a change of that moves nothing to another place.
// `own` says for each shape the band its own body is in, `span` every band that it or anything inside it is in,
// `last` the topmost of those. A band's key names what it follows, so adding or removing a layer elsewhere
// leaves it as it is. A layer that is not shown leaves its band empty.
export function paintBands(ids, isLayer, root) {
  const own = new Map(), span = new Map(), last = new Map(), holders = new Map()
  const holds = id => {
    if (!holders.has(id)) holders.set(id, ids(id).some(one => isLayer(one) || holds(one)))
    return holders.get(id)
  }
  const draw = (band, path) => {
    own.set(path.at(-1), band)
    for (const one of path) {
      if (!span.has(one)) span.set(one, new Set())
      span.get(one).add(band)
      last.set(one, band)
    }
  }
  const walk = (parent, above, bands) => {
    for (const id of ids(parent)) {
      const path = [...above, id], before = bands.at(-1)
      let within = bands
      if (isLayer(id)) bands.push({ key: id, layer: true })
      else if (holds(id)) bands.push({ key: id, bands: within = [{ key: firstIn(id) }] })
      else if (before.layer || before.bands) bands.push({ key: `above:${before.key}` })
      draw(within.at(-1).key, path)
      walk(id, path, within)
    }
    return bands
  }
  return { bands: walk(root, [], [{ key: 'below' }]), own, span, last }
}

export const sameBands = (a = [], b = []) => a.length === b.length && a.every((one, i) => one.key === b[i].key && sameBands(one.bands, b[i].bands))

// What of a shape is drawn in a band: `mine`, its own body; `last`, what goes over its children (a frame's
// state); `fades`, its opacity, unless its box has that. One object for each answer: only another one is heard.
const both = [true, false]
const answers = both.flatMap(mine => both.flatMap(last => both.map(fades => Object.freeze({ mine, last, fades }))))
export function partIn(cut, id, band) {
  const own = cut?.own.get(id), mine = !own || own === band, last = !own || cut.last.get(id) === band, fades = own !== firstIn(id)
  return answers.find(one => one.mine === mine && one.last === last && one.fades === fades)
}
