// What both desktop packers put in the app (#620): the background service and MCP bundled for Node,
// the shell's own Node entry (Electron's main, or the Swift shell's helper), the built page, the Skill,
// the fonts, the content channel's files, and the third-party notices for all of it.
import { build } from 'esbuild'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { stageContentChannelAssets } from './content-channel-assets.mjs'
import { channelBundleFiles } from '../server/content-channel-assets.mjs'
import { readWebFiles } from './bundled-packages.mjs'
import { checkNotices, writeNotices } from './third-party-notices.mjs'

export const requireNotices = (root, directory, options) => {
  const problems = checkNotices(root, directory, options)
  if (problems.length) throw new Error(`第三方许可声明不完整：\n${problems.join('\n')}`)
}

// Stages the app's files in `stage` (emptied first: what an earlier version left and this one no longer
// needs stays out) with `shell` as its Node entry, and writes the notices for `runtime` into `notices`.
export async function stageApp({ root, stage, notices, shell, runtime }) {
  const bundledFiles = []
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  await rm(stage, { recursive: true, force: true })
  await mkdir(join(stage, 'runtime'), { recursive: true })
  await mkdir(join(stage, 'desktop'), { recursive: true })
  // 服务端依赖打入应用；Node/Electron 保持外部引用。esbuild 只用于源码宿主，
  // 桌面已预打包 capture.js，运行时不会导入它（独立新进程回归守住）。
  for (const [entry, output] of [[shell, shell], ['bin/hicanvas-service.mjs', 'runtime/service.mjs'], ['bin/hicanvas-mcp.mjs', 'runtime/mcp.mjs']]) {
    const { metafile } = await build({
      entryPoints: [join(root, entry)], outfile: join(stage, output), metafile: true, bundle: true, platform: 'node', format: 'esm',
      target: 'node24', external: ['electron', 'esbuild'],
      banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
    })
    bundledFiles.push(...Object.keys(metafile.inputs).map(path => resolve(path)))
  }
  await cp(join(root, 'skills'), join(stage, 'skills'), { recursive: true })
  await cp(join(root, 'dist'), join(stage, 'dist'), { recursive: true })
  await stageContentChannelAssets(stage)
  // Server geometry now shapes text from the same original font bytes. Preserve
  // their stable path for bundled service/MCP/desktop hosts as well as source runs.
  await cp(join(root, 'renderer/fonts/files'), join(stage, 'renderer/fonts/files'), { recursive: true })
  // fontkit's Node branch reads unicode-properties' public trie asset relative to
  // the bundled module. Both service/MCP and the shell's bundle need it.
  const unicodeTrie = fileURLToPath(import.meta.resolve('unicode-properties/data.trie'))
  for (const directory of ['runtime', 'desktop']) await cp(unicodeTrie, join(stage, directory, 'data.trie'))
  await writeFile(join(stage, 'package.json'), JSON.stringify({
    name: 'hicanvas', productName: 'hiCanvas', version: pkg.version, private: true, type: 'module', main: shell, description: pkg.description,
  }))
  // The notices stay outside the app's own files so the runtime's license files can join them.
  await writeNotices(root, [...readWebFiles(root), ...bundledFiles, ...await channelBundleFiles()], notices, { runtime })
  requireNotices(root, notices)
  return pkg
}

// The Developer ID the packers sign with (`HICANVAS_SIGN_IDENTITY` for another); without it on this
// Mac nothing is packed, rather than an app nobody else can open.
export function signingIdentity() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('当前安装包仅支持 Apple 芯片 Mac。')
  const identity = process.env.HICANVAS_SIGN_IDENTITY || 'Developer ID Application: Feng Shu (5QS2RDW5AK)'
  const identities = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' })
  if (!identities.includes(`"${identity}"`)) throw new Error('找不到指定 Developer ID 签名，未生成未签名安装包。')
  return identity
}
