// Makes the macOS app icon set from the logo sources in brand/ (#603): node tools/app-icon.mjs <out.iconset>
// Electron draws each SVG at the exact size of every picture the set needs; 32 and 16 pixels use the
// small drawing (bolder, no dot grid), 64 and up the large one. iconutil turns the folder into the .icns.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runElectron } from './electron-launch.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const iconSources = { large: 'brand/app-icon.svg', small: 'brand/app-icon-small.svg' }

// Every picture of a macOS .iconset: its file name, its size in pixels and which drawing it uses.
export function iconsetPlan() {
  const plan = []
  for (const points of [16, 32, 128, 256, 512]) for (const scale of [1, 2]) {
    const size = points * scale
    plan.push({ file: `icon_${points}x${points}${scale === 2 ? '@2x' : ''}.png`, size, source: size <= 32 ? 'small' : 'large' })
  }
  return plan
}

// What a PNG says about itself: width, height and whether it has an alpha channel (colour types 4 and 6).
export function pngFacts(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 33 || signature.some((byte, i) => bytes[i] !== byte) || bytes.toString('latin1', 12, 16) !== 'IHDR') return null
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), alpha: bytes[25] === 4 || bytes[25] === 6 }
}

// Why a drawn picture cannot go into the set, or null when it can.
export function pictureProblem(entry, bytes) {
  const facts = pngFacts(bytes)
  if (!facts) return `${entry.file} 不是 PNG`
  if (facts.width !== entry.size || facts.height !== entry.size) return `${entry.file} 是 ${facts.width}×${facts.height}，应为 ${entry.size}×${entry.size}`
  if (!facts.alpha) return `${entry.file} 没有透明通道`
  return null
}

async function electronExecutable() {
  if (process.env.HICANVAS_TEST_ELECTRON) return process.env.HICANVAS_TEST_ELECTRON
  return join(root, 'node_modules/electron/dist', (await readFile(join(root, 'node_modules/electron/path.txt'), 'utf8')).trim())
}

export async function makeIconset(out) {
  const plan = iconsetPlan(), work = join(tmpdir(), `hicanvas-icon-${process.pid}`)
  const sources = {}
  for (const [name, path] of Object.entries(iconSources)) sources[name] = await readFile(join(root, path), 'utf8')
  await rm(work, { recursive: true, force: true })
  await mkdir(work, { recursive: true })
  try {
    const manifest = join(work, 'manifest.json'), result = join(work, 'pictures.json')
    await writeFile(manifest, JSON.stringify({ profile: join(work, 'profile'), result, jobs: plan.map(entry => ({ ...entry, svg: sources[entry.source] })) }))
    const entry = join(root, 'tools/app-icon-electron.mjs')
    const code = await runElectron(await electronExecutable(), [entry, manifest], { timeout: 60_000, late: '画应用图标超过一分钟没画完' })
    if (code !== 0) throw new Error(`画应用图标失败（Electron 退出码 ${code}）`)
    const pictures = JSON.parse(await readFile(result, 'utf8'))
    await rm(out, { recursive: true, force: true })
    await mkdir(out, { recursive: true })
    for (const entry of plan) {
      const bytes = Buffer.from(pictures[entry.file] ?? '', 'base64'), problem = pictureProblem(entry, bytes)
      if (problem) throw new Error(`应用图标：${problem}`)
      await writeFile(join(out, entry.file), bytes)
    }
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]
  if (!out) throw new Error('用法：node tools/app-icon.mjs <输出的 .iconset 文件夹>')
  await makeIconset(resolve(out))
  console.log(`应用图标：${iconsetPlan().length} 张图已写入 ${out}`)
}
