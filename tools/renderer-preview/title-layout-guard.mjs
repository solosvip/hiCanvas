// How far a layout's quad reaches across (0) or down (1).
const reach = (root, at) => { const values = [0, 2, 4, 6].map(corner => root[corner + at]); return Math.max(...values) - Math.min(...values) }

// A layout of the whole page, `width` by `height`. One that does not say where it began counts as one.
export const wholePage = ({ type, data }, [width, height]) =>
  type === 'Layout' && !(data?.root && (reach(data.root, 0) < width - 1 || reach(data.root, 1) < height - 1))

// What the page was at, as the timeline has it: each kind of record, its script, how many times.
export function pageActivity(records) {
  const counts = new Map()
  for (const { type, data } of records) {
    const script = data?.scriptName?.split('?')[0].split('/').pop(), name = script ? `${type}（${script}）` : type
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].map(([name, times]) => `${name}×${times}`).join('、')
}

// One title's write, measured by `measure` (its timeline records). A layout of the whole page may be
// something else the page did in those frames (#798): after `settle` that title is measured again. A
// write that really reaches out of its title does so every time, so only one that lays out the whole
// page `tries` times running fails, saying what the page was at. Returns how many layouts it took.
export async function titleLayouts(measure, box, page, { tries = 3, settle = async () => {} } = {}) {
  for (let attempt = 1; ; attempt++) {
    const records = await measure(), whole = records.some(record => wholePage(record, page))
    if (whole && attempt < tries) {
      await settle()
      continue
    }
    try { return checkTitleLayoutRoots(records, box) } catch (error) {
      if (!whole) throw error
      throw new Error(`${error.message}；连量 ${tries} 次都整页排版，最后一次页面在做：${pageActivity(records)}`)
    }
  }
}

// Writing one frame title lays out nothing outside that title. `records` are WebKit's timeline records
// while it was written, `box` the title's box on the screen: every layout has to have begun inside it.
// No layout recorded, or one that does not say where it began, proves nothing and fails.
export function checkTitleLayoutRoots(records, box) {
  const layouts = records.filter(record => record.type === 'Layout')
  if (!layouts.length) throw new Error('缺少标题布局证据')
  for (const { data } of layouts) {
    const root = data?.root
    if (!Array.isArray(root) || root.length !== 8) throw new Error('无法定位实际布局根')
    const across = [root[0], root[2], root[4], root[6]], down = [root[1], root[3], root[5], root[7]]
    const inside = Math.min(...across) >= box.left - 1 && Math.max(...across) <= box.right + 1
      && Math.min(...down) >= box.top - 1 && Math.max(...down) <= box.bottom + 1
    if (!inside) throw new Error(`布局传播到标题以外：${JSON.stringify(root)}，标题框 ${JSON.stringify(box)}`)
  }
  return layouts.length
}
