// The interface's words in English (spec #536), part for part as text.js, which has the
// 简体中文 original and says what each part is. Plain words, each thing named as the feature
// list names it and the same wherever it shows; names of commands, tools and menus in title
// case, sentences (hints, notices, fields' placeholders) in sentence case. The language check
// holds the two tables to the same names and the same values to fill in.
const actions = Object.freeze({
  undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', duplicate: 'Duplicate', delete: 'Delete', link: 'Edit Link', group: 'Group',
  ungroup: 'Ungroup', 'toggle-lock': 'Lock / Unlock', 'unlock-all': 'Unlock All', flatten: 'Flatten to Image', 'flip-x': 'Flip Horizontally',
  'flip-y': 'Flip Vertically', pack: 'Pack', 'fit-frame': 'Fit Frame to Content', 'remove-frame': 'Remove Frame', 'to-bookmark': 'Convert to Bookmark',
  'to-embed': 'Convert to Embed', 'auto-size': 'Auto Size',
})
export const uiTextEn = Object.freeze({
  actions,
  toolbar: Object.freeze({ name: 'Tools', more: 'More', moreTools: 'More Tools', handle: 'Move Toolbar', lock: 'Toggle Tool Lock' }),
  minimal: Object.freeze({ name: 'Tools', undo: actions.undo, redo: actions.redo }),
  navigation: Object.freeze({
    name: 'Navigation', zoom: percentage => `Zoom — ${percentage}`, minimap: 'Toggle Minimap', back: 'Back to Content', exitPen: 'Exit Pen Mode',
    actions: Object.freeze({
      'zoom-in': 'Zoom In', 'zoom-out': 'Zoom Out', 'reset-zoom': 'Zoom to 100%', 'fit-all': 'Zoom to Fit', 'fit-selection': 'Zoom to Selection',
    }),
  }),
  quickActions: Object.freeze({
    name: 'Quick Actions', undo: actions.undo, redo: actions.redo, delete: actions.delete, duplicate: actions.duplicate, actions: 'Actions',
    panel: Object.freeze({
      'align-left': 'Align Left', 'align-center-horizontal': 'Align Center Horizontally', 'align-right': 'Align Right', 'stretch-x': 'Stretch Horizontally',
      'align-top': 'Align Top', 'align-center-vertical': 'Align Center Vertically', 'align-bottom': 'Align Bottom', 'stretch-y': 'Stretch Vertically',
      'distribute-x': 'Distribute Horizontally', 'distribute-y': 'Distribute Vertically', 'stack-x': 'Stack Horizontally', 'stack-y': 'Stack Vertically',
      'reorder-back': 'Send to Back', 'reorder-backward': 'Send Backward', 'reorder-forward': 'Bring Forward', 'reorder-front': 'Bring to Front',
      'rotate-counterclockwise': 'Rotate Counterclockwise', 'rotate-clockwise': 'Rotate Clockwise', link: actions.link, group: actions.group,
      ungroup: actions.ungroup,
    }),
  }),
  mainMenu: Object.freeze({
    name: 'Menu', edit: 'Edit', view: 'View', exportAll: 'Export All As', embed: 'Insert Embed', media: 'Upload Media',
    copyAs: 'Copy As', exportAs: 'Export As', selectAll: 'Select All', transparent: 'Transparent', oldEditor: 'Switch to Old Editor',
  }),
  preferences: Object.freeze({
    name: 'Preferences', snapMode: 'Always Snap', toolLock: 'Tool Lock', grid: 'Show Grid', wrapMode: 'Select Only Enclosed', focusMode: 'Focus Mode',
    edgeScrolling: 'Edge Scrolling', dynamicSize: 'Dynamic Size', pasteAtCursor: 'Paste at Cursor', accessibility: 'Accessibility',
    reduceMotion: 'Reduce Motion', shortcuts: 'Keyboard Shortcuts', enhancedAccessibility: 'Enhanced Accessibility Mode', inputDevice: 'Input Device',
    auto: 'Auto (Trackpad)', trackpad: 'Trackpad', mouse: 'Mouse', invertZoom: 'Invert Mouse Zoom', theme: 'Theme', light: 'Light', dark: 'Dark',
    system: 'System', leaveFocus: 'Toggle Focus Mode', language: 'Language',
  }),
  shortcuts: Object.freeze({
    name: 'Keyboard Shortcuts', close: 'Close',
    groups: Object.freeze({
      tools: 'Tools', preferences: 'Preferences', edit: 'Edit', view: 'View', transform: 'Transform', text: 'Text Formatting', accessibility: 'Accessibility',
    }),
    pointerDown: 'Simulate Pointer Down', darkMode: 'Toggle Dark Mode', grid: 'Toggle Grid', zoomTool: 'Zoom Tool', contextMenu: 'Open Context Menu',
    stylePanel: 'Go to Style Panel',
    formats: Object.freeze({
      bold: 'Bold', italic: 'Italic', code: 'Code', highlight: 'Highlight', strike: 'Strikethrough', link: 'Link', heading: 'Heading',
      orderedList: 'Numbered List', bulletList: 'Bulleted List',
    }),
    selectNext: 'Select Next Shape', selectToward: 'Select Shape in Direction', enterLeave: 'Enter / Leave Container', pan: 'Pan View',
    nudge: 'Move Shape', nudgeFar: 'Move Shape Faster',
    rotate: Object.freeze({
      clockwise: 'Rotate Shape Clockwise', 'clockwise-fine': 'Rotate Shape Clockwise (Fine)', counterclockwise: 'Rotate Shape Counterclockwise',
      'counterclockwise-fine': 'Rotate Shape Counterclockwise (Fine)',
    }),
    enlarge: 'Enlarge Shape', shrink: 'Shrink Shape', repeat: 'Repeat Announcement',
  }),
  screenReader: Object.freeze({
    skip: 'Move Focus to Canvas', region: 'Status', many: count => `${count} shapes selected`,
    one: ({ label, name, position, total }) => `${label ? `${label}, ` : ''}${name}${position ? `. ${position} of ${total}` : ''}`,
    kinds: Object.freeze({
      rectangle: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle', diamond: 'Diamond', pentagon: 'Pentagon', hexagon: 'Hexagon', octagon: 'Octagon',
      star: 'Star', rhombus: 'Parallelogram', 'rhombus-2': 'Reversed Parallelogram', oval: 'Capsule', trapezoid: 'Trapezoid',
      'arrow-right': 'Right Block Arrow', 'arrow-left': 'Left Block Arrow', 'arrow-up': 'Up Block Arrow', 'arrow-down': 'Down Block Arrow',
      'x-box': 'X Box', 'check-box': 'Check Box', cloud: 'Cloud',
      heart: 'Heart', frame: 'Frame', note: 'Sticky Note', text: 'Text', arrow: 'Arrow', line: 'Line', draw: 'Drawing', highlight: 'Highlight',
      image: 'Image', video: 'Video', embed: 'Embed', bookmark: 'Bookmark', group: 'Group',
    }),
  }),
  stylePanel: Object.freeze({
    name: 'Styles', color: 'Color', opacity: 'Opacity', fill: 'Fill', dash: 'Dash', size: 'Size', moreFills: 'More Fills',
    opacityAt: percent => `Opacity — ${percent}%`, chosen: (style, choice) => `${style} — ${choice}`,
    font: 'Font', align: 'Align', verticalAlign: 'Vertical Align', geo: 'Shape', arrowKind: 'Path', arrowheads: 'Arrowheads', arrowheadStart: 'Start',
    arrowheadEnd: 'End', spline: 'Line Type',
    fontSample: 'Aa',
    colors: Object.freeze({
      black: 'Black', grey: 'Grey', 'light-violet': 'Light Violet', violet: 'Violet', blue: 'Blue', 'light-blue': 'Light Blue', yellow: 'Yellow',
      orange: 'Orange', green: 'Green', 'light-green': 'Light Green', 'light-red': 'Light Red', red: 'Red',
    }),
    fills: Object.freeze({ none: 'None', semi: 'Background', solid: 'Light', pattern: 'Hatched', 'lined-fill': 'Light Hatched', fill: 'Solid' }),
    dashes: Object.freeze({ draw: 'Hand-Drawn', dashed: 'Dashed', dotted: 'Dotted', solid: 'Solid' }),
    sizes: Object.freeze({ s: 'Small', m: 'Medium', l: 'Large', xl: 'Extra Large' }),
    fonts: Object.freeze({ draw: 'Handwriting', sans: 'Sans Serif', serif: 'Serif', mono: 'Monospace' }),
    aligns: Object.freeze({ start: 'Left', middle: 'Center', end: 'Right' }),
    verticalAligns: Object.freeze({ start: 'Top', middle: 'Middle', end: 'Bottom' }),
    geos: Object.freeze({ pentagon: 'Pentagon', octagon: 'Octagon', 'rhombus-2': 'Reversed Parallelogram', trapezoid: 'Trapezoid' }),
    arrowKinds: Object.freeze({ arc: 'Curved', elbow: 'Elbow' }),
    heads: Object.freeze({
      none: 'None', arrow: 'Arrow', triangle: 'Triangle', square: 'Square', dot: 'Dot', diamond: 'Diamond', inverted: 'Inverted Triangle', bar: 'Bar',
    }),
    splines: Object.freeze({ line: 'Straight', cubic: 'Curved' }),
    aiFrame: Object.freeze({
      name: 'AI Frame Size', size: 'Size', ratio: 'Aspect Ratio', w: 'AI Frame Width', h: 'AI Frame Height', lock: 'Lock Aspect Ratio',
      unlock: 'Unlock Aspect Ratio',
    }),
  }),
  contextMenu: Object.freeze({ arrange: 'Arrange', reorder: 'Order' }),
  imageToolbar: Object.freeze({
    name: 'Image', replace: 'Replace', crop: 'Crop', download: 'Download Original', alt: 'Alt Text', altMark: 'Alt', altField: 'Describe this image…',
    done: 'Done', zoom: 'Zoom', aspect: 'Aspect Ratio',
    aspects: Object.freeze({
      original: 'Original', square: 'Square 1:1', circle: 'Circle 1:1', landscape: 'Landscape 4:3', portrait: 'Portrait 3:4', wide: 'Widescreen 16:9',
    }),
    annotations: Object.freeze({
      edit: Object.freeze({
        idle: 'Edit by Annotations', sending: 'Generating from annotations', sent: 'Edit request sent', error: 'Couldn’t send. Try again.',
      }),
      html: Object.freeze({
        idle: 'Make Web Page from Annotations', sending: 'Sending web page request', sent: 'Web page request sent', error: 'Couldn’t send. Try again.',
      }),
    }),
  }),
  videoToolbar: Object.freeze({ name: 'Video', altField: 'Describe this video…' }),
  webToolbar: Object.freeze({
    name: 'AI Web Page Toolbar',
    annotations: Object.freeze({
      edit: Object.freeze({
        idle: 'Edit by Annotations', sending: 'Editing by annotations', sent: 'Edit by annotations done', error: 'Edit failed. Try again.',
      }),
      image: Object.freeze({
        idle: 'Make Image from Annotations', sending: 'Making image from annotations', sent: 'Image from annotations done',
        error: 'Couldn’t make the image. Try again.',
      }),
    }),
  }),
  filmToolbar: Object.freeze({ name: 'AI Film Toolbar' }),
  slidesToolbar: Object.freeze({
    name: 'AI Slides Toolbar', present: 'Present Slides',
    annotations: Object.freeze({
      edit: Object.freeze({
        idle: 'Edit by Annotations', sending: 'Editing by annotations', sent: 'Edit by annotations sent', error: 'Edit failed. Try again.',
      }),
    }),
  }),
  slidesShow: Object.freeze({
    name: 'AI Slides Presenter', close: 'Close Presentation', pages: 'Page Controls', previous: 'Previous Page', next: 'Next Page', play: 'Play',
    leave: 'Stop Playing', list: 'Slide Previews', jump: n => `Go to page ${n}`, page: n => `Page ${n}`, preview: n => `Page ${n} preview`,
    counter: (at, of) => `${at} / ${of}`,
    empty: 'Drag images or web page drafts into the AI slides to present them.', loading: 'Loading…',
    // Either language's default name (the old app's, the new one's) is the default here.
    deck: saved => !saved || saved === 'AI Slides' || saved === 'AI 幻灯片' ? 'AI Slides' : saved,
  }),
  embedDialog: Object.freeze({
    name: 'Insert Embed', titled: service => `Insert Embed — ${service}`, close: 'Close', url: 'URL', placeholder: 'https://example.com',
    hint: 'Paste a site’s URL to embed it.', invalid: 'We can’t embed this URL.', back: 'Back', cancel: 'Cancel', create: 'Create',
  }),
  linkDialog: Object.freeze({
    name: actions.link, close: 'Close', url: 'URL', placeholder: 'https://example.com', hint: 'The link opens in a new tab.',
    invalid: 'The link must be a valid URL.', cancel: 'Cancel', submit: 'Continue', clear: 'Clear',
  }),
  generationPanel: Object.freeze({
    name: 'AI Image Generation', model: 'Image Model', loading: 'Loading models…', noModel: 'Add an image model', reference: 'Reference Images',
    choose: 'Choose Reference Image', preview: n => `Reference image ${n}`, remove: n => `Remove reference image ${n}`, prompt: 'Custom Prompt',
    placeholder: 'Describe the image you want', send: 'Send Generation Request', generate: 'Generate', generating: 'Generating',
    sending: 'Generating, please wait…', sent: 'Generation request sent', failed: 'Couldn’t send. Try again.',
    notPicture: 'Choose an image file.', tooMany: n => `Up to ${n} reference images.`,
    page: Object.freeze({
      name: 'AI Web Page Generation', prompt: 'Custom Prompt', placeholder: 'Describe the web page you want', send: 'Send Draft Request', generate: 'Send',
      generating: 'Working', waiting: 'Waiting for Connection', sending: 'Sending', sent: 'Request saved',
    }),
    film: Object.freeze({
      name: 'AI Film Generation', placeholder: 'Describe the film’s content, shots and pace (15 seconds by default)', send: 'Send Film Request',
      styles: 'Film Style', length: 'Length', seconds: 's', lengthName: 'Film length (seconds)',
    }),
    slides: Object.freeze({
      name: 'AI Slides Generation', prompt: 'Custom Slides Prompt',
      placeholder: 'Describe the slides you want, or put images and web pages into the slides…',
      send: 'Send Slides Request', pages: 'Pages', pagesName: 'Number of slides', count: n => `${n} ${n === 1 ? 'page' : 'pages'}`, custom: 'Custom',
      customName: 'Custom number of slides',
    }),
    filmStyles: Object.freeze({
      'product-launch': ['Product Launch', 'Materials, shots and product highlights'], 'kinetic-type': ['Kinetic Type', 'Morphing letters, rhythmic layout'],
      'abstract-physics': ['Abstract Physics', 'Collisions, elasticity and continuous change'],
      'editorial-story': ['Editorial Story', 'Storyboarded scenes and paper collage'], 'data-flow': ['Data Flow', 'Particles, paths and data visuals'],
    }),
  }),
  pageEdit: Object.freeze({
    start: 'Edit Text', done: 'Finish Editing', saving: 'Saving web page content', failed: 'Couldn’t save the web page. Try again.',
  }),
  exportMenu: Object.freeze({
    name: 'Export', formats: 'Export Formats', film: 'Export as Film', image: 'Export as Image', html: 'Export as HTML',
    sending: 'Exporting', rendering: percent => `Rendering film ${percent}%`, sent: 'Export complete', failed: 'Export failed. Try again.',
    online: addresses => {
      const needs = addresses.length === 1 ? 'resource needs' : 'resources need'
      return `Export complete; ${addresses.length} online ${needs} a connection: ${new Intl.ListFormat('en').format(addresses)}`
    },
  }),
  tools: Object.freeze({
    annotation: 'Annotate', select: 'Select', hand: 'Hand', 'ai-image': 'AI Image', 'ai-draft': 'AI Web Page', 'ai-film': 'AI Film',
    'ai-slides': 'AI Slides', asset: 'Media', draw: 'Draw', eraser: 'Eraser', text: 'Text', arrow: 'Arrow', note: 'Sticky Note', line: 'Line',
    highlight: 'Highlighter', laser: 'Laser Pointer', frame: 'Frame', rectangle: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle',
    diamond: 'Diamond', hexagon: 'Hexagon', oval: 'Capsule', rhombus: 'Parallelogram', star: 'Star', cloud: 'Cloud', heart: 'Heart',
    'x-box': 'X Box', 'check-box': 'Check Box', 'arrow-left': 'Left Block Arrow', 'arrow-up': 'Up Block Arrow',
    'arrow-down': 'Down Block Arrow', 'arrow-right': 'Right Block Arrow',
  }),
})
