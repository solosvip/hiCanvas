import { setTimeout as delay } from 'node:timers/promises'
import { BLANK, arrow, createTypingProbe, frame, geo, group, note } from './typing-probe.mjs'

// Where on an object an elbow's end goes and what is shown of it, with a real mouse and
// the clock of the window, against readings of the isolated legacy (2026-12-01, L03–L17).
const B = geo('b', 400, 200, 200, 160), C = geo('c', 700, 200, 100, 100), hollow = geo('b', 400, 200, 200, 160, { fill: 'none' }), held = { buttons: 1, button: 'left' }
const line = { type: 'create_shape', id: 'shape:b', shapeType: 'line', x: 400, y: 280, props: { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 0 } } } }
const bind = (terminal, x, y, snap) => ({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:x', toId: 'shape:b', meta: {}, props: { terminal, normalizedAnchor: { x, y }, isPrecise: true, isExact: false, snap } } })
const round = value => Math.round(value * 100) / 100 + 0
const left = 'b 0,0.5 precise edge-point', right = 'b 1,0.5 precise edge-point', top = 'b 0.5,0 precise edge-point', bottom = 'b 0.5,1 precise edge-point', middle = 'b 0.5,0.5 precise center'
const around = at => `500,200 500,360 400,280 600,280${at ? ` | ${at}` : ''}`

export async function elbowSmoke(target, output, stage) {
  const { evaluate, equal, state, move, down, up, apart, click, press, flush, camera, shot, selection, load, run } = createTypingProbe(target, output)
  const end = async (terminal = 'end') => { const found = (await state()).textBindings.find(({ props }) => props.terminal === terminal); if (!found) return '-'; const { toId, props: { normalizedAnchor: { x, y }, isPrecise, isExact, snap } } = found; return `${toId.replace('shape:', '')} ${round(x)},${round(y)}${isPrecise ? ' precise' : ''}${isExact ? ' exact' : ''} ${snap}` }
  const places = async () => { const found = (await state()).overlays.find(item => item.kind === 'hints')?.places; return found ? found.points.map(({ x, y }) => `${round(x)},${round(y)}`).join(' ') + (found.at ? ` | ${round(found.at.x)},${round(found.at.y)}${found.edge ? ' edge' : ''}` : '') : null }
  const to = (point, modifiers = 0) => move(point, { ...held, modifiers })
  const open = async (shapes, { kind = 'elbow', grab = [240, 620], z = 1 } = {}) => { await load(...shapes, arrow('x', 200, 620, 40, 0, { dash: 'solid', size: 'm', kind })); await camera(0, 0, 1); await click([220, 620]); equal((await selection())[0], ['x'], '选中箭头'); if (z !== 1) await camera(300 / z - 300, 200 / z - 200, z); const at = [(grab[0] - 300) * z + 300, (grab[1] - 200) * z + 200]; await move(at); await down(at) }
  const done = async point => { await press('Escape'); await up(point); await apart() }
  // Onto it, and long enough for the place to count.
  const rest = async point => { await to([point[0] - 3, point[1]]); await to(point); await delay(420); await flush() }
  const spots = async (what, list, shapes, enter) => {
    if (!stage(`折线到${what}`)) return
    await open(shapes)
    await rest(enter)
    for (const [x, y, expected, modifiers] of list) {
      await to([x, y], modifiers)
      equal(await end(), expected, `${what} ${x},${y}`)
    }
    await done(list.at(-1))
  }
  return run('elbow', async () => {
    const all = [[430, 284, left], [430, 230, 'b 0.15,0.19 precise none'], [412, 296, left], [404, 303, left], [403, 240, 'b 0,0.25 precise edge'], [450, 206, 'b 0.25,0 precise edge'], [402, 202, 'b 0.01,0 precise edge'], [450, 240, 'b 0.25,0.25 precise none'], [500, 257, middle], [500, 255, top], [513, 230, top], [500, 340, bottom], [477, 280, middle], [475, 280, left], [560, 290, right], [394, 280, left], [394, 240, 'b 0,0.25 precise edge']]
    await spots('实心', all, [B], [450, 240]); await spots('空心', all, [hollow], [450, 240])
    await spots('在画框里', [[430, 284, left], [403, 240, 'b 0,0.25 precise edge']], [frame('f', 300, 100, 400, 400), { ...geo('b', 100, 100, 200, 160), parentId: 'shape:f' }], [450, 240]); await spots('组里', [[430, 284, left], [650, 250, '-']], [B, C, group('g', 'b', 'c')], [450, 240]); await spots('便签', [[500, 206, top], [404, 240, 'b 0,0.2 precise edge']], [note(400, 200, undefined, 'b')], [460, 250])
    // Whole pixels: WebKit's mouse from Playwright is on whole pixels only (#622), so 409.3 and 394.4,194.4 of the
    // readings are 409 and 395,194 here, as far in as they were.
    const narrow = [[402, 260, 'b 0,0.5 precise edge'], [415.5, 202, top], [415.5, 318, bottom], [409, 260, 'b 0.29,0.5 precise none']]
    await spots('窄的', narrow, [geo('b', 400, 200, 31, 120)], [410, 230])
    await spots('32 宽', [[402, 260, left], [430, 260, right], [416, 202, top]], [geo('b', 400, 200, 32, 120)], [408, 230])
    await spots('线条', [[480, 276, 'b 0.5,0 precise edge'], [402, 280, 'b 0.01,0 precise edge']], [line], [440, 280])
    await spots('Option', [[430, 284, 'b 0.15,0.53 precise exact none', 1], [430, 284, left], [430, 284, '-', 2], [430, 284, '-', 4], [430, 284, left, 8]], [B], [450, 240])
    if (stage('外面一圈')) {
      await open([B])
      await to([300, 420])
      await to([392, 240])
      equal((await end())[0], 'b', '外面 8')
      await to([391, 240])
      equal(await end(), '-', '外面 9')
      await to([395, 194])
      equal((await end())[0], 'b', '斜角里')
      await to([394, 194])
      equal(await end(), '-', '斜角外')
      await done([391, 240])
    }
    if (stage('直箭头没有接点')) {
      await open([B], { kind: 'arc' })
      await to([300, 420])
      await to([397, 240])
      equal(await end(), '-', '直箭头没有外面这一圈')
      await rest([430, 284])
      equal([await end(), await places()], ['b 0.15,0.53 precise none', null], '直箭头没有接点')
      await done([430, 284])
    }
    // WebKit's mouse is on whole pixels (#622): at half size 9 outside is 4.5 pixels, which goes on the pixel farther out
    // (the probe would take the nearest, 8 outside, which is the reading before it).
    for (const z of [.5, 2]) {
      if (!stage(`缩放 ${z}`)) continue
      const at = (x, y) => [Math.floor((x - 300) * z + 300), Math.floor((y - 200) * z + 200)]
      await load(B, arrow('x', 300, 200 + 300 / z, 40 / z, 0, { dash: 'solid', size: 'm', kind: 'elbow' })); await camera(300 / z - 300, 200 / z - 200, z)
      await click([320, 500]); equal((await selection())[0], ['x'], '选中箭头')
      const grab = [340, 500]; await move(grab); await down(grab); await rest(at(450, 240))
      await to(at(430, 284)); equal([await end(), await places()], [left, around('400,280')], `缩放 ${z}`)
      await to(at(392, 240)); equal((await end())[0], 'b', `缩放 ${z} 外面 8`)
      await to(at(391, 240)); equal(await end(), '-', `缩放 ${z} 外面 9`); await done(at(391, 240))
    }

    // What is shown, and when.
    if (stage('接点何时显示')) {
      await open([B, C])
      equal(await places(), null, '按住空处的一头')
      await to([300, 420])
      equal(await places(), null, '空处')
      await to([430, 284])
      equal([await end(), await places()], ['b 0.5,0.5 center', around()], '走得快就只有点')
      await delay(420)
      await flush()
      equal([await end(), await places()], [left, around('400,280')], '停到时候')
      await shot('elbow-point')
      for (const [x, y, at] of [
        [450, 206, '450,200 edge'], [402, 203, '400,203 edge'], [500, 280, ''], [450, 240, ''], [560, 290, '600,280'],
      ]) {
        await to([x, y])
        equal(await places(), around(at), `显示 ${x},${y}`)
      }
      await to([560, 290], 1)
      equal(await places(), null, 'Option 不显示')
      await to([560, 290], 4)
      equal(await places(), null, 'Command 不显示')
      await to([560, 290], 2)
      equal(await places(), null, 'Ctrl 不显示')
      await to([720, 220])
      equal(await places(), '750,200 750,300 700,250 800,250', '另一个')
      await to([300, 420])
      equal(await places(), null, '离开')
      await to([430, 284])
      await delay(420)
      await flush()
      await up([430, 284])
      await move(BLANK)
      await delay(60)
      equal([await end(), await places()], [left, null], '放下')
      await press('z', ['meta'])
      await delay(60)
      equal(await end(), '-', '撤销一次')
      await apart()
    }
    if (stage('线条只有一圈')) {
      await open([line])
      await rest([480, 276])
      equal(await places(), ' | 480,280 edge', '线条只有一圈')
      await done([480, 276])
    }
    if (stage('连着的一头')) {
      await load(B, arrow('x', 100, 280, 300, 0, { dash: 'solid', size: 'm', kind: 'elbow' }), bind('end', 0, .5, 'edge-point'))
      await camera(0, 0, 1)
      await click([200, 280])
      equal(await places(), null, '只是选中')
      const { x, y } = (await state()).overlays.find(item => item.kind === 'connection').handles.find(handle => handle.id === 'end')
      await move([x, y])
      equal(await places(), null, '悬停端点')
      await down([x, y])
      equal(await places(), around('400,280'), '按住连着的一头')
      await to([x + 2, y])
      equal(await places(), around('400,280'), '两像素')
      await to([x + 8, y])
      equal([await end(), await places()], [left, around('400,280')], '动了')
      await up([x + 8, y])
      equal(await places(), null, '松开')
      await apart()
    }
    if (stage('没连着的一头')) {
      await load(B, arrow('x', 100, 250, 330, 0, { dash: 'solid', size: 'm', kind: 'elbow' }))
      await camera(0, 0, 1)
      await click([200, 250])
      await move([430, 250])
      await down([430, 250])
      await to([432, 250])
      equal([(await state()).mode, await places()], ['pointing', null], '按住没连着的一头')
      await to([440, 250])
      equal(await places(), around(), '拖了')
      await done([440, 250])
    }

    // The tool: points at once, the halo once it has been over it for 600 ms.
    if (stage('直箭头工具')) {
      await load(B)
      await camera(0, 0, 1)
      await evaluate("document.querySelector('[data-creation-toolbar] [data-tool=arrow]').click()")
      await flush()
      await move([300, 420])
      await move([403, 240])
      await delay(700)
      await flush()
      equal(await places(), null, '直箭头工具没有接点')
      await down([403, 240])
      await to([300, 300])
      equal(await end('start'), 'b 0.02,0.25 precise none', '直箭头工具不贴边')
      await done([300, 300])
    }
    if (stage('折线工具')) {
      await load(B, C)
      await camera(0, 0, 1)
      await evaluate("window.__HICANVAS_RENDERER_PREVIEW__.setStyles({ arrowKind: 'elbow' })")
      await evaluate("document.querySelector('[data-creation-toolbar] [data-tool=arrow]').click()")
      await flush()
      const tooled = async () => {
        equal((await state()).toolId, 'arrow', '箭头工具')
        await move([300, 420])
        equal(await places(), null, '工具在空处')
      }
      await tooled()
      await move([430, 284])
      equal(await places(), around(), '工具刚到')
      await delay(700)
      await flush()
      equal(await places(), around('400,280'), '工具待满')
      await move([396, 280])
      equal(await places(), around('400,280'), '工具在外面 4')
      await move([450, 206])
      equal(await places(), around('450,200 edge'), '工具在边上')
      await move([430, 284], { modifiers: 1 })
      equal(await places(), null, '工具 Option')
      await move([430, 284])
      equal(await places(), around('400,280'), '工具放开 Option')
      await move([391, 280])
      equal(await places(), null, '工具离开')
      await move([430, 284])
      equal(await places(), around(), '工具又到')
      await down([430, 284])
      equal(await places(), around('400,280'), '没待满就按下')
      await to([432, 284])
      equal([await end('start'), await places()], ['-', around('400,280')], '按下两像素')
      await press('Escape')
      await up([432, 284])
      equal(await places(), null, '取消')
      await evaluate("document.querySelector('[data-creation-toolbar] [data-tool=arrow]').click()")
      await flush()
      await move([391, 280])
      await move([430, 284])
      await delay(700)
      await down([430, 284])
      equal(await places(), around('400,280'), '工具按下')
      await to([440, 284])
      equal([await end('start'), await end(), await places()], [left, 'b 0.05,0.5 precise edge-point', around('400,280')], '工具拖动')
      await to([300, 284])
      equal(await places(), null, '工具拖走')
      await up([300, 284])
      await move(BLANK)
      await delay(60)
      equal([await end('start'), await end(), await places()], [left, '-', null], '画完')
      await press('z', ['meta'])
      await delay(60)
      equal(await end('start'), '-', '撤销一次')
      await apart()
    }
  })
}
