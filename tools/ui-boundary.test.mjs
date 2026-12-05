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

test('界面层只经编辑层入口、图标和纯几何、允许的包往外引用，零件只经零件入口', async () => {
  const fine = {
    'ui/kit/index.js': ["import { createElement } from 'react'", "import { DropdownMenu } from 'radix-ui'", "import { X } from 'lucide-react'",
      "export * from './menu.js'"].join('\n'),
    'ui/kit/menu.js': "import { useValue } from '@tldraw/state-react'\nexport const menu = 1",
    'ui/index.js': ["import { canvasActions } from '../engine/index.js'", "import { iconMarkup } from '../renderer/icons.js'",
      "import { checkedCamera } from '../renderer/geometry.js'", "import { menu } from './kit/index.js'"].join('\n'),
    'src/app.jsx': "import { Menu } from '../ui/kit/index.js'\nimport '../ui/kit/kit.css'\nimport { CanvasUi } from '../ui/index.js'",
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
  ]
  for (const [files, message] of cases) {
    const bad = await board({ ...fine, ...files })
    try { await assert.rejects(checkUiBoundary({ root: bad }), message) } finally { await rm(bad, { recursive: true, force: true }) }
  }
})
