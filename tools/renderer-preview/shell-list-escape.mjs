import assert from 'node:assert/strict'

// #814: Esc with a list dropped in a generation panel shuts that list alone, in the Swift shell itself:
// only WebKit there leaves the keys with the page when a button is pressed. On the board of the check
// that runs it (./shell-input-check.mjs): two made-up image models that are never asked for anything, an
// AI image frame and an AI slide set, each with its panel once chosen, both taken off again at the end.
const models = ['Probe model A', 'Probe model B']
const frames = [
  { id: 'shape:ai-image', x: 620, y: 180, w: 240, h: 240, name: 'AI 图片', meta: { cowartAiImageHolder: true, cowartAiImageHolderVersion: 1 },
    panel: 'AI 图片生成', trigger: '.ui-gen-select-trigger' },
  { id: 'shape:ai-slides', x: 900, y: 180, w: 320, h: 180, name: 'AI 幻灯片',
    meta: { cowartAiSlides: true, cowartAiSlidesVersion: 1, cowartAiSlidesFlow: 'horizontal', cowartAiSlidesGap: 32, cowartAiSlidesPadding: 12 },
    panel: 'AI 幻灯片生成', trigger: '.ui-gen-pages-trigger' },
]

export async function checkListEscape(it) {
  const { shell, until } = it
  for (const name of models) await it.api('/api/image-models', 'POST', { name, protocol: 'openai-images', baseUrl: 'http://127.0.0.1:9', model: 'probe' })
  const { revision } = await it.api(`/api/canvas${it.board}`)
  const made = await it.api(`/api/canvas/operations${it.board}`, 'POST', { expectedRevision: revision, operations: frames.map(
    ({ id, x, y, w, h, name, meta }) => ({ type: 'create_shape', id, shapeType: 'frame', x, y, meta, props: { w, h, name, color: 'blue' } })) })
  assert.ok(made.revision, `AI 框没画上：${JSON.stringify(made)}`)
  const chosen = async () => ((await it.api(`/api/selection${it.board}`)).selection?.selectedShapes ?? []).map(shape => shape.id).join()
  // Where the middle of what the selector finds is, once it is there.
  const middle = (selector, what) => until(() => shell.evaluate(`const box = document.querySelector(selector)?.getBoundingClientRect()
    return box ? [box.x + box.width / 2, box.y + box.height / 2] : null`, { selector }), Boolean, what)
  for (const { id, panel, trigger } of frames) {
    await until(() => it.drawn(id), Boolean, `${panel}的框画出来`)
    // Chosen by its name, above it.
    const [left, top] = await it.drawn(id)
    await shell.click(left + 20, top - 12)
    await until(chosen, ids => ids === id, `选中${panel}的框`)
    const form = `form[aria-label="${panel}"]`, list = `${form} [role=listbox]`
    const there = () => shell.evaluate(`return [Boolean(document.querySelector(form)), Boolean(document.querySelector(list))]`, { form, list })
    await shell.click(...await middle(`${form} ${trigger}`, `${panel}面板的下拉按钮`))
    await until(there, ([, open]) => open, `${panel}面板的下拉打开`)
    await shell.press('Escape', 53)
    await until(there, ([, open]) => !open, `按 Esc 收起${panel}面板的下拉`)
    assert.deepEqual([await there(), await chosen()], [[true, false], id], `按 Esc 只该收起下拉，${panel}面板和选中的框都留着`)
    // With the list shut, Esc is the board's again: the frame is let go and its panel goes.
    await shell.press('Escape', 53)
    await until(async () => [(await there())[0], await chosen()], ([open, ids]) => !open && !ids, `下拉收起后再按 Esc 放开${panel}的框`)
  }
  const { revision: now } = await it.api(`/api/canvas${it.board}`)
  const gone = await it.api(`/api/canvas/operations${it.board}`, 'POST',
    { expectedRevision: now, operations: [{ type: 'delete', ids: frames.map(frame => frame.id) }] })
  assert.ok(gone.revision, `AI 框没拿掉：${JSON.stringify(gone)}`)
  await until(it.shapes, n => n === 2, '页面上只剩两个方块')
}
