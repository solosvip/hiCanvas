// A step of the window check (host-saving-steps.mjs) for the 界面语言 (#548): chosen in the main menu's
// 语言, English and then 简体中文 again, while an edit is held unsaved. Each time the page's words
// change and nothing else does: the shapes stay where they are drawn (the board, the view and the
// held edit), the canvas is the one it was, and nothing is written beside the board (the selection,
// the view). On a board of host-window.mjs's; `writes` is its list of the page's writes, which the held
// edit's retries add to; `notices` reads the save notices.
export async function switchLanguage({ page, run, until, settle }, { writes, notices }) {
  const found = selector => run(`!!document.querySelector(${JSON.stringify(selector)})`)
  const press = async selector => {
    const point = await run(`(r => r && [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)])(
      document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect())`)
    if (!point) throw new Error(`语言检查找不到 ${selector}`)
    const [x, y] = point
    page.sendInputEvent({ type: 'mouseMove', x, y })
    page.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 })
    page.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 })
  }
  const escape = () => { for (const type of ['keyDown', 'keyUp']) page.sendInputEvent({ type, keyCode: 'Escape' }) }
  const drawn = () => run(`[...document.querySelectorAll('.hicanvas-new-editor [data-shape-id]')].map(shape =>
    [shape.dataset.shapeId, ...(r => [r.left, r.top, r.width, r.height].map(Math.round))(shape.getBoundingClientRect())])`)
  const look = async () => ({ lang: await run('document.documentElement.lang'), notices: await notices(), drawn: JSON.stringify(await drawn()) })
  const sub = '[data-testid="main-menu-sub.help menu language-button"]'
  // The rows of 语言: each one's words, whether it is ticked, the language its words are marked in.
  const rows = () => run(`[...document.querySelectorAll('[data-testid^="language-menu."]')]
    .map(row => [row.textContent, row.getAttribute('aria-checked'), row.querySelector('[lang]')?.lang ?? null])`)
  const seen = { labels: [], rows: [] }
  const choose = async language => {
    await press('[data-testid="main-menu.button"]')
    await until(() => found(sub), Boolean, '主菜单打开')
    seen.labels.push(await run(`document.querySelector(${JSON.stringify(sub)}).textContent`))
    await press(sub)
    await until(() => found(`[data-testid="language-menu.${language}"]`), Boolean, '语言子菜单打开')
    seen.rows.push(await rows())
    await press(`[data-testid="language-menu.${language}"]`)
    const mark = language === 'en' ? 'en' : 'zh-CN'
    await until(() => run('document.documentElement.lang'), lang => lang === mark, `换成 ${language}`)
    // A row chosen leaves the menu open, as the old one's; Escape closes it.
    for (let tries = 0; tries < 3 && await found('[role="menu"]'); tries++) { escape(); await settle() }
    await until(() => found('[role="menu"]'), open => !open, '菜单关上')
    await settle()
    return look()
  }
  await run(`document.querySelector('.hicanvas-new-editor-canvas').hicanvasLanguageCheck = true`)
  const from = writes.length, before = await look()
  const english = await choose('en'), back = await choose('zh-cn')
  return {
    labels: seen.labels, rows: seen.rows,
    english: { lang: english.lang, notices: english.notices, same: english.drawn === before.drawn },
    back: { lang: back.lang, notices: JSON.stringify(back.notices) === JSON.stringify(before.notices), same: back.drawn === before.drawn },
    canvas: await run(`document.querySelector('.hicanvas-new-editor-canvas')?.hicanvasLanguageCheck === true`),
    written: writes.slice(from).filter(write => write !== 'POST /api/canvas/operations'),
  }
}
