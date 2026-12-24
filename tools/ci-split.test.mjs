import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { browsersFor, checkTimes, dealt, laneCount, nativeChecks, queueOrder, shard, timedShares, whereFor } from './run-native-checks.mjs'
import { firstPort, mayListen } from './renderer-preview/native-lane.mjs'
import { everyStage, stages } from './renderer-preview/native-part.mjs'
import { selectNativeSuite } from './renderer-preview/native-suites.mjs'
import { sectionsOf, smokeSections, smokeShare, walkedByOwnCheck } from './renderer-preview/smoke-sections.mjs'
import { englishParts, englishShare } from './ui-preview/english-parts.mjs'
import { fileTimes, shareOf, testShares } from './run-test-shard.mjs'
import { shareOf as piecesIn } from './ui-preview/stages.mjs'

// The whole check runs on several CI machines at once (#316). These keep the shares
// together equal to the whole, so nothing drops out when a machine is added or a
// check is added.
const workflow = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts
const times = JSON.parse(readFileSync(new URL('./native-check-times.json', import.meta.url), 'utf8'))
const written = name => workflow.split(/\n {2}(?=[a-z-]+:\n)/).find(block => block.startsWith(`${name}:`))
const sharedStep = name => workflow.match(new RegExp(`\\n {6}- &${name}\\n((?: {8}[^\\n]*\\n)+)`))[1].trimEnd().split('\n').map(line => line.slice(8))
// As GitHub reads it: the steps a job takes from another (`- *name`) written out where it takes them.
const job = name => {
  let text = written(name)
  for (let taken; (taken = /\n( +)- \*([a-z-]+)(?=\n)/.exec(text));) {
    const [whole, indent, step] = taken
    text = text.replace(whole, () => `\n${indent}- ${sharedStep(step).join(`\n${indent}  `)}`)
  }
  return text.replace(/- &[a-z-]+\n +/g, '- ')
}
const parts = name => job(name).match(/part: \[([\d, ]+)\]/)[1].split(',').map(Number)
const stepsOf = name => job(name).replace(/\n *#[^\n]*/g, '').split('\n      - ').slice(1)

test('真机检查：Linux 和 Mac 各自分到几台机器的合起来正好是那边的全部，不漏不重；每台和最多的那台差不到一项', () => {
  for (const where of ['linux', 'mac', 'shell']) {
    const cloud = nativeChecks.filter(check => check.where === where)
    for (const count of [1, 3, 8, 12]) {
      const shares = Array.from({ length: count }, (_, i) => shard(cloud, times, i + 1, count).map(check => check.id))
      assert.deepEqual(shares.flat().sort(), cloud.map(check => check.id).sort(), `${where} ${count} 台`)
      const loads = shares.map(ids => ids.reduce((sum, id) => sum + times[id], 0)), longest = Math.max(...cloud.map(check => times[check.id]))
      assert.ok(Math.max(...loads) - Math.min(...loads) <= longest, `${where} ${count} 台：${loads}`)
    }
  }
})

test('真机检查：名字不重，检查文件都在，上云端的都有实测时间，时间表里没有多余的', () => {
  const ids = nativeChecks.map(check => check.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const check of nativeChecks) assert.ok(check.file === 'renderer-smoke' || existsSync(new URL(`./renderer-preview/${check.file}-check.mjs`, import.meta.url)), check.id)
  assert.deepEqual(Object.keys(times).sort(), nativeChecks.filter(check => check.where !== 'local').map(check => check.id).sort())
  // The Mac's own table: its checks apart from those timed piece by piece (#368, #539).
  const localTimes = JSON.parse(readFileSync(new URL('./native-local-times.json', import.meta.url), 'utf8'))
  const local = nativeChecks.filter(check => check.where === 'local' && !Object.hasOwn(timedShares, check.file)).map(check => check.id)
  assert.deepEqual(Object.keys(localTimes).sort(), local.sort())
  // Every check script in the folder is one of them, or said why not.
  const files = readdirSync(new URL('./renderer-preview/', import.meta.url)).filter(name => name.endsWith('-check.mjs')).map(name => name.replace('-check.mjs', ''))
  const used = new Set(nativeChecks.map(check => check.file)), parts = ['output']
  assert.deepEqual(files.filter(name => !used.has(name) && !parts.includes(name)), [])
})

test('本机按用时从长到短排队，全部都在、各一次；每项都有用时，渲染总回归各份按分到的各段加出来 (#368)', () => {
  const local = nativeChecks.filter(check => check.where === 'local'), times = checkTimes(), order = queueOrder(local, times)
  assert.deepEqual(order.map(check => check.id).sort(), local.map(check => check.id).sort())
  for (const check of local) assert.ok(times[check.id] > 0, `${check.id} 没有用时`)
  assert.ok(order.every((check, i) => !i || times[order[i - 1].id] >= times[check.id]), order.map(check => `${check.id} ${times[check.id]}`).join('、'))
})

test('默认几路：只有本机实测过能并排跑的才默认分路，核数减 2；带云端检查或 --shard 时一路；--lanes 说了算 (#321)', () => {
  // Ten checks of this Mac's own, made up: none is left in the list at present (#716).
  const local = Array.from({ length: 10 }, () => ({ where: 'local' })), cloud = nativeChecks.filter(check => check.where !== 'local')
  assert.equal(laneCount(local, {}, 10), 8)
  assert.equal(laneCount(local.slice(0, 1), {}, 2), 1)
  assert.equal(laneCount([...local, cloud[0]], {}, 10), 1)
  assert.equal(laneCount(local, { shard: '1/2' }, 10), 1)
  assert.equal(laneCount(cloud, { lanes: '3' }, 10), 3)
})

test('拆成几份的真机检查：份数从 1 数到总份数，每份都分得到东西，不会什么都不跑也算通过 (#321)', () => {
  const groups = Map.groupBy(nativeChecks.filter(check => check.part), check => [check.where, check.file, ...check.args].join(' '))
  // Those that ask for their stages one by one, where a share that got none fails (native-part.mjs `stages`).
  const staged = {
    outlines: 'outlinesOnly', connection: 'connectionsOnly', 'text --typing': 'typingOnly', 'text --command': 'commandOnly', focus: 'focusOnly',
    'selection-semantics': 'selectionSemanticsOnly', theme: 'themeOnly', details: 'detailsOnly', flatten: 'flattenOnly',
    text: 'textEditingOnly', frame: 'framesOnly', laser: 'lasersOnly', snapping: 'snappingOnly', note: 'notesOnly',
    'text --format': 'textFormatOnly', actions: 'actionsOnly', 'resource-conflicts': 'resourceConflictsOnly', embeds: 'embedsOnly',
    'shape-links': 'shapeLinksOnly',
  }
  // Those whose samples are the stages, taken in turn (`inTurns`): no more shares than samples.
  const turns = { 'image --port': 'imagesOnly' }
  // Those that deal their own list out by the share, and fail when theirs is empty.
  const dealt = ['sharp-pages']
  // And those with an entry of their own, which ask for them there.
  const own = ['export', 'clipboard', 'control-clipboard', 'content-channel', 'dark-windows', 'annotation']
  const stagedOf = name => name === 'toolbar' ? name : name.match(/^readings (.+)$/)?.[1]
  for (const [where, checks] of groups) {
    const parts = checks.map(check => check.part.split('/').map(Number)), count = parts[0][1], name = where.slice(where.indexOf(' ') + 1)
    assert.deepEqual(parts, Array.from({ length: count }, (_, i) => [i + 1, count]), where)
    if (timedShares[name]) for (let part = 1; part <= count; part++) assert.ok(timedShares[name].pieces(part, count).length > 0, `${where} 第 ${part} 份`)
    else if (stagedOf(name)) {
      for (let part = 1; part <= count; part++) assert.ok(piecesIn(stagedOf(name), { part, parts: count }).length > 0, `${where} 第 ${part} 份`)
    } else if (staged[name]) {
      const suite = selectNativeSuite({ [staged[name]]: true })
      assert.deepEqual([suite.shares, suite.query], [true, null], where)
    } else if (turns[name]) {
      const suite = selectNativeSuite({ [turns[name]]: true })
      assert.ok(suite.inTurns && suite.samples.length >= count, where)
    } else if (dealt.includes(name)) {
      const entry = readFileSync(new URL(`./renderer-preview/${name}-check.mjs`, import.meta.url), 'utf8')
      assert.ok(entry.includes('HICANVAS_NATIVE_PART') && entry.includes('什么都分不到'), `${name} 没按份分`)
    } else {
      assert.ok(own.includes(name), `${name} 拆份方式没有登记`)
      const entry = ['check', 'smoke'].map(kind => new URL(`./renderer-preview/${name}-${kind}.mjs`, import.meta.url)).filter(existsSync)
      assert.ok(entry.some(file => readFileSync(file, 'utf8').includes(`stages('${name}')`)), `${name} 没有一段一段地拿`)
    }
  }
})

test('一段一段的检查：几份合起来正好是全部各段，不漏不重；分到一段都没有的那份报红，不拆就全走 (#883)', () => {
  const walk = stage => ['甲', '乙', '丙', '丁', '戊'].filter(name => stage(name))
  for (const count of [1, 2, 3, 5]) {
    const shares = Array.from({ length: count }, (_, i) => {
      const stage = stages('试', { part: i + 1, parts: count, mine: index => index % count === i }), went = walk(stage)
      assert.deepEqual(stage.done(), { asked: 5, ran: went.length })
      return went
    })
    assert.deepEqual(shares.flat().sort(), ['丁', '丙', '乙', '戊', '甲'].sort(), `${count} 份`)
  }
  const idle = stages('试', { part: 6, parts: 6, mine: index => index % 6 === 5 })
  assert.deepEqual(walk(idle), [])
  assert.throws(() => idle.done(), /试 只有 5 段，分成 6 份，第 6 份什么都没跑。/)
  assert.deepEqual(walk(everyStage), ['甲', '乙', '丙', '丁', '戊'])
})

test('总回归里不再走的整套走查，每一套都有自己那项检查在同一轮的 Linux 上跑 (#918)', () => {
  const own = { 'connection-editing': 'connection', 'note-editing': 'note' }
  assert.deepEqual(walkedByOwnCheck, process.platform === 'linux' ? Object.keys(own) : [])
  for (const check of Object.values(own)) {
    assert.ok(nativeChecks.some(({ id, where }) => id === `${check}-1` && where === 'linux'), `${check} 不在 Linux 那轮里`)
  }
})

test('渲染总回归拆成几份：合起来正好是全部各段，不漏不重；不拆就是原来的整组 (#321)', () => {
  const all = smokeSections().map(section => section.id), saved = process.env.HICANVAS_NATIVE_PART
  assert.equal(new Set(all).size, all.length)
  try {
    for (const count of [1, 2, 3, 5]) {
      const shares = Array.from({ length: count }, (_, i) => [...sectionsOf(i + 1, count)])
      assert.deepEqual(shares.flat().sort(), [...all].sort(), `${count} 份`)
    }
    const opened = ({ manifest }) => [...manifest.counts, ...manifest.galleries].sort()
    delete process.env.HICANVAS_NATIVE_PART
    const whole = smokeShare()
    assert.deepEqual([whole.content, whole.window, opened(whole)], [true, true, all.filter(id => id !== 'content').sort()])
    process.env.HICANVAS_NATIVE_PART = '2/3'
    const share = smokeShare(), mine = sectionsOf(2, 3)
    assert.deepEqual([share.content, opened(share)], [mine.has('content'), [...mine].filter(id => id !== 'content').sort()])
  } finally { if (saved === undefined) delete process.env.HICANVAS_NATIVE_PART; else process.env.HICANVAS_NATIVE_PART = saved }
})

test('单元测试：几份合起来正好是全部测试文件，不漏不重，每份差不多一样久', () => {
  const files = ['tools', 'server'].flatMap(dir => readdirSync(new URL(`../${dir}/`, import.meta.url)).filter(name => name.endsWith('.test.mjs')).map(name => `${dir}/${name}`))
  assert.deepEqual(Object.keys(fileTimes).filter(file => !files.includes(file)), [], '用时表里已经没有的文件')
  const seconds = file => fileTimes[file] ?? 1, sum = share => share.reduce((total, file) => total + seconds(file), 0)
  for (const count of [1, 2, 5, testShares.length]) {
    const shares = Array.from({ length: count }, (_, i) => shareOf(files, i + 1, count)), long = shares.map(sum)
    assert.deepEqual(shares.flat().sort(), [...files].sort(), `${count} 份`)
    assert.ok(Math.max(...long) - Math.min(...long) <= Math.max(...files.map(seconds)), `${count} 份：${long}`)
  }
})

test('一轮的机器共用的单子 (#918)：Linux 的真机检查和每一份单元测试都在上面；先长后短，各台开头领的有长有短', () => {
  assert.deepEqual(testShares.map(({ args }) => args), testShares.map((_, i) => [`${i + 1}/${testShares.length}`]))
  const runner = fileURLToPath(new URL('./run-native-checks.mjs', import.meta.url))
  const listed = (part, attempt = '1') => {
    const env = { ...process.env, CI: '1', GITHUB_RUN_ATTEMPT: attempt }
    const { stdout } = spawnSync(process.execPath, [runner, '--where', 'linux', '--shard', part, '--together', '--list'], { encoding: 'utf8', env })
    return stdout.trimEnd().split('\n').at(-1).split(' ')
  }
  const all = [...nativeChecks.filter(check => check.where === 'linux'), ...testShares].map(check => check.id)
  assert.deepEqual(listed('3/33'), all, '每台都知道整张单子')
  // One that would have nothing of its own is not started: there are more machines than things to run. Run again it is, as
  // it may have taken something the first time.
  const spare = `${all.length + 1}/${all.length + 1}`
  assert.deepEqual(listed(spare), [''])
  assert.deepEqual(listed(spare, '2'), all)
  const order = Array.from({ length: 11 }, (_, i) => i)
  assert.deepEqual(dealt(order, 3, 2), [0, 3, 1, 4, 2, 5, 6, 7, 8, 9, 10])
  assert.deepEqual(dealt(order, 4, 5), [0, 4, 8, 1, 5, 9, 2, 6, 10, 3, 7])
  // What GitHub gives for asking goes to the step that takes from the list, and to no other.
  const native = job('native')
  assert.match(native, /\n\s+NATIVE_ROUND: --together\n/)
  assert.match(native, /- if: env\.NATIVE_ROUND != ''\n\s+id: round\n\s+background: true\n\s+uses: \.\/\.github\/actions\/cache-access\n/)
  assert.deepEqual([workflow.split('steps.round.outputs').length, workflow.split('NATIVE_ROUND: ').length], [3, 2])
  assert.match(native, / \$NATIVE_ROUND \$NATIVE_RECORD [^\n]+\n\s+env:\n\s+HICANVAS_ROUND_URL: [^\n]+\n\s+HICANVAS_ROUND_TOKEN: /)
})

test('在 Linux 上跑、又要看 Mac 字体的检查：合并后在 Mac 上再跑一遍，PR 不等它们（#883）', () => {
  const later = nativeChecks.filter(check => check.merged), plain = ({ file, args }) => [file, ...args].join(' ')
  assert.ok(later.length > 0)
  for (const check of later) {
    assert.deepEqual([check.where, check.id.endsWith('-mac')], ['mac', true], check.id)
    assert.ok(nativeChecks.some(other => other.where === 'linux' && !other.merged && plain(other) === plain(check)), check.id)
  }
  const none = mkdtempSync(join(tmpdir(), 'no-records-')), runner = fileURLToPath(new URL('./run-native-checks.mjs', import.meta.url))
  const listed = (...more) => {
    const asked = [runner, '--where', 'mac', '--list', ...more], env = { ...process.env, CI: '1' }
    const { status, stdout, stderr } = spawnSync(process.execPath, asked, { encoding: 'utf8', env })
    assert.equal(status, 0, stderr)
    return stdout.trim().split('\n').at(-1).split(/[、，,\s]|要跑：/).filter(Boolean).sort()
  }
  try {
    const all = nativeChecks.filter(check => check.where === 'mac').map(check => check.id)
    assert.deepEqual(listed(), all.sort(), 'main 和手动跑的整轮')
    assert.deepEqual(listed('--select', none), all.filter(id => !later.some(check => check.id === id)), 'PR')
  } finally { rmSync(none, { recursive: true, force: true }) }
})

test('CI 跑的就是完整检查的全部：护栏、规则与构建、每一份单元测试、每一台的真机检查', () => {
  assert.equal(scripts.check, 'python3 scripts/check.py --base HEAD && npm test && npm run check:rules --')
  assert.equal(scripts.test, 'node tools/cloud-only.mjs && node tools/check.mjs && node tools/run-tests.mjs')
  // The guard kit goes commit by commit from the pull request's base, so it needs the whole history; beside it, each on
  // a core of its own, hiCanvas's rules and the build (#906).
  const both = [/ {6}- parallel:\n {10}- run: python3 scripts\/check\.py --base "\$HICANVAS_CHECK_BASE"\n/,
    / {10}- run: npm run check:rules -- --base "\$HICANVAS_CHECK_BASE"\n/].map(part => part.source).join('')
  assert.match(job('rules'), new RegExp(`HICANVAS_CHECK_BASE: [^\n]+\\n[\\s\\S]*fetch-depth: 0\\n[\\s\\S]*${both}`))
  const native = parts('native'), counting = list => Array.from({ length: list.length }, (_, i) => i + 1)
  assert.deepEqual(native, counting(native))
  assert.ok(job('native').includes(`name: 单元测试和真机检查 \${{ matrix.part }}/${native.length}\n`))
  // A pull request's Macs, and those of a round after a merge (#884).
  const mac = job('native-mac').match(/part: \$\{\{ fromJSON\(github\.event_name == 'pull_request' && '(\[[\d, ]+\])' \|\| '(\[[\d, ]+\])'\) \}\}\n/)
  const macs = mac.slice(1).map(text => JSON.parse(text))
  for (const machines of macs) assert.deepEqual(machines, counting(machines))
  assert.ok(job('native-mac').includes('name: 真机检查 Mac ${{ matrix.part }}/${{ strategy.job-total }}\n'))
  assert.ok(macs[0].length + parts('native-shell').length <= 5, 'GitHub 同时最多开 5 台 Mac，PR 一次用的不能超过')
  // And forty machines in all: one more, and the last waits for the first to be done (#906). The Swift tests come after
  // the machine that says whether they are needed.
  const alone = ['rules', 'swift-inputs'], all = alone.length + native.length + macs[0].length + parts('native-shell').length
  assert.ok(all <= 40, `PR 一次开 ${all} 台，GitHub 同时最多给 40 台`)
  // Each machine lists its own share of its place's checks (chosen by the change on a pull
  // request) and runs that, one of as many shares as its job has machines; the Macs run the
  // very same steps (#369).
  const picks = stepsOf('native').find(step => step.startsWith('id: pick\n'))
  assert.ok(picks.includes('\n        run: node tools/run-native-checks.mjs $NATIVE_CHOICE --list\n'))
  const choice = picks.split('NATIVE_CHOICE: ')[1].replace(/\s+/g, ' ')
  assert.ok(choice.startsWith("${{ inputs.try && format('--only {0}', inputs.try) || format('--where {0} --shard {1}/{2} {3} {4}', "
    + 'env.NATIVE_WHERE, matrix.part, strategy.job-total, env.NATIVE_ROUND, '), choice)
  assert.ok(job('native').includes('node tools/run-native-checks.mjs --only "$NATIVE_IDS" --shard "$NATIVE_SHARE" $NATIVE_ROUND $NATIVE_RECORD '
    + '${NATIVE_LANES:+--lanes $NATIVE_LANES}\n'))
  // Several at a time on each machine, by what its cores hold (#733, #883).
  assert.match(job('native-mac'), /\n\s+NATIVE_LANES: '2'\n/)
  assert.match(job('native'), /\n\s+NATIVE_LANES: '5'\n/)
  assert.ok(job('native').includes('NATIVE_SHARE: ${{ matrix.part }}/${{ strategy.job-total }}\n'), '挑的和跑的是同一份')
  // The pages as the app ships them, but after a merge, when every check runs and is recorded, as it is developed (#918).
  const pages = "HICANVAS_PAGES: &pages ${{ github.event_name != 'push' && inputs.mode != 'record' && 'shipped' || '' }}\n"
  assert.ok(job('native').includes(pages))
  for (const name of ['native-mac', 'native-shell', 'try']) assert.match(job(name), /\n {4}env:\n(?: {6}[^\n]+\n)* {6}HICANVAS_PAGES: \*pages\n/, name)
  assert.ok(job('native').includes('NATIVE_IDS: ${{ steps.pick.outputs.ids }}\n'), '挑出的名字经环境变量传，不拼进命令')
  assert.match(job('native'), /\n\s+runs-on: ubuntu-latest\n[\s\S]*\n\s+NATIVE_WHERE: linux\n[\s\S]*\n\s+steps: &native-steps\n/)
  assert.match(job('native-mac'), /\n\s+runs-on: macos-[\d.]+\n[\s\S]*\n\s+NATIVE_WHERE: mac\n[\s\S]*\n\s+steps: \*native-steps\n/)
  assert.deepEqual([...new Set(nativeChecks.map(check => check.where))].sort(), ['linux', 'mac', 'shell'])
  // The checks in the app's own window have a Mac to themselves, one at a time, its screen made big enough first (#733).
  assert.match(job('native-shell'), /\n\s+runs-on: macos-26\n[\s\S]*\n\s+NATIVE_WHERE: shell\n[\s\S]*\n\s+steps: \*native-steps\n/)
  assert.deepEqual(parts('native-shell'), counting(parts('native-shell')))
  assert.ok(job('native-shell').includes(`name: 真机检查 外壳 \${{ matrix.part }}/${parts('native-shell').length}\n`))
  assert.doesNotMatch(job('native-shell'), /NATIVE_LANES/)
  // The small program that makes the screen bigger is built once and kept with the shell (#892).
  const forShell = "if: runner.os == 'macOS' && (env.NATIVE_WHERE == 'shell' || contains(inputs.try, 'shell'))\n"
  const screen = stepsOf('native').find(step => step.startsWith(forShell) && step.includes('\n        run: |\n'))
  assert.match(screen, /\[ -x cloud-screen \] \|\| swiftc -o cloud-screen "\$GITHUB_WORKSPACE\/tools\/cloud-screen\.swift"\n\s+\.\/cloud-screen\n/)
  assert.match(screen, /HICANVAS_SHELL_BINARY=/)
  // The rules job also runs check.mjs, which npm test begins with.
  assert.match(scripts['check:rules'], /node tools\/check\.mjs$/)
})

test('缓存：每台机器直接恢复装好的依赖，认法不看版本号，只在没恢复到时安装、只由 main 存 (#318, #327, #329)', () => {
  const key = `jq 'del(.version, .packages[""].version)' package-lock.json > .scratch/npm-cache-key.json`
  const restore = new RegExp(/uses: actions\/cache\/restore@v6\n\s+id: modules\n\s+background: true\n\s+with:\n\s+path: node_modules\n/.source +
    /\s+key: modules-\$\{\{ runner\.os \}\}-\$\{\{ runner\.arch \}\}-\$\{\{ hashFiles\('\.scratch\/npm-cache-key\.json'\) \}\}\n/.source)
  // Main or a round started by hand keeps them, not a pull request; Linux's from one machine, the Macs' from their own.
  const saves = "if: github.event_name != 'pull_request' && steps.modules.outputs.cache-hit != 'true' && (github.job == 'rules' || runner.os == 'macOS')\n"
  for (const name of ['rules', 'native']) {
    const block = job(name), at = block.search(restore)
    assert.ok(at > 0, `${name} 用不看版本号的认法恢复同一份`)
    assert.ok(block.includes(key) && block.indexOf(key) < at, `${name} 先算好不含版本号的缓存认法`)
    assert.match(block.slice(at), /if: steps\.modules\.outputs\.cache-hit != 'true'\n\s+run: npm ci /, `${name} 没恢复到才安装`)
    assert.doesNotMatch(block, /cache: npm/, `${name} 不再另存 npm 下载缓存`)
    const save = stepsOf(name).find(step => step.startsWith(saves))
    assert.match(save, /uses: actions\/cache\/save@v6\n\s+with:\n\s+path: node_modules\n/, name)
    assert.ok(block.indexOf(saves) > block.indexOf('run: npm ci '), name)
  }
})

test('云端按改动挑 (#329)：PR 按 main 的记录挑，main 全跑并记下、合起来存进缓存，失败自动开工单；什么都不跑的机器不装 WebKit、不起检查', () => {
  assert.match(workflow, /NATIVE_MODE: \$\{\{ github\.event_name == 'push' && 'record' \|\| github\.event_name == 'pull_request' && 'select' \|\| inputs\.mode \|\| 'full' \}\}/)
  const native = job('native')
  // On main, only those a Mac goes through a second time are chosen (#906).
  const [select, later] = [/env\.NATIVE_MODE == 'select'/, /env\.NATIVE_MODE == 'record' && env\.NATIVE_WHERE == 'mac'/].map(part => part.source)
  // A runner cut off from GitHub for a minute is not a failed check (#734); what the choice compares with is fetched by
  // itself (record-commits.mjs), and tried again there.
  const fetching = new RegExp(/for try in 1 2 3; do\n\s+git fetch -q --no-tags --depth=1 origin "\$GITHUB_SHA" && break\n/.source +
    /\s+\[ "\$try" = 3 \] && exit 1\n\s+sleep \$\(\(try \* 10\)\)\n\s+done\n\s+git checkout -q --detach FETCH_HEAD\n/.source)
  assert.match(native, fetching, '只取要检查的提交，没成隔几秒再试，共三次，三次都不行才报红')
  const restoring = /\n\s+id: records\n\s+background: true\n\s+uses: actions\/cache\/restore@v6\n\s+with:\n\s+path: \.scratch\/cloud-records\n/.source
    + /\s+key: native-records-\$\{\{ github\.event\.pull_request\.base\.sha \|\| github\.sha \}\}\n\s+restore-keys: native-records-\n/.source
  assert.match(native, new RegExp(`- if: ${select} \\|\\| ${later}${restoring}`))
  const aside = native.indexOf('run: mkdir -p .scratch/cloud-records && mv .scratch/cloud-records .scratch/last-records\n')
  assert.ok(aside > native.indexOf('restore-keys: native-records-') && aside < native.indexOf('id: pick'), '上一轮的记录先挪开，不和这一轮记下的混在一起')
  const given = [/ env\.NATIVE_MODE == 'select' && '--select \.scratch\/cloud-records'\n/,
    /\s+\|\| env\.NATIVE_MODE == 'record' && env\.NATIVE_WHERE == 'mac' && '--later \.scratch\/last-records' \|\| ''\) \}\}\n/]
  assert.match(native, new RegExp(given.map(part => part.source).join('')))
  assert.match(native, /NATIVE_RECORD: \$\{\{ env\.NATIVE_MODE == 'record' && '--record \.scratch\/cloud-records' \|\| '' \}\}\n/)
  const after = native.slice(native.indexOf('id: pick'))
  assert.match(after, /- if: steps\.pick\.outputs\.ids != '' && !inputs\.try\n\s+run: node tools\/run-native-checks\.mjs --only "\$NATIVE_IDS" /, '只在有要跑的时候跑')
  const needed = /if: contains\(steps\.pick\.outputs\.browsers, 'webkit'\) && steps\.webkit\.outputs\.ready != 'true'\n/.source
  assert.match(after, new RegExp(needed + /\s+id: install\n\s+run: node tools\/install-webkit\.mjs\n/.source), '挑出来的没有要用它的就不装，放回了上次装好的也不装')
  const upload = new RegExp([/- if: env\.NATIVE_MODE == 'record' && steps\.pick\.outputs\.ids != ''\n\s+uses: actions\/upload-artifact@v7\n\s+with:\n/,
    /\s+name: native-records-\$\{\{ env\.NATIVE_WHERE \}\}-\$\{\{ matrix\.part \}\}\n/].map(part => part.source).join(''))
  assert.match(native, upload, 'Linux 和 Mac 同号的两台不重名')
  const records = job('records'), alarm = job('alarm')
  assert.match(records, /needs: \[native, native-mac, native-shell\]\n\s+if: github\.event_name == 'push' \|\| inputs\.mode == 'record'\n/, '真机检查全过才存记录')
  assert.match(records, /pattern: native-records-\*[\s\S]*merge-multiple: true[\s\S]*node tools\/cloud-records\.mjs settle \.scratch\/cloud-records[\s\S]*actions\/cache\/save@v6[\s\S]*key: native-records-\$\{\{ github\.sha \}\}/)
  assert.match(alarm, /needs: \[rules, native, native-mac, native-shell, swift-inputs, swift-shell, records\]\n/)
  assert.match(alarm, /\n\s+if: always\(\) && github\.event_name == 'push'\n/)
  // The Swift tests stay out only of a pull request, and only when all they run on has passed (#883).
  const [inputs, shell] = [job('swift-inputs'), job('swift-shell')]
  assert.match(inputs, /number=\$\(node tools\/swift-inputs\.mjs\)/)
  assert.match(inputs, /- if: github\.event_name == 'pull_request'\n\s+id: passed\n\s+uses: actions\/cache\/restore@v6/)
  assert.match(shell, /needs: swift-inputs\n\s+if: \$\{\{ !inputs\.try && needs\.swift-inputs\.outputs\.passed != 'true' \}\}\n/)
  assert.ok(shell.indexOf('actions/cache/save@v6') > shell.lastIndexOf('swift build'), '全过了才记下')
  assert.match(alarm, /issues: write[\s\S]*node tools\/main-alarm\.mjs "\$NEEDS"\n\s+env:\n\s+NEEDS: \$\{\{ toJSON\(needs\) \}\}/)
})

// Two checks of one name: the record, the times and a run asked for by name each know only one of them (#963).
test('真窗口检查的名字各不相同', () => {
  const ids = nativeChecks.map(check => check.id)
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [])
})

test('WebKit 只装在要用它的机器上，经 install-webkit.mjs（Linux 连系统库、缺 Ubuntu 源先补，#648）；真机检查不是在 WebKit 里开页面，就是起 Swift 外壳，没有别的内核（#624）', () => {
  // A machine keeps what installing put on it, on Linux as one archive (#883), for the same runner image, Playwright and
  // installer only; without it, the libraries' packages (#679), from an older image too. Does what was put back lack
  // anything, everything is installed. Of a job's machines the first packs it: the others' would not be kept.
  const steps = job('native'), has = (...parts) => assert.match(steps, new RegExp(parts.map(part => part.source).join('')))
  const browser = /\$\{\{ runner\.os == 'macOS' && '~\/Library\/Caches\/ms-playwright' \|\| format\('\{0\}\/webkit-installed', runner\.temp\) \}\}\n/
  has(/echo "webkit=\$ImageOS-\$ImageVersion-\$\(jq -r '\.packages\["node_modules\/playwright-core"\]\.version' package-lock\.json\)" >> "\$GITHUB_OUTPUT"\n/)
  has(/- if: env\.NATIVE_WHERE != 'shell'\n\s+id: installed\n\s+background: true\n\s+uses: actions\/cache\/restore@v6\n\s+with:\n\s+path: &browser /, browser,
    /\s+key: webkit-installed-\$\{\{ steps\.of\.outputs\.webkit \}\}-\$\{\{ hashFiles\('tools\/install-webkit\.mjs'\) \}\}\n(?!\s+restore-keys)/)
  has(/- if: steps\.installed\.outputs\.cache-hit == 'true'\n\s+id: webkit\n\s+background: true\n\s+run: node tools\/install-webkit\.mjs --back\n/,
    /\s+env:\n\s+WEBKIT_ARCHIVE: \$\{\{ runner\.temp \}\}\/webkit-installed\n/)
  has(/if: contains\(steps\.pick\.outputs\.browsers, 'webkit'\) && steps\.webkit\.outputs\.ready != 'true' && runner\.os == 'Linux'\n/,
    /\s+uses: actions\/cache@v6\n\s+with:\n\s+path: \$\{\{ runner\.temp \}\}\/webkit-debs\n/,
    /\s+key: webkit-debs-\$\{\{ steps\.of\.outputs\.webkit \}\}\n\s+restore-keys: webkit-debs-\n/)
  has(/run: node tools\/install-webkit\.mjs\n\s+env:\n/,
    /\s+WEBKIT_ARCHIVE: \$\{\{ strategy\.job-index == 0 && format\('\{0\}\/webkit-installed', runner\.temp\) \|\| '' \}\}\n/,
    /\s+WEBKIT_DEB_CACHE: \$\{\{ runner\.temp \}\}\/webkit-debs\n/)
  has(/- if: steps\.install\.outputs\.kept == 'true'\n\s+background: true\n\s+uses: actions\/cache\/save@v6\n\s+with:\n\s+path: \*browser\n/,
    /\s+key: \$\{\{ steps\.installed\.outputs\.cache-primary-key \}\}\n/)
  // Every check's own files too: nothing of Electron, the engine they ran in before (#624).
  const folder = new URL('./renderer-preview/', import.meta.url)
  for (const name of readdirSync(folder).filter(name => /\.m?js$/.test(name))) {
    assert.doesNotMatch(readFileSync(new URL(name, folder), 'utf8'), /from 'electron'|import\('electron'\)|spawnElectron|HICANVAS_TEST_ELECTRON/, name)
  }
  assert.ok(nativeChecks.every(check => check.browser === (check.file === 'shell' ? 'swift' : 'webkit')))
  // What lays words out with a Mac's fonts or holds pixels to its drawing is on GitHub's Macs, made like the one the
  // work is done on (#733, #754), after a merge; a pull request has it from Linux (#883, #893), the interface's parts held
  // to the old one's readings too (#716, #886). Nothing is left for the Mac that does the work.
  for (const name of ['renderer-smoke', 'outlines', 'details', 'text', 'export', 'flatten', 'controls']) {
    const all = nativeChecks.filter(check => check.id.replace(/-mac$/, '').replace(/-\d+$/, '') === name)
    assert.deepEqual([...new Set(all.map(check => `${check.merged ? '合并后' : '每次'} ${check.where}`))].sort(), ['合并后 mac', '每次 linux'], name)
  }
  const held = nativeChecks.filter(check => ['ui-kit', 'toolbar', 'readings'].includes(check.file))
  assert.ok(held.length === 89 && held.every(check => check.browser === 'webkit' && check.where === (check.merged ? 'mac' : 'linux')))
  assert.deepEqual(nativeChecks.filter(check => check.where === 'mac' && !check.merged).map(check => check.id), ['video', 'video-frames', 'film-export'])
  assert.deepEqual(nativeChecks.filter(check => check.where === 'local'), [])
  // The Swift shell's own checks (#621) need no browser.
  const inWindow = nativeChecks.filter(check => check.browser === 'swift')
  assert.ok(inWindow.every(check => check.where === 'shell'))
  // One for each of its machines, which opens the app once for all it goes through; between them every part, once (#884).
  assert.equal(inWindow.length, parts('native-shell').length)
  const written = readFileSync(new URL('./renderer-preview/shell-check.mjs', import.meta.url), 'utf8').match(/\nconst parts = \{\n([\s\S]*?)\n\}\n/)[1]
  assert.deepEqual(inWindow.flatMap(check => check.args).sort(), [...written.matchAll(/^ {2}([a-z]+): \{/gm)].map(part => part[1]).sort())
  assert.deepEqual(browsersFor(nativeChecks.filter(check => check.browser === 'swift')), [])
  assert.deepEqual(browsersFor(nativeChecks), ['webkit'])
  assert.deepEqual(browsersFor(nativeChecks.filter(check => check.id === 'host')), ['webkit'])
  assert.deepEqual(browsersFor([]), [])
})

test('云端 Mac 开跑前设成中文系统、装上苹方（#754）：整轮的 Mac 任务和试跑用的是同一步', () => {
  const step = new RegExp(/- if: runner\.os == 'macOS'\n\s+id: ours\n\s+background: true\n\s+run: \|\n/.source +
    /\s+defaults write -g AppleLanguages -array zh-Hans-US en-US\n\s+defaults write -g AppleLocale zh-Hans_US\n/.source +
    /\s+node tools\/cloud-pingfang\.mjs\n/.source)
  assert.match(job('native'), step)
  for (const name of ['native-mac', 'try']) assert.match(job(name), /steps: \*native-steps\n/)
})

test('一台机器的准备：各步在后台同时做，谁要用什么才等什么；一步的结果没等到之前谁也不读（#906、#918）', () => {
  for (const name of ['rules', 'native', 'swift-shell']) {
    const running = new Map()
    for (const step of stepsOf(name)) {
      if (step.startsWith('wait-all:')) running.clear()
      for (const id of step.match(/^wait: \[?([a-z, ]+)/)?.[1].split(', ') ?? []) assert.ok(running.delete(id), `${name}：等的 ${id} 不在后台`)
      // What a step puts out is there only once it has been waited for: read earlier it is empty, and says nothing.
      for (const [, id] of step.matchAll(/steps\.([a-z]+)\./g)) assert.ok(!running.has(id), `${name}：${id} 的结果还没等到就读了`)
      // The checks begin once all is there; only what is kept for later rounds is still on its way.
      if (step.includes('run-native-checks.mjs --only')) assert.ok([...running.values()].every(left => left.includes('uses: actions/cache/save@v6')))
      if (!step.includes('\n        background: true\n')) continue
      running.set(step.match(/(?:^|\n {8})id: ([a-z]+)\n/)?.[1] ?? step, step)
      // GitHub's own steps that read what it is told of the run do now and then read it half written there.
      assert.doesNotMatch(step, /uses: actions\/(?!cache(?:\/restore|\/save)?@)/, '同时做的步骤里只能用存取缓存的那几种')
    }
  }
  // The pages are bundled from the moment the packages are there, and the checks chosen; neither waits for the browser.
  const native = job('native'), browser = native.indexOf('- wait: [installed, built]\n')
  for (const early of ['bundle-ahead.mjs .scratch/native-checks/bundles', 'id: pick']) assert.ok(native.indexOf(early) < browser, early)
  assert.ok(native.indexOf('bundle-ahead.mjs') > native.indexOf('run: npm ci ') && native.indexOf('install-webkit.mjs --back') > browser)
})

test('Swift 改过的那一轮不从头编（#918）：主线从头编并存下产物，别处拿回来、按内容定源码时间后只编改过的', () => {
  const swift = job('swift-shell'), stamp = 'node tools/shell-source-times.mjs'
  // Stamped before anything is built, after a merge too: what is kept then knows the sources by the same times.
  assert.ok(swift.indexOf(stamp) > 0 && swift.indexOf(stamp) < swift.indexOf('swift test'), '编之前先定时间')
  assert.equal(swift.split("- if: github.event_name != 'push'\n        uses: actions/cache/restore@v6\n").length, 3, '主线从头编')
  const save = /- if: github\.event_name != 'pull_request'\n\s+uses: actions\/cache\/save@v6\n\s+with: \*swift-(?:debug|release)\n/g
  assert.equal([...swift.matchAll(save)].length, 2)
  assert.ok(swift.search(save) > swift.lastIndexOf('swift build'), '编完才存')
  // A cache is found by its paths as much as by its key: what the shell's machines ask for has to be what the tests keep.
  const steps = job('native')
  assert.match(steps, /with: &swift-debug\n\s+path: desktop\/mac\/\.build\n\s+key: swift-debug-[^\n]+\n\s+restore-keys: swift-debug-\$\{\{ steps\.of\./)
  assert.equal(swift.split('with: *swift-debug\n').length, 3, '取的和存的是同一份')
  assert.match(steps, /- if: steps\.built\.outcome == 'success' && steps\.built\.outputs\.cache-hit != 'true'\n\s+id: before\n/, '只在没有现成程序时')
  assert.ok(steps.indexOf(stamp) > 0 && steps.indexOf(stamp) < steps.lastIndexOf('run-native-checks.mjs --only'))
})

test('调大屏幕的小工具只在 GitHub 的机器上动手：先查在不在那里，再碰显示设置（#733）', () => {
  const source = readFileSync(new URL('./cloud-screen.swift', import.meta.url), 'utf8')
  const asks = source.indexOf(`environment["GITHUB_ACTIONS"] == "true" else {\n    stop(`)
  assert.ok(asks > 0 && asks < source.search(/CGMainDisplayID|CGDisplay|CGBegin|CGConfigure/), '不在 GitHub 上就先停下')
})

test('试跑 (#345)：手动点名几项真机检查，只开一台试跑机器跑它们，整轮的机器都不开；遇到没过就停，不论成败都留现场', () => {
  assert.match(workflow, /workflow_dispatch:\n\s+inputs:[\s\S]*\n\s+try:\n\s+description: [^\n]+\n\s+type: string\n[\s\S]*\n\s+runner:\n[\s\S]*options: \[ubuntu-latest, macos-26, macos-15\][\s\S]*\n\s+repeat:\n[^\n]+\n\s+type: number\n/)
  const whole = ['rules', 'native', 'native-mac', 'native-shell']
  for (const name of whole) assert.match(job(name), /\n\s+if: \$\{\{ !inputs\.try \}\}\n/, `${name} 试跑时不开`)
  // Its machine goes through the very steps the round's own do.
  assert.match(job('try'), /\n\s+if: \$\{\{ inputs\.try \}\}\n\s+runs-on: \$\{\{ inputs\.runner \}\}\n[\s\S]*\n {4}steps: \*native-steps\n/)
  const trial = stepsOf('native').find(step => step.startsWith('if: inputs.try\n'))
  assert.match(trial, /for i in \$\(seq "\$REPEAT"\); do[\s\S]*\n\s+node tools\/run-native-checks\.mjs --only "\$TRY" --lanes "\$TRY_LANES" \|\| exit 1\n/)
  // A trial runs as many at a time as the round's own machines do (#733), or as told.
  assert.match(trial, /TRY_LANES: \$\{\{ inputs\.lanes \|\| \(runner\.os == 'Linux' && '5' \|\| '2'\) \}\}$/)
  assert.match(trial, /TRY: \$\{\{ inputs\.try \}\}\n\s+REPEAT: \$\{\{ inputs\.repeat \}\}\n/, '点名经环境变量传，不拼进命令')
  const evidence = stepsOf('native').find(step => step.startsWith('if: failure() || inputs.try && always()\n'))
  assert.match(evidence, /name: \$\{\{ inputs\.try && 'try' \|\| format\('native-\{0\}-\{1\}', env\.NATIVE_WHERE, matrix\.part\) \}\}\n\s+path: \.scratch\n/)
  assert.match(workflow, /group: checks-\$\{\{ github\.ref \}\}\$\{\{ inputs\.try && format\('-try-\{0\}-\{1\}', inputs\.runner, inputs\.try\) \|\| '' \}\}\n/, 'Linux 和 Mac 的试跑可以同时跑')
})

test('英文排版检查的几份合起来正好是每个部件和窄窗口各走一遍，不漏不重（#539）', () => {
  const count = nativeChecks.filter(check => check.file === 'english-layout' && !check.merged).length
  const walked = Array.from({ length: count }, (_, i) => englishShare(i + 1, count).ids).flat()
  assert.deepEqual(walked.sort(), Object.keys(englishParts).sort())
})

test('真机检查：这台 Mac 上不在云端、没说 --where、--only、--shard 时按本机跑（按改动挑、分路），说了的和云端照旧（#597）', () => {
  const mac = { mac: true, cloud: false }
  assert.equal(whereFor({ ...mac }), 'local')
  assert.equal(whereFor({ ...mac, where: 'mac' }), 'mac')
  assert.equal(whereFor({ ...mac, only: 'text' }), null)
  assert.equal(whereFor({ ...mac, shard: '1/3' }), null)
  assert.equal(whereFor({ mac: true, cloud: true }), null)
  assert.equal(whereFor({ mac: false, cloud: false }), null)
  const local = nativeChecks.filter(check => check.where === 'local')
  assert.ok(laneCount(local, {}, 10) > 1, '本机那几项分几路同时跑')
})

test('真机检查用的端口不在系统自己往外连要用的那一段里，机器上谁也占不走（#745、#906）', () => {
  const lanes = Array.from({ length: 16 }, (_, i) => firstPort + i)
  assert.ok(lanes.every(mayListen) && mayListen(0) && !mayListen(43218), '预览认这几个端口，不认应用自己的')
  assert.ok(lanes.every(port => port > 1024 && port < (process.platform === 'linux' ? 32768 : 49152)), String(firstPort))
  // Asked in one place: a check with a range of its own refused the machine's (幻灯片, #906).
  const checks = new URL('./renderer-preview/', import.meta.url)
  const own = readdirSync(checks).filter(file => file.endsWith('.mjs') && /\bport < \d{5}/.test(readFileSync(new URL(file, checks), 'utf8')))
  assert.deepEqual(own, ['native-lane.mjs'])
  if (process.platform !== 'linux') return
  const [low] = readFileSync('/proc/sys/net/ipv4/ip_local_port_range', 'utf8').trim().split(/\s+/).map(Number)
  assert.ok(lanes.every(port => port < low), `这台机器从 ${low} 往上给`)
})
