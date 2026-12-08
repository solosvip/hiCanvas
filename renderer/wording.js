// The renderer's words in 简体中文 (spec #536, ADR 0023, 0024): what it draws on the board for
// people (status words, placeholders, names screen readers say) and what its failures say, a
// sentence with values to fill in being a function. renderer/words.js picks the table and says
// them; the English, with the same names and values, is wording-en.js. The sentences are as they
// were, except where only a fault in the program can be the reason: one sentence with which part.
export const rendererText = Object.freeze({
  fault: code => `这一步没做成（${code}）。`,
  // Names screen readers say for what is drawn on the board.
  board: Object.freeze({
    minimap: '画板小地图，拖动或双击定位，方向键平移',
    links: '形状链接',
    openLink: '打开链接',
  }),
  // What an embed, or a video, is: its placeholder's title and its frame's name.
  kinds: Object.freeze({
    bookmark: '书签',
    external: '外部嵌入',
    film: '影片',
    slides: '幻灯片',
    page: '网页',
    video: '视频',
  }),
  // A generated page, a film or a Gist while it loads, or why it cannot.
  content: Object.freeze({
    loading: '内容加载中',
    unavailable: '内容暂不可用',
    externalPlaceholder: '外部内容占位',
    loadFailed: status => `内容加载失败：${status}`,
    wrongType: '本机资源的内容类型不匹配。',
    unreadable: 'HTML 内容无法解析。',
    notOwn: '仅允许当前文档引用的本机 HTML 内容。',
    empty: 'HTML 内容为空。',
    hostUnknown: '无法读取内容宿主启动信息。',
    hostNotReady: '内容宿主尚未就绪，无法加载生成网页。',
    requestFailed: status => `内容实例请求失败：${status}`,
    invalidatedReload: '内容实例已失效，请重新加载。',
    invalidated: '内容实例已失效。',
  }),
  // An AI frame's generation, as its status says (frame-state.js).
  generation: Object.freeze({
    queued: '排队中',
    running: '正在生成',
    pending: '已发送至 Agent',
    working: 'Agent 正在制作',
    waiting: '等待 Agent 连接',
    failed: '生成失败',
    interrupted: '生成已中断',
    saved: '图片已保存',
  }),
  // A film's play bar.
  film: Object.freeze({
    play: '播放影片',
    pause: '暂停影片',
    mute: '静音影片',
    unmute: '取消静音',
    progress: '影片进度',
  }),
  // A picture, a video or a slide's page that cannot be shown.
  media: Object.freeze({
    imageFailed: alt => alt ? `图片加载失败：${alt}` : '图片加载失败',
    imageMissing: '图片不可用',
    videoMissing: '视频不可用',
    pageMissing: 'HTML 草稿资源不可用',
    pictureMissing: '图片资源不可用',
  }),
  // Editing text on the board, and its format bar.
  text: Object.freeze({
    formats: Object.freeze({
      bold: '粗体',
      italic: '斜体',
      code: '代码',
      link: '链接',
      bulletList: '项目符号列表',
      highlight: '高亮',
    }),
    withKeys: (label, keys) => `${label}（${keys}）`,
    toolbar: '文字格式',
    linkAddress: '链接地址',
    visitLink: '访问链接',
    removeLink: '删除链接',
    linkHint: '请输入网址、邮箱或电话链接',
    editFrameTitle: '编辑画框标题',
    editText: '编辑画布文字',
  }),
  // The board's fonts, loaded when it opens.
  fonts: Object.freeze({
    unsupported: '当前环境不支持本地字体加载。',
    missing: '找不到本地字体文件。',
    failed: cause => `画板字体加载失败，请重新打开画板：${cause}`,
  }),
  // Exporting, copying, printing and flattening what is on the board.
  output: Object.freeze({
    cancelled: '输出已取消。',
    assetFailed: status => `输出素材加载失败：${status}`,
    assetTooLarge: '输出素材超过64MB上限。',
    assetUnreadable: '输出素材没有可读取的数据。',
    assetNotOwn: '输出素材不属于当前文档的本机资源。',
    assetInvalid: '输出素材类型或数据无效。',
    assetsTooLarge: '输出素材总量超过64MB上限。',
    imagesOmitted: count => `有${count}份外部图片未读取，已改为占位。`,
    tooLarge: '输出超过8192边长或1600万像素上限。',
    mediaUndecodable: '媒体素材无法解码。',
    externalEmbed: '外部嵌入不提供隔离截图通道，无法输出此对象。',
    contentReplaced: '输出中的内容实例已更换。',
    releaseFailed: '输出临时实例释放失败或超过期限。',
    captureNotReady: '隔离内容截图通道尚未就绪。',
    videoReplaced: '输出中的视频实例已更换。',
    videoNotOwn: '视频不是当前文档的本机资源。',
    videoBlank: '视频没有可输出的画面。',
    noPageSource: '当前 HTML 草稿没有可导出的源文件。',
    noCanvas: '浏览器无法创建输出画布。',
    pngFailed: 'PNG编码失败。',
    timedOut: '输出超过所设期限。',
    fileTooLarge: '输出文件超过64MB上限。',
  }),
})
