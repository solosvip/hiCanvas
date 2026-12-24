// Where the bar over what is chosen stands (#948), as the prototype's: centred over the chosen's box,
// `gap` above it, leaving `name` for a frame's name; under it where there is no room above; at the top
// of the view when the box fills it; never nearer the sides than `edge`. Not under it where the AI
// frame's panel stands there (`under` false). `box` is {x, y, w, h} and `bar` {w, h} in the view's
// pixels; `top` and `foot` are what the studio keeps there. Null while the box is wholly out of view.
export function barPlace(box, bar, view, { edge, gap, top, foot, name = 0, under = true }) {
  if (box.x >= view.w || box.y >= view.h || box.x + box.w <= 0 || box.y + box.h <= 0) return null
  const x = Math.max(edge, Math.min(view.w - bar.w - edge, box.x + box.w / 2 - bar.w / 2))
  const above = box.y - gap - name - bar.h, below = box.y + box.h + gap, low = view.h - foot
  const y = above >= top ? above
    : under && below + bar.h <= low ? below
    : box.y < top && box.y + box.h > low ? top
    : Math.max(top, Math.min(low - bar.h, above))
  return { x: Math.round(x), y: Math.round(y) }
}
