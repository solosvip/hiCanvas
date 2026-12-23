import assert from 'node:assert/strict'
import { boardCursors, cursorKinds, cursorNames } from './host-cursor-steps.mjs'
import { flattenStep, mediaIntake, rightPresses } from './host-media-steps.mjs'
import { old } from './host-old-looks.mjs'

// A part of the window check (./host-check.mjs) on a board of its own (./host-window.mjs): what a hand does on the
// board besides dragging: pictures brought in, presses of the other buttons, a rectangle made a picture, the cursor.
const editor = '.hicanvas-new-editor'

export async function hands(it, report) {
  await it.open()
  await it.run(`document.querySelector('${editor}-canvas').focus(); 0`)
  const said = () => it.run(`document.querySelector('.hicanvas-save-feedback')?.textContent ?? ''`)
  report.media = await mediaIntake(it, { shape: id => `${editor} [data-shape-id="${id}"]`, said })
  // #400: pictures chosen with ⌘U, dropped and pasted land where the old app puts them, told by
  // the top left corners of the 64 by 48 pictures: one dropped is centred where it is let go, two
  // side by side; chosen and pasted ones go to the middle of the view. The chooser is the old one's.
  // A file it cannot take adds nothing, and it says so in Chinese (the old one in English; feature list).
  const { refused, picker, ...media } = report.media
  assert.deepEqual(picker, {
    accept: 'image/jpeg,image/png,image/webp,image/svg+xml,image/gif,image/apng,image/avif,video/mp4,video/webm,video/quicktime', multiple: true,
  })
  assert.deepEqual(media, {
    chosen: [[568, 376]], dropped: [[268, 576]], droppedTwo: [[836, 276], [900, 276]], pasted: [[568, 376]], refusedTaken: true, refusedAdded: 0,
  })
  assert.equal(refused, '操作失败：文件格式暂不支持，未导入。')

  report.presses = await rightPresses(it)
  // A middle press in the corner leaves the words with the keys (a letter typed goes in); a right press on them ends the
  // writing, the words kept, and it stays selected; on a Mac, Control with the main button selects
  // what is under it and drags nothing.
  assert.deepEqual(report.presses, {
    middleEditing: true, pressedOn: 'text-editing', editing: false, words: 'Hix', selected: ['shape:c'],
    ...process.platform === 'darwin' && { controlSelected: ['shape:b'], controlDragged: false },
  })

  // ⇧F in the product app (#465): the rectangle becomes one PNG saved with the board, chosen.
  report.flattened = await flattenStep(it, 'shape:a')
  assert.deepEqual(report.flattened, { made: 1, picture: true, selected: true })

  // #519: the board shows the cursor the editing layer says, as the renderer draws it: its own
  // pictures, at each place the kind the old app showed there (the old one told by the system cursor
  // its picture falls back to, the same for resizing and turning).
  report.cursors = await boardCursors(it, {
    shapes: ['b', 'c'].map(name => `${editor} [data-shape-id="shape:${name}"]`), ground: `${editor}-canvas`,
  })
  const cursors = cursorNames(report.cursors)
  assert.deepEqual(cursors, { board: 'default', inside: 'default', corner: 'resize 45', edge: 'resize 90', beyond: 'rotate 0', hand: 'grab', pen: 'cross' })
  assert.deepEqual(cursorKinds(cursors), old.cursorKinds)
}
