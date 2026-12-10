import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { archiveSource, codenameOf, hasUbuntuArchive, playwrightArgs } from './install-webkit.mjs'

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
