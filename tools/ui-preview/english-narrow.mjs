import { centre, pointerSteps, still } from './steps.mjs'

// Narrow windows in English (#539): at each width just under one where the interface lays itself
// out anew (the shortcuts' two columns, the slides show, the minimap, the compact toolbar, the
// navigation and film bar), the dark board with its shapes chosen, then every button there that
// opens something, one at a time, with each submenu it has: what english-walk.mjs reads after each.
export const narrowWidths = [1000, 820, 620, 560]
const away = [40, 300]
const openers = `[...document.querySelectorAll('.ui-root button[aria-haspopup]:not([aria-haspopup="false"]), .ui-root button[aria-expanded]')]
  .filter(button => button.getClientRects().length && !button.disabled)`
const boxOf = list => `(list => list.map(e => (r => [r.x, r.y, r.width, r.height])(e.getBoundingClientRect())))(${list})`
const namesOf = list => `${list}.map(e => e.dataset.testid || e.getAttribute('aria-label'))`
const openMenus = `[...document.querySelectorAll('[role=menu], [role=dialog], [role=listbox]')].filter(e => e.getClientRects().length).length`

export async function walkNarrow(walk, driver) {
  const steps = pointerSteps(walk.driver, { key: 150, letter: 150 })
  await steps.start('dark', away)
  const choose = async () => { await walk.driver.key('a', 'KeyA', 4, { vk: 65 }); await still(driver) }
  await choose()
  const count = await driver.run(`${openers}.length`)
  for (let i = 0; i < count; i++) {
    const box = (await driver.run(boxOf(openers)))[i], name = (await driver.run(namesOf(openers)))[i]
    if (!box) continue
    await walk.driver.click(...centre(box)); await still(driver); await walk.look(`打开 ${name}`, { picture: true })
    const inner = `[...document.querySelectorAll('[role=menu] [aria-haspopup]:not([aria-haspopup="false"])')].filter(e => e.getClientRects().length)`
    const submenus = await driver.run(boxOf(inner))
    for (const sub of submenus) { await steps.move(centre(sub), 300); await still(driver); await walk.look(`${name} 的子菜单`) }
    for (let tries = 0; tries < 3 && await driver.run(openMenus); tries++) { await steps.key('Escape'); await still(driver) }
    if (await driver.run(openMenus)) { await driver.click(...away); await still(driver) }
    await choose()
  }
}
