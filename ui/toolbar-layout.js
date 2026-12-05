// How many of the toolbar's buttons fit, and where the rest go (#438). Read off the old toolbar
// across window widths on 2026-12-04: it shows 4 of its items (separators count, the drag
// handle does not) in a window 338 wide or less, one more for every 330 / 9 of width beyond,
// up to 13. Its last place belongs to the panel of more tools: it shows the panel's tool now
// chosen, else the one chosen there last, else the panel's first, which the panel also lists.
const fewest = 4, most = 13, narrowest = 338, widthPerItems = 330, itemsPerWidth = 9

export const toolbarFits = width => Math.min(most, Math.max(fewest, fewest + Math.floor((width - narrowest) * itemsPerWidth / widthPerItems)))

// The buttons on the bar and in the panel, for a window `width`, the current tool's button and
// the one last chosen from the panel (ids).
export function arrangeToolbar(items, width, current, lastPicked) {
  const count = toolbarFits(width)
  const panel = items.slice(count - 1).filter(item => !item.separator)
  const last = panel.find(item => item.id === current) ?? panel.find(item => item.id === lastPicked) ?? panel[0]
  return { bar: [...items.slice(0, count - 1), ...last ? [last] : []], panel }
}

// The buttons that 1–9 and 0 press: the first ten on the bar, separators aside (feature list A37).
export const numberedItems = bar => bar.filter(item => !item.separator).slice(0, 10)
