// The interface's parts on their own (#437), where the old interface puts them: the menu
// button and its row at the top left, two tools at the bottom, a button that opens a dialog.
// The native check (tools/renderer-preview/ui-kit-check.mjs) reads them here; ?theme=dark.
import { createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Hand, Keyboard, Menu as MenuIcon, MousePointer2, Redo2, Undo2 } from 'lucide-react'
import { Dialog, IconButton, Menu, MenuCheckItem, MenuGroup, MenuItem, MenuSub, ToolButton, UiRoot } from '../../ui/kit/index.js'
import '../../src/styles/tokens.css'
import '../../src/styles/ui-tokens.css'
import '../../src/styles/fonts.css'
import '../../ui/kit/kit.css'
import './preview.css'

const theme = new URLSearchParams(location.search).get('theme') === 'dark' ? 'dark' : 'light'
const mod = key => ({ keys: [key], mod: true })

function Preferences() {
  const [checks, setChecks] = useState({ edge: true })
  const check = (id, label, shortcut) => h(MenuCheckItem, {
    label, shortcut, checked: Boolean(checks[id]), testId: `prefs.${id}`,
    onCheckedChange: on => setChecks(now => ({ ...now, [id]: on })),
  })
  return [
    h(MenuGroup, { key: 'a' },
      check('snap', '始终吸附'), check('lock', '工具锁定', { keys: ['q'] }), check('grid', '显示网格', mod("'")), check('wrap', '选择换行'),
      check('focus', '专注模式', mod('.')), check('edge', '边缘滚动'), check('size', '动态尺寸'), check('paste', '粘贴至光标处'),
      check('debug', '调试模式')),
    h(MenuGroup, { key: 'b' },
      h(MenuSub, { label: '辅助功能' }, h(MenuItem, { label: '减少动态效果' })),
      h(MenuSub, { label: '输入设备' }, h(MenuItem, { label: '自动' })),
      h(MenuSub, { label: '主题' }, h(MenuItem, { label: '浅色' }))),
  ]
}

// The menu as the old interface shows it on a new board, its row with nothing to undo.
function Zone({ onShortcuts }) {
  return h('div', { className: 'preview-zone' },
    h(Menu, { trigger: h(IconButton, { icon: MenuIcon, label: '菜单', 'data-testid': 'main-menu.button' }) },
      h(MenuGroup, null,
        h(MenuSub, { label: '编辑' }, h(MenuItem, { label: '撤销', shortcut: mod('z') })),
        h(MenuSub, { label: '视图' }, h(MenuItem, { label: '放大', shortcut: mod('=') })),
        h(MenuSub, { label: '全部导出为' }, h(MenuItem, { label: 'SVG' })),
        h(MenuItem, { label: '创建嵌入', shortcut: mod('i') }),
        h(MenuItem, { label: '上传媒体文件', shortcut: mod('u') })),
      h(MenuGroup, null,
        h(MenuSub, { label: '偏好' }, h(Preferences)),
        h(MenuSub, { label: '语言' }, h(MenuItem, { label: '简体中文' })),
        h(MenuItem, { label: '键盘快捷方式', onSelect: onShortcuts }))),
    h(IconButton, { icon: Undo2, label: '撤销', shortcut: mod('z'), disabled: true, 'data-testid': 'quick-actions.undo' }),
    h(IconButton, { icon: Redo2, label: '重做', shortcut: { keys: ['z'], mod: true, shift: true }, disabled: true, 'data-testid': 'quick-actions.redo' }),
    h(IconButton, { icon: Keyboard, label: '键盘快捷方式', onClick: onShortcuts, 'data-testid': 'preview.shortcuts' }))
}

function Tools() {
  const [tool, setTool] = useState('select')
  const button = (id, icon, label, key) => h(ToolButton, {
    key: id, icon, label, shortcut: { keys: [key] }, selected: tool === id, onClick: () => setTool(id), 'data-testid': `tools.${id}`,
  })
  return h('div', { className: 'preview-bar', role: 'toolbar', 'aria-label': '工具' },
    button('select', MousePointer2, '选择', 'v'), button('hand', Hand, '手形', 'h'))
}

function Preview() {
  const [shortcuts, setShortcuts] = useState(false)
  return [
    h(Zone, { key: 'zone', onShortcuts: () => setShortcuts(true) }),
    h(Tools, { key: 'tools' }),
    h(Dialog, { key: 'dialog', open: shortcuts, onOpenChange: setShortcuts, title: '键盘快捷方式', closeLabel: '关闭', className: 'preview-shortcuts' },
      h('p', { className: 'preview-tall' }, '工具')),
  ]
}

createRoot(document.getElementById('preview')).render(h(UiRoot, { theme }, h(Preview)))
window.__uiPreviewReady = true
