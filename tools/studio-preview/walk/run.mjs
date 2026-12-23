// The walks and the pictures, on GitHub's machines only (nothing is tested on the owner's computer, decided
// 2026-12-23): builds the preview, serves it, runs what is asked for a few at a time and leaves it all in
// .scratch/studio-walk/. Ends with 1 when anything was wrong.
//   node tools/studio-preview/walk/run.mjs checks walks:chromium pictures:webkit-dark-1440 …  [--only 名字] [--lanes 3]
import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from './serve.mjs'

if (!process.env.CI) {
  console.error('走查只在 GitHub 的机器上跑，本机不跑（用户 2026-12-23 定）。推一个 try/ 分支，在那边起。')
  process.exit(1)
}
const here = fileURLToPath(new URL('./', import.meta.url)),
  out = resolve('.scratch/studio-walk')
const args = process.argv.slice(2),
  option = (name, rest) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : rest)
const lanes = Number(option('--lanes', 3)),
  only = new RegExp(option('--only', '.'))
mkdirSync(out, { recursive: true })

const jobs = args.flatMap(what => {
  const [kind, how = ''] = what.split(':')
  if (kind === 'checks') return ['check-names', 'check-values'].map(name => ({ name, file: `${name}.mjs`, env: {} }))
  if (kind === 'walks')
    return readdirSync(`${here}walks`)
      .map(file => file.replace('.mjs', ''))
      .filter(name => only.test(name))
      .map(name => ({ name: `${name}-${how}`, file: `walks/${name}.mjs`, env: { STUDIO_ENGINE: how } }))
  if (kind !== 'pictures') throw new Error(`不认识：${what}`)
  const [engine, theme, width] = how.split('-')
  return [0, 1].map(part => ({
    name: `pictures-${how}-${part + 1}`,
    folder: `pictures-${how}`,
    file: 'pictures.mjs',
    env: { STUDIO_ENGINE: engine, STUDIO_THEME: theme, STUDIO_WIDTH: width, STUDIO_PART: `${part}/2` },
  }))
})

const built = resolve('.scratch/studio-built'),
  server = await serve(built)
const results = []
async function one({ name, folder = name, file, env }) {
  const began = Date.now(),
    said = []
  const child = spawn(process.execPath, [`${here}${file}`], {
    env: { ...process.env, ...env, STUDIO_AT: server.url, STUDIO_BUILT: built, STUDIO_OUT: `${out}/${folder}` },
  })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => said.push(data))
  const stop = setTimeout(() => child.kill('SIGKILL'), 12 * 60 * 1000),
    code = await new Promise(over => child.on('close', over))
  clearTimeout(stop)
  const text = Buffer.concat(said).toString('utf8'),
    seconds = Math.round((Date.now() - began) / 1000)
  writeFileSync(`${out}/${name}.txt`, text)
  results.push({ name, code, seconds, text })
  console.log(
    `${code ? '✗' : '✓'} ${name} ${seconds} 秒${
      code
        ? `\n${text
            .split('\n')
            .filter(line => !line.startsWith('✓'))
            .join('\n')}`
        : ''
    }`,
  )
}
const queue = [...jobs]
await Promise.all(
  Array.from({ length: lanes }, async () => {
    while (queue.length) await one(queue.shift())
  }),
)
server.close()
const failed = results.filter(({ code }) => code)
console.log(`\n${results.length} 项，${failed.length ? `没过 ${failed.length} 项：${failed.map(({ name }) => name).join('、')}` : '都过了'}`)
process.exit(failed.length ? 1 : 0)
