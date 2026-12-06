import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasInteraction, createEditorSession } from '../engine/index.js'
import { createImageGallery } from './renderer-preview/image-fixtures.js'
import { memoryTransport } from './renderer-preview/transport.js'

// #443: what the toolbar over a chosen image is told by the editing layer.
async function setup() {
  let time = 0
  const focused = []
  const transport = memoryTransport(createImageGallery().snapshot)
  const session = await createEditorSession({ actor: 'image-toolbar', transport })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false, onRequestFocus: target => focused.push(target) })
  const input = value => interaction.dispatch({ time: ++time, ...value })
  const click = async (x, y, extra = {}) => {
    await input({ type: 'pointer_down', point: { x, y }, button: 0, buttons: 1, ...extra })
    await input({ type: 'pointer_up', point: { x, y }, button: 0, buttons: 0, ...extra })
  }
  return { session, interaction, click, focused, bar: () => interaction.getImageToolbar(), close: () => { interaction.dispose(); session.dispose() } }
}

test('选中一张图片：工具条拿到它、能不能改、原图文件；没选、选了两样、换了工具、编辑文字时没有', async () => {
  const f = await setup()
  try {
    assert.equal(f.bar(), null)
    await f.click(220, 210)
    assert.deepEqual(f.bar(), {
      id: 'shape:image-0', editable: true, cropping: false, aspect: null, alt: null,
      file: { src: f.session.store.get('asset:image-grid').props.src, name: 'Synthetic grid', mimeType: 'image/svg+xml' },
    })
    assert.ok(Object.isFrozen(f.bar()) && Object.isFrozen(f.bar().file))
    await f.click(520, 210, { shiftKey: true })
    assert.equal(f.interaction.state.get().selectedIds.length, 2)
    assert.equal(f.bar(), null)
    await f.click(220, 210)
    f.interaction.setTool('hand')
    assert.equal(f.bar(), null)
  } finally { f.close() }
})

test('裁剪中照实说（连同框现在是哪种比例）、写描述时照实说，描述是正在写的那段；锁着的图片（右键选中）不能改', async () => {
  const f = await setup()
  try {
    await f.click(220, 210)
    f.interaction.cropImage({ type: 'start' })
    assert.deepEqual([f.bar().cropping, f.bar().aspect], [true, 'original'])
    for (const preset of ['square', 'circle', 'landscape', 'portrait', 'wide', 'original']) {
      await f.interaction.cropImage({ type: 'aspect', preset })
      assert.equal(f.bar().aspect, preset, `裁成${preset}以后照实说`)
    }
    await f.interaction.cropImage({ type: 'zoom_begin' })
    f.interaction.cropImage({ type: 'zoom', value: 40 })
    await f.interaction.cropImage({ type: 'zoom_end' })
    assert.equal(f.bar().aspect, 'original', '放大取景不改比例')
    assert.ok(Math.abs(f.interaction.state.get().cropZoom - 40) < 1e-9, '滑块读回来还是放大到的那一格（按旧版的曲线换算来回一致）')
    await f.interaction.cropImage({ type: 'finish' })
    assert.deepEqual([f.bar().cropping, f.focused], [false, []])
    // Esc in the proportions' menu ends it too and hands the keys to the board, as the old one.
    f.interaction.cropImage({ type: 'start' })
    await f.interaction.cropImage({ type: 'finish', toBoard: true })
    assert.deepEqual([f.bar().cropping, f.focused], [false, ['canvas']])
    f.interaction.imageAlt({ type: 'start' })
    assert.equal(f.bar().alt, '')
    f.interaction.imageAlt({ type: 'update', text: '一张网格' })
    assert.equal(f.bar().alt, '一张网格')
    f.interaction.imageAlt({ type: 'cancel' })
    assert.equal(f.bar().alt, null)
    // Locked, it is let go; pressed with the right button it is chosen again for the menu (#482).
    await f.interaction.runAction('toggle-lock')
    assert.equal(f.bar(), null)
    await f.click(220, 210, { button: 2, buttons: 2 })
    assert.equal(f.bar().editable, false)
  } finally { f.close() }
})
