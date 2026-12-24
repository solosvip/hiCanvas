import { getShapePageBounds, orderedChildren } from '../renderer/geometry.js'

// What a board looks like, small (#957), for an interface to draw a little picture of it: how many things are on it, and
// where they lie and what kind each is, from the back to the front. Of a board with thousands on it the largest are
// enough, nothing else can be seen at that size. Their words and what a page shows are left out, and a picture is given
// by its address only when it is one of the board's own: nothing is asked of another site for this.
const most = 60
const note = 200

// How much of the board a thing takes, from what its record says; 0 for words, lines and arrows, which have to be laid out.
function area({ type, props }) {
  if (type === 'note') return (note * (props.scale ?? 1)) ** 2
  return type !== 'text' && props.w > 0 && props.h > 0 ? props.w * props.h : 0
}
const near = value => Math.round(value * 10) / 10
const own = (store, id) => {
  const src = store[id]?.props?.src
  return typeof src === 'string' && src.startsWith('/c/') ? src : undefined
}

export function boardLook(snapshot) {
  const { store } = snapshot, records = Object.values(store), children = orderedChildren(records), things = []
  let count = 0
  const walk = parent => {
    for (const child of children.get(parent) ?? []) {
      if (child.type !== 'group') {
        count++
        if (child.opacity !== 0) things.push(child)
      }
      walk(child.id)
    }
  }
  for (const record of records) if (record.typeName === 'page') walk(record.id)
  const chosen = new Set(things.length > most ? things.toSorted((a, b) => area(b) - area(a)).slice(0, most) : things)
  return {
    count,
    things: things.filter(thing => chosen.has(thing)).flatMap(thing => {
      const box = getShapePageBounds(snapshot, thing.id), { type, props } = thing
      if (!box) return []
      return [{
        type, x: near(box.x), y: near(box.y), w: near(box.w), h: near(box.h),
        color: props.color, fill: props.fill, geo: props.geo, src: type === 'image' ? own(store, props.assetId) : undefined,
      }]
    }),
  }
}
