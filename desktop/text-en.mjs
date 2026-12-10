// What the desktop shell says, in English: the same names and values as text.mjs. Its words for
// things follow the app's English (src/text-en.js): AI Access, the Skill, a setup instruction.
export const desktopTextEn = Object.freeze({
  fault: code => `This step didn’t work (${code}).`,
  cannotOpen: 'hiCanvas Can’t Open',
  menu: Object.freeze({
    about: 'About hiCanvas', ai: 'AI Access…', licenses: 'Third-Party Notices…', hide: 'Hide hiCanvas', hideOthers: 'Hide Others', showAll: 'Show All',
    quit: 'Quit hiCanvas',
    edit: 'Edit', undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select All',
    view: 'View', reload: 'Reload Board', actualSize: 'Actual Size', zoomIn: 'Zoom In', zoomOut: 'Zoom Out', fullScreen: 'Enter Full Screen',
    window: 'Window', minimize: 'Minimize', zoom: 'Zoom', close: 'Close Window',
  }),
  dialog: Object.freeze({ ok: 'OK', cancel: 'Cancel' }),
  licenses: Object.freeze({ title: 'Third-Party Notices', unopenable: 'The app’s third-party notices can’t be opened. Reinstall hiCanvas.' }),
  notices: Object.freeze({
    lang: 'en', title: 'hiCanvas Third-Party Notices', heading: 'Third-Party Notices',
    intro: version => `hiCanvas ${version} includes the third-party software below, each with its version, license and a link to its source code. `
      + 'The license texts follow further down the page.',
    runtime: 'Runtime', electron: 'Electron License', chromium: 'Licenses of Chromium and Its Components', node: 'Node.js License',
    webkit: 'Web engine: the WebKit that comes with macOS, part of the system rather than this app', packages: 'Packages',
    columns: Object.freeze({ name: 'Name', version: 'Version', license: 'License', source: 'Source' }), thisVersion: 'This version: ',
    own: 'hiCanvas and Upstream Cowart', originals: 'Fonts and Other License Texts', sourceNotices: 'Notices in the Source Code',
    texts: 'License Texts of the Packages', separator: ', ',
  }),
  notAllowed: 'This page isn’t allowed to manage the Skill.',
  link: Object.freeze({
    unsupported: 'This board address isn’t supported.',
    mismatch: 'The board link doesn’t match the data folder on this computer.',
    oldService: 'An old board service is still running. Save your work and update the service first.',
  }),
  skill: Object.freeze({
    unsupportedFile: 'The bundled Skill has a file that isn’t supported.',
    symlink: 'The Skill’s files include a symbolic link. Choose another folder, or tidy it up by hand and try again.',
    notFolder: 'hicanvas already exists but isn’t a folder.',
    changedDuring: 'The Skill was changed while it was being deployed. The original files were kept; try again.',
    keptChanged: old => `The old folder ${old} has your own files or changes, so it was kept. Check where it’s connected yourself.`,
    changedWhileMoving: old => `The old folder ${old} changed while it was being moved, so it was kept. Check where it’s connected yourself.`,
    linkUnfinished: reason => `The new folder is deployed, but linking the old folder didn’t finish: ${reason}`,
    chooseTitle: 'Choose Skill Folder',
    chooseAmong: list => `Several folders were found. Choose the skills folder your AI uses:\n${list}`,
    chooseNone: 'No Skill folder could be found. Choose where to deploy it; hiCanvas creates a hicanvas folder in it.',
    chooseButton: 'Deploy Here',
    notDeployed: 'The Skill isn’t deployed yet. Choose a folder to deploy it to.',
    skipped: 'Deploying was skipped. You can choose a folder here at any time.',
    conflictTitle: 'Keep the Changed Skill',
    conflictMessage: 'Your hiCanvas Skill differs from the bundled version',
    conflictDetail: (directory, files) => `Folder: ${directory}\nChanged files: ${files.join(', ')}\n`
      + 'Keeping your files won’t overwrite your changes; backing up and updating saves the whole old version in the app’s settings folder.',
    keep: 'Keep My Files', backup: 'Back Up and Update',
    accessTitle: 'AI Access', deployed: 'hiCanvas Skill deployed', notReady: 'hiCanvas Skill isn’t fully deployed',
    folder: path => `Folder: ${path}`, pickFolder: 'Choose a Skill folder.',
    close: 'Close', copy: 'Copy Setup Instruction', change: 'Change Folder', choose: 'Choose Folder',
    copyFirst: 'Deploy the Skill before copying the setup instruction.',
    copied: 'Setup instruction copied. Paste it to the AI you want to connect.',
    prompt: guide => `Connect hiCanvas to the AI host you’re working in. First read this file on this computer in full: ${guide}. `
      + 'Then set up MCP as it says and check that the tools work. Keep your other MCP servers and existing settings; don’t test with paid APIs.',
  }),
})
