import { setTimeout as delay } from 'node:timers/promises'
import { inTime } from './in-time.mjs'
import { BLANK, arrow, createTypingProbe, geo } from './typing-probe.mjs'

// Where on an object an arrow's end is put, and from when, with a real mouse and the
// clock of the window, against readings of the isolated legacy (2026-12-01, L03–L13).
const B = geo('b', 400, 200, 200, 160), C = geo('c', 700, 200, 100, 100), beside = geo('c', 600, 200, 100, 100), held = { buttons: 1, button: 'left' }
const line = { type: 'create_shape', id: 'shape:b', shapeType: 'line', x: 400, y: 280, props: { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 0 } } } }
const bind = (terminal, x, y, props) => ({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:x', toId: 'shape:b', meta: {}, props: { terminal, normalizedAnchor: { x, y }, isPrecise: true, isExact: false, snap: 'none', ...props } } })
const round = value => Math.round(value * 1e4) / 1e4, centre = 'b 0.5,0.5 center'

export async function placesSmoke(target, output) {
  const { evaluate, equal, state, move, down, up, apart, click, press, flush, camera, shot, selection, load, run } = createTypingProbe(target, output)
  const ends = async () => (await state()).textBindings.filter(({ fromId }) => fromId).map(({ toId, props: { terminal, normalizedAnchor: { x, y }, isPrecise, isExact, snap } }) => [terminal, `${toId.replace('shape:', '')} ${round(x)},${round(y)}${isPrecise ? ' precise' : ''}${isExact ? ' exact' : ''} ${snap}`])
  const end = async (terminal = 'end') => (await ends()).find(row => row[0] === terminal)?.[1] ?? '-'
  const to = (point, modifiers = 0) => move(point, { ...held, modifiers })
  // Where the end is put at each of `points`, come to from `off` and read before it has been on the object for 320 ms,
  // from when on it stays where the pointer is instead of in the middle.
  const soon = (off, ...points) => inTime(async () => {
    const read = []
    await to(off)
    for (const point of points) { await to(point); read.push(await end()) }
    return read
  }, 320)
  // Two pixels at a time, thirty milliseconds each.
  const slowly = async (from, till, y) => { for (let x = from; x <= till; x += 2) await to([x, y]) }
  const tip = async () => evaluate(`(() => { const path = document.querySelector('[data-shape-id="shape:x"] path[data-connection-body], [data-shape-id="shape:x"] svg path'), p = path.getPointAtLength(path.getTotalLength()), m = path.getScreenCTM(); return [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f] })()`)
  const open = async (shapes, props, grab = [240, 620]) => { await load(...shapes, arrow('x', 200, 620, 40, 0, { dash: 'solid', size: 'm', ...props })); await camera(0, 0, 1); await click([220, 620]); equal((await selection())[0], ['x'], '选中箭头'); await move(grab); await down(grab) }
  const done = async point => { await press('Escape'); await up(point); await apart() }
  const tool = async shapes => { await load(...shapes); await camera(0, 0, 1); await evaluate("document.querySelector('[data-creation-toolbar] [data-tool=arrow]').click()"); await flush() }
  return run('places', async () => {
    for (const kind of ['arc', 'elbow']) {
      await open([B, C], { kind })
      equal(await soon([300, 420], [430, 230], [432, 232]), [centre, centre], `${kind} 快着到，再动`)
      await delay(420); await flush(); equal(await end(), 'b 0.16,0.2 precise none', `${kind} 停到时候，不用再动`); await to([440, 240]); equal(await end(), 'b 0.2,0.25 precise none', `${kind} 跟着走`)
      equal(await soon([440, 240], [720, 230]), ['c 0.5,0.5 center'], `${kind} 快着到另一个`)
      await to([300, 420]); equal(await end(), '-', `${kind} 离开`)
      equal(await soon([300, 420], [430, 230]), [centre], `${kind} 快着回来`)
      await done([430, 230])
      await open([B, beside], { kind })
      await to([380, 250])
      await slowly(382, 398, 250)
      await delay(60)
      await slowly(400, 406, 250)
      equal(await end(), kind === 'elbow' ? 'b 0,0.3125 precise edge' : 'b 0.03,0.3125 precise none', `${kind} 慢着到`)
      await to([596, 250])
      // An elbow holds on to the one beside from here, 4 px off it, and counts it once it has been on it 320 ms: the rest
      // is long enough for that to be so at 607 (#622: in WebKit the steps come sooner than they did in Electron).
      await delay(160)
      await slowly(597, 607, 250)
      equal(await end(), kind === 'elbow' ? 'c 0,0.5 precise edge-point' : 'c 0.07,0.5 precise none', `${kind} 慢着到旁边那个`)
      await done([607, 250])
      // The middle, with Alt, and beside another end of its own; an elbow's middle
      // reaches further (elbow-smoke.mjs).
      if (kind === 'arc') {
        await open([B], { kind }); await to([300, 420]); await to([430, 230]); await delay(420); for (const [x, y, expected] of [[515, 280, 'b 0.5,0.5 precise center'], [516, 280, 'b 0.58,0.5 precise none'], [500, 265, 'b 0.5,0.5 precise center'], [500, 264, 'b 0.5,0.4 precise none'], [489, 291, 'b 0.5,0.5 precise center'], [488, 292, 'b 0.44,0.575 precise none']]) { await to([x, y]); equal(await end(), expected, `${kind} 正中间 ${x},${y}`) }
        await done([488, 292])
      }
      await open([B], { kind }); await to([300, 420]); await to([502, 282], 1); equal(await end(), 'b 0.51,0.5125 precise exact none', `${kind} Option`); await done([502, 282])
    }
    await open([line]); await to([300, 420]); await to([482, 276]); equal(await end(), 'b 0.5125,0 precise edge', '线条'); await done([482, 276])
    // Let go of, saved once, undone once; the picture.
    await open([B]); await to([300, 420]); await to([430, 230]); await delay(420); await to([500, 270]); await up([500, 270]); await move(BLANK); await delay(60); equal(await end(), 'b 0.5,0.5 precise center', '放下'); await shot('places-middle'); await press('z', ['meta']); await delay(60); equal(await end(), '-', '撤销一次'); await apart()
    // Drawn with the tool: what it starts on, rested on and pressed for so long. Rested on for 600 ms, or pressed on for
    // 320, it starts where the pointer is; the first two are read before that, so only in time (#797).
    const tried = {
      before: async () => {
        await tool([B])
        equal((await state()).toolId, 'arrow', '箭头工具')
        await move([300, 420])
      },
      after: () => done([300, 300]),
    }
    const there = 'b 0.2,0.25 precise none'
    for (const [over, hold, expected, limit = Infinity] of [[0, 0, centre, 320], [300, 0, centre, 600], [700, 0, there], [0, 420, there]]) {
      const start = await inTime(async () => {
        await move([440, 240])
        await delay(over)
        await down([440, 240])
        equal((await ends()).length, 0, '只按下还不连')
        await delay(hold)
        await to([300, 300])
        return end('start')
      }, limit, tried)
      equal(start, expected, `待 ${over} 按 ${hold}`)
    }
    await tool([B]); await move([300, 420]); await move([500, 280]); await delay(700); await down([500, 280]); await to([505, 283]); equal([await end('start'), await end()], ['b 0.5,0.5 precise center', 'b 0.55,0.5 precise center'], '两头都在正中间'); await to([560, 320]); await up([560, 320]); await move(BLANK); await delay(60); equal([await end('start'), await end()], ['b 0.5,0.5 precise center', 'b 0.8,0.75 precise none'], '画在同一个对象里'); await shot('places-inside')
    await press('z', ['meta']); await delay(60); equal((await ends()).length, 0, '撤销一次全没了'); await apart()
    for (const [kind, expected] of [['arc', 599.8], ['elbow', 600]]) { await load(B, arrow('x', 200, 280, 100, 0, { dash: 'solid', size: 'm', kind, arrowheadEnd: 'none' }), bind('end', 1, .5, { isExact: true })); await camera(0, 0, 1); const [x, y] = await tip(); equal([Math.abs(x - expected) < .06, Math.abs(y - 280) < .06], [true, true], `${kind} 画到 ${x},${y}`) }
  })
}
