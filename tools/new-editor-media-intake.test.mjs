import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMediaIntake, MEDIA_ACCEPT } from '../src/new-editor/media-intake.js'

// A stand-in window: the editor area, the board 100 from its left and 40 from its top, and an
// uploader that only notes what it was given. How it looks and saves is checked in a window.
function setup() {
  const brought = []
  let disposed = false
  class Element extends EventTarget {
    children = []
    constructor(tag) { super(); this.tag = tag; this.ownerDocument = document }
    append(child) { child.parent = this; this.children.push(child) }
    remove() { this.parent.children = this.parent.children.filter(child => child !== this) }
  }
  const document = { createElement: tag => Object.assign(new Element(tag), { clicked: 0, click() { this.clicked++ } }) }
  const host = new Element('div')
  const canvas = Object.assign(new Element('div'), { clientWidth: 800, clientHeight: 600, getBoundingClientRect: () => ({ left: 100, top: 40 }) })
  const createUpload = options => {
    assert.equal(options.document, document)
    return { importFiles: async (files, point) => { brought.push([files.map(file => file.name), point]) }, dispose: () => { disposed = true } }
  }
  const media = createMediaIntake({ host, canvas, session: {}, interaction: {}, metadata: {}, onError() {}, createUpload })
  const drag = (type, { files = [], types = files.length ? ['Files'] : ['text/plain'], x = 0, y = 0 } = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, dataTransfer: { types, files, dropEffect: 'none' } })
    host.dispatchEvent(event)
    return [event.defaultPrevented, event.dataTransfer.dropEffect]
  }
  return { host, media, brought, drag, disposed: () => disposed, picker: () => host.children.find(child => child.tag === 'input') }
}
const file = name => ({ name })

test('拖进编辑区的文件以松手的点为中心放；拖的不是文件不管', () => {
  const f = setup()
  assert.deepEqual(f.drag('dragover', { files: [file('a.png')] }), [true, 'copy'])
  assert.deepEqual(f.drag('drop', { files: [file('a.png'), file('b.mp4')], x: 400, y: 340 }), [true, 'none'])
  assert.deepEqual(f.brought, [[['a.png', 'b.mp4'], { x: 300, y: 300 }]])
  assert.deepEqual(f.drag('dragover'), [false, 'none'])
  assert.deepEqual(f.drag('drop', { x: 400, y: 340 }), [false, 'none'])
  assert.equal(f.brought.length, 1)
})

test('⌘U：选文件框可多选、只列能放的种类；选好的放在视野正中，再选同一个也算', () => {
  const f = setup()
  const picker = f.picker()
  assert.deepEqual([picker.type, picker.multiple, picker.hidden], ['file', true, true])
  assert.equal(picker.accept, MEDIA_ACCEPT)
  assert.match(MEDIA_ACCEPT, /^image\/jpeg,image\/png,image\/webp,image\/svg\+xml,image\/gif,image\/apng,image\/avif,video\/mp4,video\/webm,video\/quicktime$/)
  f.media.choose()
  assert.equal(picker.clicked, 1)
  picker.files = [file('a.png')]
  picker.dispatchEvent(new Event('change'))
  assert.deepEqual(f.brought, [[['a.png'], { x: 400, y: 300 }]])
  assert.equal(picker.value, '', '清空，下次选同一个文件还会触发')
  picker.files = []
  picker.dispatchEvent(new Event('change'))
  assert.equal(f.brought.length, 1, '取消选择')
})

test('粘贴的文件交给上传；关掉以后不再接拖入，选文件框拿走，上传也收掉', async () => {
  const f = setup()
  await f.media.paste([file('c.png')], { x: 1, y: 2 })
  assert.deepEqual(f.brought, [[['c.png'], { x: 1, y: 2 }]])
  f.media.dispose()
  assert.deepEqual([f.picker(), f.disposed()], [undefined, true])
  assert.deepEqual(f.drag('drop', { files: [file('a.png')] }), [false, 'none'])
  assert.equal(f.brought.length, 1)
})
