import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { bundledFiles, bundledPackages, packageDirectory, readWebFiles, recordWebFiles } from './bundled-packages.mjs'
import { checkNotices, collectNotices, sourceNotices, sourceUrl, writeNotices } from './third-party-notices.mjs'

const MIT = 'MIT License\n\nCopyright (c) Example <a@b>'
async function project(t, packages = { plain: {} }) {
  const root = await mkdtemp(join(tmpdir(), 'hicanvas-notices-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const put = async (path, text) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), typeof text === 'string' ? text : JSON.stringify(text)) }
  const lock = { '': {} }
  for (const [name, { version = '1.0.0', license = 'MIT', text = MIT, repository = `example/${name}`, locked = version, path = `node_modules/${name}` } = {}] of Object.entries(packages)) {
    await put(`${path}/package.json`, { name, version, license, repository })
    if (text) await put(`${path}/LICENSE`, text)
    await put(`${path}/index.js`, 'export {}')
    lock[path] = { version: locked, resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz` }
  }
  await put('package.json', { name: 'hicanvas', version: '9.9.9' }); await put('package-lock.json', { packages: lock })
  await put('LICENSE', 'own license'); await put('licenses/font.txt', 'font license & <terms>'); await put('src/styles/tokens.css', ':root{}')
  const directories = Object.keys(lock).filter(Boolean)
  return { root, put, directories, files: directories.map(directory => join(root, directory, 'index.js')), collect: reviewed => collectNotices(root, directories, reviewed), review: reviewed => put('tools/third-party-reviewed.json', reviewed) }
}
const suggested = problems => JSON.parse(`{${problems.map(line => /登记：(.+)$/.exec(line)[1]).join(',')}}`)

test('认得嵌套包、带范围的包名和打包器的虚拟路径；项目自己的文件和目录外的文件不算', async t => {
  assert.equal(packageDirectory('/p', '/p/node_modules/a/lib/x.js'), 'node_modules/a')
  assert.equal(packageDirectory('/p', 'node_modules/@s/a/x.js'), 'node_modules/@s/a')
  assert.equal(packageDirectory('/p', '/p/node_modules/a/node_modules/@s/b/x.js'), 'node_modules/a/node_modules/@s/b')
  assert.equal(packageDirectory('/p', '\0/p/node_modules/a/x.js?commonjs-module'), 'node_modules/a')
  for (const file of ['/p/src/x.js', '/other/node_modules/a/x.js', '/p/node_modules/a', '\0vite/preload-helper']) assert.equal(packageDirectory('/p', file), null)
  const { root } = await project(t)
  assert.deepEqual(bundledFiles(root, ['\0' + join(root, 'node_modules/plain/a.js') + '?commonjs-module', join(root, 'node_modules/plain/a.js')]), ['node_modules/plain/a.js'])
  assert.deepEqual(bundledPackages(root, [join(root, 'node_modules/plain/a.js'), join(root, 'node_modules/plain/b.js'), join(root, 'node_modules/.vite/x.js'), join(root, 'src/x.js')]), ['node_modules/plain'])
})

test('网页打包记下加载过的模块和样式引用；没有清单或版本不对就拒绝，不拿旧清单充数', async t => {
  const { root, put } = await project(t, { plain: {}, styles: {} })
  assert.throws(() => readWebFiles(root), /先运行 npm run build/)
  const plugin = recordWebFiles(root)
  assert.equal(plugin.apply, 'build')
  await plugin.generateBundle.call({ getModuleIds: () => [join(root, 'node_modules/plain/a.js'), join(root, 'src/a.js')].values(), getWatchFiles: () => [join(root, 'node_modules/styles/a.css')] })
  assert.deepEqual(readWebFiles(root), ['node_modules/plain/a.js', 'node_modules/styles/a.css'])
  await put('package.json', { name: 'hicanvas', version: '10.0.0' })
  assert.throws(() => readWebFiles(root), /不是这个版本的/)
})

test('没核对过的包报红，并给出登记行；照着登记后通过', async t => {
  const { collect } = await project(t, { plain: {}, '@s/second': { license: 'ISC', text: 'ISC text', repository: 'example/second' } })
  const { problems } = collect({})
  assert.equal(problems.length, 2)
  for (const line of problems) assert.match(line, /许可还没核对过/)
  assert.deepEqual(collect(suggested(problems)).problems, [])
})

test('许可声明变了、原文变了、版本和锁定的不一致、没有原文、没有源码地址，逐样报红', async t => {
  const base = await project(t), reviewed = suggested(base.collect({}).problems)
  const only = async (options, pattern, list = reviewed) => {
    const { problems } = (await project(t, { plain: options })).collect(list)
    assert.equal(problems.length, 1, JSON.stringify(problems)); assert.match(problems[0], pattern)
  }
  await only({ license: 'GPL-3.0' }, /声明的许可 GPL-3\.0 和核对过的 MIT 不同/)
  await only({ text: `${MIT}\nAnd one more condition.` }, /许可原文和核对时不同/)
  await only({ locked: '1.0.1' }, /和 package-lock\.json 锁定的 1\.0\.1 不一致/)
  await only({ text: '' }, /没有许可原文/)
  await only({ repository: null }, /找不到源码地址/)
  // Line endings and a byte order mark are not a different license.
  assert.deepEqual((await project(t, { plain: { text: `\uFEFF${MIT.replaceAll('\n', '\r\n')}\r\n` } })).collect(reviewed).problems, [])
})

test('包里没有原文时用核对表指明的原文；两处写法的许可字段都认', async t => {
  const f = await project(t, { plain: { text: '', license: undefined } })
  const manifest = JSON.parse(await readFile(join(f.root, 'node_modules/plain/package.json'), 'utf8'))
  await f.put('node_modules/plain/package.json', { ...manifest, license: undefined })
  const [problem] = f.collect({ plain: { license: 'MIT', text: 'licenses/font.txt', hash: '' } }).problems
  const hash = /hash 改为 (\w+)/.exec(problem)[1], result = f.collect({ plain: { license: 'MIT', text: 'licenses/font.txt', hash } })
  assert.deepEqual(result.problems, []); assert.deepEqual(result.entries[0].texts, ['font license & <terms>'])
  // A file that only links to the license is kept, with the full text after it.
  await f.put('node_modules/plain/LICENSE', 'see elsewhere')
  assert.deepEqual(f.collect({ plain: { license: 'MIT', text: 'licenses/font.txt', hash } }).entries[0].texts, ['see elsewhere', 'font license & <terms>'])
  await rm(join(f.root, 'node_modules/plain/LICENSE'))
  await f.put('node_modules/plain/package.json', { ...manifest, license: { type: 'MIT' } })
  assert.deepEqual(f.collect({ plain: { license: 'MIT', text: 'licenses/font.txt', hash } }).problems, [])
})

test('包里预先打进别人代码的，按核对表把那些包也列出来并同样核对', async t => {
  const f = await project(t, { host: {}, inner: {}, deepest: { text: '' } }), only = ['node_modules/host']
  const reviewed = suggested(collectNotices(f.root, ['node_modules/host', 'node_modules/inner'], {}).problems)
  reviewed.host.embeds = ['inner']
  assert.deepEqual(collectNotices(f.root, only, reviewed).entries.map(entry => entry.name), ['host', 'inner'])
  reviewed.inner.embeds = ['deepest']
  assert.match(collectNotices(f.root, only, reviewed).problems.join(), /deepest 1\.0\.0：包里没有许可原文/)
  delete reviewed.inner
  assert.match(collectNotices(f.root, only, reviewed).problems.join(), /inner 1\.0\.0：许可还没核对过/)
})

test('声明写法不标准的包用核对过的名称显示，声明一变仍然报红', async t => {
  const f = await project(t, { plain: { license: 'SEE LICENSE IN LICENSE.md' } }), { plain } = suggested(f.collect({}).problems)
  const reviewed = { plain: { ...plain, declared: plain.license, license: 'MIT' } }
  assert.deepEqual(f.collect(reviewed).problems, []); assert.equal(f.collect(reviewed).entries[0].license, 'MIT')
  await f.put('node_modules/plain/package.json', { name: 'plain', version: '1.0.0', license: 'GPL-3.0', repository: 'a/b' })
  assert.match(f.collect(reviewed).problems.join(), /声明的许可 GPL-3\.0 和核对过的 SEE LICENSE IN LICENSE\.md 不同/)
})

test('包的源码里带的别人的声明逐条保留，相同的只放一次，普通注释和没打进去的文件不收', async t => {
  const { root, put } = await project(t, { plain: {}, second: {} })
  await put('node_modules/plain/a.js', '/*!\n * MIT License\n * Copyright (c) 2016 Someone\n */\nexport const a = 1 /* ordinary note on copyright information in fonts */\n// Copyright 2017 Other\n// second line\nlet b\n')
  await put('node_modules/second/a.mjs', '/*! MIT License\n Copyright (c) 2016 Someone */')
  await put('node_modules/second/b.css', '/* Licensed under MIT by Third */\n//# sourceMappingURL=x.css.map\n')
  await put('node_modules/second/unused.js', '/* Copyright (c) Unused */')
  await put('src/own.js', '/* Copyright (c) Own */')
  const found = sourceNotices(root, ['node_modules/plain/a.js', 'node_modules/plain/a.js', 'node_modules/second/b.css', 'src/own.js'].map(path => join(root, path)))
  assert.deepEqual(found.map(({ names, text }) => [names.join(), text]), [
    ['plain', 'Copyright 2017 Other\nsecond line'], ['plain', 'MIT License\nCopyright (c) 2016 Someone'], ['second', 'Licensed under MIT by Third'],
  ])
  assert.deepEqual(sourceNotices(root, ['node_modules/plain/a.js', 'node_modules/second/a.mjs']).find(({ text }) => /2016/.test(text)).names, ['plain', 'second'])
})

test('MPL 的包必须写明这个版本的源码地址，升级后地址跟着换', async t => {
  const f = await project(t, { media: { license: 'MPL-2.0' } }), [first] = f.collect({}).problems.filter(line => /登记/.test(line))
  const reviewed = suggested([first])
  assert.match(f.collect(reviewed).problems.join(), /要求写明这个版本的源码地址/)
  reviewed.media.source = 'https://github.com/example/media/tree/v{version}'
  assert.deepEqual(f.collect(reviewed).problems, [])
  const next = await project(t, { media: { license: 'MPL-2.0', version: '2.5.0' } })
  assert.equal(next.collect(reviewed).entries[0].source, 'https://github.com/example/media/tree/v2.5.0')
})

test('源码地址统一成可打开的 https 地址', () => {
  const expected = 'https://github.com/a/b'
  for (const value of ['a/b', 'github:a/b', 'git+https://github.com/a/b.git', 'git://github.com/a/b.git', 'git+ssh://git@github.com/a/b.git', 'git@github.com:a/b.git', { url: 'https://github.com/a/b.git' }, 'http://github.com/a/b']) assert.equal(sourceUrl(value), expected, JSON.stringify(value))
  for (const value of [null, undefined, '', {}, 'file:///x', 'javascript:alert(1)']) assert.equal(sourceUrl(value), null)
})

test('写出的声明带全部原文和清单，同一原文只放一次，内容不会被当成网页代码', async t => {
  const f = await project(t, { second: {}, third: { license: 'ISC', text: 'third <script>alert(1)</script>' }, plain: {} })
  await f.review(suggested(f.collect({}).problems))
  await f.put('node_modules/plain/index.js', '/*! Copyright (c) Embedded <x> */')
  const out = join(f.root, 'build/out'); await writeNotices(f.root, f.files, out)
  const html = await readFile(join(out, 'index.html'), 'utf8'), list = JSON.parse(await readFile(join(out, 'packages.json'), 'utf8'))
  assert.deepEqual(list.map(entry => [entry.name, entry.version, entry.license, entry.source, entry.archive]), [
    ['plain', '1.0.0', 'MIT', 'https://github.com/example/plain', 'https://registry.npmjs.org/plain/-/plain-1.0.0.tgz'],
    ['second', '1.0.0', 'MIT', 'https://github.com/example/second', 'https://registry.npmjs.org/second/-/second-1.0.0.tgz'],
    ['third', '1.0.0', 'ISC', 'https://github.com/example/third', 'https://registry.npmjs.org/third/-/third-1.0.0.tgz'],
  ])
  assert.equal(html.split('Copyright (c) Example').length, 2); assert.doesNotMatch(html, /<script/)
  assert.match(html, /third &lt;script&gt;/); assert.match(html, /font license &amp; &lt;terms&gt;/); assert.match(html, /own license/); assert.match(html, /Copyright \(c\) Embedded &lt;x&gt;/)
  assert.deepEqual(checkNotices(f.root, out), [])
})

test('英文的声明页列的和中文一样，字是英文；少了它也算声明不全（#546）', async t => {
  const f = await project(t, { second: {} })
  await f.review(suggested(f.collect({}).problems))
  const out = join(f.root, 'build/out'); await writeNotices(f.root, f.files, out)
  const english = await readFile(join(out, 'index-en.html'), 'utf8')
  assert.match(english, /<html lang="en">/)
  assert.match(english, /<title>hiCanvas Third-Party Notices<\/title>/)
  assert.match(english, /<td>second<\/td><td>1\.0\.0<\/td>/)
  assert.match(english, /This version: <a href/)
  assert.doesNotMatch(english, /第三方许可声明|软件包|此版本|运行环境/)
  assert.deepEqual(checkNotices(f.root, out), [])
  await rm(join(out, 'index-en.html'))
  assert.deepEqual(checkNotices(f.root, out), ['缺少第三方许可声明。'])
})

test('有没核对过的包时不写出任何声明', async t => {
  const f = await project(t); await f.review({})
  const out = join(f.root, 'build/out')
  await assert.rejects(writeNotices(f.root, f.files, out), /没有核对完[\s\S]*plain 1\.0\.0：许可还没核对过/)
  assert.deepEqual(checkNotices(f.root, out), ['缺少第三方许可声明。'])
})

test('检查成品：缺声明、清单空、少一个包、少原文、旧版本、不是锁定的版本、缺运行环境许可，逐样报红', async t => {
  const f = await project(t); await f.review(suggested(f.collect({}).problems))
  const out = join(f.root, 'build/out'), page = join(out, 'index.html'), list = join(out, 'packages.json')
  const broken = async (change, pattern, options) => { await writeNotices(f.root, f.files, out); await change(); assert.match(checkNotices(f.root, out, options).join('\n'), pattern) }
  const edit = (path, from, to) => async () => { const text = await readFile(path, 'utf8'); assert.ok(text.includes(from)); await writeFile(path, text.replace(from, to)) }
  await broken(() => rm(page), /缺少第三方许可声明/)
  await broken(() => rm(list), /缺少第三方许可声明/)
  await broken(() => writeFile(list, '[]'), /依赖清单是空的/)
  await broken(edit(page, '<td>plain</td>', '<td>other</td>'), /声明里没有 plain 1\.0\.0/)
  await broken(edit(page, 'own license', ''), /缺少 LICENSE 的原文/)
  await broken(edit(page, 'font license', ''), /缺少 licenses\/font\.txt 的原文/)
  await broken(edit(page, 'hiCanvas 9.9.9 ', 'hiCanvas 9.9.8 '), /不是 9\.9\.9 版的/)
  await broken(edit(list, '"1.0.0"', '"1.0.1"'), /plain 1\.0\.1 不是锁定的版本/)
  await broken(async () => {}, /缺少运行环境的许可文件 LICENSE\.electron\.txt[\s\S]*LICENSES\.chromium\.html/, { runtime: 'electron' })
  await writeNotices(f.root, f.files, out)
  for (const file of ['LICENSE.electron.txt', 'LICENSES.chromium.html']) await writeFile(join(out, file), 'text')
  assert.deepEqual(checkNotices(f.root, out, { runtime: 'electron' }), [])
})

// The Swift app (#620) carries Node and shows its pages in the system's WebKit: its notices list what
// it runs on, not Electron and Chromium, and a package whose page says otherwise does not pass.
test('Swift 版的声明「运行环境」列 Node 许可和系统自带的 WebKit，不列 Electron、Chromium；页面和文件对不上就报红', async t => {
  const f = await project(t); await f.review(suggested(f.collect({}).problems))
  const out = join(f.root, 'build/out')
  await writeNotices(f.root, f.files, out, { runtime: 'swift' })
  const pages = [['index.html', /Node\.js 许可[\s\S]*macOS 自带的 WebKit/], ['index-en.html', /Node\.js License[\s\S]*WebKit that comes with macOS/]]
  for (const [name, words] of pages) {
    const page = await readFile(join(out, name), 'utf8')
    assert.match(page, /<li><a href="LICENSE\.node\.txt">/, name)
    assert.match(page, words, name)
    assert.doesNotMatch(page, /LICENSE\.electron|LICENSES\.chromium|Electron|Chromium/, name)
  }
  assert.match(checkNotices(f.root, out, { runtime: 'swift' }).join('\n'), /缺少运行环境的许可文件 LICENSE\.node\.txt/)
  await writeFile(join(out, 'LICENSE.node.txt'), 'Node.js is licensed for use as follows')
  assert.deepEqual(checkNotices(f.root, out, { runtime: 'swift' }), [])
  // Electron's runtime files next to the Swift page: the page links neither.
  for (const file of ['LICENSE.electron.txt', 'LICENSES.chromium.html']) await writeFile(join(out, file), 'text')
  assert.match(checkNotices(f.root, out, { runtime: 'electron' }).join('\n'), /声明里没有链到运行环境的许可 LICENSE\.electron\.txt/)
})
