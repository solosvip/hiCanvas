import assert from 'node:assert/strict'

// The menu the person is to find, written out here rather than read from the shell's own template, so an
// item it loses is caught: each menu's title and its items in order, each in 简体中文 and English with the
// key that does it ('' none; null is a line between items). Full screen shows the Globe key's on macOS 26,
// the system's own for it, with ⌃⌘F kept beside it hidden.
const MENU = [
  [['hiCanvas', 'hiCanvas'], [
    ['关于 hiCanvas', 'About hiCanvas', ''], ['AI 接入…', 'AI Access…', ''], ['第三方许可声明…', 'Third-Party Notices…', ''], null,
    ['隐藏 hiCanvas', 'Hide hiCanvas', 'command+h'], ['隐藏其他应用', 'Hide Others', 'option+command+h'], ['显示全部', 'Show All', ''], null,
    ['退出 hiCanvas', 'Quit hiCanvas', 'command+q']]],
  [['编辑', 'Edit'], [
    ['撤销', 'Undo', 'command+z'], ['重做', 'Redo', 'shift+command+z'], null,
    ['剪切', 'Cut', 'command+x'], ['复制', 'Copy', 'command+c'], ['粘贴', 'Paste', 'command+v'], ['全选', 'Select All', 'command+a']]],
  [['视图', 'View'], [
    ['重新加载画板', 'Reload Board', 'command+r'], ['实际大小', 'Actual Size', 'command+0'], ['放大', 'Zoom In', 'command++'],
    ['缩小', 'Zoom Out', 'command+-'], null, ['进入全屏', 'Enter Full Screen', 'function+f']]],
  [['窗口', 'Window'], [['最小化', 'Minimize', 'command+m'], ['缩放', 'Zoom', ''], ['关闭窗口', 'Close Window', 'command+w']]],
]

// The menu as the shell shows it against that list: titles, keys and order, items the system shows on
// its own (dictation, emoji, AutoFill) only after them in the edit menu, and no item greyed.
export function assertMenu(menu, language) {
  const at = language === 'en' ? 1 : 0
  const listed = MENU.map(([title, items]) => ({ label: title[at], items: items.map(item => item ? `${item[at]} [${item[2]}]` : '—') }))
  const key = item => item.key ? `${item.modifiers.join('+')}${item.modifiers.length ? '+' : ''}${item.key}` : ''
  const shown = items => items.filter(item => !item.hidden && !item.alternate)
  const system = item => ['startDictation:', 'orderFrontCharacterPalette:'].includes(item.action)
    || item.items?.every(inner => inner.action?.startsWith('_handleInsertFrom'))
  assert.deepEqual(menu.map(entry => entry.title), listed.map(entry => entry.label), `${language} 菜单栏`)
  listed.forEach((entry, index) => {
    const items = shown(menu[index].items), extra = items.slice(entry.items.length)
    const named = items.slice(0, entry.items.length).map(item => item.separator ? '—' : `${item.title} [${key(item)}]`)
    assert.deepEqual(named, entry.items, `${language}「${entry.label}」`)
    assert.ok(items.every(item => item.separator || item.enabled), `${language}「${entry.label}」有灰掉的项`)
    const added = index === 1 && extra[0]?.separator ? extra.slice(1) : extra
    assert.ok(added.every(system), `${language}「${entry.label}」多出：${JSON.stringify(added.map(item => item.title))}`)
  })
}
