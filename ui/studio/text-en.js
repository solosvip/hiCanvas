import { uiTextEn } from '../text-en.js'

// The English of the studio's words (text.js): what the default interface calls each thing
// (ui/text-en.js).
const { tools, stylePanel, navigation, toolbar, preferences, imageToolbar } = uiTextEn
const themes = Object.freeze({ light: 'Light', dark: 'Dark', system: 'System' })

export const studioTextEn = Object.freeze({
  dock: toolbar.name,
  tools: Object.freeze({
    select: tools.select, hand: tools.hand, asset: 'Add Pictures', frame: tools.frame,
    rectangle: tools.rectangle, ellipse: tools.ellipse, triangle: tools.triangle, diamond: tools.diamond, hexagon: tools.hexagon, star: tools.star,
    cloud: tools.cloud, heart: tools.heart, arrow: tools.arrow, line: tools.line,
    draw: tools.draw, highlight: tools.highlight, eraser: tools.eraser, laser: tools.laser, text: tools.text, note: tools.note,
    'ai-image': tools['ai-image'], 'ai-draft': tools['ai-draft'], 'ai-film': tools['ai-film'], 'ai-slides': tools['ai-slides'],
  }),
  color: stylePanel.color, weight: stylePanel.size,
  colors: Object.freeze({
    black: stylePanel.colors.black, grey: stylePanel.colors.grey, red: stylePanel.colors.red, orange: stylePanel.colors.orange,
    yellow: stylePanel.colors.yellow, green: stylePanel.colors.green, blue: stylePanel.colors.blue, violet: stylePanel.colors.violet,
  }),
  weights: stylePanel.sizes,
  sizes: stylePanel.sizes,
  fills: Object.freeze({ none: stylePanel.fills.none, solid: stylePanel.fills.solid }),
  zoom: imageToolbar.zoom, zoomAt: navigation.zoom, minimap: navigation.minimap, map: 'Minimap',
  zoomRows: Object.freeze({
    'zoom-in': navigation.actions['zoom-in'], 'zoom-out': navigation.actions['zoom-out'],
    'reset-zoom': navigation.actions['reset-zoom'], 'fit-all': navigation.actions['fit-all'], 'fit-selection': navigation.actions['fit-selection'],
  }),
  showTools: preferences.leaveFocus,
  close: 'Close',
  menu: Object.freeze({
    name: 'hiCanvas menu', boards: 'All Boards', create: 'New Board', library: 'Image Results', models: 'Image Models', edit: 'Edit', view: 'View',
    theme: 'Appearance', settings: 'Preferences', shortcuts: 'Keyboard Shortcuts', duplicate: 'Duplicate', all: 'Select All', grid: 'Show Grid',
    snapMode: 'Snap to Objects', themes,
  }),
  boards: Object.freeze({
    title: 'All Boards', unnamed: 'Board', rename: 'Rename Board', renameShort: 'Rename', switch: 'Switch Board', recent: 'Recent boards', all: 'Show All',
    create: 'New Board', here: 'Open now', count: n => n ? `${n} ${n === 1 ? 'item' : 'items'}` : 'Empty', cancel: 'Cancel', remove: 'Delete',
    removeTitle: name => `Delete “${name}”?`,
    removeHint: 'It leaves the list, an AI connected to it can no longer read or change it, and image requests not sent yet are stopped. '
      + 'Your work files on this computer are kept.',
  }),
  ago: Object.freeze({
    now: 'Just now', minutes: n => `${n} min ago`, hours: n => `${n} hr ago`, yesterday: 'Yesterday', days: n => `${n} days ago`,
    date: (year, month, day) => new Date(year, month - 1, day).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' }),
  }),
  library: Object.freeze({
    title: 'Image Results', put: 'Place on Board', download: 'Download', none: 'No images yet', noneHint: 'Every image generated on this board is kept here',
  }),
  settings: Object.freeze({
    title: 'Settings', general: 'General', models: 'Models', connection: 'AI Access',
    theme: 'Appearance', themeNote: 'System follows your computer', themes,
    language: 'Language', languageNote: 'What menus, buttons and hints are written in',
    wheel: 'Scroll wheel', wheelNote: 'With a mouse, zooming with the wheel is handier',
    wheels: Object.freeze({ auto: 'Auto', trackpad: 'Pan', mouse: 'Zoom' }),
    snap: 'Snap to Objects', snapNote: 'While you drag, edges and centers of other objects attract',
    grid: 'Show Grid', gridNote: 'Dots across the board', motion: 'Less Motion', motionNote: 'Panels and views change without sliding',
    use: 'Use', using: 'In use', noKey: 'No key', edit: 'Edit', drop: 'Delete Model', dropShort: 'Delete',
    dropHint: 'Its settings and key are deleted; images already generated are kept',
    none: 'No models yet. Once you add one, AI image frames can generate and edit images.',
    modelsFoot: 'Keys stay on this computer. Nothing here calls an image service.',
    add: 'Add Model', cancel: 'Cancel', save: 'Save', name: 'Name', nameHint: 'For example: Work model', protocol: 'API format',
    protocols: Object.freeze({ 'openai-images': 'OpenAI Images', gemini: 'Gemini' }), address: 'Address', addressHint: 'https://',
    addressNotes: Object.freeze({
      'openai-images': 'Usually ends in /v1; the rest is added for you', gemini: 'Usually ends in /v1beta; the rest is added for you',
    }),
    model: 'Model ID', modelHint: 'The ID your provider gives', key: 'API key', keyHint: 'Paste the key; a local service may need none',
    keyKept: 'Saved; leave empty to keep it', clear: 'Clear key',
  }),
  connection: Object.freeze({
    help: 'Copy the setup instruction and send it to the AI in Rex or another client. It reads the notes on this computer, connects to your boards '
      + 'and checks that it works.',
    states: Object.freeze({
      installed: 'Skill in place', conflict: 'The skill you changed was kept, not updated', checking: 'Checking the skill…', missing: 'Skill not in place yet',
      error: 'Couldn’t check the skill',
    }),
    copy: 'Copy Setup Instruction', change: 'Change Folder', choose: 'Choose Folder',
    desktopOnly: 'The setup instruction can be copied in the hiCanvas desktop app.',
    foot: 'The skill updates with the app; if its folder can’t be found, you choose one. The AI uses the app’s own runtime, so there is no Node to install.',
  }),
  create: Object.freeze({ label: 'New Here', text: 'Text', picture: 'Add Pictures', ai: 'AI Image', frame: 'Frame', note: 'Note' }),
  export: Object.freeze({
    title: 'Export', what: 'What', all: 'Whole board', chosen: 'Selection', format: 'Format', background: 'Background', go: 'Export',
  }),
  boardMenu: Object.freeze({
    order: 'Order', front: 'Bring to Front', forward: 'Bring Forward', backward: 'Send Backward', back: 'Send to Back', arrange: uiTextEn.contextMenu.arrange,
    lock: 'Lock', unlock: 'Unlock', copyImage: 'Copy as Image', copySvg: 'Copy as SVG',
  }),
  bar: Object.freeze({
    name: 'Selection tools', more: 'More', named: (what, now) => `${what}: ${now}`, mixed: 'Mixed',
    colour: stylePanel.color, colours: stylePanel.colors, fill: stylePanel.fill, fills: stylePanel.fills, opacity: stylePanel.opacity,
    weight: stylePanel.size, weights: stylePanel.sizes, size: stylePanel.size, sizes: stylePanel.sizes,
    font: stylePanel.font, fonts: stylePanel.fonts,
    align: stylePanel.align, aligns: stylePanel.aligns, upDown: stylePanel.verticalAlign, upDowns: stylePanel.verticalAligns,
    dash: stylePanel.dash, dashes: stylePanel.dashes, shape: stylePanel.geo, shapes: Object.freeze({ ...tools, ...stylePanel.geos }),
    arrows: stylePanel.arrowheads, heads: stylePanel.heads, from: stylePanel.arrowheadStart, to: stylePanel.arrowheadEnd,
    path: stylePanel.arrowKind, paths: stylePanel.arrowKinds, spline: stylePanel.spline, splines: stylePanel.splines,
    replace: imageToolbar.replace, crop: imageToolbar.crop, done: imageToolbar.done, ratio: imageToolbar.aspect, reset: 'Reset',
    ratios: imageToolbar.aspects,
    zoom: imageToolbar.zoom, zoomIn: navigation.actions['zoom-in'], zoomOut: navigation.actions['zoom-out'],
    flipX: 'Flip horizontal', flipY: 'Flip vertical', turn: 'Rotate 90°', download: imageToolbar.download,
    alt: imageToolbar.alt,
    arrange: 'Align', tidy: 'Tidy up', group: 'Group', ungroup: 'Ungroup', merge: 'Merge into one image', fit: 'Fit to content',
    unframe: 'Remove frame', count: n => `${n} items`, export: 'Export',
    rewrite: 'Edit text', present: 'Present', replaceVideo: 'Replace video', downloadVideo: 'Download video',
  }),
  make: Object.freeze({
    names: Object.freeze({ image: tools['ai-image'], page: tools['ai-draft'], film: tools['ai-film'], slides: tools['ai-slides'] }),
    hints: Object.freeze({
      image: 'What should it show?', page: 'What page should it be?', film: 'What should happen in it?',
      slides: 'What are the slides about?',
    }),
    change: 'Say what to change', make: 'Generate', again: 'Regenerate', sending: 'Sending',
    named: (what, now) => `${what}: ${now}`, model: 'Model', loading: 'Loading models', addModel: 'Add a model',
    style: 'Style', length: 'Length', seconds: n => `${n} s`, pages: 'Pages', count: n => n === 1 ? '1 page' : `${n} pages`, own: 'Custom', size: 'Size',
    states: Object.freeze({ queued: 'Queued', running: 'Generating', pending: 'Sent to AI', working: 'AI is working', waiting: 'Waiting for AI' }),
  }),
  hints: Object.freeze({
    away: 'Nothing here', back: 'Back to content', title: 'Start with a picture', text: 'Drag pictures in, or pick a way',
    upload: 'Add pictures', uploadNote: 'Drag them in, or choose files', library: 'From the results', libraryNote: 'Every picture made before',
  }),
  show: Object.freeze({ full: 'Full screen', unfull: 'Exit full screen', leave: 'Exit slide show' }),
})
