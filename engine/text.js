// The editing layer's words in 简体中文 (spec #536, ADR 0023): what its failures and notices say,
// a sentence with values to fill in being a function. engine/words.js picks the table and says
// them; the English, with the same names and values, is engine/text-en.js. The sentences are as
// they were, except where only a fault in the program can be the reason: one sentence with which.
export const engineText = Object.freeze({
  fault: code => `这一步没做成（${code}）。`,
  runtime: Object.freeze({
    closed: '编辑器运行时已关闭。',
    submitting: '编辑操作正在提交。',
    stuck: '没保存上的改动和服务端对不上，请先备份再放弃。',
    unsavedConflict: cause => `没保存上的改动与服务端冲突：${cause}`,
    gestureConflict: cause => `手势与服务端冲突：${cause}`,
    gestureActive: '已有手势尚未结束。',
    gestureOver: '手势已结束。',
    tooMuch: '改动太多，无法一次提交',
    replayLimit: '服务端持续变化，已达到手势重放上限。',
    finishBeforeRetry: '请先结束当前手势，再重试保存。',
    finishBeforeDiscard: '请先结束当前手势，再放弃没保存的改动。',
    finishBeforeSubmit: '请先结束当前手势，再提交命令。',
    finishBeforeHistory: '请先结束当前手势，再撤销或重做。',
    commandLimit: '命令数量无效或超过上限。',
    revisionChanged: '画板版本已变化。',
    basisUnconfirmed: '记录确认缺少实际保存快照；已刷新，请核对结果。',
    recordCreated: id => `记录 ${id} 已被别人创建。`,
    recordChanged: id => `记录 ${id} 已被别人修改或删除。`,
    replayReaches: '手势重放会连带修改别人的记录。',
  }),
  // Undoing and redoing (undo.js); the local service says these too.
  history: Object.freeze({
    nothingToUndo: '该操作者没有可撤销的事务。',
    nothingToRedo: '该操作者没有可重做的事务。',
    cannotUndo: cause => `无法撤销：${cause}`,
    cannotRedo: cause => `无法重做：${cause}`,
    recordChanged: id => `记录 ${id} 在事务后被修改或删除。`,
    recordRecreated: id => `已删除的记录 ${id} 又被创建。`,
    indexTaken: (id, other) => `记录 ${id} 要恢复的层级索引已被同级记录 ${other} 占用。`,
    reachesOthers: '倒放事务会连带修改或删除其他事务的记录。',
  }),
  interaction: Object.freeze({
    closed: '交互模块已关闭。',
  }),
  // The size panel under an AI frame (ai-frame-size.js).
  aiFrame: Object.freeze({
    size: '宽高需要有限正数。',
    unlockFirst: '先解除比例锁定再改尺寸',
    saving: '尺寸正在提交。',
    finishFirst: '请先结束当前操作，再修改 AI 框尺寸。',
    selectOne: '请先结束当前操作，并只选择一个可编辑的 AI 图片、网页或影片框。',
    confirmFirst: '请先确认或取消正在编辑的尺寸。',
  }),
  // Said after another sentence when temporary files were not all cleared (#410, #416).
  cleanupFailed: before => `${before.replace(/[。.]$/, '')}；本次临时文件未完全清理，请稍后重试。`,
  urlTooLong: '网址超过大小上限。',
  // A bookmark's details read again or its address changed (bookmarks.js, bookmark-jobs.js).
  bookmark: Object.freeze({
    failed: Object.freeze({
      target_not_public: '此网址不在公开网络上，不能读取信息。',
      invalid_url: '网址无效。',
      redirect_rejected: '网页跳转不符合安全规则。',
      redirect_limit: '网页跳转次数过多。',
      upstream_too_large: '网页响应超过大小限制。',
      unsupported_content_type: '该响应不是可读取的 HTML 网页。',
      unsupported_encoding: '网页使用了不支持的压缩编码。',
      invalid_html: '网页头部无法安全解析。',
      rate_limited: '刷新次数过多，请稍后重试。',
      metadata_busy: '正在读取其他网页，请稍后重试。',
      metadata_timeout: '读取网页信息超时。',
      conflict: '画板已变化，本次信息未保存，请重新操作。',
      upstream_failed: '暂时无法读取网页信息。',
    }),
    ended: '书签处理已结束',
    unchanged: '页面未提供新信息，书签保持原样。',
    unconfirmed: '保存结果未能确认，请以当前画板为准并重新操作。',
    tooMany: '正在读取四个书签，请稍后手动刷新。',
    imagesNotSaved: '书签文字已读取，图片未能保存。',
    someImagesNotRead: '书签文字已读取，部分图片未能读取。',
    selectOne: '请先结束当前操作并选择一个书签。',
    enterUrl: '请先结束当前操作并填写有效网址。',
    changed: '书签已变化。',
  }),
  // What a gesture or an edit in progress found changed by another edit (another window, an Agent).
  changed: Object.freeze({
    connection: '连接线或绑定已被其他编辑改变。',
    annotation: '标注草稿或父级已被其他编辑改变。',
    newConnection: '连接线创建或父级已被其他编辑改变。',
    note: '便签或父级已改变。',
    noteSource: '续建源便签已不可编辑。',
    newText: '文字创建目标或父级已改变。',
    preview: '创建预览或其父级已被其他编辑改变。',
    stroke: '笔画所属画框或分组已改变，本次笔画已取消。',
    erase: '擦除目标、后代或绑定已改变，本次擦除取消。',
    frameDrag: '拖动涉及的形状或画框已变化，本次操作已取消。',
    frameTrim: '画框内容已被其他操作更改，本次裁框已取消。',
    handle: '手柄目标已被其他操作更改，本次拖动已取消。',
    drag: '拖动目标已被其他操作更改，本次拖动已取消。',
    nudge: '微移目标已被其他操作修改。',
    crop: '裁剪目标已被其他操作更改。',
  }),
  crop: Object.freeze({
    finishFirst: '请先结束当前手势。',
    enterFirst: '请先进入裁剪并结束当前手势。',
  }),
  // Copying a picture to the clipboard (export.js): its outcome unknown.
  output: Object.freeze({
    copyInterrupted: '复制已中断，剪贴板写入结果未知。',
    copyTimedOut: '复制超时，剪贴板写入结果未知。',
    cancelled: '输出已取消。',
    closed: '输出会话已关闭。',
  }),
  // 扁平化成图片 (flatten.js).
  flatten: Object.freeze({
    changed: '扁平化期间画板、目标、工具或选区已变化，请重新操作。',
    cancelled: '扁平化已取消。',
    timedOut: '扁平化准备超时，已取消。',
    targetChanged: '目标或相关内容已变化，未重发扁平化，请重新操作。',
    uncertain: cause => `扁平化提交结果不确定，已刷新核对，未重发：${cause}`,
  }),
  // A picture's or a video's description (image-alt.js).
  alt: Object.freeze({
    selectOne: '请先结束当前操作并选择一张未锁定图片。',
    changed: '编辑描述期间画板已变化，请重试。',
    tooLong: limit => `替代文字不能超过 ${limit} 字。`,
  }),
  // Pictures and videos dropped, pasted, chosen or replaced (media-import.js).
  media: Object.freeze({
    selectToReplace: '请先结束当前操作并选择待替换的媒体。',
    ended: '这次媒体导入已结束。',
    oneToReplace: '需要有效媒体项，替换只接受一个文件。',
    badSize: '媒体尺寸无效。',
    wrongKind: '媒体类型不支持或与待替换形状不一致。',
    changed: '上传期间选择已变化，或开始了新的编辑操作，请重试。',
  }),
  // 编辑链接 (shape-links.js).
  link: Object.freeze({
    openFirst: '请先选择对象并打开编辑链接。',
    changed: '对象、权限、选区或工具已变化；草稿已保留，请重新打开。',
    selectOne: '请选择一个可以编辑链接的未锁定对象。',
  }),
  // Revising an AI slides frame (slides-revision.js).
  slides: Object.freeze({
    selectOne: '请选择一个已有内容的 AI 幻灯片。',
    whereUnknown: '无法读取原 AI 幻灯片的画布位置。',
  }),
  stroke: Object.freeze({
    outOfRange: '笔迹坐标超出可保存范围。',
    jumpTooFar: '本次笔迹跳跃过大，请缩小跨度后重试。',
  }),
  style: Object.freeze({
    busy: '正在进行其他编辑，暂时不能改几何默认。',
  }),
  text: Object.freeze({
    finishFirst: '请先结束当前文字编辑。',
    lockedOrHidden: '编辑目标已锁定或不可见，请保留草稿后重新选择。',
  }),
  // 按标注修改's screenshot of what is annotated (annotation-plan.js).
  annotation: Object.freeze({
    selectTarget: '请选择图片、已生成网页或影片、幻灯片后再汇集标注。',
    whereUnknown: '无法读取当前内容的画布位置。',
    tooLarge: (width, height) => `标注截图 ${width}×${height} 超过4096px边长或1600万像素上限；请缩小图片或移近标注后重试。`,
  }),
  // The name a new AI frame gets, in the language it is made in (creation-presets.js).
  frames: Object.freeze({
    'ai-image': 'AI 图片',
    'ai-draft': 'AI 网页',
    'ai-film': 'AI 影片',
    'ai-slides': 'AI 幻灯片',
  }),
  clipboard: Object.freeze({
    changed: '剪贴板操作期间会话、输入归属或画板已变化。',
    nothing: '没有可导入的内容',
  }),
  // 创建嵌入 and turning a link into an embed (embeds.js).
  embed: Object.freeze({
    openFirst: '请先结束当前操作并打开嵌入对话框。',
    changedWhileTyping: '输入网址期间画板或选择已变化，请重新打开。',
    finishBeforeConvert: '请先结束当前操作再转换。',
    changedBeforeConvert: '画板或选择已变化，请重新选择转换对象。',
    cannotConvert: '当前对象不可转换。',
    finishBeforeCreate: '请先结束当前操作再创建嵌入。',
    unavailable: '此嵌入服务暂不可用。',
  }),
})
