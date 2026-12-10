// What the desktop shell says, in 简体中文 (spec #536): its menu, its windows' titles, its dialogs
// and what it tells the page about the Skill. The English, with the same names, is text-en.mjs; the
// shell says them in the 界面语言 the page last told it (language.mjs).
export const desktopText = Object.freeze({
  fault: code => `这一步没做成（${code}）。`,
  cannotOpen: 'hiCanvas 无法打开',
  menu: Object.freeze({
    about: '关于 hiCanvas', ai: 'AI 接入…', licenses: '第三方许可声明…', hide: '隐藏 hiCanvas', hideOthers: '隐藏其他应用', showAll: '显示全部',
    quit: '退出 hiCanvas',
    edit: '编辑', undo: '撤销', redo: '重做', cut: '剪切', copy: '复制', paste: '粘贴', selectAll: '全选',
    view: '视图', reload: '重新加载画板', actualSize: '实际大小', zoomIn: '放大', zoomOut: '缩小', fullScreen: '进入全屏',
    window: '窗口', minimize: '最小化', zoom: '缩放', close: '关闭窗口',
  }),
  // The buttons of a page's alert and confirm boxes in the Swift shell (#617).
  dialog: Object.freeze({ ok: '好', cancel: '取消' }),
  licenses: Object.freeze({ title: '第三方许可声明', unopenable: '应用里的第三方许可声明打不开，请重新安装 hiCanvas。' }),
  // The notices page the packer writes (tools/third-party-notices.mjs), one in each language.
  notices: Object.freeze({
    lang: 'zh-CN', title: 'hiCanvas 第三方许可声明', heading: '第三方许可声明',
    intro: version => `hiCanvas ${version} 随附以下第三方软件。每一项都列出版本、许可和源码地址，许可原文在页面下方。`,
    runtime: '运行环境', electron: 'Electron 许可', chromium: 'Chromium 及其组件的许可', node: 'Node.js 许可',
    webkit: '网页内核：macOS 自带的 WebKit，随系统提供，不在本应用里', packages: '软件包',
    columns: Object.freeze({ name: '名称', version: '版本', license: '许可', source: '源码地址' }), thisVersion: '此版本：',
    own: 'hiCanvas 自身与上游 Cowart', originals: '字体与其他原文', sourceNotices: '源码里的声明', texts: '软件包的许可原文', separator: '、',
  }),
  notAllowed: '不允许此页面操作 Skill。',
  link: Object.freeze({
    unsupported: '画板地址不受支持。', mismatch: '画板链接与本机资料目录不匹配。', oldService: '旧版画板服务仍在运行，请先保存作品并更新服务。',
  }),
  skill: Object.freeze({
    unsupportedFile: '随附 Skill 包含不支持的文件。',
    symlink: 'Skill 文件包含符号链接，请选择其他目录或手动整理后重试。',
    notFolder: 'hicanvas 已存在，但不是文件夹。',
    changedDuring: '部署期间 Skill 已被修改，原文件已保留，请重试。',
    keptChanged: old => `原目录 ${old} 包含用户文件或修改，已保留，请手动确认其接入位置。`,
    changedWhileMoving: old => `原目录 ${old} 在迁移期间发生修改，已保留，请手动确认其接入位置。`,
    linkUnfinished: reason => `新目录已部署；原目录链接未完成：${reason}`,
    chooseTitle: '选择 Skill 目录',
    chooseAmong: list => `检测到多个目录，请选择 AI 使用的技能根目录：\n${list}`,
    chooseNone: '未找到可确定的 Skill 目录，请选择部署位置。hiCanvas 会在此目录中创建 hicanvas 文件夹。',
    chooseButton: '部署到此目录',
    notDeployed: '尚未部署 Skill，请选择部署目录。',
    skipped: '已跳过部署，可随时在这里选择目录。',
    conflictTitle: '保留修改过的 Skill',
    conflictMessage: '现有 hiCanvas Skill 与随附版本不同',
    conflictDetail: (directory, files) => `目录：${directory}\n修改文件：${files.join('、')}\n保留现有文件不会覆盖你的修改；备份并更新会把完整旧版保存在应用配置目录。`,
    keep: '保留现有文件', backup: '备份并更新',
    accessTitle: 'AI 接入', deployed: 'hiCanvas Skill 已部署', notReady: 'hiCanvas Skill 尚未部署完成',
    folder: path => `目录：${path}`, pickFolder: '请选择 Skill 目录。',
    close: '关闭', copy: '复制接入指令', change: '更改部署目录', choose: '选择部署目录',
    copyFirst: '请先完成 Skill 部署，再复制接入指令。',
    copied: '接入指令已复制，粘贴给要接入的 AI 即可。',
    prompt: guide => `请把 hiCanvas 接入你当前工作的 AI 宿主。先完整阅读本机文件：${guide}，再按说明配置 MCP 并验证工具可用。保留其他 MCP 和已有配置；不要调用收费接口测试。`,
  }),
})
