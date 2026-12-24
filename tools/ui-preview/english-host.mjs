import { hostMenuBoard } from './host-menu-scenario.mjs'
import { centre, pointerSteps, still } from './steps.mjs'

// The host's own dialogs in English (#541), each state a person reaches there: 设置 with its models
// and their picker open, a model's form added (its format's list open, then Gemini's help) and
// edited (its key kept), the AI 接入 tab; the board menu, a board's actions, the rename, delete and
// new board forms; 图片结果; the board menu and 图片结果 also while their lists are still loading (their
// requests held, page-clock.mjs). english-walk.mjs reads the page after each step. The home page (no
// board open) is held by tools/host-dialogs-english.test.mjs.

// The board: the host menu check's (a generated picture, a made-up model), and a model with its key kept.
export async function hostBoard(api, id) {
  await hostMenuBoard(api, id)
  if ((await api('/api/image-models')).models.some(model => model.hasApiKey)) return
  const keyed = { name: 'Keyed probe', protocol: 'gemini', baseUrl: 'http://127.0.0.1:9/v1beta', model: 'probe', apiKey: 'probe-key' }
  await api('/api/image-models', 'POST', keyed)
}

// Where the walk first rests the pointer: on the board, clear of the menus and dialogs it opens.
const restingPointer = [700, 420]
// Runs in the page: the box [x, y, w, h] of what `element` (an expression) finds, or null; scrolled
// into sight first, as a person scrolls down to a button below a long form (#607).
const boxOf = element => `(e => e && (e.scrollIntoView({ block: 'nearest' }), (r => [r.x, r.y, r.width, r.height])(e.getBoundingClientRect())))(${element})`
const query = selector => `document.querySelector(${JSON.stringify(selector)})`
// The edit button of the model whose key is kept.
const keyedEdit = `[...document.querySelectorAll('.hc-model-list li')].find(li => li.textContent.includes('Keyed probe'))
  ?.querySelector('.hc-model-actions button')`

export async function walkHost(walk, driver, { theme }) {
  const steps = pointerSteps(walk.driver, { key: 150, letter: 150 })
  // Each press must find what it presses: a step that cannot is a part of the walk lost. Found
  // through the walk, which says a name in Chinese as the English interface does.
  const press = async (element, what) => {
    const box = await walk.driver.run(boxOf(element))
    if (!box) throw new Error(`宿主对话框的英文检查找不到要按的：${what ?? element}`)
    await walk.driver.click(...centre(box))
    await still(driver)
    if (what) await walk.look(what, { picture: true })
  }
  // Opens what `element` finds with the list it asks for (`path`) held: read as it loads, then loaded.
  const loading = async (path, element, what) => {
    await walk.driver.run(`window.__clock.hold(${JSON.stringify(path)})`)
    await press(element)
    await walk.look(`${what}：载入中`, { picture: true })
    await walk.driver.run('window.__clock.release()')
    await still(driver)
    await walk.look(what, { picture: true })
  }
  await steps.start(theme, restingPointer)
  // 设置.
  await press(query('[data-testid="hicanvas.settings-button"]'), '设置：生图模型')
  await press(query('.hc-model-picker .hc-select-trigger'), '设置：生图模型的选择')
  await press(query('.hc-model-picker .hc-select-trigger'))
  await press(query('.hc-add-model'), '设置：添加模型')
  await press(query('.hc-model-form .hc-select-trigger'), '设置：接口格式的选择')
  await press(query('.hc-model-form .hc-select-option:last-of-type'), '设置：Gemini 的说明')
  await press(query('.hc-model-form .hc-model-actions button[type="button"]'))
  await press(keyedEdit, '设置：编辑模型（已存密钥）')
  await press(query('.hc-model-form .hc-model-actions button[type="button"]'))
  await press(query('#hc-tab-ai'), '设置：AI 接入')
  await press(query('[aria-labelledby="hc-model-title"] .hc-model-close'))
  // The board menu.
  await loading('/api/conversations', query('.hc-conversation-trigger'), '画板菜单')
  await press(query('.hc-board-popover .hc-board-more'), '画板菜单：画板的操作')
  await press(query('.hc-board-menu:popover-open [role="menuitem"]'), '画板菜单：重命名')
  await press(query('.hc-board-popover .hc-model-close'))
  await press(query('.hc-board-popover .hc-board-more'))
  await press(query('.hc-board-menu:popover-open .hc-danger'), '画板菜单：删除的确认')
  await press(query('.hc-board-confirm button:not(.hc-danger-primary)'))
  await press(query('.hc-board-popover .hc-conversation-add'), '画板菜单：新建画板')
  await press(query('.hc-board-popover .hc-model-close'))
  await steps.key('Escape')
  await still(driver)
  // 图片结果, by its name: the walk says it in English as the interface does. A test id of its own
  // would differ from the old one's in the toolbar check's recorded Tab order.
  await loading('/api/images/results', query('button[aria-label="本画板的图片结果"]'), '图片结果')
  await press(query('[aria-labelledby="hc-image-results-title"] .hc-model-close'))
}
