import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, basename, dirname } from 'node:path'
import { discoverSkillDirectory } from './skill-discovery.mjs'
import { linkPreviousSkill } from './skill-migration.mjs'
import { installSkill, skillInstallState } from './skill-install.mjs'
import { describeDesktop, desktopError, desktopSaid, desktopWords } from './words.mjs'

// The Skill's deployment as the desktop app runs it: where it goes, what it asks, and its state for
// the page's AI 接入 tab. Its dialogs and what it says about the state are in the shell's 界面语言
// `language()` when they are shown (#546).
export function createSkillSetup({
  configDirectory, bundleDirectory, command, version, dialog, clipboard, parent = () => null, home = homedir(), env = process.env,
  language = () => 'zh-cn',
}) {
  // `note`: what the shell says about the state (its own sentence, or a failure), said when asked.
  let state = { status: 'checking' }, pending
  const words = () => desktopWords(language()).skill
  const shown = () => {
    const { note, ...rest } = state
    return note == null ? rest : { ...rest, message: describeDesktop(note, language()) }
  }
  const preferencesPath = join(configDirectory, 'skill-preferences.json')
  async function preferences() {
    try { return JSON.parse(await readFile(preferencesPath, 'utf8')) }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error }
  }
  async function remember(value) {
    await mkdir(configDirectory, { recursive: true })
    await writeFile(preferencesPath, JSON.stringify(value, null, 2) + '\n')
  }
  async function ask(options) {
    const owner = parent()
    return owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options)
  }
  async function chooseDirectory(candidates) {
    const text = words()
    const options = {
      title: text.chooseTitle, message: candidates.length ? text.chooseAmong(candidates.join('\n')) : text.chooseNone, buttonLabel: text.chooseButton,
      properties: ['openDirectory', 'createDirectory'], defaultPath: candidates[0] || home,
    }
    const owner = parent()
    const selected = await (owner ? dialog.showOpenDialog(owner, options) : dialog.showOpenDialog(options))
    if (selected.canceled || !selected.filePaths.length) return null
    const chosen = selected.filePaths[0]
    return basename(chosen) === 'hicanvas' ? dirname(chosen) : chosen
  }
  async function execute(choose) {
    try {
      const prefs = await preferences()
      const previous = await skillInstallState(configDirectory)
      const found = await discoverSkillDirectory({ home, env, savedDirectory: prefs.directory || previous?.directory })
      let directory = choose ? null : found.directory
      if (!directory && !choose && prefs.deferred) return state = { status: 'deferred', note: desktopSaid('skill.notDeployed') }
      if (!directory) directory = await chooseDirectory(found.candidates)
      // Cancelled while changing the folder: what there is stays as it is (#647). Only a Skill not yet deployed is skipped.
      if (!directory && choose && ['installed', 'conflict', 'error'].includes(state.status)) return state
      if (!directory) { await remember({ ...prefs, deferred: true }); return state = { status: 'deferred', note: desktopSaid('skill.skipped') } }
      await remember({ directory, deferred: false })
      const args = { bundleDirectory, skillDirectory: directory, configDirectory, command, version }
      let result = await installSkill(args)
      if (result.status === 'conflict') {
        const text = words()
        const answer = await ask({
          type: 'question', title: text.conflictTitle, message: text.conflictMessage, detail: text.conflictDetail(directory, result.conflicts),
          buttons: [text.keep, text.backup], defaultId: 0, cancelId: 0,
        })
        if (answer.response === 1) result = await installSkill({ ...args, backup: true })
      }
      const note = result.status === 'installed' ? await linkPreviousSkill(previous, result.destination) : undefined
      state = { ...result, note, guidePath: join(result.destination, 'references/connect.md'), command }
      return state
    } catch (error) { return state = { status: 'error', note: error } }
  }
  function setup(choose = false) {
    pending ||= execute(choose).finally(() => { pending = null })
    return pending.then(shown)
  }
  return {
    setup,
    async showConnection() {
      const ready = state.status === 'installed', text = words()
      const answer = await ask({
        type: 'info', title: text.accessTitle, message: ready ? text.deployed : text.notReady,
        detail: state.directory ? text.folder(state.destination) : shown().message || text.pickFolder,
        buttons: ready ? [text.close, text.copy, text.change] : [text.close, text.choose], defaultId: 0, cancelId: 0,
      })
      if (ready && answer.response === 1) this.copyPrompt()
      else if (answer.response > 0) await setup(true)
    },
    status: shown,
    // The instruction for the AI, in the 界面语言 too: whoever reads the app in English pastes it.
    copyPrompt() {
      if (state.status !== 'installed') throw desktopError('skill.copyFirst')
      clipboard.writeText(words().prompt(state.guidePath))
      return words().copied
    }
  }
}
