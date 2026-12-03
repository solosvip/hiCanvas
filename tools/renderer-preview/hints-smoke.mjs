import { setTimeout as delay } from 'node:timers/promises'
import { anchors } from './outlines-fixture.js'
import { BOARD, createOutlinesProbe, LINE } from './outlines-probe.mjs'
import { cursorName } from './cursor-name.mjs'

// Handles, points and what a gesture is about to do, against pixels of the isolated
// legacy's overlay canvas (cases I01–I15, 2026-11-30 and 12-01), colour and all.
const corner = { light: '10:48,131,238,191 11:99,160,241,255 12-17:249,250,251,255 18:99,160,241,255 19:49,130,237,251', dark: '10:48,131,238,191 11:40,102,182,255 12-17:16,16,17,255 18:40,102,182,255 19:49,130,237,251' }
const diagonal = { light: '5:48,131,238,191 6:99,160,241,255 7-12:249,250,251,255 13:99,160,241,255 14:48,131,238,191', dark: '5:48,131,238,191 6:40,102,182,255 7-12:16,16,17,255 13:40,102,182,255 14:48,131,238,191' }
const halo = { light: '12:26,143,255,59 13-18:29,142,255,61 19:45,130,239,187 20:85,151,240,253 21-26:255,255,255,255 27:84,151,240,255 28:46,131,238,238 29-34:42,133,241,207 35:41,134,241,206 36-47:48,130,236,192', dark: '12:31,151,255,49 13-18:35,150,255,51 19:46,131,238,183 20:85,151,240,253 21-26:255,255,255,255 27:84,151,240,255 28:46,131,238,237 29-34:44,135,241,204 35:44,134,240,204 36-47:48,130,236,192' }
const ring = '19:48,130,237,186 20:95,158,241,255 21-26:255,255,255,255 27:95,158,241,255 28:48,130,237,238 29-47:48,131,238,191', soft = { tolerance: 4, soft: [12, 19, 20, 27, 28, 35] }
const middle = '0-18:48,131,238,191 19:48,130,237,238 20:95,158,241,255 21-26:255,255,255,255 27:95,158,241,255 28:48,130,237,238 29-47:48,131,238,191'
const wide = '13:48,131,239,64 14-15:49,130,237,255 16:48,131,239,64'

// An elbow's end on one of the points of its object and on its edge, at four pixels to
// the CSS pixel: the point, the halo over line and dashes (L12).
const elbow = {
  light: { row: '6:0,0,0,38 7-15:0,0,0,41 16:17,94,167,90 17-44:19,94,169,92 45:47,129,234,248 46-50:49,130,237,255 51:246,250,255,255 52-75:255,255,255,255 76:245,249,255,255 77-81:49,130,237,255 82:48,129,236,246 83-110:29,142,255,61 111:26,143,255,59', rowOff: '18:24,134,255,21 19-48:29,142,255,61 49:28,135,243,64 50:21,100,179,87 51:19,94,169,92 52:24,102,182,105 53:44,126,231,210 54-73:49,130,237,255 74:44,126,229,209 75:24,102,182,105 76:19,94,169,92 77:21,101,181,86 78:28,135,243,64 79-108:29,142,255,61 109:27,134,255,19', column: '0-15:49,130,237,255 16-44:44,133,241,255 45-50:49,130,237,255 51:245,249,255,255 52-75:255,255,255,255 76:244,249,254,255 77-82:49,130,237,255 83-111:44,133,241,255 112-127:49,130,237,255', diagonal: '6-24:29,142,255,61 25:20,97,175,89 26:38,116,212,156 27-29:49,130,237,255 30:66,140,238,255 31-48:255,255,255,255 49:65,139,238,255 50-52:49,130,237,255 53:38,115,212,155 54:20,99,177,88 55-73:29,142,255,61', edgeRow: '0-31:49,130,237,255 32-95:44,133,241,255 96-127:49,130,237,255', edgeColumn: '6:0,0,0,38 7-31:0,0,0,41 32:17,92,166,89 33-49:19,94,169,92 50:20,97,175,89 51-56:29,142,255,61 57:27,133,239,65 58:20,97,175,89 59-60:19,94,169,92 61-66:44,133,241,255 67-68:19,94,169,92 69:20,97,175,89 70:27,133,239,65 71-94:29,142,255,61 95:27,143,255,57', edgeDiagonal: '17:25,143,255,50 18-24:29,142,255,61 25:20,97,175,89 26-36:19,94,169,92 37-42:44,133,241,255 43-53:19,94,169,92 54:20,99,177,88 55-61:29,142,255,61 62:26,141,255,49', alone: '45:48,130,236,244 46-50:49,130,237,255 51:246,250,255,255 52-75:255,255,255,255 76:245,249,255,255 77-81:49,130,237,255 82:48,129,236,243' },
  dark: { row: '6:248,248,248,38 7-15:249,249,249,41 16:118,190,252,82 17-44:120,190,255,83 45:49,130,236,247 46-50:49,130,237,255 51:246,250,255,255 52-75:255,255,255,255 76:245,249,255,255 77-81:49,130,237,255 82:48,129,236,245 83-110:35,150,255,51 111:31,151,255,49', rowOff: '18:30,150,255,17 19-48:35,150,255,51 49:51,158,255,55 50:110,184,252,79 51:120,190,255,83 52:103,176,252,97 53:53,135,238,208 54-73:49,130,237,255 74:54,135,239,206 75:103,176,252,97 76:120,190,255,83 77:108,183,252,78 78:51,158,255,55 79-108:35,150,255,51 109:32,143,255,16', column: '0-15:49,130,237,255 16-44:46,134,240,255 45-50:49,130,237,255 51:245,249,255,255 52-75:255,255,255,255 76:244,249,254,255 77-82:49,130,237,255 83-111:46,134,240,255 112-127:49,130,237,255', diagonal: '6-24:35,150,255,51 25:112,185,252,80 26:71,150,243,150 27-29:49,130,237,255 30:66,140,238,255 31-48:255,255,255,255 49:65,139,238,255 50-52:49,130,237,255 53:72,151,243,149 54:113,187,255,79 55-73:35,150,255,51', edgeRow: '0-31:49,130,237,255 32:45,133,240,255 33-94:46,134,240,255 95:45,133,240,255 96-127:49,130,237,255', edgeColumn: '6:248,248,248,38 7-31:249,249,249,41 32:118,187,252,82 33-49:120,190,255,83 50:113,186,252,81 51-56:35,150,255,51 57:51,158,255,55 58:112,185,252,80 59-60:120,190,255,83 61-66:46,134,240,255 67-68:120,190,255,83 69:113,186,252,81 70:51,158,255,55 71-94:35,150,255,51 95:32,149,255,48', edgeDiagonal: '17:30,146,255,42 18-24:35,150,255,51 25:112,185,252,80 26-36:120,190,255,83 37-42:46,134,240,255 43-53:120,190,255,83 54:113,187,255,79 55-61:35,150,255,51 62:31,149,255,41', alone: '45:48,130,236,244 46-50:49,130,237,255 51:246,250,255,255 52-75:255,255,255,255 76:245,249,255,255 77-81:49,130,237,255 82:48,129,236,243' },
}

export async function hintsSmoke(target, output) {
  const probe = createOutlinesProbe(target, output), { contents, evaluate, flush, state, check, equal, near, metrics, move, down, up, click, drag, key, press, alphas, ink, row, strengths, drawn, blank, shows, reset, load, shot, seen, touch, tap, fingers, results } = probe
  const look = async k => { await reset(); await probe.camera(-1000 * k, 0, 1) }
  const pick = async (k, x, y) => { await look(k); await click(x, y); await move(...BOARD); equal((await state()).selectedIds, [`shape:${k}`], `选中 ${k}`) }
  const cursor = async () => cursorName(await evaluate("getComputedStyle(document.querySelector('#canvas')).cursor"))
  const tool = async name => { await evaluate(`document.querySelector('[data-creation-toolbar] [data-tool=${name}]').click()`); await flush(); equal((await state()).toolId, name, '工具') }
  const overlay = async kind => (await state()).overlays.find(item => item.kind === kind) || null
  return probe.attached(async () => {
    for (const theme of ['light', 'dark']) {
      await load('handles', theme)
      // Corners: 8 px, their line astride the edge, the colour of the board inside.
      await pick(0, 400, 280)
      await row(285, 200, 1, 0, `${corner[theme]} 20-29:48,130,237,239`, `${theme} 手柄横`); await row(300, 185, 0, 1, `${corner[theme]} 20-29:48,130,237,239`, `${theme} 手柄竖`); await row(290, 190, 1, 1, diagonal[theme], `${theme} 手柄对角`)
      await row(485, 360, 1, 0, `0-9:48,130,237,239 10:49,130,237,251 ${corner[theme].replace('10:48,131,238,191 ', '').replace('19:49,130,237,251', '19:48,131,238,191')}`, `${theme} 右下手柄`)
      await shot(`hints-corners-${theme}`)
      // Points: no halo at rest, one under the mouse, and the cursor says grab.
      await pick(1, 360, 200); await row(276, 200, 1, 0, ring, `${theme} 线条端点`, soft); equal((await drawn()).points, 2, '线条中间没有点')
      await move(300, 200); await row(276, 200, 1, 0, halo[theme], `${theme} 悬停端点`, soft); equal(await cursor(), 'grab', '悬停端点的光标'); equal((await state()).hoveredId, null, '悬停端点时没有悬停的对象')
      await move(420, 200);  equal((await drawn()).points, 3, '悬停时才有新增点')
      await move(300, 200); await down(300, 200); await row(276, 200, 1, 0, halo[theme], `${theme} 按住端点`, soft); equal(await cursor(), 'grabbing', '按住端点的光标'); await drag([[300, 220], [300, 240]]); await blank(`${theme} 拖端点`); equal(await cursor(), 'grabbing', '拖端点的光标'); await press('Escape'); await up(300, 240)
      await pick(2, 340, 200); for (const [x, expected] of [[276, ring], [396, middle]]) await row(x, 200, 1, 0, expected, `${theme} 箭头点 ${x}`, soft)
      await move(420, 200); await row(396, 200, 1, 0, halo[theme].replace('12:26,143,255,59 13-18:29,142,255,61 19:45,130,239,187', '0-11:48,130,236,192 12:41,134,241,206 13-18:42,133,241,207 19:45,130,238,238').replace('12:31,151,255,49 13-18:35,150,255,51 19:46,131,238,183', '0-11:48,130,236,192 12:44,135,240,204 13-18:44,135,241,204 19:46,130,238,237').replace('20:85,151,240,253', '20:84,151,240,255'), `${theme} 悬停箭头中点`, soft)
    }
    // Reach: 12 px and no more. Two ends 16 px apart: the nearer one.
    await load('handles'); await pick(2, 340, 200)
    for (const [d, on] of [[11.5, true], [12, true], [13, false]]) { await move(300 - d, 200); equal(Boolean((await overlay('connection')).activeId), on, `离端点 ${d}`); await move(420, 200 - d); equal((await overlay('connection')).activeId || null, on ? 'middle' : null, `离中点 ${d}`) }
    await pick(19, 304, 300); for (const [x, id] of [[296, 'a1'], [307, 'a1'], [309, 'a2'], [320, 'a2']]) { await move(x, 300); equal((await overlay('connection')).activeId, id, `两个端点之间 ${x}`) }
    // A short arrow has no middle.
    for (const [k, n] of [[17, 2], [18, 3]]) { await pick(k, 322, 200); equal((await drawn()).points, n, `箭头 ${k}`) }
    // Which corners a small object keeps: those in the legacy's own ink.
    for (const [k, w, h, n] of [[6, 8, 8, 1], [7, 14, 14, 1], [8, 16, 16, 4], [9, 200, 8, 2], [10, 8, 200, 2], [11, 31, 31, 4]]) { await pick(k, 300 + w / 2, 200 + h / 2); equal((await drawn()).handles, n, `${w}×${h} 的角`); for (const [x, y, on] of [[300, 200, true], [300 + w, 200, n === 4], [300, 200 + h, n === 4], [300 + w, 200 + h, n > 1]]) equal((await alphas([[x + (x > 300 ? 4 : -5), y + (y > 200 ? 4 : -5)]]))[0] > 100, on, `${w}×${h} 的角 ${x},${y}`) }
    // Corners are never snapped to pixels, and turn with the object.
    await pick(0, 400, 280); await probe.camera(.5, .5, 1); await row(285, 200, 1, 0, '10:48,131,239,64 11:49,130,237,255 12:198,220,248,255 13-17:249,250,251,255 18:199,220,248,255 19:49,130,237,255 20:48,130,237,255 21-29:49,130,237,255', '半个像素的手柄')
    for (const z of [.1, .25, .5, 2, 4]) { await probe.camera(300 / z - 300, 200 / z - 200, z); await row(285, 200, 1, 0, '10:48,130,236,192 11:98,160,240,255 12-17:249,250,251,255 18:99,160,240,255 19:48,130,236,252 20-29:48,130,236,240', `缩放 ${z} 的手柄`) }
    await pick(16, 400, 290); await shot('hints-turned')
    // Notes: half a disc outside the middle of each side, a halo under the mouse.
    await pick(3, 400, 300); equal([(await drawn()).points, (await drawn()).handles], [4, 0], '便签只有四个点'); await row(400, 396, 0, 1, '3:48,129,237,239 4-5:49,130,237,255 6:48,130,236,232', '便签下面的点', { tolerance: 8 }); await row(400, 196, 0, 1, '1:48,130,236,232 2-3:49,130,237,255 4:48,130,236,240', '便签上面的点', { tolerance: 8 })
    await move(400, 410); await row(400, 386, 0, 1, '2:27,143,255,57 3-12:29,142,255,61 13:43,132,241,243 14-15:49,130,237,255 16:47,130,237,237 17-24:29,142,255,61 25:26,141,255,58', '悬停便签的点', { tolerance: 8 }); equal(await cursor(), 'grab', '便签的光标')
    for (const [z, n] of [[.45, 1], [.5, 4]]) { await reset(); await probe.camera(-2700 / 1, 0, 1); await look(3); await click(400, 300); await move(...BOARD); await probe.camera(300 / z - 3300, 200 / z - 200, z); equal((await drawn()).points, n, `便签缩放 ${z}`) }
    await shows('便签', { box: 1, handles: 0, points: 4 })

    // At four pixels to the CSS pixel: the ring, the halo, the note.
    await metrics(4); await load('handles'); await look(3); await click(400, 300); await move(...BOARD)
    await strengths(1600, 1568, 0, 1, '0*29 255*15 0*20', '四倍屏便签', 12)
    await metrics(1)

    // What an arrow would hold on to is lined, at once, and only over it.
    await load('targets'); await tool('arrow'); await blank('箭头工具')
    for (const [name, x, y, on] of [['A', 380, 260, true], ['离 A 4 像素', 296, 260, false], ['B', 640, 320, true], ['圆', 380, 480, true], ['圆的角上', 304, 424, false], ['画板', 200, 100, false], ['箭头', 600, 500, false], ['线条上面 7 像素', 380, 613, true], ['线条上面 8 像素', 380, 612, false], ['线条头外 7 像素', 293, 620, true], ['线条头外 8 像素', 292, 620, false]]) { await move(x, y); equal((await ink()) > 0, on, `箭头工具在${name}`); equal(Boolean(await overlay('hints')), on, `提示 ${name}`) }
    await move(380, 616); equal((await overlay('hints')).targetId, 'shape:L', '线条是目标'); await row(380, 605, 0, 1, '14-15:48,131,238,191', '线条的线'); for (const [keyName, modifier] of [['Meta', 'meta'], ['Control', 'control']]) { await key('keyDown', keyName, [modifier]); equal(await overlay('hints'), null, `停着按 ${keyName}`); await blank(`停着按 ${keyName}`); await key('keyUp', keyName); equal((await overlay('hints')).targetId, 'shape:L', `放开 ${keyName}`) }
    await move(380, 260); await row(285, 260, 1, 0, '14-15:48,131,238,191', '目标的线'); await row(380, 185, 0, 1, '14-15:48,131,238,191', '目标的线竖'); await shot('hints-target')
    await down(380, 260); await row(285, 260, 1, 0, '14-15:48,131,238,191', '按住时目标的线'); await drag([[390, 262], [400, 265]]); await row(285, 260, 1, 0, '14-15:48,131,238,191', '目标里面拖', { tolerance: 20 })
    await drag([[500, 290]]); equal((await overlay('hints')).targetId, null, '离开目标'); await drag([[600, 300]]); equal((await overlay('hints')).targetId, 'shape:B', '到了 B'); await row(545, 320, 1, 0, '14-15:48,131,238,191', 'B 的线', { tolerance: 20 })
    await key('keyDown', 'Control', ['control']); await flush(); equal((await overlay('hints'))?.targetId ?? null, null, '按住 Ctrl 没有目标'); await key('keyUp', 'Control'); await flush(); equal((await overlay('hints')).targetId, 'shape:B', '松开 Ctrl'); await key('keyDown', 'Meta', ['meta']); equal((await overlay('hints'))?.targetId ?? null, null, '按住 Command 没有目标'); await key('keyUp', 'Meta'); equal((await overlay('hints')).targetId, 'shape:B', '松开 Command')
    await shot('hints-arrow'); await up(600, 300); equal((await state()).toolId, 'select', '画完回到选择'); equal((await overlay('hints'))?.targetId ?? null, null, '放下后没有目标'); await reset()
    // In a group it is the member under the pointer, lined as it lies; its gaps are the board.
    await tool('arrow'); await move(830, 230); equal((await overlay('hints')).targetId, 'shape:g1', '组里的那个是目标'); await row(785, 230, 1, 0, '14-15:48,131,238,191', '成员的线'); await row(850, 230, 1, 0, '9-10:48,131,238,191', '成员右边的线'); await move(900, 280); equal(await overlay('hints'), null, '组的空隙不是目标'); await blank('组的空隙'); await move(960, 330); equal((await overlay('hints')).targetId, 'shape:g2', '组里的另一个'); await reset()
    // An end pressed or dragged over something; the body of the arrow never.
    await click(560, 500); equal((await state()).selectedIds, ['shape:free'], '选中箭头'); await move(520, 500); await down(520, 500); equal(await overlay('hints'), null, '空处按住端点'); await drag([[500, 480], [420, 300]]); equal((await overlay('hints')).targetId, 'shape:A', '端点拖到 A'); await up(420, 300); await move(...BOARD)
    equal((await overlay('hints')).arrowId, 'shape:free', '选中的箭头有虚线'); equal((await overlay('hints')).marks, false, '静止时没有记号')
    await move(...BOARD); const tip = (await overlay('connection')).handles.find(handle => handle.id === 'start'); await move(tip.x, tip.y); await down(tip.x, tip.y); equal((await overlay('hints')).targetId, 'shape:A', '按住绑定的端点'); await press('Escape'); await up(tip.x, tip.y)
    await reset()

    // Dashes to the anchor, at four pixels to the CSS pixel, with the far end held.
    await metrics(4)
    for (const theme of ['light', 'dark']) {
      await load('anchors', theme)
      const held = async (k, from = [200, 300], to = [160, 300], body = [240, 300]) => { await look(k); await click(...body); equal((await state()).selectedIds, [`shape:X${k}`], `选中箭头 ${k}`); await move(...from); await down(...from); await drag([[from[0] - 6, from[1]], to]); equal((await overlay('hints')).marks, true, '拖动时有记号') }
      const drop = async (x, y) => { await press('Escape'); await up(x, y); await reset() }
      const rows = { 1: '0*22 38 41*55 39 0*6 6 35 41*10 35 6 0*101', 2: '0*22 38 41*11 37 0*3 38 41*17 39 0*3 37 41*17 39 0*3 36 41*11 39 0*6 6 35 41*10 35 6 0*85', 3: '0*22 38 41*10 24 0*4 38 41*19 11 0*3 10 41*19 39 0*4 22 41*10 39 0*6 6 35 41*10 35 6 0*81', 4: '0*22 38 41*7 37 0*7 38 41*21 39 0*7 37 41*21 39 0*7 36 41*7 39 0*6 6 35 41*10 35 6 0*73', 5: '0*38 38 41*23 11 0*7 10 41*23 39 0*22 6 35 41*10 35 6 0*69', 6: '0*38 38 41*29 39 0*15 37 41*29 39 0*22 6 35 41*10 35 6 0*49' }
      if (theme === 'light') for (const [k, expected] of Object.entries(rows)) { await held(Number(k)); await strengths(1520, 1200, 1, 0, expected, `锚点在 ${anchors[k][0]} 的虚线`, 14); await drop(160, 300) }
      await held(7); for (const [y, expected] of [[296, '0*17 10 31*2 41 21 0*19 10 31*2 41 21 0*18'], [297, '0*16 31 41*9 10 0*10 10 41*9 31 0*16'], [300, '41*2 31 0*22 10 41*12 10 0*25'], [303, '0*16 31 41*8 10 0*12 10 41*8 31 0*16']]) await strengths(1968, y * 4, 1, 0, expected, `${theme} 叉 ${y}`, 14)
      await row(1944, 1200, 1, 0, theme === 'light' ? '2:0,0,0,31 3-7:0,0,0,41' : '2:247,247,247,31 3-7:249,249,249,41', `${theme} 虚线的颜色`, { tolerance: 6 }); await shot(`hints-cross-${theme}`, { shown: true }); await drop(160, 300)
      if (theme === 'dark') break
      await held(8); for (const [y, expected] of [[296, '0*19 26 41*24 23 0*19'], [297, '0*15 17 41*11 38 25 12 6 2*2 6 12 25 39 41*11 17 0*15'], [300, '41*3 38 0*8 39 41*7 1 0*22 2 41*7 39 0*12']]) await strengths(1968, y * 4, 1, 0, expected, `圈 ${y}`, 14); const ring = await shot('hints-ring', { shown: true }); check(seen(ring, 495.5, 300).every(value => value > 195 && value < 225) && seen(ring, 500, 300).every(value => value > 240), `屏幕上的圈：${seen(ring, 495.5, 300)} ${seen(ring, 500, 300)}`); await drop(160, 300)
      await held(10, [300, 100], [300, 92], [340, 141.6]); for (const [y, expected] of [[296, '0*28 28 41*7 12 0*27'], [299, '0*12 21 41*23 31 30*12 28 21 4 0*12'], [300, '0*11 34 41*40 38 0*11']]) await strengths(1968, y * 4, 1, 0, expected, `跟着箭头转的叉 ${y}`, 22); await drop(300, 92)
    }
    await metrics(1)
    // When they show: states of a single bound arrow.
    await load('anchors'); const shown = async () => { const item = await overlay('hints'); return item ? [item.arrowId !== null, item.marks] : [false, false] }
    await look(7); await move(240, 300); equal(await shown(), [false, false], '只悬停'); await click(240, 300); equal(await shown(), [true, false], '选中'); await down(240, 300); equal(await shown(), [false, false], '按住箭身'); await drag([[240, 306], [240, 320]]); equal(await shown(), [true, true], '移动箭头'); await press('Escape'); await up(240, 320)
    await look(7); await click(240, 300); await move(200, 300); await down(200, 300); equal(await shown(), [true, false], '按住端点'); await up(200, 300); await press('d'); equal(await shown(), [false, false], '别的工具'); await press('v'); equal(await shown(), [true, false], '回到选择'); await press('a', ['meta']); equal(await shown(), [false, false], '选中好几个'); await look(7); await click(240, 300); await press('Enter'); await delay(150); equal(await shown(), [false, false], '打字'); await press('Escape'); await delay(80)

    // Where an elbow's end can be put.
    await metrics(4)
    for (const theme of ['light', 'dark']) {
      const want = elbow[theme], go = async (x, y) => drag([[x - 2, y], [x, y]]), at = (x, y) => [x * 4, y * 4]
      await load('elbow', theme); await click(220, 620); await move(240, 620); await down(240, 620); await drag([[220, 620], [440, 230]]); equal((await overlay('hints')).places.at, null, '刚到没有光晕'); await delay(420); await go(430, 284)
      equal((await overlay('hints')).places, { points: [{ x: 500, y: 200 }, { x: 500, y: 360 }, { x: 400, y: 280 }, { x: 600, y: 280 }], at: { x: 400, y: 280 }, edge: false }, '接点')
      await row(...at(384, 280), 1, 0, want.row, `${theme} 接点横`, { tolerance: 14 }); await row(...at(384, 276), 1, 0, want.rowOff, `${theme} 接点偏上`, { tolerance: 14, soft: [49, 50, 52, 53, 74, 75, 77, 78] }); await row(...at(400, 264), 0, 1, want.column, `${theme} 接点竖`, { tolerance: 14 }); await row(...at(390, 270), 1, 1, want.diagonal, `${theme} 接点斜`, { tolerance: 14, soft: [25, 26, 53, 54] }); await row(...at(584, 280), 1, 0, want.alone, `${theme} 没吸住的接点`, { tolerance: 14 })
      await shot(`hints-elbow-${theme}`, { shown: true }); await go(450, 206); equal((await overlay('hints')).places.edge, true, '边上'); await row(...at(434, 200), 1, 0, want.edgeRow, `${theme} 边上横`, { tolerance: 14 }); await row(...at(450, 184), 0, 1, want.edgeColumn, `${theme} 边上竖`, { tolerance: 14 }); await row(...at(440, 190), 1, 1, want.edgeDiagonal, `${theme} 边上斜`, { tolerance: 14 }); await shot(`hints-elbow-edge-${theme}`, { shown: true })
      await press('Escape'); await up(450, 206); await reset()
    }
    await metrics(1)

    // A frame about to take something in.
    for (const theme of ['light', 'dark']) {
      await load('frames', theme); await move(230, 290); await down(230, 290); await drag([[260, 290], [350, 290]]); await blank(`${theme} 还没进画框`); await drag([[398, 290]]); await blank(`${theme} 差两个像素`); await drag([[402, 290]]); equal((await overlay('hints')).frameId, 'shape:F', `${theme} 进了画框`)
      await drag([[660, 220]]); await row(385, 420, 1, 0, wide, `${theme} 画框的线`); await row(650, 425, 0, 1, wide, `${theme} 画框下边的线`); await row(390, 190, 1, 1, '9:48,130,237,254 10:49,130,237,255', `${theme} 画框的角`, { tolerance: 4 }); await shot(`hints-frame-${theme}`)
      await drag([[500, 360]]); equal((await overlay('hints')).frameId, 'shape:I', '最里面的画框'); await drag([[850, 300]]); equal(await overlay('hints'), null, '锁定的画框'); await drag([[660, 240]]); equal((await overlay('hints')).frameId, 'shape:F', '又进来'); await up(660, 240); equal(await overlay('hints'), null, '放下后没有')
      if (theme === 'dark') break
      await move(660, 240); await down(660, 240); await drag([[664, 244], [650, 260]]); equal(await overlay('hints'), null, '在自己的画框里移动'); await drag([[850, 300]]); equal(await overlay('hints'), null, '拿出去'); await drag([[660, 240]]); equal((await overlay('hints')).frameId, 'shape:F', '拿出去又回来'); await press('Escape'); await up(660, 240)
    }

    // The group one is inside, part of the board. Half a CSS pixel either way:
    // where exactly a dash begins is the browser's own rounding.
    const colours = async (z, theme, y, expected) => { const image = await shot(`hints-group-${theme}-${z}`), { width } = image.getSize(), bitmap = image.toBitmap(), at = i => { const p = (Math.floor(y * 4) * width + 1536 + i) * 4; return bitmap[p + 1] }, wanted = expected.split(' ').flatMap(run => { const [value, count] = run.split('*'); return Array(Number(count)).fill(parseInt(value, 16)) }); results.pixels += wanted.length; wanted.forEach((value, i) => { const near = [-2, -1, 0, 1, 2].map(by => at(i + by)); check(value >= Math.min(...near) - 8 && value <= Math.max(...near) + 8, `${theme} 编组框 缩放 ${z} 第 ${i} 个：应为 ${value}，实为 ${at(i)}（${wanted.map((_, n) => at(n).toString(16)).join(' ')}）`) }) }
    await metrics(4)
    for (const [theme, z, y, expected] of [['light', 1, 200.1, '7d*5 bb*1 fa*12 da*1 7d*19 9c*1 fa*12 da*1 7d*19 9c*1 fa*12 da*1 7d*20 fa*12 da*1 7d*20 fa*13 7d*20 da*1 fa*12'], ['light', 2, 199.85, '7d*4 bb*1 fa*12 da*1 7d*19 bb*1 fa*12 da*1 7d*19 9c*1 fa*12 da*1 7d*20 fa*12 da*1 7d*11'], ['light', .5, 199.85, '7d*4 fa*13 9c*1 7d*19 fa*13 9c*1 7d*19 fa*13 9c*1 7d*19 fa*13 9c*1 7d*11'], ['dark', 1, 200.1, '85*5 4a*1 10*12 2d*1 85*19 69*1 10*12 2d*1 85*19 69*1 10*12 2d*1 85*20 10*12 2d*1 85*20 10*13']]) {
      await load(`focus${z}`, theme); await click(310, 210); await click(310, 210); await delay(60); equal([(await state()).focusedGroupId, (await state()).selectedIds], ['shape:g', ['shape:a']], '进到组里'); await probe.camera(300 / z - 300, 200 / z - 200, z); await evaluate("document.querySelectorAll('[data-shape-id=\"shape:a\"],[data-shape-id=\"shape:b\"]').forEach(e=>e.style.visibility='hidden');document.querySelector('[data-canvas-outlines]').style.opacity='0';void 0")
      // Only the dash which is under the corner's own pixels may differ: the first is skipped in legacy too.
      await colours(z, theme, y, expected)
    }
    await metrics(1); await load('focus'); await click(340, 230); await click(340, 230); check(await evaluate("Boolean(document.querySelector('[data-shape-id=\"shape:g\"] [data-group-frame]'))"), '框画在组里'); check(await evaluate("(()=>{const f=document.querySelector('[data-group-frame]'),a=document.querySelector('[data-shape-id=\"shape:a\"]');return Boolean(f.compareDocumentPosition(a)&Node.DOCUMENT_POSITION_FOLLOWING)})()"), '框在组员下面')
    await press('d'); equal(await evaluate("document.querySelectorAll('[data-group-frame]').length"), 1, '别的工具也在'); await press('v'); await move(340, 230); await down(340, 230); await drag([[346, 236], [380, 260]]); equal(await evaluate("document.querySelectorAll('[data-group-frame]').length"), 1, '移动时也在'); await press('Escape'); await up(380, 260); await reset(); equal(await evaluate("document.querySelectorAll('[data-group-frame]').length"), 0, '出了组就没有')

    // A finger. What it has selected has a handle to turn it, and points of its own.
    await load('handles'); await fingers(true)
    const finger = async (k, x, y) => { await look(k); await tap(x, y); equal((await state()).selectedIds, [`shape:${k}`], `手指选中 ${k}`) }
    await finger(0, 400, 280); await row(400, 140, 0, 1, '39:49,130,237,255 40:144,188,244,255 41-47:249,250,251,255 48:50,132,237,254 49:49,132,239,124 59-60:48,130,237,239', '旋转手柄', { tolerance: 14 }); await shot('hints-touch')
    for (const [k, w, h, at] of [[11, 31, 31, null], [12, 32, 32, 'top'], [13, 20, 200, 'left'], [14, 30, 200, 'left'], [5, 200, 160, 'bottom'], [20, 200, 160, 'screen bottom'], [9, 200, 8, 'top']]) { await finger(k, 300 + w / 2, 200 + h / 2); const spots = { top: [300 + w / 2, 184], bottom: [300 + w / 2, 200 + h + 16], left: [284, 200 + h / 2] }; for (const [name, [x, y]] of Object.entries(spots)) equal((await alphas([[Math.floor(x), Math.floor(y)]]))[0] > 200, at === name || at === `screen ${name}`, `${w}×${h} 的旋转手柄在${name}`) }
    for (const [k, x, y, n] of [[1, 340, 200, 3], [2, 340, 200, 3], [3, 400, 300, 0]]) { await finger(k, x, y); equal((await drawn()).points, n, `手指选中 ${k} 的点`); if (n) equal((await overlay('selection'))?.handles.some(handle => handle.touch) || false, false, '连线没有旋转手柄') }
    await finger(1, 340, 200); near(await alphas([[421, 200], [423, 200], [424, 200], [420, 203], [420, 204]]), [255, 239, LINE, 191, 0], '新增点的圈半径 3', 12)
    await finger(4, 340, 270); near(await alphas([[299, 270], [300, 270], [301, 270], [298, 270]]), [255, 255, 255, 255], '横条', 2)
    // It takes hold within 22 px, the corners a quarter of a small object inwards.
    const modes = async (k, body, spots) => { for (const [x, y, expected] of spots) { await finger(k, ...body); await touch('touchStart', [[x, y]]); await delay(30); const { x: cx, y: cy } = { x: x + 12, y: y + 9 }; await touch('touchMove', [[cx, cy]]); await touch('touchMove', [[cx + 6, cy + 4]]); const now = await state(), got = now.selectedShapes[0], whole = now.mode; await touch('touchEnd', []); await press('z', ['meta']); await delay(60); equal([whole, Math.abs(got?.rotation || 0) > 0 ? 'turn' : Math.abs((got?.w ?? 0) - (k === 0 ? 200 : 32)) > 0 ? 'size' : whole === 'dragging' ? 'move' : 'none'][1], expected, `手指在 ${x},${y}`) } }
    await modes(0, [400, 280], [[400, 184, 'turn'], [400, 163, 'turn'], [421, 184, 'turn'], [300, 200, 'size'], [279, 200, 'size'], [321, 221, 'size'], [324, 224, 'move'], [300, 280, 'move'], [400, 280, 'move']])
    // Its halo is wider, and there only while it presses.
    await finger(1, 340, 200); equal((await overlay('connection')).activeId ?? null, null, '手指还没按'); await touch('touchStart', [[300, 200]]); equal((await overlay('connection')).activeId, 'a1', '手指按住端点'); check((await alphas([[300, 182], [300, 178], [281, 200]])).map(value => value > 40).join() === 'true,false,true', '手指的光晕半径 20'); await shot('hints-touch-halo'); await touch('touchEnd', []); equal((await overlay('connection')).activeId ?? null, null, '松开后没有')
    // A mouse takes it all back when it presses, not before.
    await finger(0, 400, 280); await fingers(false); await move(...BOARD); equal((await overlay('selection')).handles.some(handle => handle.touch), true, '鼠标只移动'); await click(340, 230); equal((await overlay('selection')).handles.some(handle => handle.touch), false, '鼠标按下后没有旋转手柄')
    return results
  })
}
