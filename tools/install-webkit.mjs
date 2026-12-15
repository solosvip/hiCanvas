// Installs Playwright's WebKit for the checks that run in it (#618); on Linux with the system
// libraries it needs. The cloud workflow calls this in both places that install WebKit.
//
// Some cloud Linux machines start without the Ubuntu archive among apt's sources, only
// Microsoft's, so every library is "Unable to locate package" and the step fails (#648). The
// archive is put back first when apt has none; a machine that has one is left as it is.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// `apt-cache policy` lists each source it read, e.g.
// " 500 http://us-west-2.ec2.archive.ubuntu.com/ubuntu resolute/main amd64 Packages",
// each followed by its release line. Most cloud machines name Azure's copy of the archive
// through a mirror list ("mirror+file:/etc/apt/apt-mirrors.txt"), so its address is not shown;
// its release line still says the source is Ubuntu ("o=Ubuntu"). Missing that put the slow
// archive.ubuntu.com back beside it, and the libraries came from there (#679).
export const hasUbuntuArchive = policy => /\/\/[\w.-]+\.ubuntu\.com\/ubuntu(-ports)?[\s/]/.test(policy) ||
  /^\s+release\s(?:\S*,)?o=Ubuntu(?:,|\s|$)/m.test(policy)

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
  const linux = process.platform === 'linux'
  if (linux) {
    timed('更新软件源列表', () => execFileSync('sudo', ['apt-get', 'update', '-qq'], { stdio: 'inherit' }))
    if (hasUbuntuArchive(execFileSync('apt-cache', ['policy'], { encoding: 'utf8' }))) console.log('apt 的源里有 Ubuntu 软件源，照用')
    else {
      const source = archiveSource(codenameOf(readFileSync('/etc/os-release', 'utf8')))
      console.log('apt 的源里没有 Ubuntu 软件源，补上 archive.ubuntu.com（#648）')
      execFileSync('sudo', ['tee', '/etc/apt/sources.list.d/hicanvas-ubuntu.sources'], { input: source, stdio: ['pipe', 'ignore', 'inherit'] })
    }
  }
  // Playwright updates apt's lists again before it installs the libraries.
  timed(linux ? '装系统库和 WebKit' : '装 WebKit', () => execFileSync(process.execPath, playwrightArgs(linux), { stdio: 'inherit' }))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
