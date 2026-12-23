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
// WEBKIT_ARCHIVE names, for machines of the very same image: put back, it takes seconds.
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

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
// Their own dates say nothing, as dpkg keeps the ones they were packed with.
export const installedFiles = (since, folders) => [...folders, '-cnewer', since, '(', '-type', 'f', '-o', '-type', 'l', ')', '-print0']
// Where the libraries, their settings, the fonts' index and the browser go.
const installedIn = () => ['/etc', '/usr', '/var/cache/fontconfig', join(homedir(), '.cache/ms-playwright')]
const packed = dir => join(dir, 'webkit.tar.zst')
const tar = (...args) => ['tar', '--use-compress-program=zstd -T0', '--absolute-names', ...args]

function pack(dir, since) {
  const files = execFileSync('sudo', ['find', ...installedFiles(since, installedIn())], { maxBuffer: 64 * 1024 * 1024 })
  const all = tar('--null', '--no-recursion', '--files-from=-', '--create', '--file', packed(dir))
  execFileSync('sudo', all, { input: files, stdio: ['pipe', 'inherit', 'inherit'] })
}

// Whether the browser opens from the archive put back: one that is missing something is as good as none, and
// everything is installed as if there were no archive.
function unpack(dir) {
  if (!existsSync(packed(dir))) return false
  try { execFileSync('sudo', tar('--extract', '--file', packed(dir)), { stdio: 'inherit' }) } catch { return false }
  const open = "require('playwright-core').webkit.launch().then(browser => browser.close())"
  return spawnSync(process.execPath, ['-e', open], { stdio: 'inherit', timeout: 60000 }).status === 0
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
  if (archive) {
    if (timed('解开上次装好的', () => unpack(archive))) return
    mkdirSync(archive, { recursive: true })
  }
  const since = archive && join(archive, 'before')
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
  if (archive) timed('打包装好的', () => pack(archive, since))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
