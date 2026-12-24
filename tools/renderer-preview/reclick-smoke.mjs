import { inTime } from './in-time.mjs'
import { ALL, BLANK, SHIFT, arrow, createTypingProbe, doc, frame, geo, group, label, note, text } from './typing-probe.mjs'

// Clicking what is selected, through real mouse and touch events, against readings
// of the isolated legacy at the same places (2026-12-01, J01-J12).

// Where the caret is put: [name, what, its text, camera, [[place, caret]...]]. A place
// is a share of a letter, or pixels from the first or last one, or on the screen.
const start = { align: 'start', verticalAlign: 'start', font: 'sans' }, long = doc('A long first line here', 'abc')
const letters = n => [[[0, .25], 0], [[0, .75], 1], [[2, .25], 2], [[2, .75], 3], [[n - 1, .25], n - 1], [[n - 1, .75], n]]
const beside = [[['last', 2], ALL], [['first', -2], ALL], [['first', 5, 'up'], ALL], [['first', 5, 'down'], ALL]]
const carets = [
  ['图形', geo('a', 300, 200, 300, 160, { ...label('Plenty'), ...start }), 'Plenty', 1, [...letters(6), ...beside]],
  ['文字', text(300, 250, doc('Plenty words')), 'Plenty words', 1, [...letters(12).slice(1, 5), [['last', 2], null], [['first', -2], null]]],
  ['便签', note(300, 200, doc('Plenty words')), 'Plenty words', 1, [...letters(12), ...beside]],
  ['箭头', arrow('a', 300, 300, 400, 0, label('Lab els')), 'Lab els', 1, [...letters(7).filter((_, i) => i < 2 || i > 3), ...beside]],
  ['文字两段', text(300, 250, long), 'abc', 1, [[['last', 20], 25], [['last', 100], 25], [['last', -3], 25], [['first', -2], null], [['first', 5, -16], 22]]],
  ['文字定宽', text(300, 250, doc('Word'), { autoSize: false, w: 300 }), 'Word', 1, [[['last', 20], 4], [['last', 150], 4], [['last', -3], 4]]],
  ['文字居中', text(300, 250, long, { textAlign: 'middle' }), 'abc', 1, [[['last', 20], 25], [['first', -20], 22], [['last', -3], 25]]],
  ['文字空行', text(300, 250, doc('One', '', 'Three')), 'Three', 1, [[['first', 10, -32], 3], [['first', 60, -32], 3]]],
  ['图形换行', geo('a', 300, 200, 160, 200, label('Plenty of words go')), 'go', 1, [[['last', 14], ALL], [['first', -14], 14], [['last', -3], 18]]],
  ['图形两段', geo('a', 300, 200, 300, 200, { richText: doc('A long first line', 'abc'), align: 'start' }), 'abc', 1, [[['last', 20], 20], [['last', 100], 20], [['last', -3], 20]]],
  ['便签两段', note(300, 200, doc('A long line', 'abc')), 'abc', 1, [[['last', 14], 14], [['last', 40], 14], [['last', -3], 14]]],
  ['空图形', geo('a', 300, 200, 300, 200), '', 1, [[[450, 300], 0]]], ['空便签', note(300, 200), '', 1, [[[400, 300], 0], [[400, 318], 0]]],
  ['放大', geo('a', 300, 200, 200, 120, label('Plenty')), 'Plenty', 2, [[['first', 4], 0], [['last', -4], 6], [['last', 4], ALL]]],
  ['缩小', geo('a', 300, 200, 400, 240, label('Plenty')), 'Plenty', .5, [[['first', 1], 0], [['last', -2], 6], [['last', 3], ALL]]],
  ['转 90 度', geo('a', 460, 200, 160, 200, label('Plenty'), { rotation: Math.PI / 2 }), null, 1, [[[360, 280], 3], [[360, 262], 2], [[360, 298], 5], [[372, 270], 2], [[385, 280], ALL]]],
  ['转 180 度', geo('a', 460, 360, 160, 160, label('Plenty'), { rotation: Math.PI }), null, 1, [[[360, 280], 5], [[400, 280], 1], [[380, 280], 3]]],
]
// How far from a place on the words a click still goes into them: left, right, up, down.
const reaches = [
  ['空图形', geo('a', 300, 200, 300, 240), [450, 320], 1, [50, 50, 30, 30]], ['空心空图形', geo('a', 300, 200, 300, 240, { fill: 'none' }), [450, 320], 1, [50, 50, 30, 30]],
  ['写了字的图形', geo('a', 300, 200, 300, 240, label('Label')), [450, 320], 1, [50, 50, 30, 30]], ['图形缩小', geo('a', 300, 200, 300, 240, label('Label')), [375, 260], .5, [25, 25, 15, 15]], ['图形放大', geo('a', 300, 200, 300, 240, label('Label')), [600, 440], 2, [100, 100, 61, 61]],
  ['小图形', geo('a', 300, 200, 60, 60), [330, 230], 1, [15, 15, 15, 15]], ['靠左上', geo('a', 300, 200, 300, 240, { ...label('Label'), align: 'start', verticalAlign: 'start' }), [340, 235], 1, [null, 60, null, 26]],
  ['便签', note(300, 200, doc('Note')), [400, 300], 1, [42, 42, 30, 30]], ['空便签', note(300, 200), [400, 300], 1, [50, 50, 30, 30]], ['便签放大', note(300, 200, doc('Note')), [500, 400], 2, [85, 85, 61, 61]],
  ['箭头文字', arrow('a', 300, 300, 400, 0, { ...label('Label'), labelPosition: .25 }), [400, 306], 1, [32, 32, 23, 11]], ['箭头文字放大', arrow('a', 300, 300, 400, 0, { ...label('Label'), labelPosition: .25 }), [500, 406], 2, [64, 64, 41, 29]],
  ['画框名字', frame('a', 300, 250, 300, 160, 'a'), [305, 236], 1, [12, 20, 14, 7]], ['画框长名字', frame('a', 300, 250, 300, 160, 'A frame name'), [320, 236], 1, [27, 63, 14, 9]], ['画框名字放大', frame('a', 300, 250, 300, 160, 'a'), [305, 286], 2, [12, 20, 14, 7]],
]
// Each stage from a board of its own (#351, #883): where the caret is put, how far a click reaches, what else a
// click does.
export async function reclickSmoke(target, output, stage) {
  const { evaluate, send, failures, state, flush, short, equal, move, down, up, apart, press, click, double, tap, camera, cursor, shot, selection, record, edits, hover, load, all, calm, caret, letters, run } = createTypingProbe(target, output)
  return run('reclick', async () => {
    for (const [name, commands, text, z, places] of carets) {
      if (!stage(`再点一下的光标：${name}`)) continue
      await load(commands); await camera(0, 0, 1); if (z !== 1) await camera(300 / z - 300, 200 / z - 200, z); await all()
      const boxes = text && await letters(text)
      if (text && !boxes) { failures.push(`${name}：没有画出 ${text}`); continue }
      for (const [place, expected] of places) {
        const [a, b, c = 0] = place, end = a === 'last' ? boxes.at(-1) : a === 'first' ? boxes[0] : null
        const point = end ? [end[a === 'last' ? 2 : 0] + b, c === 'up' ? end[1] - 2 : c === 'down' ? end[3] + 2 : (end[1] + end[3]) / 2 + c] : boxes ? [boxes[a][0] + (boxes[a][2] - boxes[a][0]) * b, (boxes[a][1] + boxes[a][3]) / 2] : place
        await click(point); equal(await caret(), expected, `${name} 光标 ${place}`); await calm()
      }
      if (name === '便签') { await click([boxes[4][0], (boxes[0][1] + boxes[0][3]) / 2]); await shot('reclick-caret'); await calm() }
    }
    if (stage('空便签的样子')) {
      await load(note(300, 200))
      await camera(0, 0, 1)
      await all()
      await press('Enter')
      await shot('reclick-empty-enter')
      await calm()
      await click([400, 318])
      await shot('reclick-empty-low')
      await calm()
    }
    // The caret is where the button was let go, not where it was pressed.
    if (stage('光标在松开的地方')) {
      await load(geo('a', 300, 200, 300, 160, label('iiiiiiiiiiiiiiii')))
      await camera(0, 0, 1)
      await all()
      {
        const row = await letters('iiiiiiiiiiiiiiii')
        const at = [(row[8][0] * 3 + row[8][2]) / 4, (row[8][1] + row[8][3]) / 2]
        await apart()
        await move(at)
        await down(at)
        await up([at[0] + 4, at[1]])
        equal(await caret(), Math.abs(at[0] + 4 - row[8][0]) > Math.abs(row[9][0] - at[0] - 4) ? 9 : 8, '光标在松开的地方')
        await calm()
      }
    }
    // Where the board does not begin at the corner of the window.
    if (stage('画板不在左上角')) {
      await load(geo('a', 300, 200, 300, 160, label('Plenty')))
      await evaluate("document.querySelector('#canvas').style.inset='30px 0 0 50px';void 0")
      await flush()
      await camera(0, 0, 1)
      await all()
      {
        const row = await letters('Plenty')
        equal([Math.round(row[0][0]) > 440, Math.round(row[0][1]) > 270], [true, true], '画板移开了')
        for (const [i, share, expected] of [[0, .25, 0], [2, .75, 3], [5, .75, 6]]) {
          await click([row[i][0] + (row[i][2] - row[i][0]) * share, (row[i][1] + row[i][3]) / 2])
          equal(await caret(), expected, `画板不在左上角 光标 ${i}`)
          await calm()
        }
      }
    }
    for (const [name, commands, [x, y], z, limits] of reaches) {
      if (!stage(`再点一下够到多远：${name}`)) continue
      await load(commands); await camera(0, 0, 1); if (z !== 1) await camera(300 / z - 300, 200 / z - 200, z); await all()
      // A frame's name is as wide as the system font draws it (ADR 0011), wider on Linux
      // than on the Mac the legacy readings came from (#316). Its click reaches to the
      // right as far as the painted name does, at least 32 pixels from its left
      // (engine/interaction/pick.js titleLeast); on the Mac that is still the reading.
      const reach = [...limits]
      if (name.startsWith('画框')) {
        const [left, right] = await evaluate(`(() => { const b = document.querySelector('[data-frame-title-root]').getBoundingClientRect(); return [b.left, b.right] })()`)
        reach[1] = Math.floor(Math.max(right, left + 32)) - x
        if (process.platform === 'darwin') equal(reach[1], limits[1], `${name} 右边到画出的名字为止，对得上旧版`)
      }
      for (const extra of [0, 1]) for (const [i, [dx, dy]] of [[-1, 0], [1, 0], [0, -1], [0, 1]].entries()) if (reach[i] !== null) {
        const d = reach[i] + extra, expected = extra ? null : 'a'
        if (!(await state()).selectedIds.length) await all()
        await click([x + dx * d, y + dy * d]); equal(short((await state()).textEditing?.id), expected, `${name} 方向 ${dx},${dy} 距离 ${d}`); await calm()
      }
    }
    if (stage('先选中，再点才写字')) {
      await load(
        text(300, 250, doc('Some longer words'), { size: 'xl' }),
        geo('b', 300, 400, 160, 120, label('B')),
        geo('c', 520, 400, 160, 120, label('C')),
      )
      await camera(0, 0, 1)
      // The first click selects; with Shift or Ctrl nothing is edited; neither with
      // several selected, whose click selects one of them.
      await click([380, 460])
      equal([await edits(), ...await selection()], [null, ['b'], 'page:page'], '第一下只选中')
      await click([380, 460], { modifiers: 2 })
      equal(await edits(), null, '按着 Ctrl')
      // On a Mac ⌃ with a click is a right press, which opens the board's menu: Esc first shuts it (#440).
      for (let i = 0; i < 2 && (await selection())[0].length; i++) await press('Escape')
      await click([380, 460])
      await click([380, 460], SHIFT)
      equal([await edits(), ...await selection()], [null, [], 'page:page'], '按着 Shift 取消')
      await click([380, 460])
      await click([600, 460], SHIFT)
      equal(await selection(), [['b', 'c'], 'page:page'], '两个')
      await click([380, 460])
      equal([await edits(), ...await selection()], [null, ['b'], 'page:page'], '点其中一个只选它')
      // 380 is the middle of the B, which WebKit on Linux puts the caret before (#622): the click is on its right.
      {
        const [b] = await letters('B', 'b')
        await click([(b[0] + b[2] * 3) / 4, 460])
      }
      equal(await edits(), 'b', '再点就写字')
      equal(await caret(), 1, '光标')
      await calm()
      await apart()
      await move([380, 460])
      await down([380, 460])
      await move([386, 460], { buttons: 1, button: 'left' })
      equal((await state()).mode, 'dragging', '移过 4 像素是拖动')
      await press('Escape')
      await up([386, 460])
      equal(await edits(), null, '拖动不写字')
      await click([600, 460])
      await press('Enter')
      equal([await edits(), await caret()], ['c', ALL], 'Enter 全选')
      await calm()
      await click(BLANK)
      await double([600, 460])
      equal([await edits(), await caret()], ['c', ALL], '双击全选')
      await calm()
      await click(BLANK)
      // Fingers as well.
      await send('Emulation.setTouchEmulationEnabled', { enabled: true })
      await tap([380, 460])
      equal([await edits(), ...await selection()], [null, ['b'], 'page:page'], '手指第一下')
      await tap([380, 460])
      equal(await edits(), 'b', '手指再点')
      await calm()
      await send('Emulation.setTouchEmulationEnabled', { enabled: false })
    }

    // Groups: one level for every click, hovering shows the object itself.
    if (stage('组里一层一层进')) {
      await load(
        geo('a', 300, 200, 120, 100, label('A')),
        geo('b', 460, 200, 120, 100, label('B')),
        group('in', 'a', 'b'),
        geo('c', 660, 200, 120, 100, label('C')),
        group('out', 'in', 'c'),
      )
      await camera(0, 0, 1)
      equal(await hover([360, 250]), 'out', '没选中时悬停整组')
      await click([360, 250])
      equal(await selection(), [['out'], 'page:page'], '选中整组')
      equal(await hover([520, 250]), 'b', '选中以后悬停里面的')
      await shot('reclick-group-hover')
      await click([360, 250])
      equal(await selection(), [['in'], 'out'], '进一层')
      await click([360, 250])
      equal(await selection(), [['a'], 'in'], '再进一层')
      equal(await edits(), null, '还没写字')
      // 360 is the middle of the A, which Chromium put the caret after and WebKit before (#622): the last click is on its right.
      {
        const [a] = await letters('A')
        await click([(a[0] + a[2] * 3) / 4, 250])
      }
      equal([await edits(), await caret()], ['a', 1], '最后写字')
      await shot('reclick-group')
      await calm()
      await click(BLANK)
      await click([720, 250])
      await double([720, 250])
      equal([await edits(), await caret(), (await selection())[1]], ['c', ALL, 'out'], '双击组里的对象')
      await calm()
      await click(BLANK)
      equal(await selection(), [[], 'page:page'], '离开组')
      await click([360, 250])
      await apart()
      await move([360, 250])
      await down([360, 250])
      await move([380, 270], { buttons: 1, button: 'left' })
      equal([(await state()).mode, ...await selection()], ['dragging', ['out'], 'page:page'], '拖着整组走')
      await press('Escape')
      await up([380, 270])
      await click(BLANK)
    }

    // An arrow by its words. A press held still for half a second (HELD) takes the arrow itself: one that a busy machine
    // held as long, before its first move, is let go and done again.
    if (stage('拿着字拖箭头的字')) {
      const lab = [484, 308], HELD = 500
      const open = async () => {
        await load(arrow('a', 300, 300, 400, 0, label('Lab')))
        await camera(0, 0, 1)
      }
      await open()
      equal([await hover(lab), await cursor()], ['a', 'default'], '文字上的光标')
      for (const chosen of [false, true]) {
        let holding = false
        const { pressed } = await inTime(async () => {
          const from = performance.now()
          await down(lab)
          holding = true
          const pressed = [await selection(), await cursor()]
          await move([494, 308], { buttons: 1, button: 'left' })
          return { pressed, held: performance.now() - from }
        }, HELD, {
          took: read => read.held,
          before: async () => {
            if (holding) {
              await up([494, 308])
              await open()
            }
            if (chosen) await click([320, 300])
            await apart()
            await move(lab)
          },
        })
        equal(pressed, [[['a'], 'page:page'], 'default'], `${chosen} 按住文字`)
        await move([604, 308], { buttons: 1, button: 'left' })
        equal([await cursor(), Math.round((await record('a')).props.labelPosition * 1e4) / 1e4], ['grabbing', .8], `${chosen} 沿箭头移动`)
        if (!chosen) await shot('reclick-label')
        await move([490, 308], { buttons: 1, button: 'left' })
        equal((await record('a')).props.labelPosition, .5, `${chosen} 靠近中间`)
        await move([604, 308], { buttons: 1, button: 'left' })
        await press('Escape')
        await up([604, 308])
        equal([(await record('a')).props.labelPosition, await edits()], [.5, null], `${chosen} 取消`)
        await click(BLANK)
      }
      await apart()
      await move(lab)
      await down(lab)
      await move([544, 308], { buttons: 1, button: 'left' })
      await up([544, 308])
      await flush()
      equal(Math.round((await record('a')).props.labelPosition * 1e4) / 1e4, .65, '放下')
      await press('z', ['meta'])
      equal((await record('a')).props.labelPosition, .5, '撤销一步')
    }

    // The handles of a selected object, clicked twice.
    if (stage('双击手柄')) {
      await load(geo('a', 300, 200, 200, 120, label('A')), frame('f', 600, 200, 200, 120, 'F'))
      await camera(0, 0, 1)
      await click([320, 220])
      for (const point of [[500, 320], [500, 260], [300, 260]]) {
        await double(point)
        equal([await edits(), await caret()], ['a', ALL], `双击手柄 ${point}`)
        await calm()
      }
      await click(BLANK)
      await click([600, 260])
      equal(await selection(), [['f'], 'page:page'], '画框')
      await double([800, 260])
      equal([await edits(), await caret()], ['f', ALL], '双击空画框的边')
      await calm()
      await double([800, 320])
      equal(await edits(), null, '双击空画框的角')
      equal((await record('f')).props.w, 200, '空画框大小不变')
    }
  })
}
