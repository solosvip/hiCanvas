import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { shortcutGroups } from '../ui/shortcuts-dialog.js'
import { shortcutKeys } from '../ui/kit/index.js'
import { uiText } from '../ui/text.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { uiTextEn } from '../ui/text-en.js'
import { noChinese } from './ui-english-render.mjs'

// #459: 键盘快捷方式. The native check shortcuts-dialog holds its look and how it opens and closes
// to the old interface's readings; here what the editing layer keeps and what each row writes.
let time = 0
const key = (f, key, extra = {}) => f.interaction.dispatch({ type: 'key_down', time: time += 16, key, ...extra })

test('⌘⌥/ 打开键盘快捷方式（⌥/ 在 Mac 上打出 ÷，按键位认）；只开不关，关由对话框自己', async () => {
  const f = await creationFixture()
  try {
    assert.equal(f.interaction.getDialog(), null)
    key(f, '/', { metaKey: true })
    assert.equal(f.interaction.getDialog(), null, '⌘/ 是切换主题，不开对话框')
    key(f, '÷', { code: 'Slash', metaKey: true, altKey: true })
    assert.equal(f.interaction.getDialog(), 'shortcuts')
    key(f, '÷', { code: 'Slash', metaKey: true, altKey: true })
    assert.equal(f.interaction.getDialog(), 'shortcuts', '再按一次不关')
    f.interaction.setDialog(null)
    assert.equal(f.interaction.getDialog(), null)
    f.interaction.setDialog('shortcuts')
    assert.equal(f.interaction.getDialog(), 'shortcuts', '主菜单那一行也能开')
    assert.throws(() => f.interaction.setDialog('settings'), { detail: /no dialog "settings"/ })
    assert.equal(f.interaction.getDialog(), 'shortcuts')
  } finally { f.close() }
})

test('进专注模式时关掉开着的对话框（H16），出专注模式不再打开', async () => {
  const f = await creationFixture()
  try {
    f.interaction.setDialog('shortcuts')
    f.interaction.setPreferences({ focusMode: true })
    assert.equal(f.interaction.getDialog(), null)
    f.interaction.setPreferences({ focusMode: false })
    assert.equal(f.interaction.getDialog(), null)
    f.interaction.setDialog('shortcuts')
    key(f, '.', { metaKey: true })
    assert.deepEqual([f.interaction.getPreferences().focusMode, f.interaction.getDialog()], [true, null], '⌘ . 进专注模式也关')
    f.interaction.setDialog('shortcuts'); f.interaction.setPreferences({ grid: true })
    assert.equal(f.interaction.getDialog(), 'shortcuts', '别的偏好不关')
  } finally { f.close() }
})

test('每一行写的键都来自编辑层，写不出键的行不出现；七组的次序同旧版', async () => {
  const f = await creationFixture()
  try {
    const groups = shortcutGroups(f.interaction.tools, uiText)
    assert.deepEqual(groups.map(([id]) => id), ['tools', 'preferences', 'edit', 'view', 'transform', 'text', 'accessibility'])
    for (const [id, rows] of groups) for (const [words, shortcut] of rows) {
      assert.equal(typeof words, 'string', id); assert.ok(shortcutKeys(shortcut).length, words)
      assert.equal(typeof uiText.shortcuts.groups[id], 'string', id)
    }
    const written = Object.fromEntries(groups.flatMap(([, rows]) => rows.map(([words, shortcut]) => [words, shortcutKeys(shortcut).join(' ')])))
    assert.equal(Object.keys(written).length, groups.reduce((sum, [, rows]) => sum + rows.length, 0), '没有两行同名')
    assert.deepEqual(Object.entries(written).filter(([words]) => [
      '切换工具锁定', '上传媒体文件', '模拟按下指针', '切换暗黑模式', '切换专注模式', '切换网格', '重做', '删除', '复制副本', '缩放工具', '恢复 100%',
      '解组', '水平翻转', '顶对齐', '标题', '删除线', '按方向选择形状', '进入/离开容器', '平移视图', '移动形状', '快速移动形状',
      '顺时针旋转形状（微调）', '逆时针旋转形状', '放大形状', '键盘快捷方式', '转到样式面板',
    ].includes(words)), [
      ['切换工具锁定', 'Q'], ['上传媒体文件', '⌘ U'], ['模拟按下指针', ','], ['切换暗黑模式', '⌘ /'], ['切换专注模式', '⌘ .'], ['切换网格', "⌘ '"],
      ['重做', '⌘ ⇧ Z'], ['删除', '⌫'], ['复制副本', '⌘ D'], ['缩放工具', 'Z'], ['恢复 100%', '⇧ 0'], ['解组', '⌘ ⇧ G'], ['水平翻转', '⇧ H'],
      ['顶对齐', '⌥ W'], ['删除线', '⌘ ⇧ S'], ['标题', '⌘ ⌥ 1-6'], ['按方向选择形状', '⌘ ↑→↓←'], ['进入/离开容器', '⌘ ⇧ ↑↓'],
      ['平移视图', 'Space ↑→↓←'], ['转到样式面板', '⌘ Enter'], ['移动形状', '↑→↓←'], ['快速移动形状', '⇧ ↑→↓←'], ['顺时针旋转形状（微调）', '⌥ ⇧ ﹥'],
      ['逆时针旋转形状', '⇧ ﹤'], ['放大形状', '⌘ ⌥ ⇧ ='], ['键盘快捷方式', '⌘ ⌥ /'],
    ])
    const access = groups.at(-1)[1].map(([words]) => words)
    assert.equal(access.indexOf('转到样式面板'), access.indexOf('打开右键菜单') - 1, '同旧版排在右键菜单前面（I05）')
  } finally { f.close() }
})

test('工具一组是本产品工具栏上有键的工具，照工具栏的次序；编辑器不给的工具不列', async () => {
  const f = await creationFixture()
  try {
    const tools = shortcutGroups(f.interaction.tools, uiText)[0][1].map(([words, shortcut]) => `${words} ${shortcutKeys(shortcut).join(' ')}`)
    assert.deepEqual(tools, [
      '切换工具锁定 Q', '上传媒体文件 ⌘ U', '标注 C', '选择 V', '手形 H', 'AI 图片 A', '画笔 D', '橡皮 E', '文本 T', '便签 N', '矩形 R', '椭圆形 O',
      '直线 L', '荧光笔 ⇧ D', '激光笔 K', '画框 F', '模拟按下指针 ,',
    ])
    const fewer = shortcutGroups(['select', 'hand'], uiText)[0][1].map(([words]) => words)
    assert.deepEqual(fewer, ['切换工具锁定', '上传媒体文件', '选择', '手形', '模拟按下指针'])
  } finally { f.close() }
})

test('界面语言是英文时，快捷键说明的每一行都是英文，组名也是，没有一个中文字（#538）', async () => {
  const f = await creationFixture()
  try {
    const groups = shortcutGroups(f.interaction.tools, uiTextEn)
    const words = groups.flatMap(([id, rows]) => [uiTextEn.shortcuts.groups[id], ...rows.map(([row]) => row)])
    noChinese(words.join('\n'))
    assert.deepEqual(groups.map(([id]) => uiTextEn.shortcuts.groups[id]),
      ['Tools', 'Preferences', 'Edit', 'View', 'Transform', 'Text Formatting', 'Accessibility'])
    assert.ok(words.includes('Toggle Tool Lock') && words.includes('Zoom to Fit') && words.includes('Keyboard Shortcuts'))
  } finally { f.close() }
})
