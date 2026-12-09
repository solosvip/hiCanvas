const { contextBridge, ipcRenderer } = require('electron')
// Electron puts "Error invoking remote method '…': Error: " before what the shell said; the page
// shows only what the shell said, already in its 界面语言 (#546).
const invoke = (channel, ...values) => ipcRenderer.invoke(channel, ...values).catch(error => {
  throw new Error(String(error?.message ?? error).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''))
})
// The computer's preferred languages, which the shell passes in (main.mjs): the page starts its
// 界面语言 by them (#546).
const systemLanguages = (() => {
  const flag = '--hicanvas-system-languages='
  try { return JSON.parse(process.argv.find(value => value.startsWith(flag))?.slice(flag.length) ?? '[]').filter(tag => typeof tag === 'string') }
  catch { return [] }
})()
contextBridge.exposeInMainWorld('hiCanvasDesktop', {
  systemLanguages: Object.freeze(systemLanguages),
  skillStatus: () => invoke('hicanvas:skill-status'),
  chooseSkillDirectory: () => invoke('hicanvas:skill-choose'),
  copySkillPrompt: () => invoke('hicanvas:skill-copy'),
  // The page's 界面语言, as it changes: the shell's menu and dialogs follow it.
  setLanguage: language => invoke('hicanvas:language', language),
  // Which editor the page shows (#584): the shell's menu offers the other.
  setEditor: editor => invoke('hicanvas:editor', editor),
})
