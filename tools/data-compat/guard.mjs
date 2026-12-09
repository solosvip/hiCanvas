// Which folder the data check may work on (#583). Only a copy of the person's data folder, made
// into the main checkout's .scratch beforehand, is accepted: never the data folder the installed
// app uses (Documents/hiCanvas) nor its connection folder, nothing reached through a symbolic link,
// and nothing outside .scratch. The check writes into what it is given (a save round trip, and the
// old version opening it), so a wrong path here would write into the person's real boards.
import { lstat, readdir, realpath } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

const inside = (parent, child) => {
  const part = relative(parent, child)
  return part === '' || part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part)
}

// The folders that belong to the installed app for every home this process could mean.
export function realDataFolders(homes = [userInfo().homedir, process.env.HOME]) {
  return [...new Set(homes.filter(Boolean))].flatMap(home => [
    join(home, 'Documents', 'hiCanvas'), join(home, 'Library', 'Application Support', 'hiCanvas'),
  ])
}

// The copy's own folders: `root` as given (already its real path) and its `canvas` folder.
// Throws, in words a person reads, when the path is not a copy this check may write into.
export async function checkCopyFolder(path, { scratch, homes } = {}) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('资料副本要写成完整路径（以 / 开头）。')
  const root = resolve(path), scratchReal = await realpath(scratch)
  for (const real of realDataFolders(homes)) {
    if (inside(real, root) || inside(root, real)) throw new Error('拒绝：这是已安装应用正在用的资料位置，只能检查它的副本。')
  }
  let physical
  try { physical = await realpath(root) } catch { throw new Error(`找不到资料副本：${root}`) }
  if (physical !== root) throw new Error('拒绝：资料副本的路径经过了符号链接。')
  for (const real of realDataFolders(homes)) {
    if (inside(real, physical)) throw new Error('拒绝：这是已安装应用正在用的资料位置，只能检查它的副本。')
  }
  if (physical === scratchReal || !inside(scratchReal, physical)) throw new Error('拒绝：资料副本必须放在主工作区的 .scratch 里面。')
  const canvas = join(root, 'canvas')
  const info = await lstat(canvas).catch(() => null)
  if (!info?.isDirectory()) throw new Error('资料副本里没有 canvas 文件夹：要复制整个资料文件夹。')
  const link = await firstLink(root)
  if (link) throw new Error(`拒绝：资料副本里有符号链接（${relative(root, link)}），它可能指向副本外面。`)
  return { root, canvas }
}

// The first symbolic link anywhere below `folder`, or null.
async function firstLink(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isSymbolicLink()) return path
    if (entry.isDirectory()) {
      const found = await firstLink(path)
      if (found) return found
    }
  }
  return null
}
