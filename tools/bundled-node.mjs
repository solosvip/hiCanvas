// The Node the Swift app carries (ADR 0025, #620): Node's own build for Apple silicon from nodejs.org,
// its version and SHA-256 fixed here. The archive is fetched once into a cache outside the repository
// (`HICANVAS_PACK_CACHE`, or the system's cache folder); when fetched, nodejs.org's list for the release
// must name it with the same hash, and every use checks the hash again before anything is unpacked.
// To move to another release: check that release's SHASUMS256.txt.asc with Node's release keys
// (github.com/nodejs/release-keys, `gpg --verify`), then copy the archive's line from it to here.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// v24.24.0 (2026-12-07, LTS): the list's signature checked with Antoine du Hamel's release key.
export const pinnedNode = Object.freeze({
  version: '24.24.0', name: 'node-v24.24.0-darwin-arm64',
  sha256: 'b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960',
})

const archiveOf = pin => `${pin.name}.tar.xz`
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

// What is wrong with an archive's bytes, or null: they must hash to the pin, and the release's
// SHASUMS256.txt (`list`, when given) must name the archive with that same hash.
export function archiveProblem({ bytes, list }, pin = pinnedNode) {
  const archive = archiveOf(pin), found = sha256(bytes)
  if (found !== pin.sha256) return `${archive} 的 SHA-256 是 ${found}，和仓库锁定的 ${pin.sha256} 不同。`
  if (list === undefined) return null
  const listed = list.split('\n').map(line => line.trim().split(/\s+/)).find(([, name]) => name === archive)?.[0]
  if (!listed) return `Node 官网这一版的 SHASUMS256.txt 里没有 ${archive}。`
  return listed === pin.sha256 ? null : `Node 官网这一版的 SHASUMS256.txt 写的 ${archive} 是 ${listed}，和仓库锁定的不同。`
}

export const packCache = (env = process.env) => env.HICANVAS_PACK_CACHE || join(homedir(), 'Library', 'Caches', 'hiCanvas-pack')

// The checked release, unpacked: its `node` and its `license`. Fetches only what the cache lacks.
export async function bundledNode({ cache = packCache(), get = fetch, pin = pinnedNode } = {}) {
  const folder = join(cache, 'node'), archive = join(folder, archiveOf(pin)), release = `https://nodejs.org/dist/v${pin.version}/`
  mkdirSync(folder, { recursive: true })
  if (!existsSync(archive)) {
    const download = async name => {
      const response = await get(release + name)
      if (!response.ok) throw new Error(`从 Node 官网下载 ${name} 失败：HTTP ${response.status}。`)
      return Buffer.from(await response.arrayBuffer())
    }
    const [bytes, list] = await Promise.all([download(archiveOf(pin)), download('SHASUMS256.txt')])
    const problem = archiveProblem({ bytes, list: list.toString('utf8') }, pin)
    if (problem) throw new Error(problem)
    writeFileSync(`${archive}.part`, bytes)
    renameSync(`${archive}.part`, archive)
  }
  const problem = archiveProblem({ bytes: readFileSync(archive) }, pin)
  if (problem) {
    rmSync(archive)
    throw new Error(`缓存里的 ${problem}已删掉，重新打包会重新下载。`)
  }
  const unpacked = join(folder, pin.name)
  rmSync(unpacked, { recursive: true, force: true })
  execFileSync('/usr/bin/tar', ['-xf', archive, '-C', folder, `${pin.name}/bin/node`, `${pin.name}/LICENSE`])
  const node = join(unpacked, 'bin', 'node'), version = nodeVersion(node)
  if (version !== `v${pin.version}`) throw new Error(`解开的 Node 是 ${version}，不是锁定的 v${pin.version}。`)
  return { node, license: join(unpacked, 'LICENSE'), version: pin.version }
}

// What the Node at `program` says it is.
export const nodeVersion = program => execFileSync(program, ['--version'], { encoding: 'utf8' }).trim()

// Whether the Node at `program` runs what V8 compiles as it goes, WebAssembly included. Under the
// hardened runtime that takes the JIT entitlement: without it this Node cannot even start (it fails
// to reserve its code memory), which throws here.
const compiled = 'let s=0;for(let i=0;i<5e6;i++)s+=i%7;console.log(s>0&&WebAssembly.validate(Buffer.from("AGFzbQEAAAA=","base64"))'
  + '&&!!new WebAssembly.Instance(new WebAssembly.Module(Buffer.from("AGFzbQEAAAA=","base64"))))'
export const nodeCompiles = program => execFileSync(program, ['-e', compiled], { encoding: 'utf8' }).trim() === 'true'
