import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// The host's dialogs in English (#541): each drawn as the page first draws it, with the React the
// test renders with; a portal is drawn where it stands. Their other states are walked in the
// product app by the English layout check (tools/ui-preview/english-host.mjs). All the host's code
// comes from one bundle, so its libraries are loaded once.
const root = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url)
// The libraries the host's code shares with the test, by name; a portal drawn in place.
const shared = {
  react: require('react'), 'react-dom': { ...require('react-dom'), createPortal: node => node }, 'react/jsx-runtime': require('react/jsx-runtime'),
  'lucide-react': require('lucide-react'), '@tldraw/state': require('@tldraw/state'), '@tldraw/state-react': require('@tldraw/state-react'),
}
let bundle
const parts = () => bundle ??= (async () => {
  const entry = `export { AppLanguage } from './src/app-language-react.js'
    export { describe } from './src/app-language.js'
    export { newBoardTitle } from './src/conversations/boardName.js'
    export { conversationApi } from './src/conversations/client.js'
    export { serviceJson } from './src/local-service.js'
    export { imageApi } from './src/image-models/client.js'
    export { BoardHome } from './src/conversations/BoardHome.jsx'
    export { BoardPopover } from './src/conversations/BoardPopover.jsx'
    export { BoardActions } from './src/conversations/BoardActions.jsx'
    export { ImageResultsDialog } from './src/conversations/ImageResultsDialog.jsx'
    export { ModelProvider, ModelPicker } from './src/image-models/ModelContext.jsx'
    export { ModelForm } from './src/image-models/ModelForm.jsx'
    export { AIConnection } from './src/ai-connection/AIConnection.jsx'`
  const bundled = await build({
    stdin: { contents: entry, resolveDir: root, loader: 'js' }, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
    external: Object.keys(shared), logLevel: 'silent',
  })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', bundled.outputFiles[0].text)(module, module.exports, id => shared[id] ?? assert.fail(`没想到要 ${id}`))
  return module.exports
})()
const chinese = /[㐀-䶿一-鿿豈-﫿　-〿]/

test('宿主的对话框在英文下画出来没有一个中文字，中文下照旧是中文（#541）', async () => {
  const p = await parts(), board = { id: 'b1', title: 'Poster' }
  const keyed = { id: 'm1', name: 'Probe', protocol: 'gemini', baseUrl: 'http://127.0.0.1:9', model: 'probe', hasApiKey: true }
  const drawn = {
    home: h(p.BoardHome, {}),
    list: h(p.BoardPopover, { anchor: null, onClose() {} }),
    create: h(p.BoardPopover, { anchor: null, onClose() {}, startCreating: true }),
    actions: h(p.BoardActions, { board, disabled: false, onRename() {}, onDelete() {} }),
    results: h(p.ImageResultsDialog, { open: true, onClose() {}, insert() {} }),
    picker: h(p.ModelProvider, {}, h(p.ModelPicker, {})),
    add: h(p.ModelProvider, {}, h(p.ModelForm, { model: null, onSaved() {}, onCancel() {} })),
    edit: h(p.ModelProvider, {}, h(p.ModelForm, { model: keyed, onSaved() {}, onCancel() {} })),
    aiWithoutDesktop: h(p.AIConnection, {}),
    aiInDesktop: h(p.AIConnection, {}),
  }
  const english = {
    home: 'No boards yet', list: 'Loading boards…', create: 'Board name', actions: 'Rename', results: 'Loading images…',
    picker: 'Loading models…', add: 'Add Model', edit: 'Clear the saved key', aiWithoutDesktop: 'Deploy the Skill',
    aiInDesktop: 'Checking the Skill…',
  }
  const before = { window: globalThis.window, document: globalThis.document }
  globalThis.document = { body: {} }
  try {
    for (const [name, element] of Object.entries(drawn)) {
      globalThis.window = name === 'aiInDesktop' ? { hiCanvasDesktop: {} } : {}
      const inEnglish = renderToStaticMarkup(h(p.AppLanguage, { language: 'en' }, element))
      assert.doesNotMatch(inEnglish, chinese, `${name}：${inEnglish.match(new RegExp(`.{0,30}${chinese.source}.{0,30}`))?.[0]}`)
      assert.ok(inEnglish.includes(english[name]), `${name} 在英文下要有「${english[name]}」`)
      assert.match(renderToStaticMarkup(h(p.AppLanguage, { language: 'zh-cn' }, element)), chinese, `${name} 在中文下照旧是中文`)
    }
  } finally { Object.assign(globalThis, before) }
})

test('图片结果弹窗打开的第一眼是「正在读取图片」，不先说还没有图片（#795）', async () => {
  const p = await parts(), before = { window: globalThis.window, document: globalThis.document }
  Object.assign(globalThis, { window: {}, document: { body: {} } })
  try {
    const drawn = renderToStaticMarkup(h(p.ImageResultsDialog, { open: true, onClose() {}, insert() {} }))
    assert.match(drawn, /<p role="status">正在读取图片…<\/p>/)
    assert.doesNotMatch(drawn, /还没有生成图片/)
  } finally { Object.assign(globalThis, before) }
})

test('没起名字新建的画板按新建那一刻的语言起名，起了名字的照用（#541）', async () => {
  const { newBoardTitle } = await parts()
  assert.equal(newBoardTitle('', 'en'), 'New Board')
  assert.equal(newBoardTitle('   ', 'zh-cn'), '新画板')
  assert.equal(newBoardTitle('  Poster  ', 'en'), 'Poster')
  assert.equal(newBoardTitle('海报', 'en'), '海报')
})

test('向本机服务的请求出错时，说法按界面语言写；服务自己的说法照原样（#541）', async () => {
  const { conversationApi, describe, imageApi, serviceJson } = await parts(), before = globalThis.fetch
  const answer = (status, body) => async () => ({ ok: status < 400, status, json: async () => typeof body === 'string' ? JSON.parse(body) : body })
  try {
    globalThis.fetch = async () => { throw new TypeError('fetch failed') }
    const unreachable = await serviceJson('/api/health').catch(error => error)
    assert.equal(describe(unreachable, 'en'), 'Can’t reach the hiCanvas service on this computer. Check that it is running.')
    assert.match(unreachable.message, /无法连接 hiCanvas 本机服务/)
    globalThis.fetch = answer(404, '<html>')
    const garbled = await conversationApi('/api/conversations').catch(error => error)
    assert.equal(garbled.wording.key, 'errors.serviceGarbled')
    assert.equal(garbled.status, undefined, '读不出的回答不带状态码，免得 404 页面被当成画板已删除')
    globalThis.fetch = answer(409, { error: '画板版本冲突', storage: 'revision-conflict' })
    const refused = await conversationApi('/api/canvas', 'POST', {}).catch(error => error)
    assert.deepEqual([refused.message, refused.status, refused.storage], ['画板版本冲突', 409, 'revision-conflict'])
    globalThis.fetch = answer(500, {})
    assert.equal(describe(await conversationApi('/api/conversations').catch(error => error), 'en'), 'The board action didn’t work.')
    assert.equal(describe(await imageApi('/api/image-models').catch(error => error), 'en'), 'That didn’t work.')
  } finally { globalThis.fetch = before }
})
