import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { markTheme } from '../src/new-editor/window-theme.js'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
// A page as far as the theme reads it: what is kept, and whether the computer is dark.
function page({ kept = {}, systemDark = false } = {}) {
  const items = new Map(Object.entries(kept)), listeners = []
  const media = { matches: systemDark, addEventListener: (_, listener) => listeners.push(listener) }
  const view = {
    localStorage: { getItem: name => items.get(name) ?? null, setItem: (name, value) => { items.set(name, value) } },
    matchMedia: () => media, document: { documentElement: { dataset: {} } },
  }
  return {
    view, theme: () => view.document.documentElement.dataset.hcTheme,
    system(dark) { media.matches = dark; for (const listener of listeners) listener() },
  }
}
const record = colorScheme => JSON.stringify({ version: 13, user: { id: 'u', ...colorScheme && { colorScheme } } })
const own = 'hicanvas:preferences', old = 'TLDRAW_USER_DATA_v3'
const cases = [
  ['没记过偏好、系统深色：照编辑器的起点，浅色', { systemDark: true }, 'light'],
  ['记着深色', { kept: { [own]: record('dark') } }, 'dark'],
  ['记着浅色、系统深色', { kept: { [own]: record('light') }, systemDark: true }, 'light'],
  ['跟随系统、系统深色', { kept: { [own]: record('system') }, systemDark: true }, 'dark'],
  ['跟随系统、系统浅色', { kept: { [own]: record('system') } }, 'light'],
  ['只有旧记录', { kept: { [old]: record('dark') } }, 'dark'],
  ['记录里没写主题', { kept: { [own]: record(), [old]: record('dark') } }, 'light'],
  ['新记录读不出，退到旧记录', { kept: { [own]: '{', [old]: record('dark') } }, 'dark'],
  ['记录缺 id，当作没有', { kept: { [own]: JSON.stringify({ user: { colorScheme: 'dark' } }) } }, 'light'],
]
const script = read('index.html').match(/<head>[\s\S]*?<script>([\s\S]*?)<\/script>[\s\S]*?<\/head>/)?.[1]

test('首帧的小脚本和正式读法，各种记法下给出同一个主题', () => {
  assert.ok(script, 'index.html 头部要有首帧主题脚本')
  for (const [name, given, expected] of cases) {
    const first = page(given)
    runInNewContext(script, first.view)
    assert.equal(first.theme(), expected, `首帧：${name}`)
    const later = page(given)
    markTheme(later.view)
    assert.equal(later.theme(), expected, `接手后：${name}`)
  }
})

test('没有编辑器的几屏：跟随系统时系统一换就换，明说了深浅的不动', () => {
  const follows = page({ kept: { [own]: record('system') } })
  markTheme(follows.view)
  follows.system(true)
  assert.equal(follows.theme(), 'dark')
  follows.system(false)
  assert.equal(follows.theme(), 'light')
  const chosen = page({ kept: { [own]: record('light') } })
  markTheme(chosen.view)
  chosen.system(true)
  assert.equal(chosen.theme(), 'light')
})

const bare = css => css.replace(/\/\*[\s\S]*?\*\//g, '')
// The selectors of a sheet, a list split at its own commas only.
function selectors(css) {
  return [...bare(css).matchAll(/(?:^|\})\s*([^{}]+)\{/g)].flatMap(([, list]) => {
    const parts = ['']
    let depth = 0
    for (const char of list) {
      depth += char === '(' ? 1 : char === ')' ? -1 : 0
      if (char === ',' && !depth) parts.push('')
      else parts[parts.length - 1] += char
    }
    return parts.map(part => part.trim())
  })
}

test('深色样式的每一条都只在深色下起作用，浅色动不到', () => {
  const all = selectors(read('src/styles/dark-windows.css'))
  assert.ok(all.length > 10)
  assert.deepEqual(all.filter(selector => !selector.startsWith('[data-hc-theme="dark"]')), [])
})

test('窗口样式引用到的颜色变量，深色里都换过', () => {
  const swapped = new Set([...bare(read('src/styles/dark-windows.css')).matchAll(/(--color-[a-z0-9-]+)\s*:/g)].map(m => m[1]))
  for (const sheet of ['settings', 'conversations', 'models', 'feedback', 'controls']) {
    const used = [...bare(read(`src/styles/${sheet}.css`)).matchAll(/var\((--color-[a-z0-9-]+)/g)].map(m => m[1])
    assert.deepEqual([...new Set(used)].filter(name => !swapped.has(name)), [], `${sheet}.css 里这些颜色没有深色值`)
  }
})
