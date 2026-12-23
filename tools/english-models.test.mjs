import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createModelStore } from '../server/image-models.mjs'
import { ownModels, putModels } from './ui-preview/english-models.mjs'
import { walkEnglish } from './ui-preview/walks.mjs'

const profile = { name: 'Keyed probe', protocol: 'gemini', baseUrl: 'http://127.0.0.1:9/v1beta', model: 'probe', apiKey: 'probe-key' }

test('英文排版走查：每个零件看到的图片模型只有它自己开场时加的，同一份里别的零件加的串不过来（#733）', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'hicanvas-english-models-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const file = join(folder, 'image-models.json'), store = createModelStore(folder)
  const names = async () => (await store.list()).models.map(model => model.name)
  // Set up one after another on one service, as a share does.
  const models = {
    'host-dialogs': await ownModels(file, () => store.save(profile)),
    'image-toolbar': await ownModels(file, async () => {}),
  }
  assert.equal(models['image-toolbar'], null)
  const seen = {}
  let walking
  const boards = { 'host-dialogs': 'one', 'image-toolbar': 'two' }
  await walkEnglish({ base: 'http://127.0.0.1:1', boards, models, settings: file }, async ({ key }) => {
    walking = key.replace('english-', '')
    seen[walking] = await names()
    throw new Error('这里只看开窗时服务里有什么')
  })
  assert.deepEqual(seen, { 'host-dialogs': ['Keyed probe'], 'image-toolbar': [] })
  // The key kept comes back with it: the edit form of that part says so.
  await putModels(file, models['host-dialogs'])
  assert.equal((await store.list()).models[0].hasApiKey, true)
})
