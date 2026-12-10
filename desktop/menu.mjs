// The app's menu in the shell's menu words `words` (#546); the shell builds it again when the 界面语言
// changes. `open` holds what its own items do: the AI 接入 dialog and the notices window.
export function menuTemplate(words, open) {
  const separator = { type: 'separator' }
  const item = (name, role) => ({ label: words[name], role })
  return [
    { label: 'hiCanvas', submenu: [
      item('about', 'about'), { label: words.ai, click: open.connection }, { label: words.licenses, click: open.licenses }, separator,
      item('hide', 'hide'), item('hideOthers', 'hideOthers'), item('showAll', 'unhide'), separator, item('quit', 'quit'),
    ] },
    { label: words.edit, submenu: [
      item('undo', 'undo'), item('redo', 'redo'), separator, item('cut', 'cut'), item('copy', 'copy'), item('paste', 'paste'), item('selectAll', 'selectAll'),
    ] },
    { label: words.view, submenu: [
      item('reload', 'reload'), item('actualSize', 'resetZoom'), item('zoomIn', 'zoomIn'), item('zoomOut', 'zoomOut'), separator,
      item('fullScreen', 'togglefullscreen'),
    ] },
    { label: words.window, submenu: [item('minimize', 'minimize'), item('zoom', 'zoom'), item('close', 'close')] },
  ]
}
