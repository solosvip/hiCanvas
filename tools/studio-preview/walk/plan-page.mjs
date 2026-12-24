// Trial branch only: the plan page, handed over with the run (PLAN_PAGE: the page, gzipped, in base64), filled with the
// pictures this run has just taken, opened as a whole and photographed. The page itself is never committed.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { chromium } from 'playwright-core'

const run = '.scratch/studio-walk',
  page = `${run}/plan-page`,
  engine = 'webkit',
  [WIDE, TALL] = [1440, 900]
const pictures = {
  全貌: `plan-${engine}/tour.png`,
  历史: `plan-${engine}/history.png`,
  '现在-打开': `service-${engine}/now-board.png`,
  '现在-选中': `service-${engine}/now-chosen.png`,
  '新样子-打开': `service-${engine}/new-board.png`,
  '新样子-选中': `service-${engine}/new-chosen.png`,
  标注: `pictures-${engine}-light-1440/39-marks.png`,
  对话: `main-line-${engine}/4-done.png`,
}
mkdirSync(`${page}/图`, { recursive: true })
for (const [name, from] of Object.entries(pictures)) copyFileSync(`${run}/${from}`, `${page}/图/${name}.png`)

// The four kinds of area, laid over the overview where the walk found them.
const boxes = JSON.parse(readFileSync(`${run}/plan-${engine}/tour.json`, 'utf8'))
const zone = (group, [left, top, width, height], round) => {
  const places = [
    ['left', left / WIDE],
    ['top', top / TALL],
    ['width', width / WIDE],
    ['height', height / TALL],
  ]
  const style = places.map(([name, part]) => `${name}:${part * 100}%`).join(';')
  return `<i class="zone${round ? ' pin' : ''}" data-g="${group}" style="${style}"></i>`
}
const zones = [
  ...['top', 'dock', 'strip', 'bar'].flatMap(name => boxes[name].map(box => zone(1, box))),
  ...boxes.drawer.map(box => zone(2, box)),
  ...boxes.pins.map(([x, y]) => zone(3, [x - 22, y - 22, 44, 44], true)),
  ...boxes.agent.map(box => zone(3, box)),
  ...boxes.paid.map(box => zone(4, box)),
]
const packed = gunzipSync(Buffer.from(process.env.PLAN_PAGE, 'base64')).toString('utf8')
const mark = /(alt="新样子的整个画面[^"]*">)(?:<i class="zone[^>]*><\/i>)*<!--ZONES-->/
if (!mark.test(packed)) throw new Error('the overview was not found on the page')
writeFileSync(`${page}/改造方案.html`, packed.replace(mark, (_, image) => `${image}${zones.join('')}<!--ZONES-->`))
console.log(zones.length, 'areas;', Object.keys(pictures).length, 'pictures')

const browser = await chromium.launch()
const open = async width => {
  const tab = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: width < 600 ? 2 : 1 })
  const bad = []
  tab.on('pageerror', error => bad.push(error.message))
  tab.on('console', message => message.type() === 'error' && bad.push(message.text()))
  await tab.goto(pathToFileURL(resolve(`${page}/改造方案.html`)).href)
  // Down and up once, so that everything that waits to be seen has had its turn.
  const tall = await tab.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < tall; y += 500) {
    await tab.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y)
    await tab.waitForTimeout(150)
  }
  await tab.waitForTimeout(3200)
  await tab.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await tab.waitForTimeout(400)
  const report = await tab.evaluate(() => ({
    wider: document.documentElement.scrollWidth - innerWidth,
    broken: [...document.images].filter(one => !one.complete || !one.naturalWidth).map(one => one.getAttribute('src')),
    tall: document.documentElement.scrollHeight,
  }))
  console.log(width, JSON.stringify(report), bad.join(' | '))
  return tab
}

for (const width of [1440, 1280, 390]) {
  const tab = await open(width)
  await tab.screenshot({ path: `${page}/整页-${width}.png`, fullPage: true })
  if (width === 1440)
    for (const group of [1, 2, 3, 4]) {
      await tab.locator(`.group[data-g="${group}"]`).hover()
      await tab.waitForTimeout(500)
      await tab.locator('#map').scrollIntoViewIfNeeded()
      await tab.locator(`.group[data-g="${group}"]`).hover()
      await tab.waitForTimeout(500)
      await tab.locator('#map').screenshot({ path: `${page}/图上-${group}.png` })
    }
  await tab.close()
}
await browser.close()
