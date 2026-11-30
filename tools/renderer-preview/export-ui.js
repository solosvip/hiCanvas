import { createCanvasExport } from '../../engine/index.js'
import { renderCanvasExport } from '../../renderer/index.js'

const wording = {
  download: { name: '输出', busy: '正在输出…', done: '输出完成', empty: '画板为空，没有输出图像。', refused: '输出不可用' },
  clipboard: { name: '复制', busy: '正在复制…', done: '复制完成', empty: '画板为空，没有输出图像。', refused: '当前无法复制图像。' },
  // The browser never reports whether paper came out: handing over is the end.
  print: { name: '打印', busy: '正在准备打印…', done: '已交给系统打印', empty: '没有可打印的内容。', refused: '当前无法打印。' },
}

export function attachExportUi(toolbar, host, session, interaction, onError, { clipboard, printer } = {}) {
  const doc = host.ownerDocument, buttons = [], listeners = [], history = []
  const copies = [], prints = [], menu = doc.createElement('div'), submenu = doc.createElement('div'), copyButtons = []
  let disposed = false, menuRevision, targetId
  const exporter = createCanvasExport({ session, interaction,
    background: doc.defaultView.getComputedStyle(host).getPropertyValue('--color-surface').trim(),
    render: (snapshot, options) => renderCanvasExport(snapshot, { ...options, document: doc, host }),
    ...(clipboard && { async copy(result, options) {
      await clipboard.write(result, options)
      options.signal.throwIfAborted()
      copies.push({ mime: result.mime, bytes: result.bytes.length, width: result.width, height: result.height })
    } }),
    ...(printer && { async print(result, options) {
      await printer.print(result, options)
      prints.push({ mime: result.mime, bytes: result.bytes.length, width: result.width, height: result.height, failedResources: result.failedResources })
    } }),
    async download(result, { filename, signal }) {
      signal.throwIfAborted()
      const blob = new Blob([result.bytes], { type: result.mime }), url = doc.defaultView.URL.createObjectURL(blob), link = doc.createElement('a')
      try {
        link.href = url; link.download = filename; doc.body.append(link)
        signal.throwIfAborted(); link.click()
        history.push({ filename, mime: result.mime, bounds: result.bounds, width: result.width, height: result.height, bytes: result.bytes.length, blockedResources: result.blockedResources, failedResources: result.failedResources, warnings: result.warnings })
        await new Promise(resolve => setTimeout(resolve, 0))
      } finally { link.remove(); doc.defaultView.URL.revokeObjectURL(url) }
    },
  })
  const availability = options => disposed ? 'disposed' : exporter.availability(options) || (options.destination === 'clipboard' && clipboard?.availability(options)) || null
  const update = () => {
    const busy = disposed || exporter.state.get().busy
    for (const button of buttons) button.disabled = busy
    if (disposed) return
    if (!menu.hidden && (busy || session.state.get().revision !== menuRevision)) { closeMenu(); return }
    if (menu.hidden) {
      const actions = interaction.getActions()
      for (const button of copyButtons) button.disabled = busy || !actions.find(a => a.id === button.dataset.copyImage)?.available
      copyAs.disabled = copyButtons.every(button => button.disabled)
    }
  }
  const listen = (element, type, handler) => { element.addEventListener(type, handler); listeners.push(() => element.removeEventListener(type, handler)) }
  const run = async options => {
    const { name, busy, done, empty, refused } = wording[options.destination] || wording.download, copying = options.destination === 'clipboard'
    try {
      const reason = availability(options)
      if (reason) { status.textContent = refused; return { status: 'unavailable', reason } }
      const pending = exporter.run(options); update(); status.textContent = busy
      const result = await pending
      if (!disposed) status.textContent = result.status === 'empty' ? empty : result.status === 'complete' ? [done, ...(result.warnings || [])].join('；') : result.message || (result.status === 'cancelled' ? '输出已取消。' : '输出不可用')
      return result
    }
    catch (error) { if (!disposed) { status.textContent = `${name}失败：${error.message}（拦截 ${error.blockedResources || 0}，失败 ${error.failedResources || 0}）`; if (!copying) onError(error) }; return { status: 'failed', message: error.message } }
    finally { update() }
  }
  for (const [scope, format, label] of [['selection', 'svg', '下载 SVG'], ['selection', 'png', '下载 PNG'], ['all', 'svg', '全部 SVG'], ['all', 'png', '全部 PNG']]) {
    const button = doc.createElement('button'); button.type = 'button'; button.textContent = label; button.dataset.export = `${scope}-${format}`
    listen(button, 'click', () => { void run({ scope, format, origin: 'toolbar' }) }); buttons.push(button); toolbar.append(button)
  }
  const background = doc.createElement('button'); background.type = 'button'; background.textContent = '输出背景'; background.dataset.export = 'background'; background.setAttribute('aria-pressed', 'true')
  listen(background, 'click', () => { exporter.setBackground(!exporter.state.get().background); background.setAttribute('aria-pressed', String(exporter.state.get().background)) })
  toolbar.append(background); buttons.push(background)
  const cancel = doc.createElement('button'); cancel.type = 'button'; cancel.textContent = '取消输出'; cancel.dataset.export = 'cancel'
  listen(cancel, 'click', () => exporter.cancel()); toolbar.append(cancel)
  const status = doc.createElement('output'); status.setAttribute('role', 'status'); status.dataset.exportStatus = ''; toolbar.append(status)
  const trigger = doc.createElement('button'); trigger.type = 'button'; trigger.textContent = '编辑'; trigger.dataset.copyImage = 'edit'; trigger.setAttribute('aria-haspopup', 'menu'); trigger.setAttribute('aria-expanded', 'false'); toolbar.append(trigger); buttons.push(trigger)
  menu.className = 'copy-image-menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '编辑'); menu.tabIndex = -1; menu.hidden = true
  const copyAs = doc.createElement('button'); copyAs.type = 'button'; copyAs.textContent = '复制为'; copyAs.dataset.copyImage = 'open'; copyAs.setAttribute('role', 'menuitem'); copyAs.setAttribute('aria-haspopup', 'menu'); copyAs.setAttribute('aria-expanded', 'false'); menu.append(copyAs)
  submenu.setAttribute('role', 'menu'); submenu.setAttribute('aria-label', '复制为'); submenu.hidden = true; menu.append(submenu); toolbar.append(menu)
  let opener = trigger
  const placeMenu = (x, y) => {
    menu.style.left = `${Math.max(0, Math.min(x, doc.defaultView.innerWidth - menu.offsetWidth))}px`
    menu.style.top = `${Math.max(0, Math.min(y, doc.defaultView.innerHeight - menu.offsetHeight))}px`
  }
  const closeMenu = (restore = true) => { menu.hidden = true; submenu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); copyAs.setAttribute('aria-expanded', 'false'); if (restore) opener.focus({ preventScroll: true }); update() }
  const openMenu = (event, context = false) => {
    if (!menu.hidden) closeMenu(false)
    event.preventDefault(); opener = context ? host : trigger; opener.focus({ preventScroll: true }); update()
    const hostBox = host.getBoundingClientRect()
    targetId = context ? interaction.getImageCopyTarget({ x: event.clientX - hostBox.left, y: event.clientY - hostBox.top }) : null
    menuRevision = session.state.get().revision
    menu.hidden = false; trigger.setAttribute('aria-expanded', 'true')
    const box = trigger.getBoundingClientRect(), x = context ? event.clientX : box.left, y = context ? event.clientY : box.top - menu.offsetHeight
    placeMenu(x, y)
    const firstItem = copyAs.disabled ? menu : copyAs
    firstItem.focus({ preventScroll: true })
  }
  listen(trigger, 'click', event => menu.hidden ? openMenu(event) : closeMenu())
  listen(host, 'contextmenu', event => { if (!event.target.closest('[data-canvas-input-owner], input, textarea, [contenteditable="true"]')) openMenu(event, true) })
  listen(copyAs, 'click', () => { submenu.hidden = !submenu.hidden; copyAs.setAttribute('aria-expanded', String(!submenu.hidden)); if (!submenu.hidden) { const box = menu.getBoundingClientRect(); placeMenu(box.left, box.top); copyButtons.find(button => !button.disabled)?.focus() } })
  for (const format of ['svg', 'png']) {
    const button = doc.createElement('button'); button.type = 'button'; button.textContent = format.toUpperCase(); button.dataset.copyImage = `copy-as-${format}`; button.setAttribute('role', 'menuitem')
    if (format === 'png') button.setAttribute('aria-keyshortcuts', 'Control+Shift+C Meta+Shift+C')
    listen(button, 'click', async () => {
      const options = { origin: 'toolbar', targetId }
      closeMenu()
      const result = await interaction.runAction(`copy-as-${format}`, options)
      if (result?.status === 'unavailable' && !exporter.state.get().busy) status.textContent = '当前无法复制图像。'
    })
    submenu.append(button); copyButtons.push(button)
  }
  listen(menu, 'keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeMenu() }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const visible = [copyAs, ...(!submenu.hidden ? copyButtons : [])].filter(button => !button.disabled), index = visible.indexOf(doc.activeElement)
      event.preventDefault()
      if (visible.length) visible[(index < 0 ? (event.key === 'ArrowDown' ? 0 : visible.length - 1) : (index + (event.key === 'ArrowDown' ? 1 : visible.length - 1)) % visible.length)].focus()
    }
  })
  listen(doc, 'pointerdown', event => { if (!menu.hidden && !menu.contains(event.target) && event.target !== trigger) closeMenu(false) })
  listen(doc, 'focusin', event => { if (!menu.hidden && !menu.contains(event.target) && event.target !== trigger) closeMenu(false) })
  return { run, availability, update, inspect: () => ({ ...exporter.state.get(), history: structuredClone(history), copies: structuredClone(copies), prints: structuredClone(prints), message: status.textContent }), dispose() { disposed = true; exporter.dispose(); printer?.dispose(); for (const stop of listeners) stop(); for (const node of [...buttons, menu, cancel, status]) node.remove() } }
}
