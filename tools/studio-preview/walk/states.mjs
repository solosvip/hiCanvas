// Every look of the interface, by name: how to get there from the board just opened. `fresh` ones begin with an empty
// memory, since they leave something behind.
const idle = u => u.idle()
const quick = async (u, name, words) => {
  await u.press(name)
  await u.wait(400)
  await u.type(words)
  await u.key('Enter')
  await idle(u)
}
const mark = async (u, id, x, y) => {
  const p = await u.at(id, x, y)
  await u.page.keyboard.down('Meta')
  await u.page.mouse.click(p.x, p.y)
  await u.page.keyboard.up('Meta')
  await u.wait(900)
}
const show = (u, name, value) => u.run(([name, value]) => window.studio.ui.studio.ui[name].set(value), [name, value])
const right = async (u, p) => {
  await u.page.mouse.click(p.x, p.y, { button: 'right' })
  await u.wait(300)
}
const chosen = (id, then) => async u => {
  await u.choose(...[id].flat())
  await then?.(u)
}
const drawer = then => async u => {
  await show(u, 'layers', true)
  await u.wait(500)
  await then?.(u)
}
const asked = (ids, words) => async u => {
  await u.choose(...ids)
  await u.write(words)
  await idle(u)
}
const settings = async (u, tab) => {
  await u.key('Meta+,', 1, 400)
  if (tab) await u.page.getByRole('tab', { name: tab }).click()
  await u.wait(300)
}
const brand = async u => {
  await u.page.locator('.st-brand').first().click()
  await u.wait(300)
}
const fresh = true

export const states = [
  ['board', async () => {}],
  ['tip', async u => (await u.button('画框').hover(), await u.wait(1100))],
  ['shapes', async u => (await u.button('矩形').hover(), await u.wait(500))],
  ['pen', async u => u.key('d', 1, 300)],
  ['image', chosen('shape:bailu')],
  ['image-wide', async u => u.click('shape:photo')],
  ['image-more', chosen('shape:bailu', u => u.press('更多'))],
  ['image-tune', chosen('shape:bailu', u => u.press('调色'))],
  [
    'image-expand',
    chosen('shape:bailu', async u => {
      await u.press('更多')
      await u.row('扩图').hover()
      await u.wait(500)
    }),
  ],
  ['image-words', chosen('shape:bailu', async u => (await u.press('更多'), await u.item('改文字')))],
  ['crop', chosen('shape:bailu', async u => (await u.press('裁剪'), await u.wait(300)))],
  ['crop-ratio', chosen('shape:bailu', async u => (await u.press('裁剪'), await u.wait(300), await u.press('比例')))],
  ['note', chosen('shape:brief')],
  ['text', chosen('shape:heading')],
  ['text-font', chosen('shape:heading', u => u.press('字体'))],
  ['text-colour', chosen('shape:heading', u => u.press('颜色'))],
  ['frame', chosen('shape:refs')],
  ['many', chosen(['shape:lichun', 'shape:dashu'])],
  ['many-align', chosen(['shape:lichun', 'shape:dashu'], u => u.press('对齐'))],
  ['menu-image', async u => right(u, await u.at('shape:bailu'))],
  ['menu-blank', async u => right(u, await u.empty())],
  [
    'create',
    async u => {
      const { x, y } = await u.empty()
      await u.page.mouse.dblclick(x, y)
      await u.wait(400)
    },
  ],
  ['ai-image', async u => u.key('a', 1, 600), fresh],
  ['ai-page', u => quick(u, 'AI 网页', '节气历'), fresh],
  ['ai-film', u => quick(u, 'AI 影片', '白露'), fresh],
  ['ai-slides', u => quick(u, 'AI 幻灯片', '大暑'), fresh],
  ['layers', drawer(async u => (await u.choose('shape:bailu'), await u.page.locator('.st-row').nth(3).hover(), await u.wait(200)))],
  ['layers-rename', drawer(async u => (await u.page.locator('.st-row').nth(3).dblclick(), await u.wait(300)))],
  ['layers-find', drawer(async u => (await u.key('Meta+f'), await u.type('白'), await u.wait(300)))],
  ['layers-missing', drawer(async u => (await u.key('Meta+f'), await u.type('没有这个'), await u.wait(300)))],
  ['layers-history', drawer(async u => (await u.page.getByRole('tab', { name: /历史/ }).click(), await u.wait(300)))],
  ['layers-image', drawer(u => u.click('shape:app'))],
  ['zoom', u => u.press('缩放')],
  ['paper', u => u.press('画板底色')],
  ['map', async u => (await show(u, 'map', true), await u.wait(500))],
  ['quick', chosen('shape:bailu', async u => (await u.toBoard(), await u.key('Tab', 1, 900)))],
  ['mark', u => mark(u, 'shape:bailu', 0.5, 0.6), fresh],
  [
    'mark-chip-menu',
    async u => (await mark(u, 'shape:bailu', 0.5, 0.6), await u.page.locator('.st-write .st-chip').first().click(), await u.wait(400)),
    fresh,
  ],
  [
    'mark-peek',
    async u => (await mark(u, 'shape:bailu', 0.5, 0.6), await u.page.locator('.st-write .st-chip').first().hover(), await u.wait(700)),
    fresh,
  ],
  [
    'marks',
    async u => {
      await mark(u, 'shape:bailu', 0.5, 0.6)
      await mark(u, 'shape:bailu', 0.4, 0.2)
      await mark(u, 'shape:photo', 0.5, 0.5)
      await u.run(() => window.studio.ui.studio.composer.focus(true))
      await u.type('都换成夜里')
    },
    fresh,
  ],
  ['ghosts', chosen(['shape:bailu', 'shape:dashu'])],
  ['refs', async u => (await u.write('@', false), await u.wait(200)), fresh],
  ['skills', async u => (await u.write('/', false), await u.wait(200)), fresh],
  ['chat-mode', u => u.press('模式')],
  ['chat-model', u => u.press('模型')],
  ['chats', u => u.press('历史对话')],
  ['reply', asked(['shape:bailu'], '换成夜景，再亮一点'), fresh],
  ['reply-many', asked(['shape:bailu', 'shape:dashu'], '把标题放大 20%'), fresh],
  ['reply-ask', asked([], '这几张海报的标题用的是什么字体？'), fresh],
  [
    'reply-steps',
    async u => {
      await asked(['shape:bailu'], '换成夜景')(u)
      await u.page.locator('.st-steps-fold').first().click()
      await u.wait(300)
    },
    fresh,
  ],
  ['settings', u => settings(u)],
  ['models', u => settings(u, '模型')],
  ['model-new', async u => (await settings(u, '模型'), await u.page.getByText('添加模型').click(), await u.wait(300))],
  ['shortcuts', u => u.key('Shift+?', 1, 500)],
  ['library', async u => (await show(u, 'dialog', { name: 'library' }), await u.wait(600))],
  [
    'library-hover',
    async u => (await show(u, 'dialog', { name: 'library' }), await u.wait(600), await u.page.locator('.st-kept').first().hover(), await u.wait(300)),
  ],
  ['boards-all', async u => (await show(u, 'dialog', { name: 'boards' }), await u.wait(600))],
  ['export', u => u.key('Meta+Shift+e', 1, 500)],
  ['logo', brand],
  ['logo-view', async u => (await brand(u), await u.page.getByRole('menuitem', { name: '查看' }).hover(), await u.wait(500))],
  ['boards', u => u.press('换一块画板')],
  ['title', async u => (await u.page.locator('.st-title').first().click(), await u.wait(300))],
  [
    'toasts',
    async u => {
      await u.run(() => {
        const { toast } = window.studio.ui.studio
        toast({ text: '去掉了一处标注', label: '撤销', action() {} })
        toast({ tone: 'good', text: '导出好了，在下载文件夹里' })
        toast({ tone: 'warn', text: '没做成，再试一次' })
      })
      await u.wait(400)
    },
    fresh,
  ],
  ['away', async u => (await u.run(() => window.studio.current.get().interaction.setCamera({ x: 9000, y: 9000, z: 1 })), await u.wait(600))],
  ['alone', async u => (await u.toBoard(), await u.key('Meta+.', 1, 500)), fresh],
  ['shut', async u => (await show(u, 'agent', false), await u.wait(500))],
  ['empty', async u => (await brand(u), await u.item('新建画板'), await u.wait(600)), fresh],
  [
    'drop',
    async u => {
      await u.run(() => {
        const data = new DataTransfer(),
          { canvas } = window.studio.current.get(),
          { left, top } = canvas.getBoundingClientRect()
        data.items.add(new File([new Uint8Array(4)], 'a.png', { type: 'image/png' }))
        for (const kind of ['dragenter', 'dragover'])
          canvas.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data, clientX: left + 400, clientY: top + 400 }))
      })
      await u.wait(400)
    },
    fresh,
  ],
  [
    'show',
    async u => {
      await quick(u, 'AI 幻灯片', '大暑')
      await u.press('演示')
      await u.wait(600)
      await u.page.mouse.move(700, 500)
      await u.wait(300)
    },
    fresh,
  ],
]

// Back to the board as it was: by the interface's own state where nothing was left behind, else from the start.
export async function clean(u, all) {
  if (all) {
    await u.run(() => localStorage.clear())
    return u.again()
  }
  await u.key('Escape', 2, 60)
  await u.run(() => {
    const { ui, composer } = window.studio.ui.studio,
      { interaction } = window.studio.current.get(),
      rest = { dialog: null, layers: false, tab: 'layers', agent: true, map: false, quick: null, tuning: null, toasts: [], peek: null, create: null }
    for (const [name, value] of Object.entries(rest)) ui[name].set(value)
    composer?.clear?.()
    interaction.select({ ids: [] })
    if (interaction.state.get().toolId !== 'select') interaction.setTool('select')
  })
  await u.page.mouse.move(700, 3)
  await u.fit()
}
