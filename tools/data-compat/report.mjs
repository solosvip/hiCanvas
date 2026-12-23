// The data check's report (#583) in words a person reads: totals, then each problem by the board's
// number and internal id. It is made only of counts, record kinds, ids and field names, so it can be
// pasted into a ticket; what is on the boards never reaches it.

const list = counts => Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([kind, n]) => `${kind} ${n}`).join('、') || '无'
const counted = (counts, n = Object.keys(counts).length) => n ? list(counts) : '无'
const thrown = seen => `${seen.exceptions.length} 次（${[...new Set(seen.exceptions)].join('；')}）`
const pairs = difference => Object.entries(difference).map(([kind, [here, there]]) => `${kind} ${here}→${there}`).join('、')

function changes(difference) {
  const parts = []
  if (Object.keys(difference.removed).length) parts.push(`少了 ${list(difference.removed)}`)
  if (Object.keys(difference.added).length) parts.push(`多了 ${list(difference.added)}`)
  if (difference.changed.length) {
    const fields = new Set(difference.changed.flatMap(item => item.fields.map(field => `${item.kind}.${field}`)))
    parts.push(`${difference.changed.length} 条改了（${[...fields].slice(0, 8).join('、')}${fields.size > 8 ? ' 等' : ''}）`)
  }
  if (difference.schema) parts.push('格式版本不同')
  return parts.join('；')
}

// `boards`: [{ n, id, counts, files, current, roundTrip, old }] as the check gathered them.
// { lines, problems } — problems are the lines that make the check fail.
export function report({ boards, oldVersion, skippedOld }) {
  const totals = {}, files = { local: 0, inline: 0, external: 0, other: 0 }, problems = []
  for (const board of boards) {
    for (const [kind, n] of Object.entries(board.counts ?? {})) totals[kind] = (totals[kind] ?? 0) + n
    for (const key of Object.keys(files)) files[key] += board.files?.[key] ?? 0
  }
  const at = board => `画板 #${board.n}（${board.id}）`
  for (const board of boards) {
    if (board.error) problems.push(`${at(board)}：检查中断：${board.error}`)
    for (const item of board.files?.missing ?? []) problems.push(`${at(board)}：取不到文件（${item.kind}，${item.recordId}）`)
    for (const item of board.files?.dangling ?? []) problems.push(`${at(board)}：形状指向的资源记录不在画板里（${item.recordId}）`)
    const current = board.current
    if (current) {
      if (current.error) problems.push(`${at(board)}：新版没开完：${current.error}`)
      else {
        if (!current.ready) problems.push(`${at(board)}：新版打不开`)
        if (current.ready && current.drawn !== current.shapes) problems.push(`${at(board)}：新版只画出 ${current.drawn}/${current.shapes} 个形状`)
        if (!current.openWrites.same) problems.push(`${at(board)}：新版一打开就改了画板：${changes(current.openWrites)}`)
        if (current.seen.crashed) problems.push(`${at(board)}：新版页面崩溃`)
        if (current.seen.exceptions.length) problems.push(`${at(board)}：新版页面报错 ${thrown(current.seen)}`)
        const trip = current.roundTrip?.difference
        if (current.roundTrip?.stuck) problems.push(`${at(board)}：全选后按方向键，画板没有存上`)
        if (trip && !trip.same) problems.push(`${at(board)}：保存往返后和原来不同：${changes(trip)}`)
      }
    }
    const old = board.old
    if (old) {
      if (old.error) problems.push(`${at(board)}：${oldVersion} 没开完：${old.error}`)
      else {
        if (!old.read.same) problems.push(`${at(board)}：${oldVersion} 读到的和新版存的不同：${changes(old.read)}`)
        for (const item of old.files?.missing ?? []) {
          if (!board.files?.missing?.some(lost => lost.kind === item.kind && lost.recordId === item.recordId)) {
            problems.push(`${at(board)}：${oldVersion} 取不到文件（${item.kind}，${item.recordId}）`)
          }
        }
        if (!old.ready) problems.push(`${at(board)}：${oldVersion} 打不开`)
        else if (Object.keys(old.counts).length) problems.push(`${at(board)}：${oldVersion} 编辑器里记录数不同：${pairs(old.counts)}`)
        else if (old.drawn !== old.shapes) problems.push(`${at(board)}：${oldVersion} 只画出 ${old.drawn}/${old.shapes} 个形状`)
        if (!old.openWrites.same && (Object.keys(old.openWrites.removed).length || old.openWrites.schema)) {
          problems.push(`${at(board)}：${oldVersion} 一打开就改了画板：${changes(old.openWrites)}`)
        }
        if (old.seen.crashed) problems.push(`${at(board)}：${oldVersion} 页面崩溃`)
        if (old.seen.exceptions.length) problems.push(`${at(board)}：${oldVersion} 页面报错 ${thrown(old.seen)}`)
      }
    }
  }
  const opened = boards.filter(board => board.current?.ready && board.current.drawn === board.current.shapes).length
  const trips = boards.filter(board => board.current?.roundTrip?.difference?.same).length
  const skipped = boards.filter(board => board.current?.roundTrip?.skipped)
  const reasons = skipped.map(board => `#${board.n} ${board.current.roundTrip.skipped}`).join('；')
  const whole = old => old?.ready && old.read.same && !Object.keys(old.counts).length && old.drawn === old.shapes
  const oldOpened = boards.filter(board => whole(board.old)).length
  const oldFiles = boards.reduce((sum, board) => sum + (board.old?.files?.local ?? 0), 0)
  const oldMissing = boards.reduce((sum, board) => sum + (board.old?.files?.missing?.length ?? 0), 0)
  const notes = boards.filter(board => board.old && !board.old.error && !board.old.openWrites.same && !problems.some(line => line.startsWith(at(board))))
  const consoleErrors = boards.reduce((sum, board) => sum + (board.current?.seen?.consoleErrors ?? 0), 0)
  const refused = boards.reduce((sum, board) => sum + (board.current?.seen?.refused ?? 0) + (board.old?.seen?.refused ?? 0), 0)
  const lines = [
    `画板 ${boards.length} 块；记录：${counted(totals)}`,
    `文件：本机文件 ${files.local} 个（取不到的见下），记录里内嵌 ${files.inline} 个，外部网址 ${files.external} 个（不检查）${files.other ? `，写法认不出的 ${files.other} 个` : ''}`,
    `新版打开：${opened}/${boards.length} 块打开、形状全部画出`,
    `保存往返（全选、右移一步、左移一步）：${trips} 块和原来相同${skipped.length ? `；跳过 ${skipped.length} 块（${reasons}）` : ''}`,
    skippedOld ? `${oldVersion}：没有检查（${skippedOld}）`
      : `${oldVersion} 打开新版存过的画板：${oldOpened}/${boards.length} 块读到的和新版存的相同、东西一样不少；`
        + `本机文件 ${oldFiles} 个，取不到 ${oldMissing} 个`,
    ...notes.map(board => `说明：画板 #${board.n} 在 ${oldVersion} 打开后被它改写（不少记录）：${changes(board.old.openWrites)}`),
    `页面控制台错误 ${consoleErrors} 条（多是拦下外网请求的提示），拦下的外网请求 ${refused} 个`,
  ]
  return { lines, problems }
}
