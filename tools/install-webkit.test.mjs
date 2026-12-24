import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { allThere, archiveSource, codenameOf, hasUbuntuArchive, installedFiles, newDebs, playwrightArgs, putBack, unusedSources } from './install-webkit.mjs'

// Trimmed `apt-cache policy` from two machines of the same cloud run (#648): one that installed
// WebKit, and one that had only Microsoft's source and found no library.
const passing = `Package files:
 100 /var/lib/dpkg/status
     release a=now
 500 https://packages.microsoft.com/ubuntu/26.04/prod resolute/main amd64 Packages
     release o=microsoft-ubuntu-resolute-prod resolute,a=resolute,n=resolute,l=microsoft-ubuntu-resolute-prod resolute,c=main,b=amd64
 500 http://us-west-2.ec2.archive.ubuntu.com/ubuntu resolute-security/main amd64 Packages
     release v=26.04,o=Ubuntu,a=resolute-security,n=resolute,l=Ubuntu,c=main,b=amd64
Pinned packages:
`
const failing = `Package files:
 100 /var/lib/dpkg/status
     release a=now
 500 https://packages.microsoft.com/ubuntu/26.04/prod resolute/main amd64 Packages
     release o=microsoft-ubuntu-resolute-prod resolute,a=resolute,n=resolute,l=microsoft-ubuntu-resolute-prod resolute,c=main,b=amd64
Pinned packages:
`

// Most cloud machines name Azure's copy of the archive through a mirror list, not by its address
// (#679): apt-cache policy shows the list's file, and the release line says the source is Ubuntu.
// Taking it for a missing archive put the slow archive.ubuntu.com back beside it, and apt then
// fetched the 190 MB of libraries from there, past the shard's 10 minutes.
const mirrored = `Package files:
 100 /var/lib/dpkg/status
     release a=now
 500 https://packages.microsoft.com/ubuntu/26.04/prod resolute/main amd64 Packages
     release o=microsoft-ubuntu-resolute-prod resolute,a=resolute,n=resolute,l=microsoft-ubuntu-resolute-prod resolute,c=main,b=amd64
 500 mirror+file:/etc/apt/apt-mirrors.txt resolute-security/main amd64 Packages
     release v=26.04,o=Ubuntu,a=resolute-security,n=resolute,l=Ubuntu,c=main,b=amd64
 500 mirror+file:/etc/apt/apt-mirrors.txt resolute/universe amd64 Packages
     release v=26.04,o=Ubuntu,a=resolute,n=resolute,l=Ubuntu,c=universe,b=amd64
Pinned packages:
`

test('a machine with the archive behind a mirror list is left as it is (#679)', () => {
  assert.equal(hasUbuntuArchive(mirrored), true)
  // Only a release that says it is Ubuntu counts, not one whose name begins so.
  assert.equal(hasUbuntuArchive(' 500 mirror+file:/etc/apt/other.txt resolute/main amd64 Packages\n     release o=UbuntuLike,a=resolute,c=main'), false)
})

test('a machine with the Ubuntu archive is left as it is', () => {
  assert.equal(hasUbuntuArchive(passing), true)
  assert.equal(hasUbuntuArchive(' 500 http://archive.ubuntu.com/ubuntu resolute/universe amd64 Packages'), true)
  assert.equal(hasUbuntuArchive(' 500 http://ports.ubuntu.com/ubuntu-ports resolute/main arm64 Packages'), true)
})

test('a machine with only Microsoft\'s source gets the archive back', () => {
  assert.equal(hasUbuntuArchive(failing), false)
  // A name that only looks like the archive is not one.
  assert.equal(hasUbuntuArchive(' 500 https://example.com/ubuntu.com/ubuntu resolute/main amd64 Packages'), false)
  assert.equal(hasUbuntuArchive(''), false)
})

test('the source put back names the release, its updates and its security fixes', () => {
  const source = archiveSource('resolute')
  assert.match(source, /^Types: deb$/m)
  assert.match(source, /^URIs: http:\/\/archive\.ubuntu\.com\/ubuntu$/m)
  assert.match(source, /^Suites: resolute resolute-updates resolute-security$/m)
  // Universe holds most of what WebKit needs (fonts, gstreamer plugins).
  assert.match(source, /^Components: main universe restricted multiverse$/m)
  assert.match(source, /^Signed-By: \/usr\/share\/keyrings\/ubuntu-archive-keyring\.gpg$/m)
  assert.throws(() => archiveSource(undefined), /不认识/)
  assert.throws(() => archiveSource('resolute; rm -rf /'), /不认识/)
})

test('the release name is read from os-release', () => {
  assert.equal(codenameOf('NAME="Ubuntu"\nVERSION_ID="26.04"\nVERSION_CODENAME=resolute\nID=ubuntu\n'), 'resolute')
  assert.equal(codenameOf('VERSION_CODENAME="resolute"\n'), 'resolute')
  assert.equal(codenameOf('NAME="Ubuntu"\n'), undefined)
})

test('Linux installs WebKit with the system libraries it needs, the Mac WebKit alone', () => {
  assert.deepEqual(playwrightArgs(true), ['node_modules/playwright-core/cli.js', 'install', '--with-deps', 'webkit'])
  assert.deepEqual(playwrightArgs(false), ['node_modules/playwright-core/cli.js', 'install', 'webkit'])
})

test('only packages not kept yet are added to the cloud cache (#679)', () => {
  const archive = ['lock', 'partial', 'libwoff1_1.0.2-2build1_amd64.deb', 'libgtk-4-1_4.20.1-1_amd64.deb', 'fonts-noto-color-emoji_2.047-1_all.deb']
  const kept = ['libwoff1_1.0.2-2build1_amd64.deb']
  assert.deepEqual(newDebs(archive, kept), ['libgtk-4-1_4.20.1-1_amd64.deb', 'fonts-noto-color-emoji_2.047-1_all.deb'])
  assert.deepEqual(newDebs(['lock', 'partial'], []), [])
  assert.deepEqual(newDebs(kept, kept), [])
})

test('Microsoft\'s own sources are put aside before apt reads them; Ubuntu\'s and the rest stay (#679)', () => {
  const files = [
    { name: 'microsoft-prod.list', text: 'deb [arch=amd64,arm64,armhf] https://packages.microsoft.com/ubuntu/26.04/prod resolute main\n' },
    { name: 'azure-cli.sources', text: 'Types: deb\nURIs: https://packages.microsoft.com/repos/azure-cli/\nSuites: resolute\n' },
    { name: 'ubuntu.sources', text: 'Types: deb\nURIs: http://azure.archive.ubuntu.com/ubuntu/\nSuites: resolute resolute-updates\n' },
    { name: 'mirrors.sources', text: 'Types: deb\nURIs: mirror+file:/etc/apt/apt-mirrors.txt\nSuites: resolute\n' },
    { name: 'both.list', text: 'deb https://packages.microsoft.com/ubuntu/26.04/prod resolute main\ndeb http://archive.ubuntu.com/ubuntu resolute main\n' },
    { name: 'microsoft-prod.list.save', text: 'deb https://packages.microsoft.com/ubuntu/26.04/prod resolute main\n' },
    { name: 'hicanvas-ubuntu.sources', text: archiveSource('resolute') },
  ]
  assert.deepEqual(unusedSources(files), ['microsoft-prod.list', 'azure-cli.sources'])
  assert.deepEqual(unusedSources([]), [])
})

test('the archive holds what installing wrote, links and folders too, whatever date a file has, but nothing never opened (#883, #918)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-installed-')), at = name => join(folder, name)
  try {
    for (const dir of ['usr', 'usr/lib', 'usr/local', 'browser', 'browser/minibrowser-gtk', 'elsewhere']) mkdirSync(at(dir))
    writeFileSync(at('usr/lib/old.so'), 'old')
    writeFileSync(at('usr/lib/upgraded.so'), 'first')
    await wait(50)
    writeFileSync(at('before'), '')
    await wait(50)
    writeFileSync(at('usr/lib/libgtk.so.1.2'), 'new')
    // dpkg keeps the date in the package, here long before the machine started.
    utimesSync(at('usr/lib/libgtk.so.1.2'), new Date('2026-01-02'), new Date('2026-01-02'))
    symlinkSync('libgtk.so.1.2', at('usr/lib/libgtk.so'))
    writeFileSync(at('usr/lib/upgraded.so'), 'second')
    writeFileSync(at('browser/MiniBrowser'), 'new')
    writeFileSync(at('elsewhere/log'), 'new')
    writeFileSync(at('usr/local/tool'), 'new')
    writeFileSync(at('usr/lib/libdnnl.so.3'), 'new')
    writeFileSync(at('browser/minibrowser-gtk/MiniBrowser'), 'new')
    const never = [at('usr/local'), '*/minibrowser-gtk', at('usr/lib/libdnnl.so*')]
    const found = execFileSync('find', installedFiles(at('before'), [at('usr'), at('browser')], never), { encoding: 'utf8' })
    const names = found.split('\0').filter(Boolean).map(name => name.slice(folder.length + 1))
    assert.deepEqual(names.sort(), ['browser', 'browser/MiniBrowser', 'usr/lib', 'usr/lib/libgtk.so', 'usr/lib/libgtk.so.1.2', 'usr/lib/upgraded.so'])
  } finally { rmSync(folder, { recursive: true, force: true }) }
})

test('what was kept counts only when all the browser needs is there: missing, broken or lacking something, everything is installed (#906, #918)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hicanvas-kept-')), asked = [], whole = ({ linux }) => asked.push(linux) > 0, unpack = file => asked.push(file)
  try {
    assert.equal(putBack({ linux: true, dir: undefined, unpack, whole }), false)
    assert.equal(putBack({ linux: true, dir, unpack, whole }), false)
    assert.deepEqual(asked, [])
    writeFileSync(join(dir, 'webkit.tar.zst'), 'kept')
    assert.equal(putBack({ linux: true, dir, unpack, whole }), true)
    assert.deepEqual(asked, [join(dir, 'webkit.tar.zst'), true])
    assert.equal(putBack({ linux: true, dir, unpack, whole: () => false }), false)
    assert.equal(putBack({ linux: true, dir, unpack() { throw new Error('cut short') }, whole }), false)
    // A Mac has nothing to unpack: the cache puts the browser's folder where it is looked for.
    assert.equal(putBack({ linux: false, unpack() { throw new Error('nothing to unpack') }, whole }), true)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('the browser is all there when its folder is whole and, on Linux, the loader finds every library it is linked with (#918)', () => {
  const cache = mkdtempSync(join(tmpdir(), 'hicanvas-browser-')), browser = join(cache, 'webkit-2388'), own = join(browser, 'minibrowser-wpe')
  const lines = 'libbacktrace.so.0 => /browser/sys/lib/libbacktrace.so.0 (0x1)\nlibwoff2dec.so.1 => ', asked = []
  const loader = found => (...given) => { asked.push(given); return found }
  const all = loader(`${lines}/usr/lib/libwoff2dec.so.1 (0x2)\n`)
  try {
    assert.equal(allThere({ linux: false, cache: join(cache, 'none') }), false)
    mkdirSync(join(own, 'lib'), { recursive: true })
    assert.equal(allThere({ linux: false, cache }), false, 'Playwright had not finished with it')
    writeFileSync(join(browser, 'INSTALLATION_COMPLETE'), '')
    assert.equal(allThere({ linux: false, cache }), true)
    assert.equal(allThere({ linux: true, cache, loader: all }), false, 'the browser itself is missing')
    writeFileSync(join(own, 'lib/libWPEWebKit-2.0.so.1'), '')
    assert.deepEqual(asked, [])
    assert.equal(allThere({ linux: true, cache, loader: all }), true)
    assert.deepEqual(asked, [[join(own, 'lib/libWPEWebKit-2.0.so.1'), `${join(own, 'lib')}:${join(own, 'sys/lib')}`]])
    assert.equal(allThere({ linux: true, cache, loader: loader(`${lines}not found\n`) }), false)
    assert.equal(allThere({ linux: true, cache, loader: loader('') }), false, 'the loader said nothing')
  } finally { rmSync(cache, { recursive: true, force: true }) }
})
