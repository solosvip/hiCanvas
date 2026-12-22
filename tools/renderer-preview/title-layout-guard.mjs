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
