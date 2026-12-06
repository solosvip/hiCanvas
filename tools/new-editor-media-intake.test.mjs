import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMediaIntake, MEDIA_ACCEPT } from '../src/new-editor/media-intake.js'

// A stand-in window: the editor area, the board 100 from its left and 40 from its top, and an
// uploader that only notes what it was given. How it looks and saves is checked in a window.
function setup() {
  const brought = [], busy = []
  let disposed = false
  class Element extends EventTarget {
    children = []
    constructor(tag) { super(); this.tag = tag; this.ownerDocument = document }
    append(child) { child.parent = this; this.children.push(child) }
    remove() { this.parent.children = this.parent.children.filter(child => child !== this) }
  }
  const document = { createElement: tag => Object.assign(new Element(tag), { clicked: 0, click() { this.clicked++ } }) }
  document.body = new Element('body')
  const area = new Element('main')
  const canvas = Object.assign(new Element('div'), { clientWidth: 800, clientHeight: 600, getBoundingClientRect: () => ({ left: 100, top: 40 }) })
  const createUpload = options => {
    assert.equal(options.document, document)
    options.onBusy(true)
    const importFiles = async (files, point, id) => { brought.push([files.map(file => file.name), point, ...id ? [id] : []]) }
    return { importFiles, dispose: () => { disposed = true } }
  }
  const onBusy = value => busy.push(value)
  // The board's shapes, as far as the chooser asks: what kind each is.
  const session = { store: { get: id => ({ 'shape:image': { type: 'image' }, 'shape:video': { type: 'video' } })[id] } }
  const media = createMediaIntake({ area, canvas, session, interaction: {}, metadata: {}, onError() {}, onBusy, createUpload })
  const drag = (type, { files = [], types = files.length ? ['Files'] : ['text/plain'], x = 0, y = 0 } = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, dataTransfer: { types, files, dropEffect: 'none' } })
    area.dispatchEvent(event)
    return [event.defaultPrevented, event.dataTransfer.dropEffect]
  }
  const picker = () => document.body.children.find(child => child.tag === 'input')
  return { media, brought, busy, drag, disposed: () => disposed, picker }
}
const file = name => ({ name })

test('拖进编辑器任何地方（提示条上也算）的文件，以松手的点为中心放；拖的不是文件不管', () => {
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

test('图片工具条的「替换」（#443）：选文件框只选一个、只列图片；选好的换掉那张图片；之后 ⌘U 照旧多选、列全部种类', () => {
  const f = setup()
  const picker = f.picker()
  f.media.chooseReplacement('shape:image')
  const images = 'image/jpeg,image/png,image/webp,image/svg+xml,image/gif,image/apng,image/avif'
  assert.deepEqual([picker.clicked, picker.multiple, picker.accept], [1, false, images])
  picker.files = [file('a.png'), file('b.png')]
  picker.dispatchEvent(new Event('change'))
  assert.deepEqual(f.brought, [[['a.png'], { x: 400, y: 300 }, 'shape:image']])
  f.media.chooseReplacement('shape:image')
  picker.files = []
  picker.dispatchEvent(new Event('change'))
  f.media.choose()
  assert.deepEqual([picker.multiple, picker.accept], [true, MEDIA_ACCEPT])
  picker.files = [file('c.png')]
  picker.dispatchEvent(new Event('change'))
  assert.deepEqual(f.brought.at(-1), [['c.png'], { x: 400, y: 300 }], '取消替换以后再 ⌘U，选的放上画板，不换图片')
})

test('视频工具条的「替换」（#443）：选文件框只选一个、只列旧版收的三种视频；选好的换掉那段视频', () => {
  const f = setup()
  const picker = f.picker()
  f.media.chooseReplacement('shape:video')
  assert.deepEqual([picker.clicked, picker.multiple, picker.accept], [1, false, 'video/mp4,video/webm,video/quicktime'])
  picker.files = [file('b.mp4')]
  picker.dispatchEvent(new Event('change'))
  assert.deepEqual(f.brought, [[['b.mp4'], { x: 400, y: 300 }, 'shape:video']])
})

test('粘贴的文件交给上传，替换放在视野正中；上传忙不忙照传；关掉以后不再接拖入，选文件框拿走，上传也收掉', async () => {
  const f = setup()
  await f.media.paste([file('c.png')], { x: 1, y: 2 })
  await f.media.replace([file('d.png')], 'shape:d')
  assert.deepEqual(f.brought, [[['c.png'], { x: 1, y: 2 }], [['d.png'], { x: 400, y: 300 }, 'shape:d']])
  assert.deepEqual(f.busy, [true])
  f.media.dispose()
  assert.deepEqual([f.picker(), f.disposed()], [undefined, true])
  assert.deepEqual(f.drag('drop', { files: [file('a.png')] }), [false, 'none'])
  assert.equal(f.brought.length, 2)
})
