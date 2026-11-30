import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'

const clean = file => file.replace(/^\0+/, '').replace(/[?#].*$/, '')

// Directory of the installed package a bundled file came from, relative to root.
// Nested copies (a/node_modules/b) are different packages with their own version.
export function packageDirectory(root, file) {
  const path = resolve(root, clean(file)), prefix = resolve(root) + '/'
  if (!path.startsWith(prefix)) return null
  const match = /^(.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path.slice(prefix.length))
  return match ? `${match[1] || ''}node_modules/${match[2]}` : null
}

// Files of installed packages, relative to root. Bundlers add virtual modules;
// a directory without a manifest is not a package.
export function bundledFiles(root, files) {
  const kept = files.filter(file => { const directory = packageDirectory(root, file); return directory && existsSync(join(root, directory, 'package.json')) })
  return [...new Set(kept.map(file => relative(resolve(root), resolve(root, clean(file)))))].sort()
}

export const bundledPackages = (root, files) => [...new Set(bundledFiles(root, files).map(file => packageDirectory(root, file)))].sort()

const record = root => join(root, 'build/bundled-web-files.json')
const version = root => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

// Every module the web build loaded, including ones it later dropped: naming a
// package that contributed nothing is harmless, leaving one out is not.
export function recordWebFiles(root) {
  return {
    name: 'hicanvas-bundled-files',
    apply: 'build',
    async generateBundle() {
      const file = record(root)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify({ version: version(root), files: bundledFiles(root, [...this.getModuleIds(), ...this.getWatchFiles()]) }) + '\n')
    },
  }
}

export function readWebFiles(root) {
  if (!existsSync(record(root))) throw new Error('还没有网页打包清单，请先运行 npm run build。')
  const recorded = JSON.parse(readFileSync(record(root), 'utf8'))
  if (recorded.version !== version(root)) throw new Error('网页打包清单不是这个版本的，请重新运行 npm run build。')
  return recorded.files
}
