import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bundledFiles, bundledPackages, packageDirectory } from './bundled-packages.mjs'
import { noticesPages } from '../desktop/license-window.mjs'
import { desktopWords } from '../desktop/words.mjs'

export const NOTICES_DIRECTORY = 'third-party-licenses'
// What each shell runs on, listed under the notices' 运行环境: the licenses of what the app carries
// (the packer copies them in next to the notices, the archive holding only the app) and what it uses
// of the system without carrying it. Electron carries Chromium and its Node; the Swift app (#620)
// carries Node and shows its pages in the WebKit that comes with macOS.
export const RUNTIMES = Object.freeze({
  electron: Object.freeze({ licenses: Object.freeze({ electron: 'LICENSE.electron.txt', chromium: 'LICENSES.chromium.html' }), system: [] }),
  swift: Object.freeze({ licenses: Object.freeze({ node: 'LICENSE.node.txt' }), system: ['webkit'] }),
})
// The notices page in each 界面语言 (#546), with the shell's words for it; the window shows the one
// in the shell's language (desktop/license-window.mjs).
export const NOTICE_PAGES = Object.freeze(Object.fromEntries(Object.entries(noticesPages).map(([language, name]) => [name, desktopWords(language).notices])))
const LICENSE_FILE = /^(?:licen[cs]e|copying|notice|unlicense)(?:[.-][^/]*)?$/i
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16)
const normalize = text => text.replace(/\r\n?/g, '\n').trim()

export function sourceUrl(repository) {
  const value = typeof repository === 'string' ? repository : repository?.url
  if (!value) return null
  if (/^[\w.-]+\/[\w.-]+$/.test(value)) return `https://github.com/${value}`
  const url = value.replace(/^git\+/, '').replace(/^(?:ssh:\/\/)?git@([^/:]+)[/:]/, 'https://$1/').replace(/^git:/, 'https:').replace(/^http:/, 'https:').replace(/^github:/, 'https://github.com/').replace(/\.git(#.*)?$/, '')
  return url.startsWith('https://') ? url : null
}

// One entry per bundled package directory, checked against the reviewed list.
// problems is empty only when every license was read and matches the review.
export function collectNotices(root, directories, reviewed) {
  const lock = json(join(root, 'package-lock.json')).packages, problems = [], entries = []
  // A Set keeps growing while it is walked: some packages carry others' code in
  // their built files (embeds), which no bundler reports.
  const pending = new Set(directories)
  for (const directory of pending) {
    const pkg = json(join(root, directory, 'package.json')), locked = lock[directory], known = reviewed[pkg.name]
    const id = `${pkg.name} ${pkg.version}`
    for (const name of known?.embeds || []) pending.add(`node_modules/${name}`)
    if (locked?.version !== pkg.version) problems.push(`${id}：安装的版本和 package-lock.json 锁定的 ${locked?.version || '（没有）'} 不一致。`)
    const files = readdirSync(join(root, directory)).filter(name => LICENSE_FILE.test(name)).sort()
    const texts = files.map(name => normalize(read(join(root, directory, name))))
    // Some packages ship no text, or only a link to it.
    if (known?.text) texts.push(normalize(read(join(root, known.text))))
    const declared = (typeof pkg.license === 'string' ? pkg.license : pkg.license?.type) || null, license = known?.license || declared
    const fingerprint = hash(texts.join('\n\n'))
    if (!texts.length) problems.push(`${id}：包里没有许可原文，需要在核对表用 text 指明原文位置。`)
    else if (!known) problems.push(`${id}：许可还没核对过。核对后登记：${JSON.stringify(pkg.name)}: ${JSON.stringify({ license: declared, hash: fingerprint })}`)
    else if ((known.declared ?? known.license) !== (declared ?? known.license)) problems.push(`${id}：声明的许可 ${declared} 和核对过的 ${known.declared ?? known.license} 不同。`)
    else if (known.hash !== fingerprint) problems.push(`${id}：许可原文和核对时不同，重新核对后把 hash 改为 ${fingerprint}。`)
    const source = known?.source?.replaceAll('{version}', pkg.version) || sourceUrl(pkg.repository) || sourceUrl(pkg.homepage)
    if (!source) problems.push(`${id}：找不到源码地址，需要在核对表用 source 指明。`)
    // MPL asks for the source of exactly this version, not just the project page.
    if (/MPL/i.test(license || '') && !source?.includes(pkg.version)) problems.push(`${id}：${license} 要求写明这个版本的源码地址。`)
    entries.push({ name: pkg.name, version: pkg.version, license, source, archive: locked?.resolved || null, texts })
  }
  const order = (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : a.version > b.version ? 1 : 0
  const unique = new Map(entries.sort(order).map(entry => [`${entry.name}@${entry.version}`, entry]))
  return { entries: [...unique.values()], problems }
}

// Packages also carry other people's code with a notice in the source, which
// minifying drops. Every such comment in a bundled file is kept once.
export function sourceNotices(root, files) {
  const notices = new Map()
  for (const file of bundledFiles(root, files)) {
    if (!/\.(?:[cm]?[jt]sx?|css)$/.test(file)) continue
    const source = normalize(read(join(root, file))), name = json(join(root, packageDirectory(root, file), 'package.json')).name
    for (const [block] of source.matchAll(/\/\*[\s\S]*?\*\/|(?:^[ \t]*\/\/.*\n?)+/gm)) {
      if (!/copyright:?\s*(?:\(c\)|©|\d{4})|@license|licensed under|license:/i.test(block)) continue
      const text = normalize(block.replace(/^[ \t]*\/?\*+!?\/?|^[ \t]*\/\/|\*+\/$/gm, '').replace(/^ /gm, ''))
      if (!notices.has(text)) notices.set(text, new Set())
      notices.get(text).add(name)
    }
  }
  return [...notices].map(([text, names]) => ({ text, names: [...names].sort() })).sort((a, b) => a.names[0] < b.names[0] ? -1 : a.names[0] > b.names[0] ? 1 : a.text < b.text ? -1 : 1)
}

const escape = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
const link = url => url ? `<a href="${escape(url)}">${escape(url)}</a>` : ''

export function renderNotices({ version, entries, license, originals, notices, tokens, words = desktopWords('zh-cn').notices, runtime = RUNTIMES.electron }) {
  const texts = new Map()
  for (const entry of entries) {
    const text = entry.texts.join('\n\n')
    if (!texts.has(text)) texts.set(text, [])
    texts.get(text).push(entry)
  }
  const anchors = new Map([...texts.keys()].map((text, index) => [text, `license-${index + 1}`]))
  const row = entry => {
    const anchor = anchors.get(entry.texts.join('\n\n')), archive = entry.archive ? `<br>${escape(words.thisVersion)}${link(entry.archive)}` : ''
    return `<tr><td>${escape(entry.name)}</td><td>${escape(entry.version)}</td><td><a href="#${anchor}">${escape(entry.license)}</a></td>`
      + `<td>${link(entry.source)}${archive}</td></tr>`
  }
  const rows = entries.map(row)
  const owned = owners => owners.map(owner => escape(`${owner.name} ${owner.version}`)).join(words.separator)
  const { columns } = words
  const runs = [...Object.entries(runtime.licenses).map(([word, file]) => `<li><a href="${file}">${escape(words[word])}</a></li>`),
    ...runtime.system.map(word => `<li>${escape(words[word])}</li>`)]
  return `<!doctype html>
<html lang="${words.lang}"><head><meta charset="utf-8"><title>${escape(words.title)}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
${tokens}
body{margin:0 auto;padding:var(--spacing-xl);max-width:min(100%,70rem);box-sizing:border-box;background:var(--color-surface);color:var(--color-on-surface);font:var(--text-body-md)/1.6 var(--font-body-md)}
table{width:100%;border-collapse:collapse}
th,td{padding:var(--spacing-sm);border:thin solid var(--color-outline);text-align:left;vertical-align:top;overflow-wrap:anywhere}
td:nth-child(-n+2){white-space:nowrap}
pre{padding:var(--spacing-md);border:thin solid var(--color-outline);border-radius:var(--radius-md);white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--text-label-md)}
a{color:inherit}
</style></head><body>
<h1>${escape(words.heading)}</h1>
<p>${escape(words.intro(version))}</p>
<h2>${escape(words.runtime)}</h2>
<ul>${runs.join('\n')}</ul>
<h2>${escape(words.packages)}</h2>
<table><thead><tr>${[columns.name, columns.version, columns.license, columns.source].map(name => `<th>${escape(name)}</th>`).join('')}</tr></thead><tbody>
${rows.join('\n')}
</tbody></table>
<h2>${escape(words.own)}</h2>
<pre>${escape(license)}</pre>
<h2>${escape(words.originals)}</h2>
${originals.map(({ name, text }) => `<h3>${escape(name)}</h3>\n<pre>${escape(text)}</pre>`).join('\n')}
<h2>${escape(words.sourceNotices)}</h2>
${notices.map(({ names, text }) => `<h3>${escape(names.join(words.separator))}</h3>\n<pre>${escape(text)}</pre>`).join('\n')}
<h2>${escape(words.texts)}</h2>
${[...texts].map(([text, owners]) => `<p id="${anchors.get(text)}">${owned(owners)}</p>\n<pre>${escape(text)}</pre>`).join('\n')}
</body></html>
`
}

// `runtime` names the shell the notices go with (RUNTIMES).
export async function writeNotices(root, files, out, { runtime = 'electron' } = {}) {
  const { entries, problems } = collectNotices(root, bundledPackages(root, files), json(join(root, 'tools/third-party-reviewed.json')))
  if (problems.length) throw new Error(`第三方许可没有核对完：\n${problems.map(line => `- ${line}`).join('\n')}`)
  const originals = readdirSync(join(root, 'licenses')).sort().map(name => ({ name, text: normalize(read(join(root, 'licenses', name))) }))
  const { version } = json(join(root, 'package.json'))
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  await writeFile(join(out, 'packages.json'), JSON.stringify(entries.map(({ texts, ...entry }) => entry), null, 2) + '\n')
  const parts = { version, entries, license: normalize(read(join(root, 'LICENSE'))), originals, notices: sourceNotices(root, files) }
  const tokens = read(join(root, 'src/styles/tokens.css'))
  for (const [name, words] of Object.entries(NOTICE_PAGES)) {
    await writeFile(join(out, name), renderNotices({ ...parts, tokens, words, runtime: RUNTIMES[runtime] }))
  }
  return entries
}

// Reads the finished directory, not the generator's memory: what is missing here
// is missing for the person who installs the app. With `runtime` (a shell in RUNTIMES), the
// runtime's licenses must be there too, and every page must link them.
export function checkNotices(root, directory, { runtime = null } = {}) {
  const problems = [], list = join(directory, 'packages.json'), pages = Object.keys(NOTICE_PAGES)
  if (!existsSync(list) || pages.some(name => !existsSync(join(directory, name)))) return ['缺少第三方许可声明。']
  const lock = json(join(root, 'package-lock.json')).packages, entries = json(list)
  const { version } = json(join(root, 'package.json'))
  if (!entries.length) problems.push('依赖清单是空的。')
  const locked = new Set(Object.entries(lock).filter(([path]) => path).map(([path, entry]) => `${path.split('node_modules/').at(-1)}@${entry.version}`))
  for (const entry of entries) if (!locked.has(`${entry.name}@${entry.version}`)) problems.push(`${entry.name} ${entry.version} 不是锁定的版本。`)
  const originals = ['LICENSE', ...readdirSync(join(root, 'licenses')).map(file => `licenses/${file}`)]
  // Each language's page lists the same; a problem in the English one says which page.
  for (const name of pages) {
    const html = read(join(directory, name)), found = problem => problems.push(name === pages[0] ? problem : `${name}：${problem}`)
    if (!html.includes(escape(NOTICE_PAGES[name].intro(version)))) found(`声明不是 ${version} 版的。`)
    for (const entry of entries) {
      if (!html.includes(`<td>${escape(entry.name)}</td><td>${escape(entry.version)}</td>`)) found(`声明里没有 ${entry.name} ${entry.version}。`)
    }
    for (const file of originals) if (!html.includes(escape(normalize(read(join(root, file)))))) found(`声明里缺少 ${file} 的原文。`)
    for (const file of runtime ? Object.values(RUNTIMES[runtime].licenses) : []) if (!html.includes(`href="${file}"`)) found(`声明里没有链到运行环境的许可 ${file}。`)
  }
  for (const file of runtime ? Object.values(RUNTIMES[runtime].licenses) : []) {
    if (!existsSync(join(directory, file)) || !read(join(directory, file)).trim()) problems.push(`缺少运行环境的许可文件 ${file}。`)
  }
  return problems
}
