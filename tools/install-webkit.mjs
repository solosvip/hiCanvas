// Installs Playwright's WebKit for the checks that run in it (#618); on Linux with the system
// libraries it needs. The cloud workflow calls this in both places that install WebKit.
//
// Some cloud Linux machines start without the Ubuntu archive among apt's sources, only
// Microsoft's, so every library is "Unable to locate package" and the step fails (#648). The
// archive is put back first when apt has none; a machine that has one is left as it is.
//
// On Linux the libraries are 190 MB of packages, downloaded on every machine from a mirror whose
// speed went from 13 seconds to past the shard's 10 minutes in one run (#679). So the workflow keeps
// them between runs: it restores the folder WEBKIT_DEB_CACHE names before this runs and saves it
// after. apt takes a package it already has from its archive folder and downloads only what changed.
//
// Unpacking and setting up the 190 packages still takes each machine 20 seconds to two minutes (#883).
// So what the installation put on a machine, the browser included, is kept as one archive in the folder
// WEBKIT_ARCHIVE names, for machines of the very same image: put back, it takes a second. The browser is opened
// once before it is packed, so that what its libraries find out as they start comes along (#906), and one that does not
// open is not kept.
//   node tools/install-webkit.mjs           installs it, and packs it where WEBKIT_ARCHIVE names a folder: the step's
//                                           output `kept` says whether there is something to keep
//   node tools/install-webkit.mjs --back    puts back what was kept, beside the machine's other preparations: the step's
//                                           output `ready` says whether all the browser needs is there (#906)
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { browserCache, launchWebKit } from './webkit-page.mjs'

const here = fileURLToPath(import.meta.url)
const APT_ARCHIVE = '/var/cache/apt/archives'

// `apt-cache policy` lists each source it read, e.g.
// " 500 http://us-west-2.ec2.archive.ubuntu.com/ubuntu resolute/main amd64 Packages",
// each followed by its release line. Most cloud machines name Azure's copy of the archive
// through a mirror list ("mirror+file:/etc/apt/apt-mirrors.txt"), so its address is not shown;
// its release line still says the source is Ubuntu ("o=Ubuntu"). Missing that put the slow
// archive.ubuntu.com back beside it, and the libraries came from there (#679).
export const hasUbuntuArchive = policy => /\/\/[\w.-]+\.ubuntu\.com\/ubuntu(-ports)?[\s/]/.test(policy) ||
  /^\s+release\s(?:\S*,)?o=Ubuntu(?:,|\s|$)/m.test(policy)

// The cloud machines come with Microsoft's own source (packages.microsoft.com), of no use here; yet
// when it answers 403, apt-get update fails, ours and the one Playwright runs before the libraries,
// and the shard with it (#679, twice in one day). Its files are put aside before apt reads them
// (apt reads only those ending .list or .sources); one that also names an Ubuntu source is left.
const UBUNTU = /\/\/[\w.-]*ubuntu\.com\/ubuntu|apt-mirrors/
export const unusedSources = files => files
  .filter(({ name, text }) => /\.(list|sources)$/.test(name) && /packages\.microsoft\.com/.test(text) && !UBUNTU.test(text))
  .map(({ name }) => name)

const SOURCES = '/etc/apt/sources.list.d'
function setAsideUnused() {
  const names = readdirSync(SOURCES, { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)
  const aside = unusedSources(names.map(name => ({ name, text: readFileSync(join(SOURCES, name), 'utf8') })))
  for (const name of aside) execFileSync('sudo', ['mv', join(SOURCES, name), join(SOURCES, `${name}.hicanvas-off`)], { stdio: 'inherit' })
  console.log(aside.length ? `停用用不上的微软软件源：${aside.join('、')}` : '没有要停用的微软软件源')
}

// The cloud machines are x86, which the main archive serves.
export function archiveSource(codename) {
  if (!/^[a-z]+$/.test(codename || '')) throw new Error(`不认识的 Ubuntu 代号：${codename}`)
  return [
    'Types: deb',
    'URIs: http://archive.ubuntu.com/ubuntu',
    `Suites: ${codename} ${codename}-updates ${codename}-security`,
    'Components: main universe restricted multiverse',
    'Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg',
    '',
  ].join('\n')
}

// On Linux the system libraries WebKit needs come with it; the Mac has them.
export const playwrightArgs = linux => ['node_modules/playwright-core/cli.js', 'install', ...(linux ? ['--with-deps'] : []), 'webkit']

export const codenameOf = osRelease => /^VERSION_CODENAME=(.*)$/m.exec(osRelease)?.[1].replace(/"/g, '')

// The packages in apt's archive folder that the cache does not hold yet.
export const newDebs = (archive, kept) => archive.filter(name => name.endsWith('.deb') && !kept.includes(name))

// Kept packages go back where apt looks before downloading; apt is told to leave what it downloads there.
function restoreDebs(dir) {
  execFileSync('sudo', ['tee', '/etc/apt/apt.conf.d/99hicanvas-keep-debs'], {
    input: 'APT::Keep-Downloaded-Packages "true";\nBinary::apt::APT::Keep-Downloaded-Packages "true";\n',
    stdio: ['pipe', 'ignore', 'inherit'],
  })
  const debs = existsSync(dir) ? readdirSync(dir).filter(name => name.endsWith('.deb')) : []
  console.log(`缓存里有 ${debs.length} 个系统库安装包`)
  if (debs.length) execFileSync('sudo', ['cp', ...debs.map(name => join(dir, name)), APT_ARCHIVE], { stdio: 'inherit' })
}

function keepDebs(dir) {
  mkdirSync(dir, { recursive: true })
  const fresh = newDebs(readdirSync(APT_ARCHIVE), readdirSync(dir))
  for (const name of fresh) copyFileSync(join(APT_ARCHIVE, name), join(dir, name))
  console.log(`存下 ${fresh.length} 个新的系统库安装包`)
}

// The files an installation wrote under `folders`, for find: those whose entry changed after `since` was written.
// Their own dates say nothing, as dpkg keeps the ones they were packed with. The folders they are in come along by
// themselves, for their dates: the fonts' index holds only while a folder of fonts has the one it was made at (#906).
// `never`: what is passed over, by its path.
export const installedFiles = (since, folders, never = unused) => {
  const passed = never.flatMap((path, i) => [...(i ? ['-o'] : []), '-path', path])
  const kinds = ['f', 'l', 'd'].flatMap((kind, i) => [...(i ? ['-o'] : []), '-type', kind])
  return [...folders, '(', ...passed, ')', '-prune', '-o', '-cnewer', since, '(', ...kinds, ')', '-print0']
}
// No package writes in /usr/local, where a cloud machine has large tools of its own. The browser's other build, for a
// screen, and what a plugin that recognises things in pictures brings are never opened: a third of the whole, which
// every machine fetched and unpacked (#918).
const unused = ['/usr/local', '*/minibrowser-gtk', '/usr/lib/*/libdnnl.so*', '/usr/lib/*/libonnxruntime*']
// Where the libraries, their settings, the fonts' index, the browser and what it keeps beside itself go.
const installedIn = () => ['/etc', '/usr', '/var/cache/fontconfig', join(homedir(), '.cache')]
const packed = dir => join(dir, 'webkit.tar.zst')
const tar = (zstd, ...args) => ['tar', `--use-compress-program=${zstd}`, '--absolute-names', ...args]

function packInto(dir, since) {
  const files = timed('找出装了哪些文件', () => execFileSync('sudo', ['find', ...installedFiles(since, installedIn())], { maxBuffer: 64 * 1024 * 1024 }))
  // One machine packs it, for a new image, and all others fetch it: a third smaller in eight seconds instead of one (#918).
  const all = tar('zstd -T0 -12 --long=27', '--null', '--no-recursion', '--files-from=-', '--create', '--file', packed(dir))
  execFileSync('sudo', all, { input: files, stdio: ['pipe', 'inherit', 'inherit'] })
}

// Opens the browser as a check does, with words in the system's fonts and a video: its libraries look up what the
// machine has, and keep it beside the browser (webkit-page.mjs).
async function open() {
  const browser = await launchWebKit()
  try {
    const page = await browser.newPage()
    const words = ['system-ui', 'serif', 'monospace', 'cursive'].map(font => `<p style="font-family:${font}">Aa 天あｱ한😀。<b>Bb</b> <i>Ii</i></p>`)
    await page.setContent(`${words.join('')}<video controls></video>`)
    await page.evaluate(() => document.querySelector('video').canPlayType('video/mp4; codecs="avc1.42E01E"'))
    await page.screenshot()
  } finally { await browser.close() }
}
const opens = () => spawnSync(process.execPath, [here, '--open'], { stdio: 'inherit', timeout: 60000 }).status === 0

// Whether all the browser needs is there: itself, and on Linux every library it is linked with, as the system's own
// loader finds them. Opened to see (#906), it cost every machine a second or two while that built the checks' pages (#918).
const linkedWith = (library, own) => spawnSync('ldd', [library], { env: { ...process.env, LD_LIBRARY_PATH: own }, encoding: 'utf8' }).stdout
export function allThere({ linux, cache = browserCache(), loader = linkedWith }) {
  const whole = name => /^webkit\w*-\d+$/.test(name) && existsSync(join(cache, name, 'INSTALLATION_COMPLETE'))
  const folder = existsSync(cache) && readdirSync(cache).find(whole)
  if (!folder || !linux) return Boolean(folder)
  const own = ['lib', 'sys/lib'].map(name => join(cache, folder, 'minibrowser-wpe', name))
  const library = existsSync(own[0]) && readdirSync(own[0]).find(name => /^libWPEWebKit-[\d.]+\.so\.\d+$/.test(name))
  const found = library ? loader(join(own[0], library), own.join(':')) : ''
  return found.includes('=>') && !found.includes('not found')
}

// One that is missing something is as good as none, and everything is installed as if nothing had been. On a Mac the
// browser's own folder is kept, and is in its place already.
const extract = file => execFileSync('sudo', tar('zstd', '--extract', '--file', file), { stdio: 'inherit' })
export function putBack({ linux, dir, unpack = extract, whole = allThere }) {
  if (linux) {
    if (!dir || !existsSync(packed(dir))) return false
    try { unpack(packed(dir)) } catch { return false }
  }
  return whole({ linux })
}

// Each part's seconds go in the log, so a slow install shows which part was slow (#679).
function timed(name, work) {
  const start = Date.now()
  try {
    return work()
  } finally {
    console.log(`安装 WebKit，${name}：${Math.round((Date.now() - start) / 1000)} 秒`)
  }
}

function main() {
  const linux = process.platform === 'linux', archive = linux && process.env.WEBKIT_ARCHIVE
  const say = output => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${output}\n`) }
  if (process.argv[2] === '--back') {
    const ready = timed('放回上次装好的', () => putBack({ linux, dir: archive }))
    if (!ready) console.log('上次装好的缺东西，要重装')
    return say(`ready=${ready}`)
  }
  // One that was put back and lacked something is not packed again: GitHub keeps the first under a name.
  const pack = archive && !existsSync(packed(archive))
  if (pack) mkdirSync(archive, { recursive: true })
  const since = pack && join(archive, 'before')
  if (since) writeFileSync(since, '')
  if (linux) {
    timed('停用用不上的软件源', setAsideUnused)
    timed('更新软件源列表', () => execFileSync('sudo', ['apt-get', 'update', '-qq'], { stdio: 'inherit' }))
    if (hasUbuntuArchive(execFileSync('apt-cache', ['policy'], { encoding: 'utf8' }))) console.log('apt 的源里有 Ubuntu 软件源，照用')
    else {
      const source = archiveSource(codenameOf(readFileSync('/etc/os-release', 'utf8')))
      console.log('apt 的源里没有 Ubuntu 软件源，补上 archive.ubuntu.com（#648）')
      execFileSync('sudo', ['tee', '/etc/apt/sources.list.d/hicanvas-ubuntu.sources'], { input: source, stdio: ['pipe', 'ignore', 'inherit'] })
    }
  }
  const debCache = linux && process.env.WEBKIT_DEB_CACHE
  if (debCache) timed('放回缓存的系统库', () => restoreDebs(debCache))
  // Playwright updates apt's lists again before it installs the libraries.
  timed(linux ? '装系统库和 WebKit' : '装 WebKit', () => execFileSync(process.execPath, playwrightArgs(linux), { stdio: 'inherit' }))
  if (debCache) timed('存下系统库', () => keepDebs(debCache))
  const kept = linux ? pack && timed('打开一次', opens) : Boolean(process.env.WEBKIT_ARCHIVE)
  if (pack && kept) timed('打包装好的', () => packInto(archive, since))
  say(`kept=${Boolean(kept)}`)
}

if (process.argv[1] === here) {
  if (process.argv[2] === '--open') await open()
  else main()
}
