const { contextBridge, ipcRenderer } = require('electron')
// Electron puts "Error invoking remote method '…': Error: " before what the shell said; the page
// shows only what the shell said, already in its 界面语言 (#546).
const invoke = (channel, ...values) => ipcRenderer.invoke(channel, ...values).catch(error => {
  throw new Error(String(error?.message ?? error).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''))
})
contextBridge.exposeInMainWorld('hiCanvasDesktop', {
  skillStatus: () => invoke('hicanvas:skill-status'),
  chooseSkillDirectory: () => invoke('hicanvas:skill-choose'),
  copySkillPrompt: () => invoke('hicanvas:skill-copy'),
  // The page's 界面语言, as it changes: the shell's menu and dialogs follow it.
  setLanguage: language => invoke('hicanvas:language', language),
})
