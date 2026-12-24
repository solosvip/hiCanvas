import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkUiBoundary } from './check-ui-boundary.mjs'

test('仓库里的界面层守住边界', async () => {
  await checkUiBoundary()
})

async function board(files) {
  const root = await mkdtemp(join(tmpdir(), 'ui-boundary-'))
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true })
    await writeFile(join(root, path), text)
  }
  return root
}

test('界面层只经编辑层入口、图标和纯几何、允许的包往外引用，零件只经零件入口，极简界面不碰默认界面，文字表只经界面语言', async () => {
  const fine = {
    'ui/kit/index.js': ["import { createElement } from 'react'", "import { DropdownMenu } from 'radix-ui'", "import { X } from 'lucide-react'",
      "export * from './menu.js'"].join('\n'),
    'ui/kit/menu.js': "import { useValue } from '@tldraw/state-react'\nexport const menu = 1",
    'ui/index.js': ["import { canvasActions } from '../engine/index.js'", "import { iconMarkup } from '../renderer/icons.js'",
      "import { checkedCamera } from '../renderer/geometry.js'", "import { menu } from './kit/index.js'"].join('\n'),
    'ui/text.js': 'export const uiText = {}',
    'ui/language.js': "import { uiText } from './text.js'",
    // The minimal interface (#444): the parts' entry, the words in the 界面语言 (#537) and its own files.
    'ui/minimal/index.js': ["import { ToolButton } from '../kit/index.js'", "import { useUiText } from '../language.js'",
      "import { canvasShortcutFor } from '../../engine/index.js'", "import { bar } from './bar.js'"].join('\n'),
    'ui/minimal/bar.js': 'export const bar = 1',
    // The studio (#946): a look of its own, the listed files of the default interface that draw nothing, its own words.
    'ui/studio/index.js': ["import { UiRoot } from '../kit/index.js'", "import { useUiText } from '../language.js'",
      "import { toolbarItems } from '../toolbar-items.js'", "import { useStudioText } from './language.js'"].join('\n'),
    'ui/studio/language.js': "import { studioText } from './text.js'",
    'ui/studio/text.js': "import { uiText } from '../text.js'\nexport const studioText = uiText",
    'ui/toolbar-items.js': 'export const toolbarItems = []',
    'src/studio.js': "import '../ui/studio/studio.css'\nexport { mountStudioUi } from '../ui/studio/index.js'",
    'src/app.jsx': ["import { Menu } from '../ui/kit/index.js'", "import '../ui/kit/kit.css'", "import { CanvasUi } from '../ui/index.js'",
      "import { mountMinimalUi } from '../ui/minimal/index.js'", "import '../ui/minimal/minimal.css'"].join('\n'),
  }
  const root = await board(fine)
  try { await checkUiBoundary({ root }) } finally { await rm(root, { recursive: true, force: true }) }
  const cases = [
    [{ 'ui/index.js': "import { Tldraw } from 'tldraw'" }, /不允许的包：tldraw/],
    [{ 'ui/index.js': "import '@tldraw/editor'" }, /不允许的包：@tldraw\/editor/],
    [{ 'ui/index.js': "import { select } from '../engine/interaction/select.js'" }, /越过界面层的边界引用了 engine\/interaction\/select\.js/],
    [{ 'ui/index.js': "import { mount } from '../renderer/index.js'" }, /越过界面层的边界引用了 renderer\/index\.js/],
    [{ 'ui/index.js': "import { client } from '../src/conversations/client.js'" }, /越过界面层的边界引用了 src\//],
    [{ 'ui/index.js': "const name = 'x'\nexport const later = () => import(name)" }, /动态引用没写明路径/],
    [{ 'src/app.jsx': "import { ToolButton } from '../ui/kit/buttons.js'" }, /没经公开入口引用了界面层内部的 ui\/kit\/buttons\.js/],
    [{ 'ui/index.js': "import { menuOffset } from './kit/tokens.js'" }, /没经零件入口 ui\/kit\/index\.js 引用了零件内部的 ui\/kit\/tokens\.js/],
    [{ 'ui/minimal/bar.js': "import { Toolbar } from '../toolbar.js'" }, /是极简界面，只能用零件入口和界面语言的字，不能引用默认界面的 ui\/toolbar\.js/],
    [{ 'ui/minimal/bar.js': "import { CanvasUi } from '../index.js'" }, /是极简界面.*不能引用默认界面的 ui\/index\.js/],
    [{ 'ui/minimal/bar.js': "import { uiText } from '../text.js'" }, /ui\/minimal\/bar\.js 直接引用了文字表 ui\/text\.js/],
    [{ 'src/app.jsx': "import { bar } from '../ui/minimal/bar.js'" }, /没经公开入口引用了界面层内部的 ui\/minimal\/bar\.js/],
    // #538: a part that read the tables itself would stay in Chinese in English.
    [{ 'ui/index.js': "import { uiText } from './text.js'" }, /ui\/index\.js 直接引用了文字表 ui\/text\.js/],
    [{ 'ui/index.js': "import { uiTextEn } from './text-en.js'" }, /直接引用了文字表 ui\/text-en\.js/],
    [{ 'ui/studio/index.js': "import { Toolbar } from '../toolbar.js'" }, /是工作室界面.*不能引用 ui\/toolbar\.js/],
    [{ 'ui/studio/index.js': "import { studioText } from './text.js'" }, /直接引用了文字表 ui\/studio\/text\.js.*ui\/studio\/language\.js 的 useStudioText/],
    [{ 'src/studio.js': "import { Dock } from '../ui/studio/dock.js'" }, /没经公开入口引用了界面层内部的 ui\/studio\/dock\.js/],
    // A studio table borrows from the default one of its own language, not of the other.
    [{ 'ui/studio/text.js': "import { uiTextEn } from '../text-en.js'" }, /ui\/studio\/text\.js 直接引用了文字表 ui\/text-en\.js/],
  ]
  for (const [files, message] of cases) {
    const bad = await board({ ...fine, ...files })
    try { await assert.rejects(checkUiBoundary({ root: bad }), message) } finally { await rm(bad, { recursive: true, force: true }) }
  }
})
