import { setTimeout as delay } from 'node:timers/promises'
import { ALL, BLANK, SHIFT, arrow, createTypingProbe, doc, frame, geo, group, label, note, text } from './typing-probe.mjs'

// Presses while words are edited, through real mouse and touch events, against
// readings of the isolated legacy at the same places (2026-12-01, J14-J17).
// Beside the words: how far from the first letter, the last one or their middle.
// Inside their box everything is selected, outside the editing ends.
const spots = [['last', 4, 0], ['last', 14, 0], ['last', 60, 0], ['first', -4, 0], ['first', -14, 0], ['first', -60, 0], ['middle', 0, -20], ['middle', 0, -45], ['middle', 0, 20], ['middle', 0, 45]]
const near = [ALL, ALL, null, ALL, ALL, null, ALL, null, ALL, null], start = { align: 'start', verticalAlign: 'start' }
const beside = [
  ['图形', geo('a', 300, 200, 300, 160, label('Plenty')), 'Plenty', near], ['图形靠左上', geo('a', 300, 200, 300, 160, { ...label('Plenty'), ...start }), 'Plenty', near], ['便签', note(300, 200, doc('Plenty')), 'Plenty', near],
  // Pressed just above the first line (0,-45), Chromium put the caret at its start; WebKit puts it where the press is
  // across, as half way up (#622).
  ['两段', geo('a', 300, 200, 300, 200, { richText: doc('A long first line', 'abc') }), 'abc', [20, 20, 20, 17, 17, 17, 8, 8, ALL, null]],
  ['箭头', arrow('a', 300, 300, 400, 0, label('Plenty')), 'Plenty', [ALL, null, null, ALL, null, null, null, null, null, null]], ['文字', text(300, 250, doc('Plenty')), 'Plenty', Array(10).fill(null)],
]
// Where the handles would be: [what, the shape, [[place; pressed and dragged: moves,
// a marquee or still edited; what is hovered: nothing on the words]...]].
const other = geo('b', 760, 200, 100, 100), plenty = label('Plenty')
const handles = [
  ['图形', geo('a', 300, 200, 300, 160, plenty), [[[600, 360], 'a', 'a'], [[600, 280], 'a', 'a'], [[606, 320], 'a', 'a'], [[330, 230], 'a', 'a'], [[900, 600], null, null], [[612, 372], null, null], [[450, 303], 'edits', null], [[490, 280], 'edits', null]]],
  ['便签', note(300, 200, doc('Plenty')), [[[500, 300], 'a', 'a'], [[500, 400], 'a', 'a'], [[320, 220], 'a', 'a'], [[400, 323], 'edits', null]]],
  ['箭头', arrow('a', 300, 300, 400, 0, plenty), [[[700, 300], 'a', 'a'], [[350, 300], 'a', 'a'], [[534, 300], 'edits', null]]],
  ['画框', frame('a', 300, 250, 300, 160, 'a'), [[[600, 410], 'a', 'a'], [[600, 330], 'a', 'a'], [[450, 250], 'a', 'a'], [[450, 330], 'a', null], [[305, 236], 'edits', null], [[420, 236], null, null]]],
  ['文字', text(300, 250, doc('Plenty')), [[[373, 265], 'edits', null], [[340, 285], 'a', 'a']]],
]
// What the pointer shows over other objects: [what, its shapes, [[place or letter,
// cursor]...]].
const linked = { richText: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Plenty', marks: [{ type: 'link', attrs: { href: 'https://example.invalid/a' } }] }] }] } }
const cursors = [
  ['图形', [geo('b', 500, 200, 300, 160, plenty)], [[3, 'text'], [[614.5, 280], 'text'], [[611.5, 280], 'default'], [[685.5, 280], 'text'], [[688, 280], 'default'], [[650, 265.5], 'text'], [[650, 263.5], 'default'], [[650, 294], 'text'], [[650, 296], 'default']]],
  ['空图形', [geo('b', 500, 200, 300, 160)], [[[650, 280], 'default']]], ['空便签', [note(500, 200, doc(''), 'b')], [[[600, 300], 'default']]], ['画框', [frame('b', 500, 250, 300, 160, 'b')], [[[505, 236], 'default']]],
  ['便签', [note(500, 200, doc('Plenty'), 'b')], [[3, 'text'], [[600, 278], 'default']]], ['文字', [text(500, 250, doc('Plenty'), {}, 'b')], [[3, 'text'], [[501, 251.5], 'text'], [[540, 284], 'default']]], ['箭头', [arrow('b', 500, 300, 400, 0, plenty)], [[3, 'text'], [[737, 300], 'default']]],
  ['空心', [geo('b', 500, 200, 300, 160, { fill: 'none', ...plenty })], [[3, 'text'], [[620, 258], 'default']]], ['链接', [geo('b', 500, 200, 300, 160, linked)], [[3, 'pointer'], [[650, 258], 'default']]],
]
// Another object while a is edited: [what, its shapes, [[place or letter, the caret
// when its words are edited, null when it is only selected]...]].
const first = geo('a', 100, 200, 200, 160, label('First'))
const others = [
  ['图形', [geo('b', 500, 200, 300, 160, plenty)], [[3, 3], [[610, 262], ALL], [[530, 230], null], [[800, 360], null]]], ['空图形', [geo('b', 500, 200, 300, 160)], [[[650, 280], 0], [[530, 230], null]]],
  ['空心', [geo('b', 500, 200, 300, 160, { fill: 'none', ...plenty })], [[3, 3]]], ['便签', [note(500, 200, doc('Plenty'), 'b')], [[3, 3], [[520, 220], null]]], ['文字', [text(500, 250, doc('Plenty words'), {}, 'b')], [[3, 3]]],
  ['箭头', [arrow('b', 500, 300, 400, 0, plenty)], [[3, 3], [[560, 300], null]]], ['画框', [frame('b', 500, 250, 300, 160, 'b')], [[[505, 236], ALL]]],
  ['组里的', [geo('b', 500, 200, 300, 160, plenty), geo('c', 850, 200, 60, 60), group('g', 'b', 'c')], [[3, 3, 'g']]],
]

export async function typingPressSmoke(target, output, stage) {
  const { send, equal, state, flush, move, down, up, apart, all, evaluate, press, type, click, double, tap, camera, cursorAt, shot, selection, record, edits, hover, load, calm, caret, letters, run } = createTypingProbe(target, output)
  // Holds a press in place, so that nothing is a double click.
  const pressed = async (point, extra) => {
    await apart(point)
    await move(point, extra)
    await down(point, extra)
  }
  const dragged = async ([x, y]) => {
    await pressed([x, y])
    for (const n of [10, 20, 30, 40]) await move([x + n, y + n / 2], { buttons: 1, button: 'left' })
    const { mode } = await state()
    await up([x + 40, y + 20])
    return mode
  }
  const room = () => evaluate("(r => [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10))(document.querySelector('[data-text-room]').getBoundingClientRect())")
  // Each stage from a board of its own (#321, #351, #883).
  return run(
    'typing-press',
    async () => {
      for (const [name, shape, word, expected] of beside) {
        for (const how of name === '图形' ? ['鼠标', '手指'] : ['鼠标']) {
          // A half of the places each, a stage by itself: all of them took 15 s in one (#918).
          for (const half of [0, 1]) {
            if (!stage(`在字旁边按：${name} ${how}，${half ? '后' : '前'}一半`)) continue
            await load(shape)
            await camera(0, 0, 1)
            const row = await letters(word)
            const [a, z] = [row[0], row.at(-1)]
            const y = (a[1] + a[3]) / 2
            const x = { first: a[0], last: z[2], middle: (a[0] + z[2]) / 2 }
            for (const [i, [side, dx, dy]] of spots.entries()) {
              if (Number(i >= spots.length / 2) !== half) continue
              await click([x.middle, y])
              if (!await edits()) await click([x.middle, y])
              await move([x[side] + dx, y + dy])
              if (how === '手指') {
                await send('Emulation.setTouchEmulationEnabled', { enabled: true })
                await tap([x[side] + dx, y + dy])
                await send('Emulation.setTouchEmulationEnabled', { enabled: false })
              } else {
                await click([x[side] + dx, y + dy])
              }
              equal(
                [await edits(), await caret()],
                expected[i] === null ? [null, null] : ['a', expected[i]],
                `${name} ${how} ${side} ${dx},${dy}`,
              )
              if (i === 1 && name === '图形' && how === '鼠标') await shot('typing-press-room')
              await calm()
              await click(BLANK)
            }
          }
        }
      }
      // Pressing there neither drags the object nor is kept as a step of the history.
      if (stage('在字旁边拖')) {
        await load(geo('a', 300, 200, 300, 160, plenty), other)
        await camera(0, 0, 1)
        await click([330, 230])
        await press('Enter')
        await type('X')
        for (const spot of [[450, 258], [490, 280]]) {
          equal([await dragged(spot), await edits(), (await record('a')).x], ['text-editing', 'a', 300], `在字旁边拖 ${spot}`)
          await click(spot, SHIFT)
          equal([await edits(), await caret()], ['a', ALL], `按着 Shift ${spot}`)
        }
        await type('Y')
        await calm()
        equal((await record('a')).props.richText.content[0].content[0].text, 'Y', '全选以后打字换掉')
        await press('z', ['meta'])
        equal((await record('a')).props.richText.content[0].content[0].text, 'Plenty', '一次撤销')
      }
      // On the words themselves the caret is put there; other buttons and a word that is
      // just being composed leave everything as it was; a link is taken over first.
      if (stage('按在自己的字上')) {
        await load(geo('a', 300, 200, 300, 160, plenty))
        await camera(0, 0, 1)
        await click([330, 230])
        await press('Enter')
        {
          const row = await letters('Plenty', 'a', true)
          const at = i => [(row[i][0] * 3 + row[i][2]) / 4, (row[i][1] + row[i][3]) / 2]
          const ring = [450, 305]
          await click(at(3))
          equal([await edits(), await caret()], ['a', 3], '点自己的字')
          // A right press beside them ends the editing and selects what is under it (old app, #290, #400).
          await click(ring, { button: 'right', buttons: 2 })
          equal([await edits(), (await selection())[0]], [null, ['a']], '在字旁边按右键')
          await press('Enter')
          await click(at(3))
          equal([await edits(), await caret()], ['a', 3], '再写字')
          await send('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 })
          await flush()
          await click(ring)
          equal([await edits(), await caret()], ['a', 5], '正在组字')
          await send('Input.insertText', { text: 'N' })
          await flush()
          equal((await record('a')).props.richText.content[0].content[0].text, 'PleNnty', '组完字')
          await click(ring)
          equal(await caret(), ALL, '组完字以后')
          const button = "document.querySelector('[data-text-format=link]').getBoundingClientRect()"
          const link = await evaluate(`(r => [r.x + r.width / 2, r.y + r.height / 2])(${button})`)
          await click(link)
          await delay(300)
          await type('example.invalid/a')
          await click(ring)
          await delay(100)
          equal(
            [await edits(), await caret(), (await record('a')).props.richText.content[0].content[0].marks?.[0]?.attrs?.href],
            ['a', ALL, 'https://example.invalid/a'],
            '链接面板开着',
          )
          await calm()
        }
      }
      // The place of the words, also in a note of another size; none is left when an arrow has
      // no words any more. Nothing is scrolled to them.
      for (const [name, commands, expected] of [
        ['图形', geo('a', 300, 200, 300, 160, plenty), [397.5, 249.2, 104.9, 61.7]],
        ['便签放大', note(300, 200, doc('Plenty'), 'a', { scale: 2 }), [395, 338.3, 209.9, 123.4]],
        ['箭头', arrow('a', 300, 300, 400, 0, plenty), [462.6, 282.3, 74.8, 35.5]],
        ['文字', text(300, 250, doc('Plenty')), [300, 250, 79.6, 32.4]],
      ]) {
        if (!stage(`字的位置：${name}`)) continue
        await load(commands)
        await camera(0, 0, 1)
        await all()
        await press('Enter')
        equal(await room(), expected, `${name} 的位置`)
        if (name === '箭头') {
          await press('Backspace')
          equal(await evaluate("document.querySelector('[data-text-room]').getBoundingClientRect().width"), 0, '箭头的字删空')
          await click([534, 300])
          equal([await edits(), (await selection())[0]], [null, ['a']], '箭头的字删空以后')
        } else {
          await calm()
        }
      }
      // A bound arrow has its words where it is drawn, not where its own points are.
      if (stage('接上的箭头的字')) {
        const bound = (terminal, id) => ({
        type: 'put',
        record: {
          id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:a', toId: `shape:${id}`, meta: {},
          props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none' },
        },
      })
        await load(
          geo('b', 500, 500, 100, 100),
          geo('c', 900, 500, 100, 100),
          arrow('a', 500, 100, 400, 0, plenty),
          bound('start', 'b'),
          bound('end', 'c'),
        )
        await camera(0, 0, 1)
        await click([650, 550])
        {
          const row = await letters('Plenty'), middle = (row[0][0] + row.at(-1)[2]) / 2
          await press('Enter')
          const [x, y, w, h] = await room()
          equal([await edits(), Math.abs(x + w / 2 - middle) < 1, y, w, h], ['a', true, 532.3, 74.8, 35.5], '接上的箭头的位置')
          await click([row[0][0] - 3, 550])
          equal([await edits(), await caret()], ['a', ALL], '接上的箭头在字旁边')
          await calm()
        }
      }
      if (stage('画面没有滚动')) {
        await load(geo('a', 300, 721, 300, 160, plenty))
        await camera(0, 0, 1)
        await click([330, 740])
        await press('Enter')
        await click([450, 776])
        equal(
          [
            await edits(),
            await caret(),
            await evaluate("[...document.querySelectorAll('*')].filter(n => n.scrollTop || n.scrollLeft).length"),
          ],
          ['a', ALL, 0],
          '画面没有滚动',
        )
        await calm()
      }
      // Larger and turned, the room is where the words are.
      if (stage('转过、放大')) {
        await load(geo('a', 300, 200, 300, 160, plenty, { rotation: Math.PI / 2 }))
        await camera(100, 60, 1.5)
        {
          const row = await letters('Plenty'), at = [(row[0][0] + row[0][2]) / 2, row[0][1] - 18]
          await click([row[3][0] + 2, row[3][1] + 4])
          if (!await edits()) await click([row[3][0] + 2, row[3][1] + 4])
          equal(await cursorAt(at), 'default', '转过以后的光标')
          await click(at)
          equal([await edits(), await caret()], ['a', ALL], '转过、放大')
          await shot('typing-press-turned')
          await click([at[0] + 80, (row[2][1] + row[2][3]) / 2])
          equal(await edits(), null, '转过以后的外面')
        }
      }
      // Where the pointer shows the cursor of text: on what is edited, and on what is
      // written in others.
      for (const [name, shapes, places] of cursors) {
        if (!stage(`写着字时的光标：${name}`)) continue
        await load(first, ...shapes)
        await camera(0, 0, 1)
        await click([120, 220])
        await press('Enter')
        if (await edits() !== 'a') throw new Error(`${name} 没有进入编辑`)
        for (const [place, expected] of [...places, [[200, 280], 'text'], [[200, 258], 'default']]) {
          const row = typeof place === 'number' ? await letters('Plenty', 'b') : null
          await hover([900, 600])
          const at = row ? [row[place][0] + 1, (row[0][1] + row[0][3]) / 2] : place
          await hover(at)
          equal(await cursorAt(at), expected, `${name} 光标 ${place}`)
        }
        // From there straight onto what is edited: nothing is hovered any more.
        if (places[0][1] === 'text') {
          const row = await letters('Plenty', 'b')
          await hover([row[3][0] + 1, (row[0][1] + row[0][3]) / 2])
          equal(await hover([200, 258]), null, `${name} 回到自己的字旁边`)
        }
      }
      for (const [name, shape, places] of handles) {
        if (!stage(`写着字时的手柄：${name}`)) continue
        await load(shape, other)
        await camera(0, 0, 1)
        const before = await record('a')
        const begin = async () => {
          if (name === '画框') {
            await double([305, 236])
          } else {
            await press('Escape')
            await click(BLANK)
            await click(name === '箭头' ? [350, 300] : name === '文字' ? [340, 265] : [330, 230])
            await press('Enter')
          }
          if (await edits() !== 'a') throw new Error(`${name} 没有进入编辑`)
        }
        await begin()
        for (const [place, , hovered] of places) {
          equal(
            [await hover(place), await cursorAt(place)],
            [hovered, String(place) === '305,236' || String(place) === '373,265' ? 'text' : 'default'],
            `${name} 悬停 ${place}`,
          )
          if (String(place) === '600,360') await shot('typing-press-corner')
        }
        for (const [place, what] of places) {
          if (await edits() !== 'a') await begin()
          await pressed(place)
          await up(place)
          equal(
            [await edits(), (await selection())[0], (await state()).mode],
            what === 'edits' ? ['a', ['a'], 'text-editing'] : [null, what ? ['a'] : [], 'idle'],
            `${name} 点 ${place}`,
          )
          if (await edits() !== 'a') await begin()
          const mode = await dragged(place), { x, y, props } = await record('a')
          equal(
            [mode, x - before.x, y - before.y, props.w, props.h, props.end, await edits()],
            [
              what === 'edits' ? 'text-editing' : what ? 'dragging' : 'marquee', what === 'a' ? 40 : 0,
              what === 'a' ? 20 : 0, before.props.w, before.props.h, before.props.end, what === 'edits' ? 'a' : null,
            ],
            `${name} 拖 ${place}`,
          )
          if (what === 'a') {
            await press('z', ['meta'])
            await flush()
          }
        }
      }
      for (const [point, kept] of [[[600, 360], 0], [[330, 230], 0], [[900, 600], 1]]) {
        if (!stage(`按着 Shift 点 ${point}`)) continue
        await load(geo('a', 300, 200, 300, 160, plenty), other)
        await camera(0, 0, 1)
        await click([330, 230])
        await press('Enter')
        await click(point, SHIFT)
        equal([await edits(), (await selection())[0]], [null, kept ? ['a'] : []], `按着 Shift 点 ${point}`)
      }
      if (stage('写着字时手指点')) {
        await load(geo('a', 300, 200, 300, 160, plenty), other)
        await camera(0, 0, 1)
        await click([330, 230])
        await press('Enter')
        await send('Emulation.setTouchEmulationEnabled', { enabled: true })
        for (const point of [[600, 360], [612, 372]]) {
          await tap(point)
          equal([await edits(), (await selection())[0]], [null, point[0] === 600 ? ['a'] : []], `手指点 ${point}`)
          if (point[0] === 600) await press('Enter')
        }
        await send('Emulation.setTouchEmulationEnabled', { enabled: false })
      }
      // The next press has the handles again.
      if (stage('退出以后手柄又在')) {
        await load(geo('a', 300, 200, 300, 160, plenty))
        await camera(0, 0, 1)
        await click([330, 230])
        await press('Enter')
        await click([600, 360])
        equal(await dragged([600, 360]), 'resizing', '退出以后手柄又在')
        equal((await record('a')).props.w, 340, '拉大了')
      }

      for (const [name, shapes, places] of others) {
        for (const [place, expected, scope = 'page:page'] of places) {
          if (!stage(`写着字时点另一个：${name} ${place}`)) continue
          await load(first, ...shapes)
          await camera(0, 0, 1)
          const row = typeof place === 'number' ? await letters('Plenty', 'b') : null
          const point = row ? [row[place][0] + 1, (row[0][1] + row[0][3]) / 2] : place
          const begin = async () => {
            await press('Escape')
            await click(BLANK)
            await click([120, 220])
            await press('Enter')
            if (await edits() !== 'a') throw new Error(`${name} 没有进入编辑`)
          }
          await begin()
          equal(await hover(point), name === '组里的' ? 'g' : 'b', `${name} 悬停 ${place}`)
          await pressed(point)
          equal([await edits(), (await selection())[0]], [null, ['b']], `${name} 按下 ${place}`)
          await up(point)
          equal(
            [await edits(), await caret(), ...await selection()],
            [expected === null ? null : 'b', expected, ['b'], scope],
            `${name} 点 ${place}`,
          )
          if (expected === ALL && name === '图形') await shot('typing-press-other')
          await calm()
          await begin()
          const { x } = await record('b'), mode = await dragged(point)
          equal([mode, await edits(), await selection()], ['dragging', null, [['b'], scope]], `${name} 拖 ${place}`)
          if (name !== '箭头' || expected === null) equal((await record('b')).x - x, 40, `${name} 拖动 ${place}`)
        }
      }
      if (stage('按着键点另一个的字')) {
        await load(first, geo('b', 500, 200, 300, 160, plenty))
        await camera(0, 0, 1)
        const row = await letters('Plenty', 'b'), words = [row[3][0] + 1, (row[0][1] + row[0][3]) / 2]
        for (const [modifiers, name, expected] of [[8, 'Shift', 3], [4, 'Cmd', 3], [1, 'Option', 3], [2, 'Ctrl', null]]) {
          await press('Escape')
          await click(BLANK)
          await click([120, 220])
          await press('Enter')
          await click(words, { modifiers })
          equal([await edits(), await caret(), (await selection())[0]], [expected === null ? null : 'b', expected, ['b']], `按着 ${name}`)
          await calm()
        }
        // What was written before is saved by itself.
        await press('Escape')
        await click(BLANK)
        await click([120, 220])
        await press('Enter')
        await type('X')
        await click(words)
        equal([await edits(), (await record('a')).props.richText.content[0].content[0].text], ['b', 'X'], '原来写的先存')
        await type('Y')
        await calm()
        await press('z', ['meta'])
        equal(
          [(await record('a')).props.richText.content[0].content[0].text, (await record('b')).props.richText.content[0].content[0].text],
          ['X', 'Plenty'],
          '各自撤销',
        )
        // Fingers, and words that were never written.
        await send('Emulation.setTouchEmulationEnabled', { enabled: true })
        await click([120, 220])
        await press('Enter')
        await tap(words)
        equal([await edits(), await caret()], ['b', 3], '手指点另一个的字')
        await calm()
        await send('Emulation.setTouchEmulationEnabled', { enabled: false })
      }
    },
  )
}
