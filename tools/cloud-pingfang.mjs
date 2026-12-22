// GitHub's Macs come without the PingFang a Mac installs with its system (#754): their Chinese falls to the
// interface's own copy, which tracks by size and draws 1–2% wider than laid out. This gets Apple's download
// of it, as named with its checksum in macOS's font catalog (com_apple_MobileAsset_Font8), and installs it
// where a Mac keeps it.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// It writes among the system's fonts: never on the Mac the work is done on.
if (!process.env.GITHUB_ACTIONS) throw new Error('只在 GitHub 的机器上跑：它往系统字体目录里装字体。')

const url = 'https://updates.cdn-apple.com/2025/mobileassets/072-04650/9FABB3FE-D4A6-4563-8CCE-20B5E692A0C9/'
  + 'com_apple_MobileAsset_Font8/3e99191bcfad76a1b28ab8410e037db50a26d721.zip'
const sha1 = '8b85010759d49d3e06b66d73df2a7ff52510ab74'

const response = await fetch(url)
if (!response.ok) throw new Error(`下载苹方失败：${response.status}`)
const bytes = Buffer.from(await response.arrayBuffer())
if (createHash('sha1').update(bytes).digest('hex') !== sha1) throw new Error('下载到的苹方和记下的校验值不一致。')
const work = mkdtempSync(join(tmpdir(), 'pingfang-')), archive = join(work, 'font.zip')
writeFileSync(archive, bytes)
execFileSync('unzip', ['-q', archive, '-d', join(work, 'asset')])
// Where a Mac keeps the fonts that came down with its system, which GitHub's lets be written (its system
// integrity protection is off): from there the system takes it for its own PingFang SC in every weight.
// Put in a user's fonts instead, weights past its own still went to the interface's copy.
const target = '/System/Library/AssetsV2/com_apple_MobileAsset_Font8/3e99191bcfad76a1b28ab8410e037db50a26d721.asset'
execFileSync('sudo', ['mkdir', '-p', target])
execFileSync('sudo', ['cp', '-R', `${join(work, 'asset')}/.`, target])
execFileSync('sudo', ['killall', 'fontd'])
console.log('苹方装好了：', target)
