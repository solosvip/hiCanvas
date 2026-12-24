// The app's own words in 简体中文 (spec #536, ADR 0023): the new editor's host (#540), joined by
// 画板首页, the settings, the image results and the model settings (#541). The English is in
// text-en.js, part for part; app-language.js gives the one in use. The words are the old app's,
// so that nothing changes in Chinese, except where only a fault in the program can be the reason:
// one sentence with which (errors.fault, spec #536). A sentence with values to fill in is a function.

// The notes of an Excalidraw paste (src/new-editor/clipboard-excalidraw.js), each what it did that many times.
const excalidrawNotes = Object.freeze({
  unsupportedTypes: n => `${n} 个元素类型暂不支持，已跳过`, unsupportedFeatures: n => `${n} 个元素含暂不支持的特性，已跳过`,
  droppedBindings: n => `${n} 个缺失对象的绑定已去掉`, deletedElements: n => `${n} 个已删除元素已跳过`,
  nearestColors: n => `${n} 处颜色已换成画板里最接近的颜色`,
  colorsToBlack: n => `${n} 处描边颜色已换成黑色`, backgroundFallbacks: n => `${n} 处背景色已改用描边颜色`,
  mergedColors: n => `${n} 处描边与填充已合并为单色`, patternFills: n => `${n} 处填充已转成图案`, solidFills: n => `${n} 处未知填充已转成实色`,
  binnedWidths: n => `${n} 处线宽已分档`, roughLines: n => `${n} 处粗糙度已转成手绘线`, unsupportedFiles: n => `${n} 份附件暂不导入`,
})

export const appText = Object.freeze({
  // The new editor's frame (NewEditor.jsx) and its board (mount.js).
  editor: Object.freeze({
    name: 'hiCanvas 无限画布', canvas: '画板', openingBoard: '正在打开画板…', opening: '正在加载画布…', failed: message => `画板打不开：${message}`, retry: '重试',
    error: message => `操作失败：${message}`, toasts: '通知', close: '关闭',
  }),
  // hiCanvas's own buttons in the row at the top left (MenuExtras.jsx, #446).
  menu: Object.freeze({ settings: '设置', board: name => `画板：${name}`, switchBoard: '切换画板', results: '本画板的图片结果', resultsHint: '图片结果' }),
  // 画板首页 (src/conversations/BoardHome.jsx), shown when no board is open (ConversationApp.jsx).
  home: Object.freeze({
    none: '还没有画板', deleted: '画板已删除', pick: '选择一个画板继续，或开始新的创作。', welcome: '一张无限画布，放下你的所有灵感。',
    create: '新建画板', choose: '选择画板', retry: '重试',
  }),
  // 画板菜单 (BoardPopover.jsx, BoardActions.jsx). A board made without a name is named `untitled`
  // in the language it is made in, and keeps it.
  boards: Object.freeze({
    label: '画板', back: '返回画板列表', deleteTitle: '删除画板？', renameTitle: '重命名画板', createTitle: '新建画板',
    deleteHint: '删除后，该画板将从列表移除，连接它的 Agent 将停止读写。尚未发出的生图任务将停止。', keptFiles: '本机作品文件会保留。',
    cancel: '取消', deleting: '删除中…', confirmDelete: '确认删除', name: '画板名称', namePlaceholder: '例如：品牌海报', saving: '保存中…',
    saveName: '保存名称', createBoard: '创建画板', loading: '正在加载画板…', empty: '还没有画板，新建一个开始创作。', create: '新建画板',
    untitled: '新画板', unnamed: '画板', manage: title => `管理画板：${title}`, actions: title => `${title}的操作`, rename: '重命名', remove: '删除画板',
  }),
  // 图片结果 (ImageResultsDialog.jsx).
  results: Object.freeze({
    eyebrow: '当前画板', title: '图片结果', close: '关闭图片结果', hint: '生成的图片会保存在这里，插入失败也可以找回。',
    loading: '正在读取图片…', none: '还没有生成图片。', alt: '生成的图片', put: '放入画板', download: '下载',
  }),
  // 设置 (src/image-models/SettingsDialog.jsx): its 生图模型 tab, and the 生图模型 picker in it (ModelContext.jsx).
  settings: Object.freeze({
    title: '设置', close: '关闭设置', tabs: '设置分类', models: '生图模型', ai: 'AI 接入',
    help: '自行添加服务和模型。密钥只保存在本机；保存设置不会调用生图接口。', loading: '加载中…', reload: '重新加载',
    use: '生图时使用', added: '已添加的模型', inUse: '使用中', none: '尚未添加模型。添加后即可在 AI 图片框中生成或使用参考图改图。', edit: '编辑', remove: '删除',
    editModel: name => `编辑模型 ${name}`, removeModel: name => `删除模型 ${name}`, add: '添加模型',
    confirmRemove: name => `删除模型配置“${name}”？已生成的图片会保留。`,
    picker: '生图模型', pickerLoading: '加载模型…', pickerEmpty: '请添加生图模型', choose: '请选择',
  }),
  // A model's form in 设置 (ModelForm.jsx).
  model: Object.freeze({
    editTitle: '编辑模型', addTitle: '添加模型', name: '显示名称', namePlaceholder: '给这组配置起个名字', protocol: '接口格式',
    openai: 'OpenAI Images 兼容', gemini: 'Gemini generateContent', baseUrl: 'API 基础地址', baseUrlPlaceholder: '填写服务商提供的基础地址',
    geminiHelp: '通常以 /v1beta 结尾。自动追加 /models/模型名:generateContent。', openaiHelp: '通常以 /v1 结尾。自动追加 /images/generations 或 /images/edits。',
    model: '模型名', modelPlaceholder: '填写服务商给出的模型标识，不限预设列表', key: 'API 密钥', keySaved: '已保存；留空保留原密钥',
    keyPlaceholder: '填写密钥；无鉴权的本机接口可留空', clearKey: '清除已保存的密钥', cancel: '取消', saving: '保存中…', save: '保存模型',
  }),
  // 设置's AI 接入 tab (src/ai-connection/AIConnection.jsx); what the desktop app itself says there is its own (#546).
  ai: Object.freeze({
    title: '让 AI 使用你的画板', help: '复制接入指令，发给 Rex 或其他客户端里的 AI。它会读取本机说明，配置 MCP 并检查连接。',
    desktopOnly: '请在 hiCanvas 桌面应用中部署 Skill 和复制接入指令。', installed: 'Skill 已部署', conflict: '现有 Skill 已保留，尚未更新',
    checking: '正在检查 Skill…', missing: 'Skill 尚未部署', copy: '复制接入指令', changeFolder: '更改部署目录', chooseFolder: '选择部署目录',
    footer: 'Skill 随应用更新；找不到目录时由你选择。MCP 使用应用自带的运行环境，无需另装 Node。',
  }),
  // The film styles (src/filmConfig.js), each its name and what it is good for; what the Agent is told
  // of them is in 简体中文 (src/agent-prompts.js).
  films: Object.freeze({
    'product-launch': ['产品发布', '材质、镜头与产品亮点'], 'kinetic-type': ['动态文字', '字形变换与节拍排版'],
    'abstract-physics': ['抽象物理', '碰撞、弹性与连续形变'], 'editorial-story': ['叙事短片', '分镜叙事与纸感拼贴'],
    'data-flow': ['数据流', '粒子、路径与信息可视化'],
  }),
  // A slide set exported as HTML (src/slides-export-html.js), in the language at the moment of the
  // export: the pages' language mark, the folder of a set with no name, and Play.html's buttons.
  slidesExport: Object.freeze({ lang: 'zh-CN', untitled: 'AI 幻灯片', pages: '翻页控制', previous: '上一页', next: '下一页' }),
  // 导出's short notices when its button is gone (export-jobs.js, #907), of what was exported.
  exports: Object.freeze({
    web: '网页', film: '影片', slides: '幻灯片', done: kind => `${kind}导出完成`, failed: kind => `${kind}导出失败`,
    online: (name, addresses) => `${name}；${addresses.length} 项在线资源需要联网：${addresses.join('，')}`,
    unexplained: '请再试一次。',
    // Asked before the board is left or the window closed while one is under way (save-guard.js).
    leaving: Object.freeze({ message: '正在导出，现在离开会中断。仍要离开？', leave: '离开', stay: '取消' }),
  }),
  // The notices of the board's requests to the Agent (request-feedback.js).
  requests: Object.freeze({
    failed: '画板任务未完成', done: '画板任务已完成', waiting: '等待 Agent 连接', working: 'Agent 正在制作', sent: '画板请求已发送',
    waitingHint: '请求已保存在本对话。从 REX 中让 Agent 重新连接这个画板，即可继续处理。', doneHint: '结果已返回画板。',
    sentHint: '可继续编辑画板，结果会回到本对话。',
  }),
  // 按标注修改's notices (annotation-send.js).
  annotations: Object.freeze({
    failed: '按标注修改未完成', failedHint: '操作失败，请检查设置。', tooLarge: '当前图片尺寸太大，暂不支持',
    tooLargeHint: (width, height) => `图片与标注的导出尺寸为 ${width} × ${height}。`
      + '请将图片缩小到长边不超过 4096px、总像素不超过 1600 万，或将图片外的标注移近后重试。',
  }),
  // What is not saved yet (src/persistenceFeedback.js, the old app's notice too): which, and why.
  saves: Object.freeze({
    kinds: Object.freeze({ canvas: '画板修改', selection: '选择状态', view: '视角', html: '网页编辑' }), retry: '重试保存',
    unsaved: (kinds, reasons) => `${kinds.join('、')}尚未保存。${reasons.length ? `${reasons.join('；')} ` : ''}请保持页面打开，检查本机服务后重试。`,
  }),
  // The notice of work the service will not take (conflict-backup.js, #398).
  conflict: Object.freeze({
    backUp: '备份当前修改', load: '加载最新画布', changed: '画布已被其他操作更新，当前修改尚未保存。请先备份，再加载最新画布。',
    refused: reason => `本机服务没有收下当前修改：${String(reason).replace(/[。.]$/, '')}。请先备份，再加载最新画布。`,
    backedUp: '备份已保存到下载目录。现在可以加载最新画布。', changedDuringBackup: '备份已保存；画布又有新修改，请再次备份后加载最新画布。',
    backUpAgain: '画布又有新修改，请再次备份后加载最新画布。', backupFailed: reason => `备份失败，当前修改仍保留在画布中：${reason}`,
    loadFailed: reason => `加载失败，当前修改仍保留在画布中：${reason}`,
  }),
  // What the editor says after a paste, through the editing layer (its notice).
  notices: Object.freeze({
    excalidraw: (counts, empty) => [empty && '没有可导入的内容', ...Object.entries(counts).map(([note, n]) => excalidrawNotes[note]?.(n))]
      .filter(Boolean).join('；'),
  }),
  // Why something did not work, each by its name (app-language.js, appError).
  errors: Object.freeze({
    // Only a fault in the program makes these: one sentence, with which (spec #536).
    fault: code => `这一步没做成（${code}）。`,
    // The local service.
    serviceSilent: '本机服务没有回应，改动先留在窗口里。', serviceRefused: status => `本机服务拒绝了这次请求（${status}）。`,
    receiptUnreadable: '本机服务的回执读不出来。', notReady: '画板尚未准备好，请稍后再试。',
    // The host's own requests to the local service (src/conversations/client.js, canvasLifecycle.js, src/image-models/client.js).
    serviceUnreachable: '无法连接 hiCanvas 本机服务，请检查服务是否正在运行。', serviceGarbled: '本机接口返回异常，请重启 hiCanvas 服务后重试。',
    requestFailed: status => `本机请求失败：${status}`, boardFailed: '画板操作失败。', failed: '操作失败。', boardNotLoaded: '画板尚未加载，已停止读写。',
    oldService: '旧版画板服务仍在运行，请先保存作品并更新服务，再重新打开 hiCanvas。',
    // Saving and leaving (save-guard.js, src/canvasNavigation.js, src/backupCanvas.js).
    unsaved: reason => `画板修改尚未保存：${reason}`, noReply: '本机服务没有答复', changedWhileSaving: '保存期间画板又有修改，请稍后再切换。',
    notSaved: '画板未能保存。', conflictFirst: '请先处理画板版本冲突。', backupNotSaved: '备份未保存，请重试。', finishFirst: '请先结束当前操作，再加载最新画布。',
    // Copying and pasting.
    clipboardReadUnsupported: '此窗口不支持读取剪贴板。', clipboardWriteUnsupported: '此窗口不支持写入剪贴板。',
    clipboardCopyLate: '复制的内容没来得及放进剪贴板，请再复制一次。', clipboardPasteMissed: '没拿到剪贴板里的内容，请再粘贴一次。',
    clipboardTooLarge: '剪贴板内容超过大小上限。', clipboardDamaged: '内部剪贴板 JSON 无效。', oldTldrawFormat: '暂不支持旧版 data-tldraw 复制格式。',
    externalTooLarge: '外部剪贴板内容超过大小上限。', plainTooLarge: '外部纯文本超过大小上限。', htmlTooDeep: 'HTML 节点或深度超过上限。',
    htmlTooLarge: 'HTML 节点超过上限。', iframeTooLarge: 'iframe HTML 超过结构上限。', iframeAlone: '请只粘贴一个独立 iframe；不能混有其他代码。',
    iframeAddress: 'iframe src 必须是完整的 HTTP(S) 网址。', badAddress: '网址无效、包含凭据或超过大小上限。',
    copyUnsupported: '当前环境不能写入这种剪贴板格式。',
    excalidraw: Object.freeze({
      json: 'Excalidraw 数据无效：JSON 解析失败。', list: 'Excalidraw 数据无效：元素或文件列表无效或超过上限。',
      structure: 'Excalidraw 数据无效：结构超过上限。', number: 'Excalidraw 数据无效：数值必须有限。', field: 'Excalidraw 数据无效：包含非法字段。',
      ids: 'Excalidraw 数据无效：元素编号缺失、重复或过长。', type: 'Excalidraw 数据无效：元素类型无效。',
      values: 'Excalidraw 数据无效：几何或样式数值必须有限。', bounds: 'Excalidraw 数据无效：尺寸、线宽或透明度越界。',
      style: 'Excalidraw 数据无效：样式字段无效。', groups: 'Excalidraw 数据无效：分组引用无效。', references: 'Excalidraw 数据无效：引用字段无效。',
      state: 'Excalidraw 数据无效：元素状态无效。', bindings: 'Excalidraw 数据无效：绑定字段无效。', coordinates: 'Excalidraw 数据无效：转换后的坐标越界。',
    }),
    // Pictures and videos brought in (media-upload.js, image-decode.js, video-file.js).
    imageReadFailed: '图片读取失败。', imageReadCancelled: '图片读取已取消。', imageDecodeTimeout: '图片解码超时。',
    imageDamaged: '图片损坏或浏览器不支持该编码。', imageTooBig: '图片尺寸超限。', svgTooLarge: 'SVG 需要非空且不超过 2 MiB。',
    imageTooLarge: '图片需要非空且不超过 20 MB。', imageMismatch: '图片损坏或文件头与格式不符。', formatUnsupported: '文件格式暂不支持，未导入。',
    tooManyFiles: '一次最多导入 100 个媒体文件。', svgBatchTooLarge: '一批 SVG 合计不能超过 8 MiB。', someFiltered: '部分文件格式暂不支持，已过滤。',
    importCancelled: '导入已取消', uploadFailed: '媒体上传失败。', notes: list => list.join('；'),
    cleanupAfter: before => `${String(before).replace(/[。.]$/, '')}；本次临时文件未完全清理，请稍后重试。`,
    cleanupLeft: '本次临时文件未完全清理，请稍后重试。', bookmarkPictures: '无法准备书签图片。',
    videoType: '请选择 MP4、WebM 或 MOV 视频。', videoTooLarge: '视频需要非空且不超过 37 MB。', videoReadFailed: '视频读取失败。',
    videoReadCancelled: '视频读取已取消。', videoReadTimeout: '视频读取超时。', videoDamaged: '视频损坏或当前浏览器不支持该编码。', videoSize: '视频尺寸无效。',
    resultNotLoaded: '结果已保存，但图片未能载入。可在“菜单栏 → 图片结果”中找回或下载。',
    // Generating, editing, exporting and printing.
    notSavedNoImage: '画板尚未保存，未调用生图。', notSavedNoRequest: '画板尚未保存，未发送请求。', slidesNotSaved: '幻灯片尚未保存，未发送请求。',
    targetGoneNoImage: '原目标已删除，未调用生图。', targetGoneNoRequest: '原目标已删除，未发送请求。', busyEditing: '画板正在编辑或保存，请稍后再试。',
    otherScreenshot: '另一张标注截图还在生成，请稍后再试。', chooseImage: '请选择一张图片后再按标注生成网页。',
    chooseWebPage: '请选择一个已生成网页的 AI 网页。', chooseFilm: '请选择 AI 影片。', chooseSlides: '请选择一个 AI 幻灯片。',
    chooseFilledSlides: '请选择一个已有内容的 AI 幻灯片。', slidesEmpty: '当前 AI 幻灯片还没有可导出的页面。',
    slidesTooMany: most => `一套幻灯片最多导出 ${most} 页。`, slidePageTooLarge: '这一页超过 32 MiB。',
    // One page of a set exported as HTML failed (#874), `why` said in full: the first; a later one, those before it saved
    // in `folder`; and Play.html, which turns them, when all are there.
    slidePageNotExported: (page, why) => `第 ${page} 页没有导出来：${why}`,
    slidePartExported: (page, folder, why) => `第 ${page} 页没有导出来，「${folder}」文件夹里只有前 ${page - 1} 页，不是完整的一套。原因：${why}`,
    slidesNotPlayable: (folder, why) => `每一页都存进「${folder}」文件夹了，翻页用的 Play.html 没有存下：${why}`,
    originalMissing: '当前图片没有可读取的原始文件。',
    originalUnreadable: status => `读取当前图片失败：${status}`, slidePageNotDrawn: '图片页没有画出来。', downloadFailed: status => `读取原图失败：${status}`,
    pageChanged: '这个网页已在别处修改，这次的文字修改没有保存。', pageNotReady: '网页编辑通道尚未就绪，请稍后重试。',
    pageWordsMade: '这段字是网页自己算出来的，要改请让 Agent 改。',
    printClosed: '打印已关闭。', printBusy: '上一次打印正在准备。', printIncomplete: '打印画面不完整。', printTimeout: '准备打印画面超时。',
    printUnreadable: '打印画面无法读取。',
    // Exporting a film (src/filmExport.js, src/filmExportSession.js).
    filmVideoCodec: '当前浏览器不支持 H.264 MP4 编码，请使用支持 WebCodecs 的新版浏览器导出。',
    filmEncoderBusy: '系统这会儿腾不出编码器，过一会儿再导出一次。',
    filmAudioCodec: '当前浏览器不支持 AAC 音频编码，无法导出带音乐的 MP4。', filmCancelled: '已取消影片导出。',
    filmSoundtrackInvalid: '影片音轨无效或时长不匹配。', filmSilent: '未获得影片音乐或音效，请重新生成包含完整 renderAudio 音轨的影片。',
    filmPageReloaded: '影片导出页已重新加载，请重新导出。', filmPageGone: '影片导出页已卸载。', filmPageNavigated: '影片导出页已导航，请重新导出。',
    filmExportEnded: '影片导出已结束。',
  }),
})
