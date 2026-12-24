// What the content channel says, in 简体中文 (spec #536, ADR 0023, 0024): why a generated page, a
// film or a Gist could not load, be captured, exported or edited. content-channel/words.js says
// them in the 界面语言; the English, with the same names, is text-en.js. The sentences are as
// they were, except where only a fault in the program can be the reason: one sentence with which
// part. Every sentence the page's side says is a whole one with nothing to fill in: it crosses to
// the board as these words, and the board knows it again by them (words.js).

// How long each step of a film's export may take before it is given up.
const timedOut = Object.freeze({
  render: '影片渲染超时。',
  ready: '影片初始化超时。',
  assets: '影片字体与图片准备超时。',
  seek: '影片帧定位超时。',
  paint: '影片帧布局超时。',
  videoReady: '嵌入视频准备超时。',
  videoFrame: '嵌入视频帧解码超时。',
  mix: '影片音轨混音超时。',
  encoder: '影片编码启动超时。',
  audio: '影片音频编码超时。',
  frame: '影片帧编码超时。',
  mp4: 'MP4 封装超时。',
  page: '隔离影片加载超时。',
})

export const contentText = Object.freeze({
  fault: code => `这一步没做成（${code}）。`,
  cancelled: '已取消。',
  // The page itself, while the board talks to it.
  instance: Object.freeze({
    gone: '内容实例已失效。',
    handshake: '内容通道握手超时。',
    tooFrequent: '内容请求过于频繁。',
    timedOut: '内容请求超时。',
    stepTimedOut: '内容导出步骤超时。',
  }),
  // A picture of the page, for copying, exporting and flattening.
  capture: Object.freeze({
    notReady: '隔离网页截图通道尚未就绪，请稍后重试。',
    noCanvas: '浏览器无法创建网页截图。',
    moduleFailed: '中性截图模块加载失败。',
    moduleNotReady: '中性截图模块尚未就绪。',
    targetLost: '截图克隆目标丢失。',
    tooLarge: '截图尺寸超过4096边长或1600万像素上限。',
    badSize: '截图参数无效：边长不得超过4096，像素不得超过1600万。',
    badPixels: '截图像素数据无效或超过上限。',
    busy: '截图忙，请稍后重试。',
  }),
  // Editing a page's words in place.
  edit: Object.freeze({
    notReady: '网页编辑通道尚未就绪，请稍后重试。',
    ended: '网页编辑已结束。',
    notStarted: '网页编辑尚未开始。',
    unreadable: '无法读取网页编辑原文。',
    sourceTooLarge: '网页编辑原文超过5 MiB。',
    saveInvalid: '网页保存内容超过5 MiB或包含运行时残留。',
    dataInvalid: '网页编辑数据无效、超过5 MiB或含运行时残留。',
  }),
  // Playing a film, and exporting it.
  film: Object.freeze({
    timedOut,
    cancelled: '已取消影片导出。',
    notReady: '影片尚未就绪或命令失败。',
    exportNotReady: '隔离影片导出通道尚未就绪，请稍后重试。',
    unsupported: '影片缺少 CowartFilm 播放接口，且没有可控制的 HTML 媒体或 CSS 动画。请重新生成带播放接口的影片。',
    incomplete: 'CowartFilm 播放接口不完整，需要 seek、play、pause 和 setMuted 方法。',
    exportIncomplete: 'CowartFilm 播放接口不完整。',
    noInterface: '影片缺少 CowartFilm 播放接口或初始化超时。',
    imageUndecodable: '影片图片解码失败。',
    assetsFailed: '影片图片或背景素材加载失败。',
    fontsFailed: '影片字体加载失败，请将字体内联后导出。',
    noOfflineAudio: '当前环境不支持离线音频渲染。',
    noSoundtrack: '影片没有可导出的音轨，请重新生成包含 renderAudio 接口的影片。',
    exportGone: '影片导出实例已失效。',
    audioStarted: '影片导出音轨已初始化，请重新开始导出。',
    exportInvalid: '影片导出接口或时长无效。',
    tooManyVideos: '影片视频源超过64个上限。',
    audioInvalid: '影片音轨无效或超过PCM上限。',
    badSamples: '影片音轨包含无效采样。',
    badFrame: '影片帧号无效或顺序不一致。',
    unknownVideo: '影片出现未报定的视频源，请重新导出。',
    videoUnreadable: '影片中的视频需要可读取的内联或本地文件。',
    videoReadFailed: '影片中的视频文件读取失败。',
    videoUndecodable: '当前环境无法解码影片中的视频。',
    videoDecoderLost: '影片中的视频这会儿解不出来，过一会儿再导出一次。一直这样的话，换一个视频文件。',
    videoFrameMissing: '嵌入视频缺少指定时间的帧。',
    badStage: '影片导出阶段回报无效。',
    badAudioData: '影片音轨数据无效或超过上限。',
    sourcesTwice: '影片音轨视频源数重复声明。',
    sourcesUndeclared: '影片导出尚未声明视频源数。',
    stageSilent: '影片导出阶段失联超时。',
    overTime: '影片导出超过步骤总时限。',
  }),
})
