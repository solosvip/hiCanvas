// The app's own words in 简体中文 (spec #536, ADR 0023): the new editor's host (#540), joined by
// 画板首页, the settings, the image results and the model settings (#541). The English is in
// text-en.js, part for part; app-language.js gives the one in use. The words are the old app's,
// so that nothing changes in Chinese, except where only a fault in the program can be the reason:
// one sentence with which (errors.fault, spec #536). A sentence with values to fill in is a function.

// The notes of an Excalidraw paste (src/new-editor/clipboard-excalidraw.js), each what it did that many times.
const excalidrawNotes = Object.freeze({
  unsupportedTypes: n => `${n} 个元素类型暂不支持，已跳过`, unsupportedFeatures: n => `${n} 个元素含暂不支持的特性，已跳过`,
  droppedBindings: n => `${n} 个缺失对象的绑定已去掉`, deletedElements: n => `${n} 个已删除元素已跳过`,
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
    // Saving and leaving (save-guard.js, src/canvasNavigation.js, src/backupCanvas.js).
    unsaved: reason => `画板修改尚未保存：${reason}`, noReply: '本机服务没有答复', changedWhileSaving: '保存期间画板又有修改，请稍后再切换。',
    notSaved: '画板未能保存。', conflictFirst: '请先处理画板版本冲突。', backupNotSaved: '备份未保存，请重试。', finishFirst: '请先结束当前操作，再加载最新画布。',
    // Copying and pasting.
    clipboardReadUnsupported: '此窗口不支持读取剪贴板。', clipboardWriteUnsupported: '此窗口不支持写入剪贴板。',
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
    slidesTooLarge: '离线幻灯片超过200页或20 MiB原始HTML。', originalMissing: '当前图片没有可读取的原始文件。',
    originalUnreadable: status => `读取当前图片失败：${status}`, slidePageNotDrawn: '图片页没有画出来。', downloadFailed: status => `读取原图失败：${status}`,
    pageChanged: '这个网页已在别处修改，这次的文字修改没有保存。', pageNotReady: '网页编辑通道尚未就绪，请稍后重试。',
    printClosed: '打印已关闭。', printBusy: '上一次打印正在准备。', printIncomplete: '打印画面不完整。', printTimeout: '准备打印画面超时。',
    printUnreadable: '打印画面无法读取。',
  }),
})
