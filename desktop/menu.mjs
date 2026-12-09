// The app's menu in the shell's menu words `words` (#546); the shell builds it again when the 界面语言
// changes. `open` holds what its own items do: the AI 接入 dialog, the notices window, and, once the
// page has said which editor it shows (`editor`, 'new' or 'old'), opening it in the other (#584).
export function menuTemplate(words, open, editor = null) {
  const separator = { type: 'separator' }
  const item = (name, role) => ({ label: words[name], role })
  const otherName = { new: 'oldEditor', old: 'newEditor' }[editor]
  const other = otherName ? [{ label: words[otherName], click: open.switchEditor }, separator] : []
  return [
    { label: 'hiCanvas', submenu: [
      item('about', 'about'), { label: words.ai, click: open.connection }, { label: words.licenses, click: open.licenses }, separator, ...other,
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
