import { setTimeout as delay } from 'node:timers/promises'
import { BOARD, createOutlinesProbe, here } from './outlines-probe.mjs'
import { cursorName } from './cursor-name.mjs'

// The frame of a picture being cropped, against pixels of the isolated legacy's overlay
// canvas, and what it can be held by (cases N01–N07, 2026-12-01).
const WIDE = 8 / 3, BAR = 16 * (WIDE - .75), CORNER = WIDE * (16 + WIDE) - .75 * 16.75, LINES = (w, h) => 3 * (w + h)
const full = (w, h) => LINES(w, h) + 4 * (CORNER + BAR), few = (w, h) => LINES(w, h) + 2 * CORNER
const within = { tolerance: 26 }

// Each stage from a board of its own (#883).
export async function cropSmoke(target, output, stage) {
  const probe = createOutlinesProbe(target, output)
  const {
    evaluate, flush, state, check, near, metrics, move, down, up, click, double, drag, key, press, alphas, ink, row, strengths, load, shot, seen, tap,
    fingers, results
  } = probe
  const equal = (...values) => { results.states++; return probe.equal(...values) }
  const shape = async () => (await state()).selectedShapes[0]
  const cursor = async () => cursorName(await evaluate("getComputedStyle(document.querySelector('#canvas')).cursor"))
  const until = async (done, message) => { for (const end = Date.now() + 3000; !await done(); await delay(20)) check(Date.now() < end, `${message}：${JSON.stringify(await state()).slice(0, 400)}`) }
  const saved = () => until(async () => !(await state()).submitting, '没有保存完')
  const open = async (k, x, y) => { if ((await state()).croppingId) await press('Enter'); await probe.reset(); await probe.camera(-1000 * k, 0, 1); await click(x, y); equal((await state()).selectedIds, [`shape:${k}`], `选中 ${k}`); await press('Enter'); await until(async () => (await state()).croppingId, `没有进入裁剪 ${k}`); await move(...BOARD) }
  const inks = async (expected, message) => near([await ink()], [expected], message, 8)
  return probe.attached(async () => {
    for (const theme of ['light', 'dark']) {
      if (!stage(`裁剪框 ${theme}`)) continue
      await load('crops', theme); await open(0, 400, 280); await inks(full(200, 160), `${theme} 墨量`)
      await row(290, 200, 1, 0, '7:49,131,238,191 8-9:49,130,237,255 10-23:48,131,238,191', `${theme} 角`, within); await row(290, 197, 1, 0, '7:50,129,237,128 8-17:49,131,238,191 18-23:0,0,0,0', `${theme} 角的上沿`, within)
      for (const y of [198, 199]) await row(290, y, 1, 0, `7:49,131,238,191 8-17:49,130,237,255${y === 199 ? ' 18-23:48,131,238,191' : ''}`, `${theme} 角 ${y}`, within)
      await row(290, 207, 1, 0, '7:49,131,238,191 8-9:49,130,237,255 10:48,131,238,191', `${theme} 角的竖边`, within); await row(290, 208, 1, 0, '9-10:48,131,238,191', `${theme} 角的尽头`, within)
      await row(388, 198, 1, 0, '4-19:49,130,237,255', `${theme} 上边的短条`, within); await row(400, 194, 0, 1, '3:49,131,238,191 4-5:49,130,237,255 6:48,131,238,191', `${theme} 短条的厚`, within); await row(298, 268, 0, 1, '4-19:49,130,237,255', `${theme} 左边的短条`, within); await row(501, 268, 0, 1, '4-19:49,130,237,255', `${theme} 右边的短条`, within); await row(388, 361, 1, 0, '4-19:49,130,237,255', `${theme} 下边的短条`, within)
      await row(490, 361, 1, 0, '2-11:49,130,237,255 12:49,131,238,191', `${theme} 右下角`, within); await row(490, 198, 1, 0, '2-11:49,130,237,255 12:49,131,238,191', `${theme} 右上角`, within); await row(290, 361, 1, 0, '7:49,131,238,191 8-17:49,130,237,255', `${theme} 左下角`, within)
      const picture = await shot(`crop-${theme}`), board = theme === 'dark' ? 16 : 249, [red, , blue] = seen(picture, 260, 280)
      check(Math.abs(seen(picture, 60, 700)[0] - board) < 3, `${theme} 画板`)
      check(Math.abs(red - blue) > 8, `${theme} 框外的原图：${seen(picture, 260, 280)}`)
      equal(await evaluate("document.querySelectorAll('[data-crop-handle],[data-selection-handle]').length"), 0, '没有页面元素')
      check(seen(picture, 400, 240)[2] < 40, `${theme} 框里是图：${seen(picture, 400, 240)}`)
    }
    if (stage('裁剪框：小图和转过的')) {
      await load('crops')
      for (const [k, w, h, small] of [[1, 40, 40], [2, 39, 39, true], [3, 200, 39, true], [4, 39, 160, true], [5, 8, 8, true]]) {
        await open(k, 300 + w / 2, 200 + h / 2)
        if (w > 8) await inks((small ? few : full)(w, h), `${w}×${h}`)
        equal(
          (await alphas([[298, 198], [301 + w, 198], [298, 201 + h], [301 + w, 201 + h]])).map(value => value > 200),
          [true, !small, !small, true],
          `${w}×${h} 的角`,
        )
      }
      await open(6, 400, 280)
      await inks(full(200, 160), '转过的')
      const turned = (x, y, t = .3) => [300 + x * Math.cos(t) - y * Math.sin(t), 200 + x * Math.sin(t) + y * Math.cos(t)].map(Math.floor)
      const on = [[-1.5, -1.5], [-1.5, 5], [5, -1.5], [100, -1.5], [106, -1.5], [-1.5, 80], [201.5, 161.5]]
      const off = [[-4.5, 4], [10.5, -2.2], [5, 2.5], [110.5, -2.5]]
      equal(
        (await alphas([...on, ...off].map(([x, y]) => turned(x, y)))).map(value => value > 127),
        [...on.map(() => true), ...off.map(() => false)],
        '转过的角和短条',
      )
      await shot('crop-turned')
      for (const [k, name] of [[7, '翻转'], [8, '圆形']]) {
        await open(k, 400, 280)
        await inks(full(200, 160), name)
      }
    }
    if (stage('裁剪框：各种缩放')) {
      await load('crops')
      for (const z of [.25, .5, 2, 4]) {
        await open(0, 400, 280)
        await probe.camera(300 / z - 300, 200 / z - 200, z)
        const w = 200 * z, h = 160 * z
        if (300 + w < 1270 && 200 + h < 790) await inks(z === 2 ? here(full(w, h), 2443) : full(w, h), `缩放 ${z}`)
        await row(290, 199, 1, 0, '7:49,131,238,191 8-17:49,130,237,255 18-21:48,131,238,191', `缩放 ${z} 的角`, within)
        await row(290, 208, 1, 0, '9-10:48,131,238,191', `缩放 ${z} 的角尽头`, within)
      }
      await open(0, 400, 280)
      await probe.camera(1200, 800, .2)
      await inks(few(40, 32), '缩到 20%')
      await open(2, 319.5, 219.5)
      await probe.camera(-2150, -100, 2)
      await inks(full(78, 78), '39 放到 2 倍')
      await open(0, 400, 280)
      await probe.camera(.5, .5, 1)
      await row(290, 199, 1, 0, '7:49,131,238,43 8-17:49,130,237,255 18:49,131,236,160', '半个像素处', within)
    }
    for (const scale of [2, 4]) {
      if (!stage(`裁剪框：${scale} 倍屏`)) continue
      await metrics(scale); await load('crops'); await open(0, 400, 280)
      const from = 290 * scale, y = 200 * scale - scale, [empty, edge, full] = scale === 2 ? [14, 84, 21] : [29, 170, 42]
      await strengths(from, y, 1, 0, `0*${empty} ${edge} 255*${full}`, `${scale} 倍屏`, 30); await shot(`crop-${scale}x`)
      await metrics(1)
    }

    // Under the mouse, pressed, dragged, let go.
    if (stage('裁剪框：光标')) {
      await load('crops')
      await open(0, 400, 280)
      for (const [x, y, name] of [
        [300, 200, 'resize 45'], [294, 194, 'resize 45'], [500, 200, 'resize 135'], [400, 196, 'resize 90'],
        [300, 280, 'resize 0'], [290, 190, 'rotate 0'], [510, 370, 'rotate 180'],
      ]) {
        await move(x, y)
        equal(await cursor(), name, `光标 ${x},${y}`)
      }
      const rest = []
      for (const point of [[400, 280], [700, 600]]) {
        await move(...point)
        rest.push(await cursor())
      }
      check(!rest.some(name => /resize|move|rotate|cross/.test(name)), `里面和外面的光标：${rest}`)
    }
    const ghost = async () => { const [red, , blue] = seen(await shot('crop-step'), 260, 280); return Math.abs(red - blue) > 8 }
    for (const [name, at, to, mode, left] of [['角', [300, 200], [320, 212], 'crop-resizing', [320, 212, 180, 148]], ['边', [400, 200], [400, 212], 'crop-resizing', [300, 212, 200, 148]], ['右边', [500, 280], [470, 280], 'crop-resizing', [300, 200, 170, 160]], ['图', [400, 280], [420, 290], 'crop-moving', [300, 200, 200, 160]]]) {
      if (!stage(`裁剪时拖${name}`)) continue
      await load('crops'); await open(0, 400, 280); await move(...at); await down(...at); await inks(full(200, 160), `按住${name}`); await drag([[at[0] + 3, at[1] + 1], to]); equal((await state()).mode, mode, name); near([await ink()], [0], `拖${name}`, 0); check(await ghost(), `拖${name}时原图还在`); if (mode === 'crop-moving') equal(await cursor(), 'move', '拖图的光标')
      await up(...to); await saved(); const { x, y, w, h } = await shape(); equal([x - 0, y, w, h].map(Math.round), left, name); await inks(full(w, h), `放下${name}`); equal((await state()).croppingId, 'shape:0', '还在裁剪')
    }
    // #301 (legacy N31–N33): outside the frame the crop ends and the press goes on; Shift keeps
    // the picture on one screen axis, pressed or let go at once; Command on a corner crops once
    // and ends the crop; panning the board keeps it, and Escape then ends it.
    if (stage('裁剪时按在框外')) {
      await load('crops')
      await open(0, 400, 280)
      await move(600, 240)
      await down(600, 240)
      equal([(await state()).croppingId, (await state()).selectedIds], [null, ['shape:b']], '按在别的对象上')
      await drag([[620, 250], [640, 260]])
      await up(640, 260)
      await saved()
      equal([(await shape()).x, (await shape()).y], [600, 220], '别的对象跟着走')
      const outside = async (name, extra, after) => {
        await open(0, 400, 280)
        await move(280, 180)
        await down(280, 180, extra)
        const pressed = await state()
        await up(280, 180, extra)
        equal([pressed.croppingId, (await state()).croppingId, (await state()).selectedIds], after, name)
      }
      await outside('右键按框外', { button: 'right', buttons: 2 }, ['shape:0', 'shape:0', ['shape:0']])
      await outside('Shift 按框外', { modifiers: 8 }, [null, null, ['shape:0']])
      await outside('按框外', {}, [null, null, []])
      await open(0, 400, 280)
      await move(280, 180)
      await down(280, 180)
      await drag([[300, 190], [320, 195]])
      equal([(await state()).croppingId, (await state()).mode], [null, 'marquee'], '框外拖是框选')
      await up(320, 195)
    }
    if (stage('裁剪时按着 Shift 拖图')) {
      const sight = async () => {
        const { topLeft } = (await shape()).crop
        return [topLeft.x, topLeft.y].map(value => Math.round(value * 10000) / 10000)
      }
      await load('crops')
      await open(0, 400, 280)
      await move(400, 280)
      await down(400, 280)
      for (const [x, y] of [[410, 286], [420, 292]]) await move(x, y, { button: 'left', buttons: 1, modifiers: 8 })
      equal(await sight(), [.2, .25], 'Shift 拖图只走横的')
      await key('keyUp', 'Shift')
      equal(await sight(), [.2, .2125], '放开 Shift')
      await key('keyDown', 'Shift', ['shift'])
      equal(await sight(), [.2, .25], '按下 Shift')
      await up(420, 292, { modifiers: 8 })
      await key('keyUp', 'Shift')
      await saved()
      equal([(await state()).croppingId, await sight()], ['shape:0', [.2, .25]], 'Shift 拖完还在裁剪')
    }
    if (stage('裁剪时按着 Command 拖角')) {
      await load('crops')
      await open(0, 400, 280)
      await key('keyDown', 'Meta', ['meta'])
      await move(300, 200, { modifiers: 4 })
      await down(300, 200, { modifiers: 4 })
      for (const [x, y] of [[310, 206], [320, 212], [321, 212]]) {
        await move(x, y, { button: 'left', buttons: 1, modifiers: 4 })
      }
      await up(321, 212, { modifiers: 4 })
      await key('keyUp', 'Meta')
      await saved()
      const commanded = await shape(), after = await state()
      equal(
        [after.croppingId, after.selectedIds, ...[commanded.x, commanded.y, commanded.w, commanded.h].map(Math.round)],
        [null, ['shape:0'], 321, 212, 179, 148],
        'Command 拖角',
      )
    }
    if (stage('裁剪时空格拖画板')) {
      await load('crops')
      await open(0, 400, 280)
      const camera = (await state()).camera
      await move(250, 560)
      await key('keyDown', 'Space')
      await down(250, 560)
      await drag([[275, 575], [300, 590]])
      await up(300, 590)
      await key('keyUp', 'Space')
      const panned = await state()
      equal(
        [panned.croppingId, panned.mode, panned.camera.x - camera.x, panned.camera.y - camera.y],
        ['shape:0', 'cropping', 50, 30],
        '空格拖画板',
      )
      await press('Escape')
      equal([(await state()).croppingId, (await state()).selectedIds], [null, ['shape:0']], '拖画板以后 Esc')
    }

    // Turning: from the press on without the frame; afterwards it goes on being cropped.
    if (stage('裁剪时转')) {
      await load('crops')
      await open(0, 400, 280)
      const { revision } = await state()
      await move(290, 190)
      await down(290, 190)
      equal((await state()).mode, 'pointing', '按住旋转区')
      near([await ink()], [0], '按住旋转区', 0)
      check(!await ghost(), '按住旋转区时没有原图')
      await drag([[310, 170], [330, 150]])
      equal((await state()).mode, 'rotating', '转')
      near([await ink()], [0], '转', 0)
      equal(await evaluate("document.querySelectorAll('[data-overlay-kind=crop]').length"), 0, '转的时候没有原图')
      await shot('crop-turning')
      await up(330, 150)
      await saved()
      const { rotation, w, h, crop } = await shape()
      check(rotation > .1 && rotation < 1.2, `转了 ${rotation}`)
      equal([w, h, crop.topLeft.x, crop.bottomRight.y], [200, 160, .25, .75], '裁剪的范围没变')
      equal(
        [Number((await state()).revision) - Number(revision), (await state()).croppingId, (await state()).mode],
        [1, 'shape:0', 'cropping'],
        '转一次',
      )
      await inks(here(full(200, 160), 1338.8), '转完')
      await shot('crop-turned-once')
      await press('z', ['meta'])
      await saved()
      await until(async () => !(await shape())?.rotation, '撤销')
      equal((await state()).croppingId, 'shape:0', '撤销以后还在裁剪')
      await inks(full(200, 160), '撤销以后')
    }
    if (stage('裁剪时双击、取消、Enter')) {
      await load('crops')
      await open(0, 400, 280)
      await double(290, 190)
      await saved()
      equal([(await shape()).w, (await shape()).h, (await state()).croppingId], [400, 320, 'shape:0'], '双击旋转区恢复整张')
      await load('crops')
      await open(0, 400, 280)
      await move(290, 190)
      await down(290, 190)
      await drag([[310, 170], [330, 150]])
      await press('Escape')
      equal([(await shape()).rotation, (await state()).croppingId], [0, 'shape:0'], '转到一半取消')
      await up(330, 150)
      await inks(full(200, 160), '取消以后')
      await press('Enter')
      equal((await state()).croppingId, null, 'Enter 结束')
      await open(0, 400, 280)
      await key('keyDown', 'Meta', ['meta'])
      await move(290, 190, { modifiers: 4 })
      await down(290, 190, { modifiers: 4 })
      equal([(await state()).croppingId, (await state()).mode], [null, 'marquee'], 'Command 按旋转区')
      await up(290, 190, { modifiers: 4 })
      await key('keyUp', 'Meta')
    }

    // A finger: the rotate handle under the bottom. How far a finger reaches the corners, sides and it
    // was dragged here till #622: WebKit's finger only taps, and a Mac has none (decided 2026-12-09).
    if (stage('手指裁剪')) {
      await fingers(true)
      const reopen = async () => {
        await load('crops')
        await tap(400, 280)
        await press('Enter')
        await until(async () => (await state()).croppingId, '手指没有进入裁剪')
      }
      await reopen()
      await inks(full(200, 160) + Math.PI * 5.25 ** 2, '手指的裁剪框')
      equal((await alphas([[400, 376]]))[0], 255, '旋转柄里面')
      await shot('crop-finger')
      await reopen()
      await tap(250, 150)
      equal([(await state()).croppingId, (await state()).selectedIds], [null, []], '手指点框外')
      await fingers(false)
      await flush()
    }
    return results
  })
}
