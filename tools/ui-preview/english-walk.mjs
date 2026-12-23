import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { englishOf, inEnglish } from './english-words.mjs'
import { pending } from './english-pending.mjs'
import { probePage, probes, scanPage, unprobe } from './english-scan.mjs'
import { still } from './steps.mjs'

// A part's steps (readings-parts.mjs) walked in English (#539): the driver they are given finds
// what they look for by its English words, and after each press, key and pause the page is read
// for words a person could not read in full (english-scan.mjs). What is found is read once more
// when the page holds still, so a menu caught opening is not counted. Each time words not seen
// before show, the window is kept as a picture in `shots`, at most `most` such; each time `look` is
// asked to, and where each thing found is first found, always.
const skip = '[data-shape-id], iframe'
const key = finding => `${finding.kind} ${finding.where} ${finding.text}`
// The page takes the board's address once open, which has no `lang=en` (src/new-editor/opening.js):
// a step that reloads it opens it again in English.
const reload = "location.replace(location.href + (location.search ? '&' : '?') + 'lang=en')"

export function englishWalk(driver, { name, shots, most = 40 }) {
  const findings = new Map(), seen = new Set(), pictures = []
  const scan = () => driver.run(`(${scanPage})(${JSON.stringify({ skip, pending })})`)
  // `atOnce`: right after a release, where the page is read as it is that moment, a list still loading or a
  // zoom not yet moved; elsewhere what the whole waits would have seen by now is let happen first (english-pace.mjs).
  async function look(step, { picture = false, atOnce = false } = {}) {
    if (!atOnce) await driver.pay?.()
    let { findings: found, shown } = await scan()
    if (found.length) {
      await still(driver)
      found = (await scan()).findings
    }
    const first = found.filter(finding => !findings.has(key(finding)))
    for (const finding of first) findings.set(key(finding), { ...finding, step })
    if (first.some(finding => finding.kind !== 'pending')) {
      const file = `${name}-found-${String(findings.size).padStart(2, '0')}.png`
      await writeFile(join(shots, file), Buffer.from((await driver.cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
      first.forEach(finding => { findings.get(key(finding)).picture = file })
    }
    const fresh = shown.filter(text => !seen.has(text))
    if ((fresh.length && pictures.length < most) || picture) {
      fresh.forEach(text => seen.add(text))
      const file = `${name}-${String(pictures.length + 1).padStart(2, '0')}.png`
      const { data } = await driver.cdp('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(shots, file), Buffer.from(data, 'base64'))
      pictures.push({ file, step, words: fresh.slice(0, 12) })
    } else fresh.forEach(text => seen.add(text))
  }
  let steps = 0
  const after = async (what, done, how) => {
    await done
    steps++
    await look(`${steps} ${what}`, how)
  }
  const walked = {
    ...driver,
    run: async script => {
      const english = inEnglish(script).replaceAll('location.reload()', reload)
      try { return await driver.run(english) } catch (error) {
        throw new Error(`${error.message}\n走到的脚本（换成英文后）：${english.replace(/\s+/g, ' ').slice(0, 400)}`, { cause: error })
      }
    },
    click: (x, y) => after(`点 ${Math.round(x)},${Math.round(y)}`, driver.click(x, y)),
    doubleClick: (x, y) => after(`双击 ${Math.round(x)},${Math.round(y)}`, driver.doubleClick(x, y), { atOnce: true }),
    key: (...args) => after(`键 ${args[0]}`, driver.key(...args)),
    mouse: (type, x, y, extra) => type === 'mouseReleased'
      ? after(`松开 ${Math.round(x)},${Math.round(y)}`, driver.mouse(type, x, y, extra), { atOnce: true }) : driver.mouse(type, x, y, extra),
    wait: ms => ms >= 200 ? after(`等 ${ms}ms`, driver.wait(ms)) : driver.wait(ms),
  }
  return {
    driver: walked, look,
    // The scanner sees each kind on the page before the part is walked; the Chinese, an interface word.
    async probe() {
      const word = englishOf.keys().next().value
      await driver.run(`(${probePage})(${JSON.stringify({ word })})`)
      const { findings: found } = await scan()
      await driver.run(unprobe)
      const caught = new Set(found.map(finding => `${finding.kind} ${finding.text}`))
      const missed = Object.entries({ ...probes, [word]: 'chinese' })
        .filter(([text, kind]) => !caught.has(`${kind} ${text}`)).map(([text, kind]) => `${kind}「${text}」`)
      if (missed.length) throw new Error(`扫描没认出故意放的 ${missed.join('、')}：检查失灵。`)
    },
    result: () => ({ steps, findings: [...findings.values()], pictures, words: [...seen].sort() }),
  }
}
