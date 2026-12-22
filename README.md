# hiCanvas

基于 [Cowart](https://github.com/zhongerxin/Cowart) 逐步建设的独立 AI 画板。

当前应用运行在 tldraw 上，正在用自有实现替换其受限部分；目标结构、必须守住的规则和切换条件见 [架构说明](架构说明.md)。

## 现在能做什么

这一版提供独立本机画板、自定义生图/改图模型，以及通用 MCP。用户可以手动画图、输入文字、拖入图片、添加标注；也可以让 Rex 等支持 stdio MCP 的客户端操作画板。画板在浏览器中显示，本机服务负责保存。

左上菜单栏可以新建和切换画板；画板列表每行右侧的「⋯」可重命名或删除。每个画板只有一张无限画布，作品、图片结果和视角分别保存；模型配置共用。多个 Agent 可以操作不同画板；同一画板的并发修改采用版本检查，旧版本会被拒绝，需要读取最新内容后合并。

删除需要确认；删除当前画板会切换到其他画板，最后一个也可以删除，之后显示新建入口。删除会从列表移除画板并停止后续读写，本机作品、图片和备份文件仍保留，不用于释放磁盘空间。已打开的窗口会退出编辑；旧 Agent 绑定会明确收到“画板已删除”，不会自行新建替代画板。尚未发送的生图任务停止，已发送的任务可能继续计费，返回的图片仍保存在本机。

保留 Cowart 的 AI 图片、网页、影片、幻灯片、文字编辑、标注迭代和导出流程。图片使用用户配置的 API；网页、动效影片和幻灯片由外部 Agent 制作，通过 MCP 回到原目标框。画板按钮可以将请求交给已绑定的 REX Agent，结果回到同一画板。内置文本模型和聊天助手属于下一阶段。

影片是 HTML/CSS/JS 动效作品，支持预览播放、时间轴、文字编辑及带音轨 MP4 导出；不是扩散视频模型接口。幻灯片支持 HTML 或图片页面、演示翻页、逐页 PNG 和带 `Play.html` 的整套 HTML 导出；不输出原生 PPTX。影片导出要求生成内容提供完整音轨，浏览器支持 H.264/AAC WebCodecs 编码。

## 安装与运行

使用 Node.js **24** 和 npm。先检查 `node --version`，复用已有 Node 24；无需安装新的运行时。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm start
```

在浏览器打开 **http://127.0.0.1:43218/**。保持终端服务运行，按 Ctrl+C 停止。只监听本机，不开放局域网。端口占用时会明确退出，不会悄悄换端口；需要换端口可运行 `HICANVAS_PORT=43219 npm start`。

开发时用 `npm run dev`；修改本机服务后需要重启，预览时修改源码还需重新构建。

画板一律由新编辑器打开（带整套新界面）；旧编辑器、开发开关 `?editor=` 和试用阶段换编辑器的两个菜单已拿掉（#587）。开发版本里地址加 `?ui=minimal` 这一次改用极简界面（只有一条工具栏和撤销重做，#444）；加 `?lang=en` 这一次用英文预览界面（英文还没写完的地方仍是中文，#536）。安装的应用里没有地址开关。

本机已有 Homebrew Node 24、但默认 Node 是其他版本时，可以先在当前终端运行：

```sh
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
```

## 生成网页的内容隔离

运行 `npm start`（开发时用 `npm run dev`），生成网页始终使用独立内容来源。网页、影片和 HTML 幻灯片的加载入口把每次挂载登记为一个随机 `*.localhost` 主机；内容宿主只监听 loopback，端口由系统分配，经 `/api/health` 启动信息提供，不写进画板、HTML 或 `connection.json`。保存的 URL 与文档不变。旧环境开关和同源加载回退已删除；缺少内容宿主时明确报错。父来源的 HTML、SVG 资源直接打开始终带响应级沙箱。

影片播放、暂停、时间定位、静音与状态通过实例 MessagePort 接线；每次加载重新握手，绑定窗口、精确来源、协议版本及实例，重载和卸载使旧请求失效。启动信息每个页面共用一次。网页 PNG、复制图片、标注参考图、幻灯片逐页图片及影片 MP4 的逐帧画面和音轨都走实例通道；网页就地编辑与保存也已接线；幻灯片点击和离线 Play.html 通过消息翻页。实例沙箱保留的是实例自己的来源，不能获得画板来源。双权限只由校验实例地址的构造入口和既有外部服务白名单入口产生；外部嵌入权限保持原样。架构与取舍见 [ADR0012](docs/adr/0012-isolated-generated-content.md) 和 [ADR0013](docs/adr/0013-content-isolation-only-path.md)。第三方公网脚本允许运行；字体、ESM 与媒体仍遵守资源方 CORS。

内容服务只接受已登记的精确主机名，按当前画板文档中的静态 HTML／CSS 引用发布资源快照，不暴露画板、生图、MCP、任意路径或请求转发。CSS 引用继续展开；动态拼接的本地请求和未列出的资源返回拒绝或未找到，不回退到整个资源目录。HTML 上限 5 MiB，发布页面与供编辑器读取的原文均计入宿主总额；单素材 20 MiB，每份文档最多 128 个素材、总计 32 MiB；宿主最多 64 个实例、128 MiB，并限制同时准备的登记。租约 30 分钟，挂载期间自动续期，卸载即时撤销；异常断连最多保留到租约到期。

`npm test` 包含宿主、资源授权及卸载回归。`tools/check.mjs` 同时检查工作区和暂存区，拦截画板直接访问内容 DOM、旧 srcdoc 回退及两个构造入口之外的来源权限；代码里写旧编辑器界面的类名（`tlui-…`、`.tl-…`）也报红（#612），要放行的文件逐个列在 `tools/check-old-classes.mjs`。画板响应禁止被 iframe 嵌入，生成 HTML/SVG 资源使用响应级沙箱；父接口的来源检查保持不变。`npm run renderer:smoke` 先执行浏览器安全门禁（在 Playwright 的 WebKit 里，#718），再运行渲染回归：几档元素数量、图库窗口的各段、导出和压平都在 WebKit 里逐个打开（证据 `.scratch/renderer-smoke/result.json`）；也可只运行 `node tools/content-host-smoke.mjs`。它使用 `.scratch/` 合成资料和独立后台窗口，使用固定隔离路径，检查网页、影片、幻灯片脚本、父窗口／存储／兄弟访问、document.domain、第三来源脚本，以及真实写接口的服务端拒绝计数（任何来源的写请求被接受即失败）。证据在 `.scratch/content-host-smoke/`。复用已安装的 Playwright WebKit，不下载浏览器；云端普通 `npm run check` 不自动运行此浏览器门禁。

桌面打包安全门禁：先完成 `npm run build` 和 `npm run desktop:bundle`，登记专用端口后，运行 `HICANVAS_DESKTOP_SECURITY_PORT=43398 HICANVAS_TEST_ELECTRON_ZIP=/已有缓存ZIP的目录 node tools/content-desktop-smoke.mjs`。缓存中须有项目锁定版本的 `electron-v版本-darwin-arm64.zip`，工具不下载运行时。它重新打出 ASAR 测试包，启动正式桌面入口、preload 与打包服务；资料和配置全部隔离，只在输出边界截获系统协议注册、显示窗口和错误弹框，保留生产窗口安全配置及 IPC。随机实例、直接 HTML/SVG、重定向和画板被嵌入都跑同一组攻击；证据在 `.scratch/content-desktop-smoke/`。此测试包不作发行签名，发行签名与用户真实 MCP 操作另行验收。这项门禁只认 Electron 的包，随 #624 拿掉 Electron 一起删；同一套攻击（`tools/content-host/probe.js`）改在 Swift 外壳的真窗口里跑，进外壳检查 `shell`，等 #654（外壳里内容页载不出来）修好一起加上。

实例通道的原生回归：在占用白板登记专用端口后运行 `HICANVAS_CHANNEL_PORT=43396 node tools/content-channel-smoke.mjs`（按登记替换端口，可用 `HICANVAS_TEST_ELECTRON` 复用已有运行时）。它使用合成画板操作旧影片工具栏，并验证新渲染宿主、重载和共用启动请求；证据在 `.scratch/content-channel-smoke/`。消息接受四个播放命令、截图、影片导出、编辑会话命令及纯值状态，普通消息单条最多4 KiB、每秒最多60条请求及120条普通回复/状态、同时最多32个请求；握手与普通播放请求最多3秒。合法匹配的导出阶段、二进制结果、编辑状态／整页结果和结束回执有各自的每请求保留额度，避免垃圾消息挤掉在途结果；未知、迟到消息继续占普通额度。时间轴合并高频定位并保留最后位置，取消会撤回未执行请求，已开始的播放操作由暂停命令停止。既有仅实现 cowart-film 消息的影片保留一条严格绑定窗口与来源、校验字段和额度的状态兼容入口；控制和导出命令仍走Port。

截图原生回归：登记专用端口后运行 `HICANVAS_CAPTURE_PORT=43397 node tools/content-capture-smoke.mjs`（同样可指定 `HICANVAS_TEST_ELECTRON`）。合成网页覆盖本地字体、延迟图片、居中变换与圆角裁剪；真实后台 Chromium 通过原生点击调用四个生产入口，重复运行固定隔离路径并比较两次 PNG，并验证父页标注旋转／叠加、两页导出、复制委托和错误提示。剪贴板与下载只在输出边界截获，不写真实剪贴板或下载目录；证据在 `.scratch/content-capture-smoke/`。允许单通道差值8以内的抗锯齿变化，超出该差值的像素不得超过1%，全部通道平均绝对差不得超过0.5；字体或素材缺失另有内容断言，不靠相似空白图通过。

截图等待素材和旧版2秒稳定期，单独限时30秒；像素通过 transfer 传RGBA，整数边长各不超过4096、总计不超过1600万像素（64MB），超限明确报错。每实例最多1张、整页最多2张同时截图，忙时立即拒绝；取消／超时先撤回等待，无法中止的渲染完成后丢弃，确认结束再释放额度。父页恢复canvas后立即释放像素缓冲，不缓存截图。内容页在同实例来源的中性iframe里运行原helper，避免全局img/span样式污染字体测量；每次结束、失败或取消后清理，旧版本来就有的自定义字体回退由#153另行处理。内容宿主只额外发布固定 `capture.js`：源码首次使用在内存打包，桌面构建预先打包；按锁定html2canvas版本与捕获源码哈希缓存，不联网，桌面运行不依赖esbuild或源码目录。无桥接时只有选中的单个隔离网页改走父页Clipboard API，其他选择原样交给旧编辑器。

影片导出原生回归：登记专用端口后运行 `HICANVAS_FILM_PORT=43397 node tools/content-film-export-smoke.mjs`（可用 `HICANVAS_TEST_ELECTRON` 指定已有运行时）。调用真实 MP4 导出入口，解码全部30帧按上述像素门槛对照；比较编码前双声道PCM，要求最大采样差为0，并记录两次总耗时。合成影片包括背景、伪元素、字体、逐帧移动的视频及BGM/SFX；另外验证旧Web Audio音轨兼容、分步骤长等待、自定义超时，以及取消、超时、重载、卸载、坏像素时实际编码器中止且不返回半截文件。证据在 `.scratch/content-film-export-smoke/`，不写真实画板或下载目录。

隔离影片每次只传一帧，父页等编码器消费后才请求下一帧并释放缓冲；虚拟钟和RAF队列留在子页，截图仍复用固定 `capture.js`，不增加旧版没有的稳定等待。每个旧步骤分别使用 `taskTimeout`（默认15秒，有限正数且不超过2,147,483,647毫秒）；视频源开始时一次声明，最多64个，之后新插入的源明确拒绝。严格前进的阶段回报保留每步时限，父页额外给1秒失联余量；单帧固定硬上限为 `(4+2×视频源数)×taskTimeout`，音轨初始化为 `7×taskTimeout`，进展不能延长总上限。普通截图仍是30秒。PCM只接受8/11.025/16/22.05/24/32/44.1/48kHz及1/2声道，总计不超过46,080,000字节，和像素共用实例1/页面2的大结果额度。固定 `film-export.js` 包含原样锁定的 mediabunny（MPL-2.0），独立引用捕获资产；按依赖版本和源码哈希缓存，桌面预打包与源码宿主保持逐字节一致。

网页编辑原生回归：登记专用端口后运行 `HICANVAS_EDIT_PORT=43385 node tools/content-edit-smoke.mjs`（同样可指定已有 `HICANVAS_TEST_ELECTRON`）。它在真实挂载的画板中以离屏 Chromium 原生输入验证点选、选字、换行、替换、保存与资源原址，并验证保存途中继续输入。证据在 `.scratch/content-edit-smoke/`。隔离子页的输入直接通过该帧的 Chromium 调试会话路由，避免 Electron 离屏父窗口无法把输入转发到跨进程子页。

隔离网页的选中、光标和输入都在内容页处理，只上报编辑版本与脏状态。父页保存时取回最多5 MiB UTF-8整页，写入成功才确认对应版本；期间新输入继续保存，退出与最后输入之间也检查版本。返回内容不得带桥接脚本、实例编号、临时地址或编辑标记；资源还原在子页完成，父页不解析返回HTML。保存经现有带 `expectedRevision` 的编辑命令；冲突时先读取最新画板，仅合并无重叠记录并带新版本重试一次。远端也改了同一网页、删除网页或存在重叠修改时保留当前网页草稿并提示，保持页面打开后处理；未保存内容会触发关闭页面提醒。

幻灯片原生回归：登记专用端口后运行 `HICANVAS_SLIDES_PORT=43385 node tools/content-slides-smoke.mjs`（可用 `HICANVAS_TEST_ELECTRON` 复用已有 Electron）。默认对照文件地址与data URL，逐项核对29类点击相同；`--inline` 单独验证data URL。证据在 `.scratch/content-slides-smoke/`；合成案例还覆盖父子页键盘、边界、千条突发、父窗口读写、本地CSS/脚本/字体/图片/音轨、后页资源缺失时零新增写入，并实际关闭服务再用 file:// 播放。CDN 由测试层切断，翻页保持可用。

幻灯片子页只发前后方向，父页定页码，每次加载更新通道，同页突发只接受一次有效翻页；交互判定保留应用与旧 Play.html 各自的规则。离线播放器使用 opaque 沙箱，脚本、表单、弹窗和外部网络权限与应用相同，字体、ESM和媒体继续遵守浏览器CORS。离线指无需 hiCanvas 服务，外部在线引用原样保留，并通过返回值 `externalResources` 和既有导出按钮提示列出。打包只读取本画板授权的静态标签、CSS及模块引用；不枚举运行时拼接的地址，缺失、越界、循环或超限依赖在写文件前明确失败。每页HTML最多5 MiB，整套最多200页、20 MiB原始HTML；资源集合及最终展开页各限32 MiB，下载使用base64保持在既有请求上限内。固定 `offline-slides.js` 源码与桌面预打包保持逐字节一致。 模块依赖识别复用已锁定的 Babel parser，其 [MIT 许可原文](licenses/babel-parser-MIT.txt) 随桌面资源分发。


## 书签网页信息接口

本机客户端可向 `POST /api/bookmark/metadata` 发送 `application/json` 的 `{"url":"https://…"}`，带现有 `x-hicanvas-client: 1` 头，并遵守父服务的本机 Host、同源 Origin 和跨站检查。只接受 url 字段，不需要画板参数；接口不读取或修改画板和设置。成功返回且只返回 `{title, description, url}` 三个字符串，响应不缓存；url 是最终响应或其同源 canonical，空标题和描述也属于有效结果。新底座通过独立的编辑命令写回，正式应用尚未切换。

只抓取公开 HTTP/HTTPS 默认端口。每跳完整检查 DNS 并固定连接 IP，最多三次跳转，禁止 HTTPS 降级；固定发送不含个人或机器信息的 `User-Agent: Mozilla/5.0 (compatible; hiCanvas-bookmark)`，不带 Cookie、登录身份、来源或代理配置，不加载脚本、图片、图标和子资源。任务总限时5秒，整个跳转链最多1MiB，头部扫描最多128KiB；宿主最多同时4个任务、滚动60秒最多接受20个任务，没有等待队列或自动重试。客户端断开或服务关闭会取消任务。

错误体是 `{error:{code,message}}`：400/413/415 表示请求无效、过大或类型不符；422 表示目标地址、跳转、响应大小、类型、压缩或 HTML 不符合规则；429/503 表示次数或并发额度不足（带 Retry-After）；502/504 表示读取失败或超时。原有父服务的403门禁格式保持不变。错误不回传网址查询参数、响应正文、解析地址或内部连接细节。

已知限制：仅支持不压缩的 HTML 响应；即使请求 identity，网站仍返回压缩数据时也失败。只提取真实头部内的标题和描述；依赖登录、客户端脚本、非默认端口、TextDecoder不识别或字节无效的字符集、过大头部或连接异常中断的页面无法补齐。正常HTTP结束即使省略head闭合也保留字段；noscript/template内容不提供元数据。常见 fake-ip 代理把域名解析成 `198.18.0.0/15`，该段照常拒绝；需要 HTTP 代理才能上网的网络同样不可用，不绕过检查。独立 `dns.Resolver` 不读取 `/etc/hosts`，在 macOS 上取得的 DNS 服务器也可能与系统设置不同。本轮使用合成 DNS/套接字响应验证，真实网站在线兼容性尚未验收。

定向回归：`node --test server/bookmark-address.test.mjs server/bookmark-head.test.mjs server/bookmark-fetch.test.mjs server/bookmark-routes.test.mjs`（Node24）。测试只替换 DNS、底层套接字及时间，保留生产地址策略和真实 HTTP 解析器；检查拒绝地址零目标连接、固定IP/Host/SNI、跳转、超时与取消、限流、HTML 解析及原父服务门禁。完整检查仍用下方统一入口；交付前还须独立运行 `npm run renderer:smoke`。

有上传能力的新底座可改用 `POST /api/bookmark/preview`，请求及门禁相同。响应包括 `metadata`、`media.image`、`media.favicon` 和 `notices`。媒体分为已校验的 `ready`（附数据 URL）、确认未声明的 `absent`、读取或校验失败的 `failed`；不返回外站图片地址。两接口共用并发和频率额度，每个任务总限时五秒。图片逐跳复核，备选共用所在格的字节预算：预览图 2 MiB，图标 256 KiB。

预览图依次尝试 `og:image:secure_url`、`og:image`、`twitter:image`；图标依次尝试 `icon`、`shortcut icon`、`apple-touch-icon`。同类最多尝试网页先列出的两个不同地址。ICO 不支持，SVG 必须通过净化。

浏览器验证像素后才上传；同一批任一上传失败，媒体都不写入书签。刷新时，确认没有候选才清空对应格，读取失败保留原图。保存预览图时，仍为 300×46 的默认卡在同一次保存中变成 300×320；其他尺寸不变，清除图片不自动缩小。撤销同时恢复图片与尺寸。

## 画板保存在哪里

默认在 `~/Documents/hiCanvas/canvas/`。画板索引在 `conversations/index.json`，各画板的 `state.json` 一起保存画板文档与版本；图片、选择项、视角也归各自画板。保存锁由 Node 24 内置 SQLite 管理，进程异常退出后自动释放，不需安装数据库；画板内容仍保存在 JSON。备份时复制整个 `canvas/` 文件夹。

旧 Cowart 画板在首次打开“我的画板”时读入新的画板格式，原页面及图片文件保持不变；之后以新的画板快照为准，旧文件不会跟着继续更新。回退旧版代码只能读到导入前的旧画板，回退前先备份新画板资料夹。不要同时用旧版和新版编辑同一份资料。

源码与画板分开保存。要使用其他位置，在启动服务时指定：

```sh
HICANVAS_PROJECT_DIR="/你的资料目录" npm start
```

也可用 `HICANVAS_CANVAS_DIR` 直接指定画板目录；两者同时设置时，后者优先。浏览器的 URL 带有画板 ID，不跟随另一个窗口的画板切换。刷新和重开会恢复该画板；没有指定 URL 时恢复上次打开的画板。

自动保存有短暂延迟，关闭服务或刷新前稍等片刻。无法读取或保存时会显示错误；部分记录损坏时停止加载并保留原文件；保存失败会持续显示“尚未保存”，恢复服务后自动重试，也可点击“重试保存”。遇到文件损坏请先备份整个资料夹，不要用空画板覆盖。

### 切换前的资料兼容检查（#583）

切换前确认新版能原样打开、保存一份资料，且装着的旧版（0.0.16）还能打开新版存过的画板。只检查资料文件夹的**副本**：先把整个资料文件夹复制到主工作区的 `.scratch/` 里，再运行：

```sh
node tools/data-compat-check.mjs --copy "$PWD/.scratch/<副本文件夹>"
```

- 工具拒绝默认资料位置、它的子路径、符号链接，以及 `.scratch/` 以外的路径。
- 新版用 `npm run dev` 同一套服务指向副本，逐块画板离屏打开，再做一次保存往返（全选、右移一步、左移一步）。
- 然后用 `build/hiCanvas-0.0.16-mac-arm64.zip` 里的旧版服务指向同一份副本，逐块打开。旧版安装包可用 `--old <zip 或 .app>` 换成别的。旧版服务用它安装包里自带的程序跑。
- 两边的画板都在 WebKit 里打开，和 Swift 外壳同一个内核（#621，`tools/data-compat/webkit.mjs`）。第一次用先装一次 WebKit：`node tools/install-webkit.mjs`。
- 两个服务都用运行目录里自己的主目录、设置和连接配置，开跑前先核对服务确实指向副本。
- 报告只有数量、记录类型、画板序号和内部 id，明细写到 `.scratch/data-compat-report.json`。
- 副本会被写入，查完由复制的人删掉。

不碰真实资料、试整条链用合成资料：`node tools/data-compat-check.mjs --synthetic`，加 `--break` 会故意丢一个文件，看它报出来。

## Mac 桌面应用

Apple 芯片 Mac 可直接打开 `hiCanvas.app`，画板、模型设置、图片结果、HTML、影片和幻灯片沿用同一套界面。应用自带运行环境，使用者无需另装 Node。关闭窗口后可点击 Dock 图标重开；关闭窗口或退出应用后，已提交的任务仍由本机服务继续处理。菜单与操作默认使用简体中文。

装上另一个版本（升级或退回）再打开应用时，如果上一版的后台还在跑，应用先请它退出：它不再接新请求，做完手上的生图、写进画板后才退，应用等它退干净再起自己这一版的后台，期间窗口晚一点出现。0.0.318 及更早的后台不会等，正好在发送中的生图会标为“已中断”。端口上在跑的程序认不出是 hiCanvas 的后台时（比如开发时的 Vite 服务）不停它，照旧沿用；这一版还没构建、起不来时也不停旧的。MCP 启动时只把比自己旧的后台换掉，遇到更新的照旧沿用。

开发者在已安装 Node 24、Xcode 命令行工具及项目签名证书的 Mac 上运行：

```sh
npm ci
npm run desktop:pack
```

打包先过发版闸门（`tools/release-gate.mjs`，#338），不满足就不打包：代码都已提交；本机真机检查在这份代码上全部通过过一次（`npm run check:native -- --where local --all`，全部通过时记下当时每个文件版本的指纹，代码一变就对不上）；云端在当前提交上的检查全部通过。Claude Code 会话里手动 `gh release create` 也先过同一道闸门（`tools/merge-guard.mjs`）。

产物为 `build/desktop/hiCanvas-darwin-arm64/hiCanvas.app` 与 `build/hiCanvas-版本号-mac-arm64.zip`。签名使用 `Developer ID Application: Feng Shu (5QS2RDW5AK)`；没有该证书时停止打包，不生成未签名交付物。本机试用包未做公证和自动更新。`npm run check` 包含桌面服务/MCP 代码的独立打包检查，实际 `.app` 的签名和启动需在 Mac 上验证；打包命令最后自动运行 `npm run desktop:smoke`，使用隔离资料、本机模拟生图接口和应用自带 MCP 冷启动服务，断言脱离源码运行、占位排版、断开后生成与画板恢复。

应用菜单「第三方许可声明…」打开随包的声明：每个打进应用的软件包的名称、版本、许可、源码地址和许可原文，加上 `LICENSE`、`licenses/` 里的原文、包源码里带的版权声明，以及 Electron 和 Chromium 自己的许可。声明在打包时生成：`npm run build` 记下网页用到的文件（`build/bundled-web-files.json`），`npm run desktop:bundle` 加上桌面、服务、MCP 和内容脚本用到的文件，按锁定的版本写出 `build/third-party-licenses/`，打包时放进应用的 `Contents/Resources/third-party-licenses/`。

许可核对表是 `tools/third-party-reviewed.json`，一个包一行，记许可和许可原文的指纹。检查用的开发工具 playwright-core（Apache-2.0，#618）也登记在里面：它不打进应用，登记只为记下核对过它的许可；它下载的 WebKit 留在 Playwright 自己的缓存里。新增依赖、许可变了、原文变了、缺原文、缺源码地址、MPL 的包没写这个版本的源码地址，`npm run check` 和打包都会报红，并给出核对后该登记的那一行；先读许可原文再登记。`text` 指明包里没有的原文，`declared` 记包里写法不标准的许可名，`source` 指明源码地址（`{version}` 换成版本号），`embeds` 列出已经编进这个包里的别的包。

桌面版默认资料位置与源码版一致，也可在 `~/Library/Application Support/hiCanvas/connection.json` 保存连接；MCP 启动器读取同一份配置。文件只包含地址和目录，不放模型密钥：

```json
{
  "baseUrl": "http://127.0.0.1:43218",
  "projectDir": "/你的资料目录",
  "canvasDir": "/你的资料目录/canvas",
  "settingsDir": "/你的资料目录/settings"
}
```

环境变量 `HICANVAS_URL`、`HICANVAS_PORT`、`HICANVAS_PROJECT_DIR`、`HICANVAS_CANVAS_DIR`、`HICANVAS_SETTINGS_DIR` 可覆盖对应配置；自测使用 `HICANVAS_DESKTOP_CONFIG_DIR` 指向隔离配置目录。不要让两个端口同时操作同一资料目录。桌面版连接已运行的同协议服务时直接复用；健康接口返回设置目录标识时，同时核对模型设置目录；未返回该标识时需自行保证 `settingsDir` 与既有服务一致；端口对应其他程序或其他资料目录时停止连接并提示。

安装至「应用程序」后，MCP 客户端可使用应用自带入口，源码目录和 Homebrew Node 均不再是运行依赖：

```json
{
  "mcpServers": {
    "hiCanvas": {
      "command": "/Applications/hiCanvas.app/Contents/Resources/hicanvas-mcp"
    }
  }
}
```

`open_conversation` 的 `openWindow: true` 或 `open_canvas` 会在已安装的 hiCanvas 应用中打开目标画板。未安装桌面应用时使用浏览器；多 Agent 操作仍按各自的 `conversationId` 隔离。自定义安装位置可设置 `HICANVAS_DESKTOP_APP`。

### Swift 外壳（开发中，#375）

桌面外壳正在从 Electron 换成 Swift＋系统 WebKit（ADR 0025），代码在 `desktop/mac/`，需要 macOS 26 和 Xcode 命令行工具。外壳只管窗口、菜单和系统的事（对话框、选文件夹、剪贴板），其余交给 `desktop/helper.mjs`：外壳用 Node 起它，双方在它的标准输入输出上一行一条 JSON 对话，两边都能问对方。页面经 `window.hiCanvasDesktop` 调外壳（设置里的「AI 接入」、告诉外壳界面语言），外壳只接受它自己打开的本机服务页面的调用。开发时：

```sh
npm run build                       # 画板页面
npm run desktop:bundle              # 许可声明（许可窗口要用）
node tools/swift-shell.mjs build    # 构建开发版 build/swift-shell.noindex/hiCanvas.app
node tools/swift-shell.mjs open     # 构建并在后台打开（加 --behind 则放到所有窗口后面）
swift test --package-path desktop/mac
```

开发版只用 `.scratch/swift-shell/` 下自己的资料和设置目录、自己的技能目录（`skill-home/`，经 `HICANVAS_SKILL_HOME`，不往你的 AI 工具里部署）、`127.0.0.1:43238` 上自己的后台（`HICANVAS_SWIFT_SHELL_PORT` 可换端口），不接 hicanvas: 链接，不碰已安装应用的资料和后台。仓库在「文稿」里，开发版第一次打开时系统会问一次能否访问「文稿」文件夹；有项目签名证书时开发版用它签名，之后重新构建不再问。

外壳检查（#621）：`npm run check:native -- --only shell,shell-input` 用开发版外壳本身跑（`tools/renderer-preview/shell-check.mjs` 和 `shell-input-check.mjs`，合成画板和起外壳的部分两项共用 `shell-board.mjs`）：检查自己构建一份开发版，在 `HICANVAS_SHELL_PORT`、`HICANVAS_SHELL_INPUT_PORT` 上起合成画板的服务，经外壳的控制口（`tools/shell-control.mjs`，外壳那边是 `desktop/mac/Sources/hiCanvas/Control*.swift`）发鼠标键盘、滚轮、捏合和输入法组字，像访达那样拖文件进来，点菜单、读窗口和截图。shell 看 hicanvas: 链接打开画板、窗口位置和标题、页面和外壳之间的桥、内容页（网页、影片、幻灯片）在外壳窗口里载得出来且内容攻击全套越不了界（`tools/content-host/attack-pages.mjs`，#654）、菜单、外壳在画板窗口上弹的对话框（「AI 接入」，复制接入指令、换 Skill 目录）、页面交出文件时问存哪、新窗口和交给浏览器的网址、⌘P 打印（#644：只存成 `.scratch` 里的 PDF，核对在画板窗口上、一页、竖放、不是白纸）、⌘Q 和 ⌘W 前先存好画板；shell-input 看中文输入法组字、编辑和视图菜单的快捷键（画板上和文字框里，含 ⌘=）、滚轮平移和缩放、触控板捏合，以及画板上的复制粘贴（#635：⌘C／菜单「复制」再 ⌘V／菜单「粘贴」贴回形状，⌘V 贴进别的应用放上的字、带格式的字、图片、网址，⌘⇧V 只贴字，右键菜单「粘贴」；页面始终不自己读剪贴板、不弹 WebKit 的「粘贴」小按钮，没人按时外壳不替页面粘贴），别的应用从画板复制拿到什么（字、HTML，⌘⇧C 的图片），从访达拖文件进窗口（图片以松手处为中心、两张排一行，不能用的文件不放），按 Tab 能走到按钮和形状上的链接（#688：画板窗口和许可窗口开了 `tabFocusesLinks`，WebKit 默认只停在输入框上）。控制口只在开发版（debug 构建）里，用 `HICANVAS_SHELL_CONTROL=1` 打开；打开时外壳不进 Dock、不抢前台，窗口透明、点击穿透，页面存储只在内存里，出错不弹框、报给检查；剪贴板换成外壳自己的私有剪贴板，不碰用户的；存储和选文件夹面板由系统另起进程画、控制口够不着，所以不弹出，改成报给检查、按检查事先给的答案回答，不碰用户的文件夹；交给浏览器的网址只报给检查，不真打开；打印也不弹系统打印面板、不发到打印机，只按检查给的位置存成 PDF；崩溃时直接结束（退出码 128＋信号），系统不留崩溃报告、不在用户屏幕上弹「意外退出」的框。外壳的 Info.plist（`tools/swift-shell.mjs` 的 `infoPlist`，开发版和正式包共用）给 App Transport Security 开了一个例外：只许明文 http 连 `localhost` 及其子域名，内容页的来源 `<随机>.localhost:<端口>` 才载得出来（#654）；`*.localhost` 只解析到本机回环。正式包是 release 构建，里面没有控制口：打包时（`tools/pack-swift.mjs`）和云端「Swift 外壳」都用 `node tools/shell-control.mjs --absent <外壳程序>` 核对。这两项只在本机 Mac 上跑。

打包 Swift 版（#620）：`npm run desktop:pack-swift`，和 Electron 版一样先过发版闸门、最后用 `tools/smoke-desktop.mjs` 试包里的 MCP。产物为 `build/swift/hiCanvas.app` 与 `build/swift/hiCanvas-版本号-mac-arm64.zip`，需要 macOS 26：外壳是 Swift 的 release 构建，`Contents/Resources/app/` 是和 Electron 版同样打好的画板页面、后台服务、MCP、技能和字体，`Contents/Resources/node/` 是 Node 官网的 24 版官方构建（版本和 SHA-256 锁在 `tools/bundled-node.mjs`，第一次打包时下载到 `~/Library/Caches/hiCanvas-pack/`，可用 `HICANVAS_PACK_CACHE` 换位置，下载时核对官网的 SHASUMS256.txt，每次打包都再核对一遍），后台服务和 `hicanvas-mcp` 启动器都用它。外壳和 Node 都用项目的 Developer ID 签名、开强化运行时，只有 Node 另有即时编译的权限（`desktop/mac/node.entitlements`）；没做公证。许可声明的「运行环境」列 Node 的许可，网页内核是系统自带的 WebKit。

## 添加自己的生图模型

点击画板左上菜单栏的设置图标→“添加模型”，自行填写显示名称、接口格式、API 基础地址、模型名和密钥，可以保存多组并随时切换、修改或删除。没有预设的服务地址、账号或模型名单。保存设置不会发送生图请求。

目前支持两种接口格式：

- **OpenAI Images 兼容**：基础地址包含服务商要求的版本路径（通常 `/v1`），自动追加 `/images/generations`；有参考图时使用 multipart `/images/edits`。支持返回 base64 图片或可直接下载的图片 URL。
- **Gemini generateContent**：基础地址包含版本路径（通常 `/v1beta`），自动追加 `/models/你填写的模型名:generateContent`，支持文字与参考图输入及内联图片输出。

具体模型由用户填写；兼容这些格式的网关也可接入。仅提供聊天、Responses、异步任务或其他自有格式的服务需要另做适配，不是任意图片 API 都能直接使用。模型需要同时具备相应生图/改图能力；图片框比例加入提示词；Gemini 同时传递其支持的比例，OpenAI Images 兼容接口可由 MCP 显式指定 `size`，未指定则采用服务默认值。结果文件保留供应商的原始像素，画板按目标框展示；需要精确像素比例时，请选择支持该比例的模型和尺寸。远程地址使用 HTTPS，本机无鉴权接口可用 HTTP 并留空密钥。

添加后选择“AI 图片”创建图片框，选择模型、写描述，按“生成”；可以上传或粘贴 PNG、JPEG、WebP 参考图。对已有图片添加箭头和文字标注，再按“按标注修改”，使用当前模型在旁边生成新图，保留原图。

提交后先显示占位框和生成动效，本机服务负责后台生成，成功后在原框位置显示结果。生成期间可以继续编辑、移动和切换画板；删除占位框不会让它复活，成功的图片仍可从菜单栏“图片结果”找回、下载或放入画板。结果按画板保存，最近列表显示 40 张。失败不自动重试；服务重启只继续尚未发送的任务，发送中断的标为“已中断”，避免重复收费。网络中断或超时可能已经计费，请先检查供应商记录后再手动重试。

设置默认保存在 `~/Documents/hiCanvas/settings/image-models.json`，跟随 `HICANVAS_PROJECT_DIR`；可用 `HICANVAS_SETTINGS_DIR` 单独指定。密钥以本机文件权限保护（文件 `600`），浏览器读取配置只返回“已保存”状态，不回显密钥；本机磁盘上的配置是明文，备份时请自行保管。编辑密钥留空保留旧值，更换地址或接口格式须重填密钥或明确勾选清除。生成图片保存在各画板的 `assets/` 中；旧画板仍引用原资源目录。

## 接入 Rex 或其他 MCP 客户端

先按上文安装依赖并构建，再在客户端的 MCP 配置中添加以下 stdio 服务（把路径换成实际项目目录；macOS 已有 Node 24 可直接使用下面的绝对路径）：

```json
{
  "mcpServers": {
    "hiCanvas": {
      "command": "/opt/homebrew/opt/node@24/bin/node",
      "args": ["/Users/solos/Documents/myproject/hiCanvas/bin/hicanvas-mcp.mjs"]
    }
  }
}
```

MCP 会连接本机服务；没有服务时自动启动已经构建的画板，最后一个 MCP 客户端退出后画板服务仍保留。默认 `http://127.0.0.1:43218`，可用 `HICANVAS_URL` 指定另一个本机端口。发现端口是旧版服务或其他资料目录时会明确报错，不会停止它；请先关闭旧服务，再重新连接。不要在多个端口同时编辑同一份资料目录。

Agent 的使用顺序：

1. 首次调用 `open_conversation`，可以直接创建画板；无需在画板里先手动新建。记录返回的 `conversationId`。
2. 后续所有读写传同一个 ID。普通重复调用 `open_conversation` 会复用当前绑定；只有用户要求另起画板才设置 `createNew: true`。
3. 要跨客户端重启恢复，传原 ID，或将外部聊天自己的稳定标识作为 `bindingKey`。也可在该 MCP 进程的环境变量里设置 `HICANVAS_CONVERSATION_KEY`。**不要给所有外部聊天设置同一个键**，否则它们会共用同一画板。同一聊天的子 Agent 应共享已有 ID。MCP 无法自动得知所有客户端的聊天标识；未提供 ID/稳定键时，保证范围仅为当前 MCP 连接。
4. `get_canvas` 读取快照、页面、选择项和 `revision`；`apply_canvas_operations` 携带该版本原子批量新增、修改或删除。发生 `revision-conflict` 后重读并合并，不能直接重放整份旧快照。
5. `list_image_models` 读取配置的模型名单。单张或多张统一用 `submit_image_batch` 一次提交全部提示词和参考图：先创建全部占位框，立即返回 `jobId`，随后服务自行生成并替换。默认每排最多 4 张，16 张为 4×4；可指定列数、位置和尺寸，最多 64 张，服务总并发为 3。提交时固定模型，不受之后切换默认模型影响。无需 Agent 逐张发送或持续监控；按需用 `get_generation_job` 看进度。`generate_image` 是同一后台队列的单张兼容入口。
6. 网页、影片和幻灯片用 `insert_cowart_html_draft`：传目标 `draftShapeId`，保留原位置、尺寸、旋转和父容器；幻灯片页面自动成为同一演示的子页并排列。标注迭代按请求指示在原稿旁边生成新稿；普通 DOM 文字编辑保存到原稿。已有图片用 `insert_cowart_image` 插入，不重复调用生图接口。`read_image` 和 `read_cowart_page_asset` 可读取本画板图片及参考资源。
7. 调用 `open_canvas`（或首次打开时传 `openWindow: true`）会打开浏览器中的指定画板。浏览器里切换其他画板不会改变 Agent 的 ID。
8. 用户明确要求删除时，用最新 `get_canvas` 返回的 `revision` 调用 `delete_conversation`。版本冲突须重新核对内容；已删除的 ID 返回 410，不自动换绑或新建。需要重新开始时，由用户指定其他画板或明确要求新建。

MCP 不提供密钥的读取与修改工具。画板通过本机 HTTP 复用同一套保存和生图逻辑，MCP 客户端不直接写文件。

### 配套 Skill

`skills/hicanvas/` 提供一个 `hicanvas` 技能，统一处理画板、生图、改图、HTML、幻灯片和影片；各项说明按任务加载。先完成上面的 MCP 配置，再安装技能。

使用共享技能目录时，在仓库根目录运行：

```sh
mkdir -p "$HOME/Documents/skills"
cp -R skills/hicanvas "$HOME/Documents/skills/"
```

宿主的技能入口应指向这份共享目录。需要单独安装的 Codex 环境可将 `skills/hicanvas/` 放入 `${CODEX_HOME:-$HOME/.codex}/skills/`；其他宿主使用各自的技能入口。安装后重载技能或新开 Agent 会话。只接 MCP 的宿主仍可直接使用工具。

### 从画板唤起 REX Agent

在 REX 内启动的 MCP 进程继承 `REX_SESSION`、`REX_BLOCK` 和 `REX_SERVER` 时，`open_conversation` 会绑定当前前台 AI 进程，返回 `agentConnection.connected: true`。之后点击网页、影片、幻灯片的发送按钮，或针对内容按标注修改，请求及参考图先持久保存在该画板，再由 REX 通知原 Agent。Agent 调用 `get_canvas_requests` 领取，按请求写回，最后 `complete_canvas_request` 报告完成或失败。原 AI 退出后不会把请求当命令输入 shell；重新连接该画板可继续处理，等待和失败都有提示。

图片生成和图片标注改图直接由本机队列调用已配置的生图模型，不需要外部 Agent 逐张接力。没有 Agent 连接时，网页等请求保存并显示“等待 Agent 连接”，不会假报生成成功。

任何兼容 stdio MCP 的宿主都可使用主动读写和请求领取工具。自动唤起目前实现了 REX 终端适配；其他宿主需提供自己的通知适配，或由 Agent 主动领取请求。MCP 本身不保证所有宿主都能自动开启一轮 AI 对话。

### 导出与更新

幻灯片的整套 HTML 和 PNG 存入当前画板的 `exports/`，界面显示具体路径；每次导出使用新目录。单幅图片、网页和影片可通过浏览器下载。

当前服务协议为 2。更新后先完成当前编辑并等待保存，再停止旧服务、重新构建和连接 MCP；仅刷新网页无法更新服务代码。启动器发现协议不匹配会明确报错，不会自动停止正在运行的旧服务。

## 检查

确认类编辑的并发规则（#231，ADR 0017）：新编辑底座的新建嵌入、网址对象互转、图片描述和对象链接携带相关记录基线；AI 在其它位置写入时仍可确认，目标、完整祖先、相关资源或必要成员集合变化时拒绝并保留仍有效的草稿。一次确认只发一次修改，失败或回执不确定时仅刷新，不自动重发。图片描述现在走离散命令；连续拖动的重放规则不变。

`captureRecordBasis(snapshot, getRecordDependencies(snapshot, commands))` 取得文档条件；`session.commitCommands(commands, {recordBasis})` 在出队时再核对，并用当前确认版本发送。HTTP operations 可选携带 `{recordBasis:{version:1,records:[[id,原记录或null]],memberships:[{kind,id,ids}]}}`，`expectedRevision` 仍必填；服务端在保存锁内重新推导并核对完整依赖，在当前快照执行。记录与成员条件合计最多20000条，命令与基线合计不超过50 MiB；带条件的未知命令、缺依赖、重复或非文档值明确拒绝。初版支持 `insert_url`（必须显式pageId）、`convert_url_shape`、`set_image_alt_text`、`set_shape_link`。带条件的成功回执含实际保存的 `snapshot` 和命令 `results`；旧回执继续省略 `results`。没有 `recordBasis` 的既有调用仍严格比较整板版本；撤销、重做、旧快照PUT和删除画板不改规则。

登记白板及端口后运行 `HICANVAS_RECORD_CONFLICTS_PORT=43390 node tools/renderer-preview/record-conflicts-check.mjs`，页面在 Playwright 的 WebKit 里（#622）；专项通过登记表进入隔离持久化图鉴，三处确认各测无关放行、相关拒绝，并测本人撤销/重做保留远端。每轮证据保存在 `.scratch/record-conflicts-smoke/run-*/`，页面的剪贴板、导航和弹窗全程拒绝；嵌入 YouTube 时窗口不给服务的页面，只记下它要过（创建、重做各一次）。逻辑/真实HTTP回归随 `npm run check` 执行，交付另跑完整 `npm run renderer:smoke`。这条规则适用新底座，正式界面尚未切换。

剪贴板和媒体导入沿用同一规则（#239）：复制/剪切保护源子树、绑定几何和删除收尾涉及的组；粘贴固定读取开始时的父容器和落点；图片/视频插入或替换携带开始基线，一次提交，不再手势重放。远处改动可继续，相关变化拒绝。剪切先等私有输出成功再删对象；复制打包完成和剪贴板输出无法跨进程原子，写后发现变化只报告失败，不清空已输出内容。

`clipboard/copy`、`clipboard/paste`、图片插入及现有图片 `dryRun` 可携带 `recordBasis`。资源在画板锁内纯规划、核对、预执行通过后才落盘；失败只回滚本请求新建文件，既有 `assetUrl` 与生图结果不清理。分步上传 `file-import-begin` 可增加 `{expectedRevision,recordBasis,intent:{type:'media_import_target',pageId,replaceId?}}`，凭证固定该条件，每项上传及最终提交重新核对；旧无条件凭证不变。只读依赖查询意图不是可执行命令。

资源冲突原生专项：登记白板及43390端口后，运行 `HICANVAS_RESOURCE_CONFLICTS_PORT=43390 node tools/renderer-preview/resource-conflicts-check.mjs`，页面在 Playwright 的 WebKit 里（#622）。23组覆盖私有复制/剪切/粘贴、输出失败、图片/视频插入与替换的相关/无关变化、最终相关竞态、丢回执不重发和资源保留、一次撤销重做；证据在 `.scratch/resource-conflicts-smoke/run-*/`。文件与剪贴板事件均为合成私有值，不覆盖系统剪贴板；交付仍须独立 `npm run renderer:smoke`。

```sh
npm run check
```

统一入口先跑护栏检查（`python3 scripts/check.py`，来自 sxx-project-init 的护栏套件：行数、行宽、密钥和留档文件、文档登记、规则文件、会话钩子登记、锁约定和套件自己的测试，只用 Python 标准库），再运行数据/API 回归测试、设计规范检查、生成令牌一致性检查、继承样式之外的颜色/尺寸检查、生产构建和资源路径检查，以及私人文件检查。数据测试使用自动清理的临时目录和本机模拟生图服务，不调用真实供应商。包括真实 HTTP 的画板隔离、恢复、损坏保护、版本冲突，以及 MCP stdio 协议、重复绑定、HTML/影片/Slides 原框写回、请求领取与恢复、16 张占位网格、并发上限、模型固定、删框找回和重启不重复收费。测试未显式提供隔离资料库时，生图服务会在读取或恢复任务前拒绝启动。`npm run design:tokens` 同时更新 CSS 令牌和供宿主传入交互层的 `src/styles/tokens.js` 数值令牌。

`npm test` 先检查测试入口，再预加载 `tools/test-sandbox.mjs`，为每个进程建立独有临时目录；主目录、资料、模型设置和桌面配置路径均指向其中，子进程继承隔离环境，退出时自动清理。每个 `*.test.mjs` 的第一条导入也必须是该模块，因此可单独运行 `node --test server/storage.test.mjs`；业务模块的静态导入会先于正文执行，不能在正文中才设置隔离路径。工程检查会拦住缺失或顺序错误的导入。

`npm test`、提交前检查与 CI 共用 `tools/run-tests.mjs`：从 `tools/` 与 `server/` 发现测试文件，逐文件对照 Node 的登记事件（`test:enqueue`）、带身份编号的完成事件与文件最终汇总；漏项、重复结果或缺汇总均以非零退出，并指出文件和差额。循环登记、动态子测试、套件、跳过与 TODO 都计入，不靠人工维护固定总数。只复查指定文件时运行 `node tools/run-tests.mjs server/engine-layout.test.mjs`。Node 24.22.1 的强制退出可能丢失尚未写完的报告，本入口的专用预加载将测试报告管道改为同步写出；保留强制结束悬挂句柄的能力，数量核对仍独立生效。该绕开使用 Node 内部的 `setBlocking` 接口，升级运行时后须重跑 `tools/run-tests.test.mjs` 的长报告和丢事件回归。

测试一律在开发模式（`NODE_ENV=development`）下跑，和 `npm run dev` 一样：数据层会冻结交给画板的对象，交出去以后又去改它的代码，在测试里就会报红（#412）。单独用 `node --test` 跑某个文件时，前面加 `NODE_ENV=development` 才和它一样。

测试入口还带一个看门狗（`tools/test-watchdog.mjs`，#248）。Node 24 的测试子进程偶尔在退出时卡住：测试都跑完了，进程却不结束，CPU 为 0，整次检查会一直等下去。看门狗发现某个文件的进程开始退出 30 秒后还在，或者一个文件跑了 300 秒还没结束，就结束这个进程，报出文件名和「卡在退出阶段」或「超过单个文件时限」。如果唯一的问题是某些文件的测试全部通过、只是进程卡在退出阶段（#388），测试入口会自动把这几个文件单独重跑一次：重跑通过就算通过，卡过的那次照样留在输出里；重跑还卡，或者同时还有别的失败，本次检查不通过。单独也卡住，就按真实问题排查。每次跑完会报一行最慢的测试文件和用时，用来判断时限还有多少余量。两个时限可用 `HICANVAS_TEST_EXIT_LIMIT_MS`、`HICANVAS_TEST_FILE_LIMIT_MS` 调短（只供看门狗自己的回归测试），调长无效。

本机默认与当前提交比较（护栏检查用 `--base HEAD` 查还没提交的改动）。检查已提交的改动用 `python3 scripts/check.py --base <基点提交>`：从基点往后每个提交各自和它的上一个提交比行数、行宽和密钥，哪个提交违规点名哪个；受限引用检查用 `npm run check:rules -- --base <基点提交>`。CI 使用 PR 的目标提交或推送前的提交。首次克隆后启用提交前检查（Claude Code 会话开始时的体检也会自动启用）：

```sh
git config core.hooksPath .githooks
```

提交前检查只跑几秒钟的规则检查：先跑护栏套件的那份（`scripts/guard/git_hook.py pre-commit`：行数、行宽、密钥和留档文件，数字在 `scripts/guard/guard.json`），再按 `guard.json` 的 `pre_commit_commands` 跑 `npm run check:staged`（模块互相引用、私人文件、测试隔离、命令写入、样式字面量；暂存了 DESIGN.md 或由它生成的令牌文件时，再按暂存的那份查设计规范和令牌是否已重新生成，`tools/check-design-staged.mjs`，#511）。文档位置和规则入口在完整检查和云端查，单元测试和真机检查交给 CI。套件另外两个 git 钩子：main 上不许新建提交（`prepare-commit-msg`），不许推 main（`pre-push`）；合并命令在主工作区只做快进、推的是版本标签，不受影响。

模块互相引用（#363，`tools/check-import-cycles.mjs`）：仓库自己的源码文件之间，静态引用和转出（`export … from`）绕回自己就报红，并写出绕回来的那一圈；引用的包和 `import()` 不算。渲染层的公开入口 `renderer/geometry.js` 只转出，内部模块不引回它。

提交前拷问（#360，现用护栏套件的 `scripts/guard/hook_commit_review.py`）：Claude Code 或 Codex 会话里在本仓库或它的 worktree 提交时，会话钩子先拦一次，列出改动源码文件改前改后的行数、行数和行宽检查结果，再问通用的 6 问（每个文件管什么、为什么不拆、有没有现成的、有没有越界引用、对应哪条测试、有没有写进密钥和本机路径）和本项目的 5 问（写在 `scripts/guard/guard.json` 的 `commit_questions`：挤进一行、一个例子还是一类、tldraw 受限包、测试文件第一条导入、用户画板内容）；改了界面（.jsx、.tsx、.css，或 renderer/、src/styles/ 下的文件）再问有没有写死样式（`ui_question`）。答完写进交付报告，原样再提交一次才放行；暂存的内容一变就重新问。所以暂存和提交要分两条命令（先 `git add …`，再 `git commit …`），提交时不带 `-a` 或文件路径，提交的目录要写明，不用变量。行数和行宽规则只写在套件一处（`scripts/guard/file_lines.py`、`line_width.py`，数字在 `guard.json`），提交前检查、云端检查和拷问共用。云端逐个提交核对（#362）：PR 里每个提交都和它的上一个提交比行数、行宽和密钥，哪个提交违规就点名哪个，后面改回来也不算数，因为合并不压缩、每个提交都是回退点。用户同意破例时，提交说明里写一行「行数例外：原因（用户已同意）」并用 `git commit --no-verify` 提交，云端不查这个提交的行数和行宽、在结果里点名列出，它前后的提交照查。行宽（#361）：新写或改动的源码行不超过 160 个字符（一个汉字算一个），网址、data: 数据、长编码串除外；只查这次加进来的行，原有长行不动不拦、改到就要排短。

整轮检查在 GitHub 云端的机器上同时跑（`.github/workflows/checks.yml`，#316）：一台 Ubuntu 跑护栏（`python3 scripts/check.py --base <PR 的目标提交>`），一台 Ubuntu 跑规则与构建（`npm run check:rules`），六台 Ubuntu 分跑单元测试（`node tools/run-test-shard.mjs 1/6`），二十四台 Ubuntu 分跑真机检查（`npm run check:native -- --where linux --shard 1/24`），四台 Mac（macOS 26）分跑要在 Mac 上跑的几项，每台同时跑两项（`--where mac --shard 1/4 --lanes 2`，#369、#733）：选框与轮廓（Linux 上圆角读数不同）、视频两项、画面细节、文字、渲染总回归和英文排版（后三类按 Mac 的字体排字）。Mac 那几台和 Ubuntu 的用同一套步骤，只是不套虚拟屏幕、不改沙盒权限，装好的依赖由 main 上的 Mac 自己存；开跑前先把 Mac 设成中文系统、装上每台 Mac 装系统时就带的苹方（`tools/cloud-pingfang.mjs`，从苹果下载并核对校验值，下载不成再试两次，仍不成就直接报红；不装的话中文比实际宽 1%～2%，#754），试跑（`try`）在 Mac 上照做。外壳检查两项在应用自己的窗口里点按、数帧，和别的并着跑会偶尔不过，单独占一台 Mac、一项一项跑（`--where shell`），开跑前把那台的屏幕调到放得下窗口（`tools/cloud-screen.swift`，别的电脑上一律拒绝运行，#733）。GitHub 同时最多开 5 台 Mac，多出来的那台等前面的空出来。每项检查在哪跑写在 `tools/run-native-checks.mjs` 开头。真机检查按 `tools/native-check-times.json` 里在它跑的那种云端机器上实测的秒数分配，最长的先分给当前最空的机器。最长的几项按云端实测的每个用例用时拆开跑（#328）：「按着 Command」按用例拆成四份（`command-1` 到 `command-4`），焦点按用例拆成两份（`focus-1`、`focus-2`），连接线四段各一份（`connection-1` 到 `connection-4`），选区语义两段各一份（`selection-semantics-1`、`selection-semantics-2`；这两个套件标 `shares`），打字检查七段各一份（`typing-1` 到 `typing-7`，#351：再点一下分三段、按下分四段，两大组按用例奇偶各劈两半；也标 `shares`）。画框名字按系统字体量宽，Linux 上比 Mac 宽，打字检查里「名字右边点到哪还进得去」按画出的名字算，Mac 上另外核对旧版读数。云端每项检查在日志里打出每个用例的用时（`NATIVE-CASE` 开头的行），某项变慢时照它重拆；份数由 `HICANVAS_NATIVE_PART` 传入，写错直接报错。新增检查或某项明显变慢时更新这张表，`tools/ci-split.test.mjs` 拦住没登记时间、分份漏项或工作流和机器数对不上。云端真机检查也按改动挑着跑（#329）：推送到 main 时全跑，每项边跑边记下执行了哪些代码行（`--record`），各台的记录（连 Mac 的）由「执行记录」那台合起来存进缓存（`tools/cloud-records.mjs`）；PR 上每台先取 main 的记录（PR 基于的那次，没有就取最新的），只跑自己那份里改动碰得到的（`--select`，规则同本机，另外改了 `.github/` 在云端全跑），什么都不用跑的机器几秒就结束、不装 Electron；取不到记录、依赖或跑检查的工具变了、24 小时内 main 没全过一次，都全跑。main 上全跑是 PR 挑漏了的兜底：没过就自动开一张 `main-broken` 工单（`tools/main-alarm.mjs`），开着时合并命令只合并写了 `Closes #<那张工单>` 的 PR（修好或撤销），main 再次全过自动关掉。边记录边跑的检查慢约一半，跟时机有关的交互偶尔判错：记录时没过的自动再跑一次（照样记录），第二次算数；main 上两次都没过的，再不记录跑一次，由它算数、不存它的记录（PR 上照跑它），本机不退到这一步。截图重试和这种重跑一起在这里跨运行统计：同一项在 main 最近 5 次里有 3 次要重来，「执行记录」那台判失败。手动跑（`gh workflow run checks.yml --ref <分支> -f mode=record|select|full`）可以在分支上先记一次、再按它挑，记录只给这个分支用。要单独试几项真机检查（比如把本机项搬上云端前，或追一个偶发失败），手动触发时点名（#345）：`gh workflow run checks.yml --ref <分支> -f try=<名字,名字> -f runner=ubuntu-latest|macos-26|macos-15 -f repeat=<次数>`，只开一台试跑机器跑它们，整轮的机器不开；连跑几次遇到没过就停，不论成败都把 `.scratch` 存成 `try`（`gh run download <编号> -n try`）。Linux 和 Mac 的试跑可以同时进行。每台机器直接恢复装好的 `node_modules`，恢复到了就不再安装（#327）；这份缓存按去掉版本号的 `package-lock.json` 认：每个 PR 都改版本号，不去掉就每次都对不上（#318）。PR 只能用 main 上的缓存，所以推送到 main 时由规则与构建那台存下装好的依赖，Electron 由真机检查自己缓存；改了依赖的 PR 恢复不到，照常自己安装。看云端结果先用 `gh run view <编号>` 看各台通过与否；失败时用 `gh run view <编号> --log-failed` 只取失败那台的日志，`gh run download <编号> -n native-linux-<几>`（Mac 是 `native-mac-<几>`）只下那台的附件。整轮日志和全部附件下到本机，要走本机网络。

本机只跑改到的几项：单元测试用 `node tools/run-tests.mjs <文件>`，真机检查用 `npm run check:native -- --only <名字,名字>`（`--list` 列出名字，`--help` 打印全部选项；不认识的参数直接报错、一项都不跑，#622）。上不了云端的真机检查用 `npm run check:native -- --where local` 一次跑完（在 Mac 上不在云端、没给 `--where`、`--only`、`--shard` 时默认就是它，#597），合并前必须跑。还留在本机的和原因（2026-12-22 在云端 Mac 上再试过，#733）：对照旧版读数的 `ui-kit`、`toolbar` 和其余读数检查在那边字和按钮的宽度差 0.3～3 像素，等它们换到 WebKit（#716）再试；外壳两项即使把屏幕调大、单独跑也时过时不过（半秒画的帧数不够、双击没进编辑）。本机按核数减 2 同时跑几路（M1 Max 上 8 路），哪一路空下来就接着跑剩下最长的一项，不按事先分好的路干等；各项秒数记在 `tools/native-local-times.json`，渲染总回归分 6 份，每份的秒数按它分到的各段在 `tools/renderer-preview/smoke-sections.mjs` 里的实测秒数加出来（各段在输出里报自己的用时，`NATIVE-CASE renderer-smoke` 开头；某段明显变慢时照它改表）。英文排版检查（#539）也分 6 份，每份的秒数按分到的部件在 `tools/ui-preview/english-parts.mjs` 里的实测秒数加出来（输出里 `NATIVE-CASE english-layout` 开头）；只走其中几个部件用 `HICANVAS_ENGLISH_ONLY=<部件,部件> node tools/renderer-preview/english-layout-check.mjs`，英文截图在运行处的 `.scratch/english-layout-check-<几>-of-6/shots/`。跑这几项时这台 Mac 的 CPU 是满的，路数再加也不会更快；其中约四成花在边跑边记执行记录上（#370，2026-12-03 量 11 项：不记录 456 CPU 秒，记录约 780，其中 Node 一侧约 95、页面执行了什么约 105、页面加载了哪些脚本约 100，后者原来开调试器要多 60 秒左右，已改成看网络请求）。`--where local` 按改动挑着跑（#322）：本机每次跑这几项都顺带记下每项真正执行了哪些代码行，连同当时每个文件的版本，存在主工作区的 `.scratch/native-coverage/`，各工作区共用，每项检查按分支各留一份、只留最近存的 8 份（#557）：挑的时候先看本分支的、再从新到旧，有一份对得上就不用跑，都对不上时按最接近的一份说理由；一项因为别的分支的记录对得上而没跑，真跑的时候（不是 `--list`）把那份也记到本分支名下，所以别的工作区后跑、换掉它自己那份，不会让这个工作区要补跑，除非同一项又有 8 个以上分支存过更新的记录、把它挤掉；主进程和页面各记一份，页面那份由单独的小进程经调试端口取，检查自己的进程不多连任何东西；页面加载了哪些自己的脚本看页面的网络请求，不开调试器（#370）。记录让整组多花约三四十秒（11 项不记录 109 秒，记录约 140–150 秒）。之后一项检查只在它执行过的东西变了时才跑：它执行过的行变了、它整份加载的文件变了、它执行过的文件改得读不通了；不管这些变化是这次改的，还是记录之后主干上别人改的，也不管记录是在哪个工作区做的，都按记录时的版本逐行比。另外，记录之后改过的依赖（只改版本号不算）、跑检查的工具本身、不是代码的文件（样式、数据、字体、页面，检查可能读它而不留记录）都全跑；检查把函数变成文字塞进页面运行时，这个函数的每一行都算执行过（页面代码这样做则整份算）；页面跳走前没来得及记的脚本、碰过内容窗口时内容那边、检查自己打包给页面的脚本里注明的源文件，都按整份算（前两条由云端的 `recorder` 这项真机检查在真窗口上守着：一个页面跑过脚本后自己跳走、下一个页面跑同一个脚本和内容那边的脚本，核对记录照样算进去，#370）；有进程没写下记录、记录没记全、页面加载了对不上仓库文件的脚本、跑的过程中执行过的文件被改过，这项在本分支的记录作废，下次按改动挑时别的分支没有对得上的记录就跑它。只改注释或空白、文档、单元测试不跑。逐个文件列出挑选理由，规则在 `tools/native-select-rules.mjs`。24 小时内没有全部通过过一次就全跑；`--all` 全跑，发版前用它。

本机真机检查排队（#335）：这台 Mac 上常有几个 AI 同时干活，所以本机跑真机检查时（云端不用），检查命令自己在占用白板上排队，不用谁记着去登记：先等配置里写的别的项目的重活（如别的项目的全量检查）让出机器，再登记「hiCanvas 全量检查」和这次用到的端口（`hiCanvas 端口 43400-43407`）、排到再跑，确认端口确实空着；跑完、失败或被中断都自动释放。白板在哪、给谁让路、用哪个 Electron，是这台电脑自己的事，写在主工作区不进 Git 的 `.scratch/native-local.json`：`{"board": ["python3", "<白板命令>"], "yieldTo": ["<要让路的资源>"], "electron": "<Electron 程序>"}`（`electron` 可不写，`HICANVAS_TEST_ELECTRON` 优先）；没有别人同时干活的电脑写 `{"board": false}`。没有这份配置就不跑；自动清理不会删它。逻辑在 `tools/native-lease.mjs`。外壳检查（shell、shell-input）开跑前先看屏幕锁没锁（#690）：锁屏时外壳窗口拿不到焦点，硬跑只会在别处假失败；锁着就先等解锁再占白板（等的时候不占位置），只说一句「屏幕锁着，外壳检查要等解锁…」；跑到一半才锁屏的，只有外壳检查停下来等，别的项照跑；等满 2 小时还锁着就带着这个原因判失败，同一轮里其余外壳检查和重跑也不再等。

合并进 main（#336）：只用 `node tools/merge-pr.mjs <PR 号>`。它按顺序核对，哪条不满足就停下、说清缺什么：PR 最新提交上的云端检查全部通过；该分支在本机的工作区就在这个提交、没有未提交的改动，且按改动挑本机真机检查的结果是「不用跑」（跑过且通过、24 小时内全部通过过一次；几张拼在一起验的见下一段）；PR 写了 `版本管理.md` 里和 `package.json` 一致的新版本条目，版本号紧接 main 的下一个、条目在日志最后（#663：并行的几个 PR 谁先合谁拿下一个号，其余变基时改号，不跳号、不插队）。动手核对前它先打一行提醒：PR 标题和正文提到、合并后却不会自动关的开着工单（挂了子单的父单和路线图除外），只提醒不挡（#676）。都过了才合并（合并提交，PR 在核对之后又有新提交就不合并），然后自动打同名版本标签并推送、让主工作区跟上 main、删本地和远端分支及工作区。Claude Code 会话里手动 `gh pr merge`、推 main 或推版本标签会被项目钩子（`.claude/settings.json` → `tools/merge-guard.mjs`）拦下，登记见 `docs/agents/钩子登记册.md`；它只管 hiCanvas 自己，命令写明别的仓库、或在别的仓库的目录里执行的放行，认不出目标的照旧拦（#667）。

几张改动拼在一起在本机验一次（#749）：从 main 开一个只留在本机的分支和工作区，按合并的先后把各张 PR 的分支合进去，一张一个提交，版本号和版本条目写成合并后的样子；在最后一步上跑 `npm run check:native -- --where local`，再把它推成 `try/…` 分支、在云端全跑一轮（`gh workflow run checks.yml --ref <分支> -f mode=full`）。全过后逐张把 PR 分支改成和它那一步一模一样、推上去等云端全绿，用 `node tools/merge-pr.mjs <PR 号> --batch <那个工作区>` 按顺序合并。内容差一个字、没跟上 main、还有检查没跑，都不合并。没过就拆开找是哪张。中间几步没单独在本机验过，要回退就退到一批的最后一版。

真机检查截图时，Chromium 偶尔因为机器忙、画面还没准备好而报 `UnknownVizError`（#331）：每个检查的 Electron 入口都装了截图重试（`tools/renderer-preview/capture-retry.mjs`），遇到它就重画后再截，最多再截两次，别的错误照常报出；每次重试都会在该项检查结果下面打出一行 `截图遇到 UnknownVizError，重画后再截`。一次运行里同一项检查重试超过 1 次，就判这项失败（#337）：一次是机器忙，再多就是页面可能真画不出来，不让重试把它盖住；跨几次运行的统计随 #329 放进云端缓存。新加 Electron 入口时也要装上，`tools/capture-retry.test.mjs` 会拦住没装的。

主工作区的 `.scratch` 不会一直涨（#325）：本机跑真机检查时，每天顺带按规则清一次，和检查同时进行、不占检查时间，跑完列出删了什么。规则：旧版对照的观察记录（`<名字>-observation/runs/<某次>`）超过 7 天、main 上没有文件提到它就删；工单的证据（`证据/<名字>-<号>`）和以工单号结尾的文件夹或文件，工单或 PR 关了就删；main 上提到的、7 天内的、工单还开着的、名字里没有工单号的都留。问不到 GitHub 时这次不删工单的东西。清完还超过 2 GB 就报黄，列出最大的几项给人看。`node tools/scratch-prune.mjs --dry` 只列不删，不带参数立即清；规则在 `tools/scratch-prune.mjs`。

新渲染层的合成开发预览单独启动，不加载真实资料。原 `npm run renderer:preview` 仅在内存里临时编辑，刷新还原。先登记专用端口，再运行：

视频图鉴使用 `?gallery=videos`；文件选择、拖入与文件粘贴在隔离交互服务上验证。专项入口为 `node tools/renderer-preview/video-check.mjs --port 43397`，在 WebKit 里跑，按 Mac 上 WebKit 自带控件的位置点（#622），结果在 `.scratch/video-check/`；加 `--frames` 只查暂停视频画出的第一帧，结果在 `.scratch/video-frames-check/`（#661）。5000元素、0/3视频交替三轮对照为 `node tools/renderer-preview/video-perf.mjs --port 43397`（先登记空闲端口），复用已安装 Electron（也可用 `HICANVAS_TEST_ELECTRON` 指定），结果在 `.scratch/video-performance/`。大视频限速跳转样本（`HICANVAS_VIDEO_SEEK_LARGE`）在 WebKit 里还没有限速办法，见 #700。完整 `renderer:smoke` 包含只读视频播放守卫。

新视频接受 MP4、WebM、QuickTime/MOV，单文件上限37MiB：现有50MiB JSON请求体扣除base64约4/3膨胀及封装余量，客户端与服务端共用 `maxVideoBytes`。浏览器先验证尺寸和可解码性，服务端独立检查文件头；新资源随机命名并保存在画板资料内，旧data URL仍可显示。本机视频支持单段Range，非法范围416，HEAD无正文。宿主须在上传前调用 `createMediaImport(...).begin(...)`，上传后提交准备好的媒体项，编辑层统一检查版本/选择及一次事务；当前预览适配是临时宿主，正式宿主及最终剪贴板复用归#137/#143/#176。


```sh
npm run renderer:preview -- --port 43330
# 打开 http://127.0.0.1:43330/?count=500，count 也支持 2000、5000
# 全部形状：/?gallery=shapes；颜色与样式：/?gallery=styles
npm run renderer:check
npm run renderer:smoke
```

启动 Electron 一律用 `tools/electron-launch.mjs`：它让系统不恢复上次的窗口，崩溃或被强制结束之后再启动不弹框、不卡住。绕过它的脚本由 `npm run check` 报红。

看页面的检查改到 WebKit 里跑（#618，ADR 0025）：应用要装进系统自带的 WebKit，检查就用 Playwright 的 WebKit 打开页面，本机和云端 Linux 都能跑。驱动在 `tools/webkit-page.mjs`：它给检查一个和 Electron 窗口用法相同的替身（发鼠标键盘、跑脚本、截图、打开网址），原来的步骤文件照用，两边不同的地方写在它的注释里；检查记执行记录时，WebKit 说不出跑了哪几行，页面载入的项目文件按整个文件记。WebKit 放在 Playwright 自己的缓存里，不进仓库、不进安装包：第一次用前运行 `node node_modules/playwright-core/cli.js install webkit`（Linux 加 `--with-deps`，连系统库一起装）；云端只在分到 WebKit 检查的机器上装，经 `tools/install-webkit.mjs`：个别云端 Linux 机器开机时 apt 里没有 Ubuntu 软件源、什么系统库都找不到，它先补上再装（#648）。哪项检查开哪种浏览器写在 `tools/run-native-checks.mjs` 的 `webkit` 名单里：已搬过去的有宿主检查（`host`）、#622 第一批（`frame`、`eraser`、`actions`、`snapping`、`note`、`laser`）、第二批（`theme`、`selection-semantics-1`、`selection-semantics-2`、`connection-1` 到 `connection-4`、`draw`）、第三批（`command-1` 到 `command-4`）、第四批（`typing-1` 到 `typing-6`、`focus-1`、`focus-2`）、第五批（`minimap`；带 `--performance` 量帧时间时对照 #98 的 Chromium 数字，仍开 Electron）、修好 #650 后搬过去的 `typing-7`、第六批（`copy-image`）、第八批（`print`）、第九批（`clipboard`）、第十批（`control-clipboard`）、第十一批（`shape-links`、`record-conflicts`、`resource-conflicts`，三项共用一个准备步骤）、第十二批（`bookmark-media`）、第十三批（`annotation`）、第十四批（`slides`）、执行记录检查（`recorder`：只关浏览器也要留下页面的记录，#697）、第十五批（`image`；只写 viewBox 的 SVG 宽 266.67，WebKit 截成 266、Chromium 四舍五入成 267，检查按引擎分开期望）、修好 #661 后新加的视频第一帧检查 `video-frames`（`video-check.mjs --frames`；第一帧只在 Mac 的 WebKit 里缺，所以放在 GitHub 的 Mac 上跑；第十六批的视频检查 `video` 也搬过去、放在 GitHub 的 Mac 上跑：按 Mac 上 WebKit 自带控件的位置点，没播过的视频只有正中一个大播放键，播过才有底部控制条；Playwright 的 WebKit 时常完不成对服务端视频文件的跳转，检查只要求点到了进度条、时间到了目标处，跳转能否完成在真外壳里核对，#623）和第七批（`english-layout-1` 到 `english-layout-6`），其余由 #622 分批搬（计划在该单评论里）；WebKit 做不到、要在真外壳里查的归 #621。用共用套件表（`native-suites.mjs`）的检查由 `tools/renderer-preview/webkit-suite.mjs` 开页面，它是 `electron.mjs` 的 WebKit 版：每个窗口一页，请求照原来的放行名单放，控制台错误和页面崩溃照记；套件直接发的调试命令，驱动只换算搬到的那几条，没换算的明说；截图要读像素时由 `tools/png-pixels.mjs` 解成和 Electron 一样排列的像素。换像素倍数、开关手指这两样 Playwright 没有公开的做法，驱动经 Playwright 在同一进程里的内部对象去做（`pageInside`，只在这一处），升级 playwright-core 后这里对不上会明说。Playwright 的 WebKit 只会用一个手指点一下，检查里手指拖动、按住和几个手指的段落搬过来时拿掉；笔的压力和输入法组字在页面里合成（组字由驱动经 composition 事件和 `execCommand` 放进页面，组字期间按的键交给页面当输入法的键），真数位板和真输入法在真外壳上核对（#623）。焦点检查（`focus-check.mjs`）开 `guardEffects`：页面要弹对话框、打印或下载都被拦下并算作失败，代替 Electron 版拦系统对话框的做法。WebKit 的鼠标只到整像素、小数部分直接舍掉，打字检查把要点的位置取最近的整像素。驱动还换算了文件选择框（拦下、编号、按号填文件）、拖文件进窗口（在页面里放进 DataTransfer、发拖放事件，类型照 Chromium 按文件名给）、页面初始脚本和 Electron 的 `before-input-event`；⌘C、⌘X、⌘V 一律不发（Playwright 会让 WebKit 当系统剪贴板命令执行），检查要剪贴板就在页面里合成剪贴板事件；页面换页时 WebKit 把被取消的本应用 `/api/` 读取记成控制台错误，只这一种不算失败。图片复制检查（`copy-image-check.mjs`）在 WebKit 里由 `copy-image-webkit.mjs` 装守卫：守卫脚本经页面初始脚本进每个框架、经绑定回报，对话框、下载、新窗口、换页和预览以外的网络一律拦下记为失败，剪贴板只用页面里的私有替身。打印检查（`print-check.mjs`）用同一套守卫，另在页面里放照外壳打印接口写的替身（`hiCanvasDesktop.print`），走产品在外壳里的那条路；打出来几页由真外壳上的外壳检查数（#644）。界面零件对照旧版读数的检查（`ui-kit`、`toolbar` 和 `readings` 的 21 项）和英文排版检查走同一套步骤（`tools/ui-preview/walks.mjs`）：Electron 里由 `tools/renderer-preview/ui-walk-electron.mjs` 开离屏窗口（`tools/ui-preview/driver.mjs`），WebKit 里由 `ui-walk-webkit.mjs` 开页面（`tools/ui-preview/webkit-driver.mjs`，另一来源的框当成自己的会话，框里的鼠标换到页面上的点再发），检查用 `ui-walk.mjs` 的 `runWalk` 选其一。英文排版在 WebKit 里查（量的就是 WebKit 排出来的字放不放得下；手写笔那一笔在页面里合成）；对照旧版读数的 23 项仍在 Electron：WebKit 排字和 Chromium 差零点几到几像素（菜单宽差 0.5 像素、快捷键对话框窄 9 像素），Tab 也不停在普通按钮上，等用户在对照页（#623）看过再定。

原生专项的共用入口由 `tools/renderer-preview/native-suites.mjs` 登记，`native-suite-runner.mjs` 统一执行；原有 check 命令及结果格式保持。新增普通专项时，在登记模块导入它的检查函数并加一项，例如 `suite('exampleOnly', 'example', 'gallery=example&edgeScrolling=0', [sample('example', exampleSmoke)])`，不再给 `electron.mjs` 加分支。普通登记项的 `prepare` 在导航前执行；shapeLinks 的 `open` 复用原准备函数，在首个窗口前安装守卫，再交回窗口及准备结果；`samples` 数组声明结果分组，对象里的字段依次求值，每个完整 sample 完成后立即保留；`report` 声明原有附加字段，camera 保持不带 runtime，focus/slides/laser 保留 sourceHash。slides 的剪贴板准备和 calls 核对、视频的两阶段媒体检查及手柄的相机布局检查也由登记项表达。

表中同时保留专用入口的优先级位置；embeds、images、selection 与四种 content 协议继续走原分支。多个 manifest 标志同时启用时仍按原顺序选择，selectionSemantics 优先于 keyboard；`shapeLinksOnly` 在 embeds 前执行，保留原 pid/fingerprint 报告前缀及 native 守卫核对。runner 不负责退出应用，失败交回原入口保存已有阶段和失败截图。永久回归在 `tools/native-suites.test.mjs`，随 `npm test` 执行；迁移前后对照是 `.scratch/native-registry/` 内的一次性材料，差异字段和结论写进交付报告，不新增长期工具或替代完整 `npm run renderer:smoke`。

需要验证松手保存和刷新恢复时，先登记另一个专用端口，再运行 `node tools/renderer-preview/service.mjs --port 43368`，打开 `http://127.0.0.1:43368/?count=500`（也支持 2000、5000）。这个独立宿主只监听 `127.0.0.1`，只用本工作区 `.scratch/interaction-preview/` 下的合成资料；支持点选、Shift 加减选、空白拖框、拖动移动和 Esc 取消，松手整次保存，刷新恢复位置。撤销和重做统一由后续 #82 接入。

手绘验证使用同一隔离宿主的 `/?gallery=draw-input`：D/B/X 画笔，Shift+D 荧光笔，Shift 自由／直线接段，Esc 丢弃当前未提交笔画；检测到笔输入后可用「退出手写笔模式」恢复鼠标。该合成图鉴只保存在内存中，刷新还原，支持整笔撤销和重做。设置 `HICANVAS_TEST_ELECTRON` 指向已有 Electron 可执行文件并登记专用端口后，运行 `HICANVAS_DRAW_PORT=43398 node tools/renderer-preview/draw-check.mjs`；原生手绘、CDP pen 压感、真实退出按钮、叠色和三档缩放结果写入 `.scratch/draw-smoke/`。高频硬件采样与真实手写板仍需人工验收。

橡皮擦（#130）：在 `toolIds` 开放 `eraser` 后，画布按 E 进入；普通点按多层，Mod（Command/Ctrl）点按顶层，移动超过4屏幕px后按整段累积多层，命中容差8屏幕px随视角反向换算。完全透明对象也可擦，锁定对象及锁定祖先跳过；未聚焦组提升到整组，命中未锁子对象时仍级联删除锁定兄弟。画框只以边线参与擦除，子对象按可见裁剪几何命中。按住期间文档不变；松手一次既有删除命令、一次事务；Esc、切工具、失焦或pointer_cancel取消且不占撤销。远端改动命中目标、后代或相关绑定时拒绝本次擦除，无关改动保留；网络响应丢失只重读，不重复删除。

会话公开 `erasingIds` 和 `eraser`，后者经 `overlays` 输出 `{kind:'eraser',ids,points,tailScale,bounds}` 纯值；`setOverlays` 校验、复制冻结并按ID订阅，只淡化命中根的普通树和荧光背景树，不改Store；原记录opacity乘DESIGN淡化令牌的alpha，挂载时解析，令牌变更后需重新挂载。尾迹宽度来自DESIGN令牌并保持屏幕尺寸；有界点列和100ms收尾是有意近似，不能当成旧版的精确寿命/缓动。合成图鉴 `/?gallery=eraser`，另有 `eraseCase=group/frame/geometry/half/empty`；只在内存编辑，刷新还原。登记全量时段和专用端口、设置已有 `HICANVAS_TEST_ELECTRON` 后，运行 `HICANVAS_ERASER_PORT=43390 node tools/renderer-preview/eraser-check.mjs`，原生输入与截图在 `.scratch/eraser-smoke/`。真实系统失焦、设备手感及功能清单中的差异留用户集中验收；正式界面尚未切换。

激光笔（#131）：在 `toolIds` 开放 `laser` 后，K进入，重复K保持；主指针按住画临时红色轨迹，既不保存，也不占撤销或清空重做。V结束活动段并保留轨迹，切走后继续消退；闲置Esc保持工具，活动Esc清掉全部激光段。还在等待的旧段会随新段最后松手重新等1200ms，再从起点按先后收短；已经开始收短的旧段继续消退，不因新段暂停。每16.7ms收一点、整批最多500ms是确定性近似，最多32段、每段1024点，超限隔点降采样保留首尾。世界点列和固定4屏幕CSS px宽度经 `overlays` 输出 `{kind:'laser',id,points,bounds}`；第一次非空绘制才校验DESIGN令牌，不新增Store观察者。合成图鉴为 `/?gallery=laser`，`laserCase=scene`带已有作品；登记白板及专用端口并设置已有 `HICANVAS_TEST_ELECTRON` 后，运行 `HICANVAS_LASER_PORT=43390 node tools/renderer-preview/laser-check.mjs`，证据在 `.scratch/laser-smoke/`。专项原生之外，交付前另跑 `npm run renderer:smoke`；普通 `npm run check`包含逻辑回归。正式界面尚未切换，曲线近似及设备手感留集中验收。

键盘归属（#209）：宿主用 `interaction.setInputContext({owner, isComposing?, expanded?, ownsArrows?})` 报告事实；`owner` 支持原有 `canvas`、`text-editing`、`form`、`menu`，以及 `button`、`toolbar-button`、`anchor`、`menu-trigger`、`select`。旧宿主仍只报 `form` 时继续保护全部按键。普通按钮、工具栏按钮、链接和关闭的菜单触发器保留 Enter、Space 和四方向键，其余已有快捷键交给画布；Esc仅工具栏按钮放行。展开触发器、select、菜单/对话框、文字/视频及组字保持保护。`expanded` 只对菜单触发器有意义；`ownsArrows` 令编辑层保留控件自己的方向键，keyup仍清理旧连续状态。DOM适配器先识别显式video/text-editing/canvas，再识别菜单/对话框、输入及细分控件；按祖先识别span/SVG，支持有href及可聚焦无href的A。没有第二份快捷键动作表。

`createCanvasInteraction` 可选接收 `onRequestFocus(target)`，目前target仅为 `'canvas'`：只有工具栏Esc实际处理后才请求，单次keydown最多一次，repeat/keyup、受保护或未处理输入都不请求。它保留原有dispatch处理结果与提交Promise契约，未传回调的调用方行为不变。预览宿主映射为画布focus；**正式界面以后更换宿主时也须实现这个回调**。打开菜单的Esc由控件关闭菜单，画布选择保持，这是相对旧版的有意差异。

合成焦点图鉴为 `/?gallery=focus-keys`，真实视频保护夹具加 `&focusCase=video`。登记白板及专用端口、设置已有 `HICANVAS_TEST_ELECTRON` 后，运行 `HICANVAS_FOCUS_PORT=43390 node tools/renderer-preview/focus-check.mjs`；每轮独立证据保存在 `.scratch/focus-smoke/run-*/`，不覆盖首败。入口先装静默异常与原生副作用拦截，再进入离屏预览，关闭文件监听；专项包含原样keyboardSmoke、小地图与真实TipTap/视频保护。交付前仍另跑 `npm run renderer:smoke`。系统下拉弹层、真实OS输入法和设备手感留集中体验；正式界面尚未切换。

形状超链接（#205）：单选未锁定的几何、便签、图片或视频，点「编辑链接」添加、修改或清除既有 `props.url`；书签改网址归 #221，嵌入内容地址仍走原嵌入功能。宿主用 `interaction.link({type:'open'|'update'|'submit'|'clear'|'cancel',url?})` 管理草稿，订阅 `state.linkEditing`；`getLinks()` 给出 `canEdit` 和只读按钮描述，传给 `renderer.setShapeLinks(items)`。草稿不写文档，确认整次提交且一次撤销；固定目标、选区、工具或版本失效时保留草稿，不自动重试。直接和祖先锁都禁止编辑，已有合法链接仍可打开。

仅交互层为无协议且非 `/` 开头的裸域名补 `https://`；公共 `set_shape_link` 命令仍只收完整 HTTP(S) 地址。相对地址、凭据、非默认端口和内部空格拒绝；空值清除，规范化等价值不写入并保留原拼写。链接为独立可访问 anchor，名称「打开链接」，Enter只打开一次，使用新窗口及 `noopener noreferrer`；不进入本体文字编辑。入口沿用旧版文档单位尺寸、形状/组旋转与画框裁切，缩小到一半时44的命中框只有22屏幕CSS px，可用Tab到达。

合成图鉴为 `/?gallery=shape-links`。登记白板及端口后，运行 `HICANVAS_SHAPE_LINK_PORT=43390 node tools/renderer-preview/shape-links-check.mjs`，页面在 Playwright 的 WebKit 里（#622）；每轮证据在 `.scratch/shape-links-smoke/run-*/`。原生专项只记录打开意图，漏记红例仍始终拒绝实际导航（新窗口在问它的地址之前就关掉，链接都是 `.invalid`，什么也不会真去请求）；页面的剪贴板、弹窗和选文件被替身拒绝，下载和对话框记为违规。Mac 上的 WebKit 按 Tab 跳过链接，新外壳开了 `tabFocusesLinks`（#688），检查在 Mac 上用 Option+Tab 代它；云端 Linux 的 WebKit 按 Tab 本来就到链接。公开接口回归纳入 `npm run check`；交付前另跑 `npm run renderer:smoke`（保留原样键盘及相邻输入守卫）、构建与完整检查。正式界面尚未切换，真实系统浏览器和设备手感留用户集中体验。

文字合成图鉴用 `/?gallery=text-editing`，完整格式保留样本用 `/?gallery=text-formatted`：双击文字、几何、便签、箭头标签或画框标题进入编辑，选中后 Enter、或再点一下它的字也可进入（点进去光标在点的地方，其余全部选中）；双击空白直接写字，T 点击自动宽、长拖固定宽。Esc、Mod+Enter 和画布外部点击保存当前会话，画框标题也支持普通 Enter；组字期间不完成。清空普通文字会删除它，清空标签或标题只清字段；新空文字退出不留历史。一次编辑、样式切换和自动大小合为一次画板撤销；编辑内撤销由文本视图处理。保存等待期间只读，失败恢复草稿。这里的 Esc 保存与画笔 Esc 丢弃分别遵循各自事务。

便签合成图鉴用 `/?gallery=note-editing`，空白创建用 `/?gallery=creation`。在 `createCanvasInteraction` 的 `toolIds` 显式开放 `note` 后，N 或工具栏创建固定纸面便签，双击编辑。选中便签四边的「+」在邻位创建并编辑，拖它过 4 个屏幕像素则长出一张跟着指针的便签、松手编辑，Esc 留在原处；编辑时 Tab/Shift+Tab 横向续建（尊重 RTL），Mod+Enter/Mod+Shift+Enter 向下/上续建，已有邻居直接复用。源文与一次键盘续建合为一次提交/撤销；下一张便签的输入另算一次。拖动单张便签时，在同层、同角度、同比例便签的相邻位置局部吸附，半径严格小于10 CSS px，Esc 取消移动及指示；这项既有局部策略不受对象吸附偏好或 Ctrl/Meta 影响。

宿主可传 `displayName: string | null`；第一次实际输入（含空格）才写入首位编辑者，显示首名、提示完整名，清空移除署名。仅查看已有无署名文字不会认领；后续编辑保留已有作者。缺少显示名保持空值，编辑层不查询账号、系统或运行时身份。预览可用 `displayName` 查询参数传合成姓名。登记专用端口并设置已有 `HICANVAS_TEST_ELECTRON` 后，运行 `HICANVAS_NOTE_PORT=43386 node tools/renderer-preview/note-check.mjs`；原生创建、署名、续建、缩放布局和吸附守卫写入 `.scratch/note-smoke/`，也纳入 `npm run renderer:smoke`。`npm run check` 自动执行便签事务回归。正式应用尚未切换，署名 SVG 导出不在本单。

连接线合成图鉴用 `/?gallery=connection-editing`，空白创建用 `/?gallery=creation`。在 `createCanvasInteraction` 的 `toolIds` 显式开放 `line`、`arrow` 后，可从工具栏创建，L 选择线条（A 继续用于 AI 图片）。拖端点移动或绑定，Alt 精确绑定、Ctrl 忽略绑定；拖中柄调整弧度或折肘，拖线条段间圆点加顶点。按住标签拖，不用先选中，标签沿路径移动，离正中 10 个屏幕像素内回到正中，双击继续使用同一文字会话；双击箭头端点在 none/arrow 间切换。线条点击创建后可 Shift 连续点击延伸；Q 保持工具后，拖画的线条也可继续加点。每次手势单次撤销，Esc 取消活动预览。

可选 `controlPointSnapping: boolean` 默认 false，Ctrl 在当前手势中反转它；吸附自身非邻接顶点/线段及其他可见几何控制点和轮廓，指示只在会话覆盖层。该兼容参数用于初始化统一入口的 `controlPoints` 偏好。什么时候按指针所在的那一点算在 `engine/interaction/connection-binding.js`，落在哪一点（吸到正中间、折角箭头的接点和边、线上最近的一点）在 `landing.js`，指针快慢在 `pointer-pace.js`，箭头工具的起点在 `create-connection.js`（#296）；控制点吸附半径为8 CSS px，落在旧版原生样本测得的7.62–8.54px区间内，精确阈值未断言。绑定对象移动/缩放后连接跟随，删除时保留可见端点，撤销恢复绑定；独立无界面命令宿主须先按下文准备字体，尤其是删除文字、便签或含文字组的绑定目标时，真实轮廓依赖其排版。

吸附（#128/#171）：宿主传 `snapping: { enabled: boolean, controlPoints: boolean, grid: boolean }`（字段可省，默认均 false；`controlPoints` 省略时沿用兼容参数）。`getSnappingPreferences()` 返回不可变副本，`setSnappingPreferences(patch)` 原子校验并立即重算活动手势；偏好只属于这个交互会话，不写画板、不进撤销。移动/缩放可对齐可见对象的边、中线及等间距，包含8 CSS px边界，随视角反向换算。网格开启时，移动优先吸对象，未吸住的轴落到10画布单位格点；缩放先把指针落格，再施加中心/等比等原约束并判断对象半径，半径内对象可覆盖格点。方向键及公开微移动作改为10、Shift/largeStep为50，保留原有非格点偏移，关闭网格仍为1/10。`snapModifier: 'meta' | 'control'` 由宿主按平台显式选择，默认 Mac 的 Command；按下及释放均立即反转对象偏好，并在按住时绕过网格。控制点继续由 Ctrl 反转自己的偏好；便签邻位继续优先采用上述局部规则。

提示线由编辑层给出 `snap-guides` 纯数据（线段、锚点、间距刻度），渲染层使用 DESIGN 既有令牌绘制，屏幕线宽不随缩放变化；松手、取消、工具切换时清理。网格为 `{kind:'grid',bounds:{x:0,y:0,w:0,h:0},spacing:10}` 纯数据，经同一 `setOverlays` 接口送入渲染层，在作品下方画10/40/160/640四层点阵，颜色、点径及淡入取DESIGN令牌；关闭网格即移除，结束手势保留网格。合成预览 `/?gallery=snapping&snapping=1`，加 `grid=1` 开网格；另有 `snapCase=gap`、`snapCase=resize`、`snapCase=grid`、`snapCase=grid-priority` 和 `snapCase=grid-resize`。登记专用端口及全量检查时段后，设置已有 `HICANVAS_TEST_ELECTRON`，运行 `HICANVAS_SNAPPING_PORT=43386 node tools/renderer-preview/snapping-check.mjs`；同一永久入口覆盖对象及网格，原生输入与截图存 `.scratch/snapping-smoke/`。逻辑回归并入 `npm run check`；创建 G01 和新增控制点 G07 接入仍另单，正式界面尚未切换。

画框交互的独立入口：登记全量检查时段和端口，设置已有 `HICANVAS_TEST_ELECTRON`，运行 `HICANVAS_FRAME_PORT=43396 node tools/renderer-preview/frame-check.mjs`。只编辑内存合成夹具 `/?gallery=frame-interaction`，证据存 `.scratch/frame-smoke/`；`frameCase=crop`、`crop-rotated`、`fit`、`fit-rotated` 可单独预览。拖入拖出按指针选择一个可用框，组只换根；Command 同时翻转对象吸附、绕过网格并补偿未锁的直接子项，锁子随框移动。双击左右边适配宽度、上下边适配高度、四角适配两轴，留白10且所有孩子画布位置保持；整次操作一次撤销。共享 `reparent_shapes` 在服务器重查锁和父链；无关远端更新可有限重试，相关子树/父级变化拒绝。本入口不调用系统剪贴板、真实资料或外部接口，服务端原子拒绝和历史回归并入 `npm run check`。

登记专用端口及已有 `HICANVAS_TEST_ELECTRON` 后，运行 `HICANVAS_CONNECTION_PORT=43386 node tools/renderer-preview/connection-check.mjs`；原生鼠标、键盘及标签文字守卫的结果写入 `.scratch/connection-smoke/`，也纳入完整 `npm run renderer:smoke`。普通 `npm run check` 自动执行连接线的定向事务与几何回归。正式应用尚未切换；旧版标签拖动和端帽双击未取得可靠正例，差异及待集中确认项见功能清单。

宿主通过 `interaction.editText({type:'begin',id})`、`update`（`content,selection?`）、`selection`、`finish`、`cancel` 管理会话；`style`（`id,changes`）只接受适用的 `size/font/textAlign/align/verticalAlign`，`auto-size` 接受 `id,enabled`。订阅 `state.textEditing`，交给 `renderer.setTextEditing(description)`；挂载渲染器时提供 `textEditing.onChange/onSelection/onInputContext/onError` 回调，`onOpenLink(url)` 接链接面板的「访问链接」。`onChange` 单向调用编辑层，TipTap 内容和选区是输入权威，视图仅进入时初始化，不随预览回灌。标题写 `name`，其余写 `richText`。远端改位置或尺寸时只叠文字并携新版本重试一次；远端改原文或删除目标时保留草稿，`conflict` 给出纯数据状态，停止自动提交。`isSaving` 表示提交中。正式界面尚未切换，冲突选择界面由后续产品接入。

登记文字验证端口后运行 `HICANVAS_TEXT_PORT=43386 node tools/renderer-preview/text-check.mjs`（在 WebKit 里，#622；加 `--format` 只查编辑中的格式），结果在 `.scratch/text-smoke/`。完整 MIT TipTap schema 保留已有节点、标记和属性，依赖许可证见 [文字编辑依赖声明](licenses/text-editor-dependencies.txt)；同一入口也跑带格式文字的逐字对照与截图（`rich-text-*.png`）；画布文本粘贴归 #136。实际 macOS 输入法候选窗及系统剪贴板需集中人工验证。

编辑中的格式：快捷键、输入规则、列表的 Tab/回车/退格、粘贴由文字视图自己处理，格式浮动栏和链接面板也属于它（`renderer/text-toolbar.js`）。焦点进了浮动栏时，宿主报告的输入归属是 `text-tools`：文字仍在编辑，画布快捷键不响应；宿主的指针监听要跳过 `data-canvas-input-owner="text-tools"`。画布上点文字里的链接由编辑层判断，`createCanvasInteraction({ openLink(url) })` 负责真正打开，只会收到 http(s)、mailto、tel 地址，不提供就只选中；指针停在链接上时 `state.handleCursor` 为 `pointer`，编辑中停在别的对象写好的字上时为 `text`。画布该显示哪种鼠标光标由编辑层的 `canvasCursor(state)` 给出种类和屏幕上的角度（改大小和旋转的 `state.handleCursor` 为 `resize`、`rotate`，角度在 `state.cursorRotation`），宿主交给渲染层的 `canvasCursorStyle` 变成 CSS（#302，图和规则见 DESIGN.md）。编辑视图只拦下按下、抬起和滚轮，移动留给宿主：指针在 `data-canvas-input-owner="text-editing"` 上就报告 `pointer_leave`。编辑中的点按（开始写字、按在字旁边和另一个对象的字上）的原生回归是 `node tools/renderer-preview/text-check.mjs --typing`，结果在 `.scratch/typing-smoke/`。按住 Command 点和拖的是 `--command`，结果在 `.scratch/command-smoke/`。原生回归 `HICANVAS_TEXT_PORT=43386 node tools/renderer-preview/text-check.mjs --format`，结果与截图在 `.scratch/text-format-smoke/`；粘贴用合成事件，不碰系统剪贴板，新窗口一律拒绝并记录。

选择动作验证使用 `/?gallery=selection-actions`，只修改内存中的合成小板，刷新还原。Mod+D 复制副本，默认向右移动选择范围宽度加10；连续复制沿用上次偏移，移动副本不会改变偏移。Alt拖动保留原件并移动副本，途中按下／松开Alt实时切换，Esc取消，松手整次提交；Alt拖出的位移成为该选择后续Mod+D的偏移。复制的组、画框和内部绑定一起保留，外部绑定解绑并固定可见端点。方向键每次1画布单位、Shift为10；按住重复在松键时保存一次。Alt+A/H/D/W/V/S 对齐，Alt+Shift+H/V 分布，Shift+H/V 镜像，`[`/`]` 置底／置顶，加Alt只跨过下一处重叠；Shift+,/. 旋转15°，再加Alt细转；Mod+Alt+Shift+=/- 缩放对象。Mod+G 组合／单组解组，Mod+Shift+G 解组，Shift+L 锁定，Delete删除，Mod+Shift+F 移除框。无快捷键的拉伸、堆排、紧凑排布、全部解锁及适配框使用预览按钮。紧凑排布按外框高、宽升序，同尺寸保留选择顺序，在原选择宽度内换行并整体居中；动作间距10，直接调用命令也使用同一排法且默认间距仍16。普通网格微移不在本单范围。原生回归在白板排队并登记专用端口后运行 `HICANVAS_ACTION_PORT=43395 node tools/renderer-preview/actions-check.mjs`，沿用上述已有 Electron 环境；同一入口同时覆盖紧凑排布精确坐标及整次撤销重做、Mod+D连续复制、Alt逐帧切换、取消及真实表单焦点；证据位于 `.scratch/actions-smoke/`（含 `duplicate-samples.json` 和 `duplicate-*.png`）。

编辑层公开 `canvasActions` 与 `planCanvasAction(id, { records:{getRecord,childIds}, pageId, selectedIds, frame?, canRotate?, canScale? }, {largeStep?})`：规划只读记录，返回可用条件、已有命令和结果选择策略。宿主经 `interaction.getActions()` 读取标签及可用状态，经 `interaction.runAction(id, options?)` 执行同一事务；返回 `applied`、`unchanged` 或带明确原因的 `unavailable`，执行失败抛错。菜单焦点可调用；提交中、活动手势、裁剪或文字编辑期间立即拒绝，不排队。键盘仍先过表单／IME／快捷键开关门禁；实际手形和画笔中的方向键不移动对象，Space+方向键只平移。MCP参数表和正式界面本轮未接入。

预览入口是 `tools/renderer-preview/index.html`，独立 Vite 配置只扫描这个入口；正式构建仍从根 `index.html` 进入，桌面只复制正式 `dist/`，因此预览页不进入应用产物。合成规则复用性能基线的坐标、相机、尺寸、60% 几何／20% 文本／20% 图片构成及 16 张本地 PNG；保留三角形、菱形和 semi 填充，不再转换为矩形和实心。滚轮平移、Ctrl+滚轮或触控板捏合缩放只实现在预览页。只读观察接口 `window.__HICANVAS_RENDERER_PREVIEW__.getState()` 返回 `ready`、`error`、`camera`、`count`、`counts`、`renderedShapes`、`imageCount`、`decodedImages` 的副本，不暴露存储或修改接口；`ready` 等到全部形状、字体和图片解码完成后置为真，供后续测量工具读取。

本地字体由 `renderer/index.js` 的 `prepareCanvasFonts(document, { onWarning })` 准备：宿主先等待成功，再挂载。它从 `renderer/fonts/files/` 加载13份作者原始字体，为16种粗细／斜体注册样式；任一失败会拒绝，宿主应显示错误并允许重试。手写字体使用作者 Shantell 1.011 可变字体的 C 拟合实例，CSS 和 fontkit 共用 `renderer/font-families.js` 的轴值，字形接近旧版但不完全一致。来源、固定提交、SHA-256、轴值及许可见 `licenses/fonts-sources.txt`。启动时用少量合成字复核系统字体类常量，偏差超过0.5px会在控制台警告；宿主通过 `onWarning` 保存本机日志，只读预览和交互预览都写入 `.scratch/renderer-font-calibration.log`（共用 `tools/renderer-preview/font-warning.mjs`，#347），日志失败不阻止使用。

无界面宿主先调用 `server/text-layout.mjs` 的 `prepareNodeTextLayout()`（本机服务已接入）；其他宿主可读清单的原始字节，再调用 `renderer/geometry.js` 的 `prepareTextLayout([{ key, weight, style, bytes }])`。随后 `measureText(text, { font, size, weight?, style? })` 返回宽度及未校准字列表，`layoutText(text, { font, size, width?, runs?, blocks? })` 返回逐行内容、位置、基线、列表标记、外框和未校准字；`textLayout(props)` 从记录的富文本取得格式段和段落（标题、列表、方向）。显示逐行 nowrap，不再拉伸字距凑估算宽度。编辑宿主使用公开的 `canvasFontStyle`，挂载区域的 contenteditable 明确使用 space-all / no-autospace；编辑时仍由浏览器断行，松手后以统一排版结果为准。排版覆盖全部七种文字格式、六级标题、两种列表和双向文字；希伯来与阿拉伯字宽按 macOS 系统字体校准（`renderer/text-fallback-rtl.js`）。没有排版的节点按普通段落显示，记录原样保留，名称列在返回的 `unsupported`。画框标题按 ADR 0011 的例外保留 system-ui 和浏览器自然宽缓存，只用于显示截断，不进入保存外框或服务端几何。

规则与取舍见 [ADR 0011](docs/adr/0011-text-layout-computed-by-canvas.md)：fontkit 3.0.0、linebreak 2.0.0、unicode-segmenter 0.17.3（Unicode17）均精确锁定；许可证及 Brotli 的 Apache 声明在 `licenses/text-layout-dependencies.txt`。固定 fontkit 与字体的可变字距适配只在 `renderer/text-variable-metrics.js`，升级时须重跑100项独立DOM参考宽度及两端排版回归。字体构建回归验证13份独立WOFF2及散列，桌面服务包同时携带同样原始字节；正式新界面安装包的最终验收仍在入口切换阶段。

渲染挂载入口 `renderer/index.js` 导出 `mountCanvasRenderer(element, { store, camera?, pageId?, loadGeneratedFrame?, reduceMotion?, theme? })`，返回 `setCamera({ x, y, z })`、`getCamera()`、`setReduceMotion(boolean)`、`setTheme('light' | 'dark')`、`setCursor({ kind, rotation })`、`unmount()`。`setCursor` 把编辑层 `canvasCursor(state)` 说的光标画在 `element` 上（#519），画布里自己没设光标的东西（如影片播放条的字）跟着它；宿主经 `src/new-editor/draw-interaction.js` 每次状态变化时调用。宿主可传布尔值 `reduceMotion`（默认 false），之后用 `setReduceMotion` 更新图片播放偏好；渲染层不读取系统设置，偏好不写入画板。可选 `loadGeneratedFrame(html, options)` 用于注入同一内容宿主加载器的包装，返回 `{ attributes, bind, dispose }`；默认使用公开同名适配器，读取启动信息并登记独立内容实例。生成网页不再通过 srcdoc 或直接 data URL 加载；不提供内容服务的独立宿主需实现同等隔离能力。传入 `model/` 创建的 Store；调用方管理输入，相机满足 `屏幕坐标 = (画布坐标 + 相机平移) × 缩放`。挂载和相机变化不修改 Store，卸载释放订阅且不销毁调用方的 Store。支持 20 种几何形状、六种填充、实线／虚线／圆点线、四档线宽与透明度，以及纯文本、图片和带裁剪子形状的框。手绘线型按稳定形状身份生成变宽、圆角和轻微抖动的笔触，填充沿同一边界闭合。浅色、深色两套配色集中在 `renderer/palette.js`，颜色名取当前 MIT tlschema，数值对照隔离运行的旧版合成画面取色；图案为独立 SVG 实现。正文、几何标签、箭头标签和便签共用确定的字宽、换行和格式绘制：网页画面用 `renderer/text-paint.js`，连接线标签和导出的 SVG 用 `renderer/text-svg.js`；便签保留200px纸宽、16px内边距、四档字号、横纵对齐、随文字增高及署名。

无界面几何入口 `renderer/geometry.js` 可直接在 Node 使用，不依赖 React 或 DOM：`getShapeContour(shape)` 返回共享闭合轮廓及叉勾装饰线，`getShapeBounds(shape)` 返回局部外框，`getShapePageBounds(snapshot, id)` 返回考虑父子旋转后的画布外框；`shapeToPagePoint`／`pageToShapePoint` 互换局部与画布坐标，`canvasToScreen`／`screenToCanvas` 互换画布与屏幕坐标，`pointInShape` 判断局部点，`getShapeHit` 回答一个局部点离边线多远、在不在里面、墨上、文字上，`createSpatialIndex(records, pageId)` 按位置查对象。指着什么算点中由编辑层 `engine/interaction/pick.js` 决定，渲染层不管。几何绘制与命中共用轮廓，无填充形状只命中边线和叉勾装饰线；曲线用多边形近似，椭圆／胶囊弦高误差不大于 `max(0.1, 长边/8192)` 画布单位，云形／心形各取 256 点。文字外框与画面共用纯排版模块；未准备字体时须先执行上述宿主准备步骤。`npm test` 包含几何、边界和合成接口回归；`renderer:smoke` 需已安装的项目 Electron（可用 `HICANVAS_TEST_ELECTRON` 指向已有可执行文件，不会下载运行时），使用自动隔离环境在后台离屏打开三档画板，检查全量图片解码、真实滚轮输入、单记录订阅及卸载，并验证 20 种共享轮廓、六种填充和记录样式更新，结果与三档画板、两张图鉴截图保存到 `.scratch/renderer-smoke/`。截图供检查，不代表人工视觉验收，也不是性能比较报告。

裁剪遮挡守卫先排除隐藏及完全透明元素，半透明祖先下的可见元素仍登记。关闭但声明阴影的dialog不会再误挡整个视口；可见浮层保留实际外框，有阴影、文字阴影或滤镜时仍保留原来的整视口保守保护，避免放行框外绘制区域。零尺寸外框不登记，但布局盒存在且样式可见时，仍为这些效果保留兜底。永久DOM边界回归在 `tools/renderer-clip-mask.test.mjs`；独立原生红绿使用真实dialog和未改的完整像素检查，验证框外真实阴影及零尺寸扩展阴影仍被拒绝；后者是否实际画出像素单独报告，不修改总Electron入口或原有像素阈值。

登记全量时段及端口43397后，复用已有 `HICANVAS_TEST_ELECTRON`，可按下面命令重放。旧版本是公开第一方历史代码，入口核对固定SHA-256；全程离屏、拒绝外站请求与系统剪贴板，证据保留在 `.scratch/clip-guard-evidence/native-*/`，结束清理本轮合成资料与进程。该独立可见性夹具用整数倍率相机，并要求整张位图精确还原；分数倍率的原有裁剪检查仍由完整 `npm run renderer:smoke` 执行，它不能替代后者。

```sh
mkdir -p .scratch/clip-guard-evidence
git show 880af4c:tools/renderer-preview/clip-pixel-mask.js > .scratch/clip-guard-evidence/baseline-mask.js
HICANVAS_CLIP_BASELINE=.scratch/clip-guard-evidence/baseline-mask.js HICANVAS_CLIP_PORT=43397 node tools/renderer-preview/clip-visibility-check.mjs
```

手动倍率诊断（#226）：在上述命令末尾加 `--zoom 0.79`。该模式保留相同的裁剪守卫及整张位图逐字节相等断言，不相等仍非零退出；CI 和 `renderer:smoke` 不运行此诊断。独立夹具默认用整数倍率1，是为了让可见性门禁保持精确还原要求，而非给差异加容差。

已在合成页面证实：0.79下，临时阴影节点画过再移除，即使不调用裁剪探针、读取的DOM／相机／布局／字体图片状态完全恢复，实际离屏绘制缓冲仍可能停在另一套稳定像素。0.8、0.75、0.8125和1的同组对照未出现，因此不能归因为所有分数倍率或二进制不可精确表示。浏览器内部具体哪一层造成此历史依赖仍未知。本单只增加诊断与取证，不改产品绘制路径；这些像素差是否能被人眼辨认，尚未人工验证。

每次运行保留原PNG及 `restoration.json`，分别记录相机、页面状态、视口／devicePixelRatio、截图实际倍率与严格整图差异；可取得时另记真实paint缓冲的尺寸和差异。不同分辨率只各自比较前后，不缩放后冒充同一像素来源。失败结果保留实际PID、运行时版本、源码与旧基线指纹；取证本身失败也另记，不覆盖最初失败原因。

性能基线使用项目锁定版本的 Electron，在后台离屏窗口只量新版自己的数字，不和旧版比、也不判达标（#587）：切换前和旧版的对照是 #585 的正式测量，结果留在 #585 的评论里；存下的旧数字从来不作对照依据（`架构说明.md` 第 8 节）。先在占用白板登记专用端口，避开其他重任务，再运行（端口按实际登记替换）：

```sh
export HICANVAS_PROJECT_DIR="$PWD/.scratch/perf-data/project"
export HICANVAS_CANVAS_DIR="$PWD/.scratch/perf-data/canvas"
export HICANVAS_SETTINGS_DIR="$PWD/.scratch/perf-data/settings"
export HICANVAS_DESKTOP_CONFIG_DIR="$PWD/.scratch/perf-data/desktop"
npm run perf:baseline -- --preview-port 43328 --load-note "测量期间无其他重任务"
# 兼容原只读观察协议（不测拖动）。
npm run perf:baseline -- --preview-mode renderer --preview-port 43328
# 5000档手柄缩放：目标144×108屏幕像素，三轮。
npm run perf:baseline -- --workload handles --sizes 5000 --preview-port 43328
# 5000档加3个视频，只让1个在播（#181）。
npm run perf:baseline -- --sizes 5000 --videos 3 --preview-port 43328
```

脚本拒绝缺少上述变量、路径越出本 worktree 的 `.scratch/`、符号链接，以及使用端口 43218/43219。只有 `--renderer preview`（默认）可用，`legacy`、`both` 一问就拒绝（#587）。须指定 `--preview-port`（43300–65535）；旧版服务用的 `--port` 已不收。默认 `--preview-mode editor`，使用既有预览的真实编辑会话和输入状态机，自动运行关闭文件监听；人工预览默认热更新不变。每次运行时把预览页按正式方式打包（约 4 秒，放在本次输出目录里，跑完删掉）再起静态服务，报告里记下宿主（#585）。可用`HICANVAS_TEST_ELECTRON`指向已有的项目锁定版本Electron，不下载运行时。

`--dash draw` 将合成画板的几何形状设为手绘线型，默认 `--dash solid`；其余合成规则与测量方法不变。

合成规则、输入轨迹与统计共用：默认500、2000、5000个元素（60%几何、20%文字、20%图片；复用16张本地生成的256×192 PNG），每项2.5秒；`--sizes 500,2000,5000 --runs 3 --duration-ms 2500`可调整，新预览只支持三档。合成资料在导航前准备，每样本新建内存浏览会话，进程和系统文件缓存保持温热。打开从导航开始，到数量、字体、图片解码和双帧就绪，**编辑入口再等真实指针选中目标**，不含进程/宿主启动；兼容renderer观察模式只用只读ready口径、不测拖动。全部图片解码完才算就绪。

中键平移、Ctrl+滚轮缩放和100×70屏幕像素拖动轨迹，输入约120Hz、是离屏帧率60的两倍：与帧率相同时输入和帧的相位决定每帧有没有新输入，会无故掉到30多帧（#188）；某帧没收到新输入的超过5%，样本作废。阶段前重置相机、清除选择；拖动由真实按下选中目标并继续移动，避免低倍率小目标中心误中已选框的缩放手柄。平移/缩放保留原计时边界；拖动的rAF和paint区间在松手前结束，提交工作不计入移动帧率。记录仍按下时和松手后的状态，断言途中提交调用/版本号/整板快照读取均不增加、实际进入拖动且没有变形，松手只提交一次。合成画板仅在内存保存、刷新还原。观察器只读单记录和相机，重置只用于阶段准备，不代替输入；ready已有双帧等待，不重复计时。文字采用共享fontkit排版；字体差异与后备校准随报告保留。图鉴使用固定层序键，每个样本记下合成画板的指纹。

`--workload handles --sizes 5000`保留整份5000元素文档，用同一目标与相机倍率，让96×72画布单位目标显示为144×108屏幕像素。调倍率后只选择一次，避免重复点击进入文字编辑，开始前必须处于空闲选择状态。约120Hz、40×30屏幕像素角点轨迹，从角点外侧5像素按下；断言宽高增长、位置不动且确实处于缩放模式，期间不提交，测后Esc取消恢复。该负载只看手柄帧率，打开时间仅作上下文；兼容renderer模式不能测手柄。

分别记录rAF与离屏paint FPS、各轮原值、中位数、帧间隔、逐样本负载和环境。离屏含图像回读且上限60FPS，不等同前台手感。报告只有新版自己的数字（`summary` 是各档各轮的中位数），不和旧版比、不判达标；缺样本、浏览器错误或外部请求一律不能当完成，完整报告标`measurementComplete:true`。输出在`.scratch/perf-results/run-*/`，合成资料结束清理；不作普通CI速度门禁。#64存档数字仅作背景，不把旧负载数字当新基线。

需要诊断耗时分布时，可在同一隔离环境加 `HICANVAS_PERF_TRACE=1`，例如 `HICANVAS_PERF_TRACE=1 npm run perf:baseline -- --sizes 5000 --runs 1 --preview-port 43328 --load-note "诊断追踪，非验收"`。工具通过 Electron 的 Chromium 追踪与 Performance 域，把各阶段时间线写入同一输出目录的 `*.trace.json`，并在样本 `trace.metricsDelta` 中记录脚本、样式和布局耗时及次数；报告 `metadata.diagnosticTracing` 标明是否开启。时间线中的 `hiCanvas-perf-start/end` 标记限定输入阶段；事件可能嵌套、线程可能并行，耗时不能直接相加。开启追踪会明显拖慢运行，测出的帧率不能用来验收；正式对照须关闭该开关。

外壳里的帧率（#621）：`npm run perf:shell -- --port 43329`（端口先在占用白板登记，避开其他重任务，最好整机空着；只在 Mac 上）。它把页面按正式方式打包，用应用自己的本机服务（`server/local-service.mjs`）在登记的端口上起来，资料都在测试隔离目录里；每档每轮新建一块画板，放上和 perf-baseline 同一份合成画板（`tools/perf/fixture.mjs`，默认 500、2000、5000 三档各三轮），再起一次开发版外壳、按 hicanvas: 链接打开。量的是：从导航到形状全部画出、字体和图片就绪、再过两帧的打开时间；然后每个手势前按 Esc 清掉选择、按 ⇧1 让整块画板进窗口，经外壳的控制口每秒发 120 下输入，量滚轮平移、Control 加滚轮缩放、在目标形状上按住拖 100×70 来回的 rAF 帧率和帧间隔（`tools/perf/shell-gestures.mjs`）。每帧有没有收到新输入也记下。WebKit 在页面忙时会把几下滚轮并成一下，控制口的输入也要经过外壳的主线程，所以不像 perf-baseline 那样超过 5% 就作废，而是报两个数：所有帧的帧率，和跟着手动了的帧率（`followFps`）。帧率上限是窗口所在屏幕的刷新率，报告里的 `idleFps`（不操作时的帧率）就是这个上限；窗口按屏幕的倍数画（Retina 是 2 倍）。报告只有这一边的数字，不判达标；和 Electron 的对照在 #623 做。和 perf-baseline 的已知差别写进报告：平移用滚轮（那边用中键拖），WebKit 没有绘制事件、只有 rAF，上限是屏幕刷新率（那边离屏 60），外壳窗口透明、点击穿透。输出在 `.scratch/perf-results/shell-*/report.json`，打包的页面和外壳跑完就删。

本次浏览器验证使用合成图片与文字，实际操作了新建、重命名、切换和刷新恢复画板，确认 MCP 修改实时显示；模拟保存断网时切换被阻止、恢复后可继续切换。图片结果独立显示并能放入画板，其他画板保持空结果；1440 和 390 像素窗口中检查了浮层布局及 Escape 后焦点恢复。另在独立 REX 测试服务和合成接收程序中，实际操作画板按钮→终端通知→模拟 Agent 领取→原框写回，验证网页、影片和幻灯片流程；这不等于验证真实语言模型的内容质量。浏览器走查尚未接入持续执行的界面守卫；数据、并发、MCP 和保存切换逻辑由回归测试保护。

图片文件导入与属性交互（#137/#189）沿用同一个公开 `createMediaImport`：宿主传准备好的图片/视频，编辑层按落点将自然尺寸媒体紧贴排成一行，版本或选择变化拒绝，整批一次提交/撤销。文件导入不避障；大图保留尺寸并按视口90%适配，生图与MCP的默认512宽不变。PNG/JPEG/WebP/GIF/APNG/AVIF单文件上限20 MB、边长16384、像素64 Mi，单批最多100个；支持项有一个读取、上传或解码失败时整批不落形状。失败清理见下段。

媒体导入失败清理（#196）覆盖图片、SVG与视频的选择、拖入、替换和共用文件粘贴：后续文件失败、取消、60秒总时限或最终提交失败后，只清本次独占创建且尚未保存的文件；同内容既有文件、其他窗口/MCP上传与已保存文件均保留。提交成功但回执丢失、随后撤销再取消也不会删已保存文件。无关变化允许按原规则重放，最终失败才清理；沿用现有的跨画板门禁。

清理复用reference入口的`file-import-begin`/`file-import-abort`用途，随机凭证绑定画板与actor，不接受待删路径清单。每批最多100项，客户端清理请求独立限时2秒；原错误立即显示，清理失败追加提示。服务端5分钟绝对租约处理失联窗口；每板8个、每工作区32个待定尝试，清理失败仅对同一清单最多自动重试2次、间隔1秒，仍失败保留状态并占用额度，不扫描资料目录。**服务崩溃或重启时正在进行的导入，可能留下未引用的文件**。共享所有权、真实保存竞态、HTTP和宿主回归分别在`server/asset-attempt-files.test.mjs`、`server/media-import-cleanup.test.mjs`、`server/media-import-http.test.mjs`、`tools/media-upload-cleanup.test.mjs`；原生入口为`node tools/renderer-preview/image-check.mjs --port 43397`和`node tools/renderer-preview/video-check.mjs --port 43397`，顺序运行，只使用合成画板。

视频检查里的大文件跳转样本平时不跑（#700）。要跑：现做一份 30 MB 以上、60 秒以上的 640×360 合成视频放进 `.scratch/`，把绝对路径设给 `HICANVAS_VIDEO_SEEK_LARGE`，跑完删掉视频。页面对这个文件的请求改经 `tools/renderer-preview/slow-forward.mjs` 按 2 MB/s 取，先断言跳之前没缓冲完，再跳三次：

```bash
ffmpeg -f lavfi -i testsrc2=size=640x360:rate=30:duration=70 -f lavfi -i sine=frequency=440:duration=70 \
  -c:v libx264 -preset ultrafast -b:v 4M -minrate 4M -maxrate 4M -bufsize 8M -x264-params nal-hrd=cbr \
  -pix_fmt yuv420p -c:a aac -shortest -movflags +faststart .scratch/large.mp4
HICANVAS_VIDEO_SEEK_LARGE="$PWD/.scratch/large.mp4" node tools/renderer-preview/video-check.mjs
```

SVG文件通过选择器、拖入及共用文件粘贴入口导入，先由服务端按XML命名空间重建白名单内容，再由浏览器读取安全结果的自然尺寸。`POST /api/canvas/reference?conversation=...` 的 `purpose: 'file-import-prepare'` 仅接受严格UTF-8/base64 SVG，返回规范dataUrl及移除类别提示，不建素材、不改画板；解码成功且未取消后才用 `purpose: 'file-import'` 保存，服务端再次完整净化。准备能力缺失的只读图鉴明确拒绝SVG。六种栅格与视频沿既有路径，生成参考图格式不扩展；SVG文本粘贴策略未变，原始SVG不插入画板DOM。

SVG保留基础几何、文字、简单标签/class/id样式、渐变、clip/mask、内部use与marker箭头，以及有界的六格式内嵌栅格。脚本、事件、foreignObject、动画、外链、xml:base和未知子树移除并提示；DTD、自定义实体、坏XML、循环/悬空/错类型引用及超限输入整份拒绝。filter、pattern、SVG字体仍不开放：旧版图片能显示的滤镜阴影等效果，新底座会移除，属于有意差异。净化器使用原样MIT xmldom 0.9.12与PostCSS 8.5.15；后者连带nanoid（MIT）、picocolors（ISC）、source-map-js（BSD-3-Clause），原许可在 `licenses/`，随桌面包提供。

SVG单份输入/输出各2 MiB、单批原始合计8 MiB；树10000节点/64层、单元素64属性/总100000属性；CSS 64 KiB/1000规则/10000声明；路径/points 256 KiB/100000数值参数，数值绝对值最多1000000；直接引用10000/深度32/展开25000节点，复用后的路径参数与内嵌像素也受限，marker按后代路径顶点保守累计。内嵌栅格合计1 MiB、16张、16 Mi像素；输出图片仍受16384边长/64 Mi像素约束。几何与引用预算在展开前计算，不实际复制巨大引用树。SVG单位、HTTP、打包回归纳入 `npm test`；原生入口为登记白板后运行 `node tools/renderer-preview/image-check.mjs --port 43397`，证据在 `.scratch/image-check/`。

`interaction.imageAlt({ type: 'start' | 'update' | 'finish' | 'cancel', text? })` 持有图片描述草稿；Enter或外点确认，Escape取消，临时内容不写画板。替换继续保留ID、位置、外框、镜像与描述，按新图居中裁剪。隔离预览 `/?gallery=image-import` 提供选择文件、拖入、替换与描述编辑；文件粘贴复用#136公开宿主适配器，系统权限与跨应用互通需正式界面接入后集中体验。

登记专用端口及全量检查时段后运行 `node tools/renderer-preview/image-check.mjs --port 43397`（页面在 Playwright 的 WebKit 里，#622）；入口显式 `watch: false`，只用 `.scratch` 合成资料，报告和截图在 `.scratch/image-check/`。永久逻辑回归并入 `npm run check`。本轮代码仍是新底座与临时宿主，正式应用尚未切换。

## 上游与许可

导入 Cowart `0.1.38`，来源提交 [`38bdafeff47374ddbc11b12bddbc4f1f4cf14587`](https://github.com/zhongerxin/Cowart/tree/38bdafeff47374ddbc11b12bddbc4f1f4cf14587)。保留 Cowart 的 [MIT 许可证](LICENSE) 和原作者版权，拆分原来的大界面文件以便维护。本版未启用 Cowart 自带的遥测发送。

画板数据沿用 tldraw 的 MIT 数据层（`@tldraw/state`、`state-react`、`store`、`tlschema`、`utils`、`validate`，锁定 5.1.1），许可原文随包，列在应用的第三方许可声明里。tldraw 的受限部分（`tldraw`、`@tldraw/editor`、`@tldraw/assets`）已由 hiCanvas 自己的编辑层、渲染层和界面替换，不再安装，它的许可校验、许可证文件和画面上的未授权提示随之去掉（#587）；受限引用检查守住它们不再回来。其他依赖遵循各自许可证。

## 项目入口

- 工程与当前工作方式：`AGENTS.md`。
- 视觉基线：`DESIGN.md`，沿用 Cowart，不在此次迁移重新设计。
- 版本记录：`版本管理.md`；候选版本进入 main 后再打同名标签。

### 单画布与旧数据

每个画板只有一张无限画布，界面不再提供页面切换、新建或移动到页面；用位置、画框和分组组织作品，幻灯片自身的页数和演示照常保留。MCP 使用 `open_conversation` 创建或恢复画板，`conversationId` 是画板标识；生成和插入不传 `pageId`，普通形状省略 `parentId` 自动放入画板。

已有多页资料在新版服务首次读取时合到同一画布的横向不同区域，原始完整快照保存在该画板的 `before-single-canvas.json`，重复打开不会重复平移；资源地址和文件保持原样。回退需先停止新版服务，并从该原始快照恢复整份 `state.json`；迁移后的新修改不在原始快照中，应另存当前资料再恢复。不要让旧版服务和新版同时编辑同一份资料。

### Skill 自动部署与 AI 接入

把 hiCanvas.app 放入应用程序后首次打开，应用会自动寻找已有 Skill 目录（共享 `.agents/skills`、Claude、Codex、OpenCode、Pi 及 Documents/skills），并合并符号链接指向的同一目录；已部署的 hicanvas 共享目录优先。`CODEX_HOME` 有效时也参与识别。找不到、已有位置失效，或存在多个独立候选时，弹出目录选择器；请选择技能根目录，应用会放入 `hicanvas/`。取消不影响画板，稍后可在设置 → AI 接入中继续。

部署位置记在应用配置目录的 `skill-preferences.json`，更新记录在 `skill-install.json`；应用升级会更新随附 Skill。遇到用户修改的同名文件会询问保留或备份更新，不改其他技能。备份保存在应用配置目录的 `skill-backup-*`。更改部署目录后，未修改的旧 Skill 目录会改为指向新目录的链接；含用户修改或额外文件的旧目录会保留并提示手动确认。不自动改任何 AI 客户端的真实 MCP 配置。

在设置 → AI 接入点击「复制接入指令」，把指令发给要接入的 AI；它按 Skill 内的 `references/connect.md` 和本机 `installation.json` 配置当前宿主，再通过只读 MCP 工具验证。没有画板时，也可从 macOS 菜单「hiCanvas → AI 接入…」复制指令或选择目录。应用提供 stdio MCP 启动器，不需另装 Node；云端客户端需具备本机 MCP 连接能力。

安装与升级的隔离回归测试已接入 `npm run check`；只用临时目录和模拟选择器，不修改真实客户端配置，不调用收费模型。

桌面隔离测试可同时设置 `HICANVAS_DESKTOP_CONFIG_DIR` 和 `HICANVAS_SKILL_HOME`，后者只在指定的模拟用户目录内发现 Skill，并忽略外部 `CODEX_HOME`。


剪贴板验证使用 `/?gallery=clipboard&board=source` 与 `board=target` 两份隔离合成画板。Mod+C/X/V与复制／剪切／粘贴按钮共用编辑层动作；默认原位，完全离屏时居中；「粘贴至光标处」默认关闭，开启后把整体中心放在世界坐标指针处，Shift不改变本轮实测落点。偏好只在会话里，不进画板或撤销。复制包使用hiCanvas自有版本格式，优先于外部内容；坏内部包不降级成普通文本。正式应用切换仍属后续工作。

外部粘贴支持普通多行文字，以及HTML里的七种标记、六级标题、两种列表、换行、打得开的链接和从右往左的文字，读法和编辑中的粘贴共用 `renderer/text-schema.js`；HTML只在无浏览上下文的惰性文档里解析，清理后重建纯数据，不插入原节点。脚本、样式、资源标签和SVG/MathML子树被丢弃，不加载外部资源。文字套用当前样式，以视口中心或指针为中心，超宽换行；按住Shift粘贴只要纯文本（编辑层以 `read({ plainText: true })` 向宿主要）。单独HTTP(S)网址复用同一粘贴入口：支持的HTTPS服务创建嵌入，其余创建无图书签，tldraw普通网址保留书签特例。独立iframe代码惰性解析后只取唯一src；输入尺寸、权限、srcdoc及事件属性不采用，多个iframe或混有其他代码整批拒绝。HTTP及未知服务回退书签并给一条提示。旧data-tldraw载荷明确不兼容。Excalidraw支持基础矩形、椭圆、菱形，整批校验后转换可表达的样式、跳过不能表达的元素或特性，并给一条计数提示；整体放到视口中心、page父级，不受光标偏好、画框或聚焦组影响。颜色映射及有意差异见 `docs/验收/功能清单-tldraw.md` 的#176节。

外部预算为普通文本256 KiB且不超过100000码点，HTML 1 MiB、10000节点，Excalidraw JSON 4 MiB、100000值、最多1000元素；结构深度最多64，总输入4 MiB，字节按UTF-8计。它们是本实现的资源预算，不是旧版上限。净化/校验失败时不提交，保持记录、版本及撤销重做；成功整次一次事务、选中新根对象，转换提示与错误分开。文件粘贴仍由原有媒体导入入口处理。

内容包最多10000条记录、JSON最多32 MiB；附件最多256份、每份20 MiB、合计24 MiB。编辑层和本机服务复用同一份限额。只打包来源画板明确引用的本机资源，包含生成HTML/CSS/静态模块的嵌套引用，不抓外网。目标随机文件名和新资源ID避免串图，共享资源只导入一次；新增记录同次撤销，物理文件撤销时保留。剪切先等写入成功，再带版本提交删除；失焦、组字、输入框、其他手势及提交中不读写画布剪贴板。

原生守卫：按白板规则排队、登记专用端口后运行 `HICANVAS_CLIPBOARD_PORT=43396 node tools/renderer-preview/clipboard-check.mjs`，页面在 Playwright 的 WebKit 里（#622）。入口显式关闭文件监听，先断言未由宿主建立或编造的画板被拒，再运行浏览器／子框两次预期报错和正常回归；各轮核对同一份被测源码指纹。复制粘贴使用合成ClipboardEvent及私有DataTransfer；页面带焦点，以指针、偏好按钮、表单点击和撤销重做检验输入归属；页面的剪贴板和 execCommand 的复制剪切粘贴被报错桩锁住，驱动也从不发 ⌘C、⌘X、⌘V。外部夹具另断言资源请求/导航/执行陷阱零触发，成功一次提交、整次撤销重做，拒绝和全跳过不破坏既有重做分支。超时或中断会等自己的 WebKit 进程结束后再关闭宿主、清理隔离资料。材料在 `.scratch/clipboard-smoke/`；真实系统跨应用复制粘贴、权限和设备手感留用户集中验收。

非输入控件聚焦时，普通按钮、工具栏按钮、链接、关闭的菜单触发器与画布共用 `canvasOwnsFocus`：复制、剪切、粘贴与文件落点仍属于画布，选中便签的邻位续建入口保持可用。input、textarea、contenteditable、文字编辑、展开菜单、select、视频和组字仍受保护；异步续建完成后不抢回控件焦点。专项回归按同样白板规则运行 `HICANVAS_CONTROL_CLIPBOARD_PORT=43390 node tools/renderer-preview/control-clipboard-check.mjs`，页面在 Playwright 的 WebKit 里（#622），材料在 `.scratch/control-clipboard-smoke/`。其中指针、焦点、历史和文字输入使用 WebKit 的输入事件；剪贴板使用私有合成事件，页面和子框的剪贴板始终封锁，驱动从不发 ⌘C、⌘X、⌘V。旧版系统 Mod+C/X/V 整条链路未观察，真实跨应用复制粘贴需用户集中验收。


网址嵌入合成图鉴为 `/?gallery=embed-editing`，Mod+I或“创建嵌入”打开服务列表，选服务后输入完整HTTPS网址；返回、取消及无效输入不写画板。Enter遵循原生表单和当前按钮，Esc取消。编辑层 `embed(action)` 管草稿及提交，`canEmbed()` 查询可用性；关闭时焦点归还画布。书签文字补齐见下文；图片/图标抓取归#204，现有存档的远程预览图保持原显示方式。

GitHub Gist（#220）只接受 `https://gist.github.com/<十六进制ID>` 或 `/<用户名>/<ID>`，显示整份内容，丢弃query/hash，不支持单个文件或指定revision。它通过独立随机来源的固定包装加载，与生成内容共用配额、租约及回收；不接受自定义HTML/脚本地址，不获得编辑、播放、截图或消息通道。只允许本ID官方脚本、固定提示代码及官方静态样式，未知依赖明确提示失败；续租失败移除iframe并结束互动。真实GitHub脚本/CSS在线兼容性未知，本轮只验证本地合成响应。取舍见 [ADR0015](docs/adr/0015-gist-fixed-isolated-publications.md)。

选一个可转换对象后，可用“转换为书签/嵌入”：一条 `convert_url_shape` 命令保留原ID、组和层序、旋转、透明度、注记及页面中心；绑定保留并按新几何重算。锁定自身/祖先、未知服务书签与生成内容不可转。宿主通过 `embed({type:'conversion-intent',to})` 捕获当前对象/选择/版本，再把不可变意图交回 `embed(intent)`；过期意图拒绝，不转移到新选区。形状及新书签asset同次撤销/重做；书签转出时，同事务清理无人引用的旧书签asset，共用资源保留。通用update仍禁止改type。双击互动见下文；超链接编辑归#205。

服务识别、默认尺寸和规范地址统一来自 `model/`，使用精确主机名和路径，不授予相似域名嵌入权限。保留实测安全参数；移除重定向字段、带控制字符的字段及嵌套地址值，Figma内层地址经过同一服务校验并正确编码。只接受不带凭据或非默认端口的绝对HTTP(S)网址，UTF-8最多8192字节；链接是数据，不触发元数据抓取。

嵌入互动（#206）：选择工具下双击支持的外部服务进入；第二击按住拖动仍只移动。一次只有一个嵌入或视频拥有互动输入。框外工具栏一直提供“退出嵌入互动”，鼠标或Tab+Enter退出后焦点回到画布；点框外先退出，再正常处理该次点击，保留表单焦点。画布焦点下Esc只退出互动，保留选区；跨来源子框内Esc由网页自己决定。状态不写画板、不占撤销。相机和无关对象变化保留iframe及子页状态；目标或祖先变化、改源、重载、换工具/选择、编辑文字或裁剪时结束互动，撤销不恢复互动。服务尺寸、沙箱与权限沿原规则，生成内容及未知网址不开放此入口。合成夹具 `/?gallery=embed-editing&embedCase=interaction`，上述专项入口保留原创建/转换/剪贴板守卫，再执行互动原生回归；材料增加 `embeds-interaction-native.json` 与截图。真实服务体验、跨来源焦点及辅助技术仍需集中验收。

专项原生入口：按白板规则登记全量时段及专用端口后运行 `HICANVAS_EMBED_PORT=43396 node tools/renderer-preview/embeds-check.mjs`，页面在 Playwright 的 WebKit 里（#622、#717）。入口先在页面和子框装上剪贴板报错桩并做故意拒绝证明（系统剪贴板没有 Electron 主进程可锁）；嵌入服务的页面由本机假页在它原来的网址上应答，Gist 的脚本和样式只由本机合成文件应答，外站请求不得放行。Mac 上的 WebKit 按 Tab 跳过按钮，检查用 Option+Tab（新外壳开了 `tabFocusesLinks`，#688）。材料在 `.scratch/embeds-smoke/`，含宽窄窗口及有效、无效、取消截图。粘贴使用不受信的合成ClipboardEvent和私有DataTransfer，不能替代真实跨应用粘贴验收；仍须单独运行 `npm run renderer:smoke`。正式应用尚未切换。

书签信息（#221）：外部网址或独立iframe形成书签、嵌入转书签成功后，自动通过可取消的 `fetchMetadata(url,{signal})` 端口补齐文字；内部复制、载入和撤销/重做不触发抓取。`bookmark({type:'refresh',id?})` 手动刷新，`{type:'cancel',id}` 取消读取。准备阶段不写画板；只更新标题、描述及资源网址，共用资源只更新本卡，保留用户原网址、图片、图标及几何。空字段不覆盖已有文字，全空或重复结果零提交。新卡创建和后续补齐分两次撤销；窗口最多4个准备/待提交任务，满时保留卡片并提示稍后手动刷新，不排队或自动重试。

选择书签后 `bookmark({type:'open'})` 打开改址草稿，`{type:'update',url}` 更新；“保存并补齐”先读取，再以一条 `set_bookmark_url` 同时保存网址与新文字，并清掉旧文字、图片及图标。读取失败保留对话框，展示已知原因，可重试、取消或明确“仅保存网址”；后者清掉旧信息，一次撤销恢复旧网址、资源关系和信息。提交发出后不可取消，保存回执失败按当前宿主画板提示重新操作，不声称一定未保存，不重发。换选择/相机和无关改动保留准备结果，目标/资源/祖先变化、取消及销毁永久废弃并Abort；别的手势结束后才按当前确认版本提交，409只提交一次。

合成书签图鉴为 `/?gallery=embed-editing&embedCase=bookmarks`，显式注入可控fetch响应，提供刷新、编辑网址和取消按钮；其他合成图鉴注入空文字响应，均不读取真实网站。上述原生入口在原18+23阶段之后执行书签专项，材料增加 `bookmark-metadata-native.json` 及截图。定向命令为 `node --test server/engine-bookmarks.test.mjs server/editor-bookmarks.test.mjs server/editor-bookmark-jobs.test.mjs tools/bookmark-metadata-client.test.mjs`；统一完整检查及独立 `renderer:smoke` 仍须执行。没有重新观察旧版修改书签网址的保存时机；线上兼容性和真实跨应用粘贴留用户集中验证。

同一专项还运行Gist固定发布、CSP/sandbox、父接口二道门、相邻实例隔离、无消息能力及回收检查，证据为 `gist-native.json`。精确官方脚本和样式URL由本次独立session本地满足，报告分别列尝试、拒绝和本地满足的指纹；其他HTTPS及Node出站拒绝。通用 `renderer:smoke` 的18格external图鉴用Gist相似域名作拒绝对照，合法Gist只在上述专项验证，不能用通用图鉴代替。Electron 42.5.0的离屏/隐藏跨进程子框无法由原生点击聚焦，子目标鼠标/insertText会崩溃；专项明确区分“原生双击+真实DOM聚焦+原生字符”与获审定的“DOM焦点+父原生快捷键拒绝”后备证据，实际鼠标聚焦和子页可信打字需在真实窗口由用户验收。

### 书签本地图片专项（#204，新底座合成预览）

独立入口：运行 `HICANVAS_BOOKMARK_MEDIA_PORT=43396 node tools/renderer-preview/bookmark-media-check.mjs`，页面在 Playwright 的 WebKit 里（#622），先按白板规则核对当前全量时段并登记端口。入口沿用原生登记表，既有 embeds 专项另行执行；页面和子框的剪贴板先锁住再开画板，系统剪贴板没有 Electron 主进程可锁，那条红例随 Electron 去掉。

合成预览 `/?gallery=bookmark-media` 经过真实预览接口、浏览器解码、上传凭证和画板历史；服务只替换出站 DNS/套接字，所有目标都是固定假网页和图片，不访问真实网站。系统剪贴板先做报错桩红例，自动补齐使用明确标注的合成粘贴事件。证据保存在 `.scratch/bookmark-media-smoke/`，同时核对源码指纹、进程身份和连接关闭。

定向回归：`node --test server/bookmark-preview.test.mjs server/bookmark-preview-routes.test.mjs server/bookmark-media-cleanup.test.mjs server/engine-bookmarks.test.mjs server/editor-bookmark-jobs.test.mjs tools/bookmark-media-client.test.mjs`。它们防住逐格失败、上传整批回收、取消和冲突后孤立文件、历史资源被误删及跨画板路径。独立 `npm run renderer:smoke`、完整检查、构建和真实提交钩子仍须另跑；真实网站兼容性及用户窗口观感留集中验收。

### 新编辑底座的画布输出（#210，独立合成预览）

正式应用暂沿用旧编辑器。合成预览 `/?gallery=export&case=static` 提供选择/全部的 SVG、PNG 下载和背景开关；`case=text|media|empty|animation|decorations|external|network` 覆盖文字、媒体、空画板、当前动画、标题/书签及两类网络边界。打印见下方 #212，扁平化用单独的合成预览（见 #213 一节）。背景颜色从现有 `--color-surface` 令牌读取，透明开关只存在本编辑会话，不保存画板或撤销事务。

- `renderer/index.js` 的 `preflightCanvasExport(snapshot, options)` 预检固定快照的世界范围与尺寸；`renderCanvasExport(snapshot, options)` 返回独立 `Uint8Array bytes`、MIME、bounds、width/height、scale及资源计数。`ids`省略表示整页，显式空列表表示空结果；可传pageId、显式bounds、`measure`（`ink`默认，贴着线条和装饰；`geometry`按对象外框）、非负padding、正scale、`fit`（超限时自动缩小声明尺寸，不拒绝）、普通background颜色、AbortSignal及最长30秒timeout。SVG默认1倍、PNG默认2倍；SVG声明尺寸和返回元数据一致，PNG不读取相机或设备像素比。小数范围向外取整。
- 浏览器宿主提供document；传入对应画板的host可读取已挂载媒体的当前画面。图片先冻结并内联；生成网页/影片/幻灯片只经公开内容通道截图，不访问隔离DOM。未挂载时创建临时实例：影片暂停并取第0帧，视频取第0帧，幻灯片取当前内容页。已有播放实例不seek、不暂停。未知外部嵌入缺少截图通道时明确失败。SVG静态几何仍为矢量；文字使用共享排版输出SVG text并内联随应用分发的字体。中文、表情、系统标题和署名的后备字体取决于打开文件的系统。
- `engine/index.js` 的 `createCanvasExport({session,interaction,render,download,copy,print,background})` 决定选择/整页及输入门禁。`run({format,scope,destination,origin,signal,...options})` 的scope为selection或all；空选回退整页，all忽略选择，空画板返回empty。默认origin=canvas；明确由工具栏点击的宿主可传toolbar，允许按钮获得焦点后的form归属，仍拒绝文字编辑、菜单、输入法组合、手势及提交中的动作。`setBackground(boolean)`只改本会话，`cancel()/dispose()`阻止尚未交付的输出下载。宿主下载端口必须在产生外部作用前再次检查signal。
- 分配PNG之前限制每边8192、总像素1600万；源图片先检查容器声明尺寸，仍需浏览器成功解码，不保证编解码器私有工作内存。输出文件与素材累计各限64MB。隔离网页截图另外遵守内容通道已有4096边长/1600万像素限制。图片只读快照授权的本机asset/page-assets或内联图，字体只读随应用分发的清单。外链图片及书签预览/图标在读取、解码前换成占位，返回一条汇总warnings，blockedResources计份数；其他异常带blockedResources/failedResources，整次失败不返回半个文件。画框标题复用浏览器的共享测量，书签复用既有组件和截图画法，SVG导出包含它们时也需浏览器宿主。
- 生成网页、影片和幻灯片的导出与显示使用同一个隔离网络边界；内容自己的外部资源可能再次加载。导出不赋予画板来源权限，不承诺完全离线；完全离线输出另行实现。原生专项分别记录父页、本机测试服务及内容来源的请求；画板素材外部请求必须为0，内容导出外部目标必须是同夹具显示时目标的子集。测试中唯一声明的外部图片在发出连接前重定向为自有合成像素，其他外连仍拒绝；这只是测试边界，不是生产禁网策略。
- 共享普通截图（包括AI参考图、网页和幻灯片）现在也冻结当前动画计算值，保留暂停位置及已播完入场动画的最终状态；只作用于捕获克隆，不改变正在显示内容的播放或进度。影片专用逐帧路径沿用原有冻结行为。

原生专项（页面在 WebKit 里开，需装过 Playwright 的 WebKit：`npx playwright-core install webkit`）：运行 `HICANVAS_EXPORT_PORT=43392 node tools/renderer-preview/export-check.mjs`，输出在 `.scratch/export-smoke/`；该专项也接入 `npm run renderer:smoke`。平台先用11项拒绝/1项成功验证剪贴板、打印、弹窗、外连与下载边界及子框安装回执（检查进程自己只验证外连），再跑原生下载、真实SVG/PNG像素、媒体初始/当前画面及取消/销毁/超时。只允许本次scratch下载，不打开保存对话框。离线回归是 `tools/canvas-export.test.mjs` 和两组 `renderer-export*.test.mjs`，由统一检查入口自动发现。

复制为图像（#211）也在这个合成预览：用右键或“编辑 → 复制为 → SVG/PNG”，PNG另可按 Mod+Shift+C。右键点到选区之外的对象时只复制该目标，包括锁定对象，不改变画板原有选择。无选择且没有指定对象时复制本页全部对象，空页禁用；背景开关和下载共用。菜单可用 Enter、方向键与 Esc；文字输入、展开菜单、select 和输入法组字时不触发画布快捷键。正式 Cowart 界面尚未切换。

输出控制器的 `destination` 默认 `download`，传 `clipboard` 才调用可选 `copy(result,{format,signal})` 端口；每次仅渲染一次，完整同一结果交给一个去向。SVG用 `writeText` 写完整SVG文本（text/plain），PNG仅写标准image/png；不写旧版同字节的自定义PNG类型。普通对象复制和粘贴解析保持原入口，不增加跨动作对象缓存或混合对象MIME；复制成图片后能否从系统剪贴板再粘回先前对象不在本单保证范围。旧版私有事件仍触发系统读取的交错粘贴四格受限，实际粘贴结果未知。

复制与下载共用忙碌/取消门禁，不开编辑事务。实际写入完成才提示成功，失败一次即反馈、不自动重试；默认写入时限30秒。写入前取消不调用剪贴板；写入开始后取消或超时提示“剪贴板写入结果未知”，不读旧剪贴板回滚，迟到结果不改成成功。时限和渲染时限分段计；外部写入是否完成只能由系统决定。

独立原生复制检查：登记检查机及专用端口后，用已有运行时运行 `HICANVAS_TEST_ELECTRON="<既有Electron可执行文件>" HICANVAS_COPY_IMAGE_PORT=43397 node tools/renderer-preview/copy-image-check.mjs`，证据在 `.scratch/copy-image-smoke/`。该入口登记为copyImageOnly；当前完整浏览器入口仍执行原#210下载专项，交付另串行执行本独立复制专项。检查先证明主进程、页面及子框守卫和私有写入，再以原生菜单/键盘验完整MIME/字节、重复键、焦点、失败恢复及取消未知结果；不读写系统剪贴板，不下载、不打开外站。永久Node回归由 `npm test` 自动发现。真实系统权限、跨应用SVG/PNG粘贴、真实IME及最终视觉需用户集中验证。

深浅两套画面（#144）：编辑层 `createCanvasInteraction({ theme: { preference, system } })` 收主题偏好（`light`、`dark`、`system`）和电脑当前的深浅，`interaction.setTheme({ preference?, system? })` 更新，`state.theme` 是正在用的那一套；宿主负责监听系统深浅、把 `state.theme` 交给 `renderer.setTheme` 和小地图的 `setTheme`，以及把偏好存在画板以外。Mod+/ 由编辑层处理。`renderCanvasExport` 的 `theme` 默认浅色，`background: 'board'` 是这套主题的画板底色。预览用 `?theme=light|dark|system`（默认浅色，不看电脑设置），图鉴 `?gallery=theme`；登记端口后运行 `HICANVAS_THEME_PORT=43386 node tools/renderer-preview/theme-check.mjs`，结果和截图在 `.scratch/theme-smoke/`。

画面细节（#269）：画框边线、文字描边、书签和嵌入的投影、缺图占位在画面、SVG、PNG 三处相同。合成图鉴为 `/?gallery=details&detailsCase=frames|text|cards|media|many`。登记专用端口后运行 `HICANVAS_DETAILS_PORT=43394 node tools/renderer-preview/details-check.mjs`，在 Mac 上的 WebKit 里（#622）两套主题逐像素比三处，约四分钟，证据在 `.scratch/details-smoke/`；WebKit 里导出做不到和画面一点不差的几处，限度和原因写在检查开头（#709）。PNG 由 SVG 按原大解码、画到大画布上得到：让 SVG 自己放大，Chromium 会丢掉不同格式之间的字距。

悬停与选中的线（#273）：编辑层每次变化给一条 `kind:'outline'` 的覆盖层描述（选中的、只描文字框的、悬停的编号和组的虚线框），渲染层用画对象的同一份几何描在一块画布上，选择框也在这块画布上。宿主在指针离开画板、移到画板上的界面时发 `pointer_leave`，按着拖出去不发。合成图鉴为 `/?gallery=outlines&outlinesCase=board|edges|groups|bound|handles|anchors|targets|frames|focus1`。登记专用端口后运行 `HICANVAS_OUTLINES_PORT=43394 node tools/renderer-preview/outlines-check.mjs`，在 Mac 上的 WebKit 里逐像素核对每种状态（系统绘图画得和旧版不一样的地方按 WebKit 的像素，2026-12-16 用户认可，#623），证据在 `.scratch/outlines-smoke/`。读画布像素先复制到另一块：直接读会让浏览器改用另一种画法，之后的像素都不一样。

操作提示和手柄（#277）：画在同一块画布上的还有 `kind:'selection'`（带 `handles`：`hidden` 不画、`bar` 是文字两侧的横条、`touch` 是手指的旋转柄）、`kind:'connection'|'note'` 的控制点（`activeId` 是有光晕的那个，`touch` 用手指的尺寸）和 `kind:'hints'`（`targetId` 箭头要连的对象、`frameId` 要放进去的画框、`arrowId` 要画虚线的箭头、`places` 折角箭头的接点和光晕（`points` 接点、`at` 光晕在哪、`edge` 是不是小的那一圈；没有就是 `null`）、`marks` 锚点记号）；`kind:'focused-group'` 是正在里面的组，画在组自己里面。会话状态 `isCoarsePointer` 表示上一次按下的是手指或笔，`bindingTargetId`、`dropFrameId` 是当前提示的对象。宿主换主题走 `setTheme`，画布会重读令牌。真机检查和上面同一条命令。

点中规则（#276）：全在 `engine/interaction/pick.js`，要改规则只改它；箭头连得到什么也在里面（`hold`，#285），连到对象的哪条线、箭头停在哪在 `renderer/connection-binding.js`。合成图鉴为 `/?gallery=pick`。登记专用端口并设置已有 `HICANVAS_TEST_ELECTRON` 后，运行 `HICANVAS_SELECTION_PORT=43394 node tools/renderer-preview/selection-semantics-check.mjs`，先跑选择规则、再跑点中规则（三档缩放、鼠标、笔和手指），证据在 `.scratch/selection-semantics/`。

打印（#212）也在这个合成预览，新编辑器在正式应用里也接上了（#531）：按 Mod+P（没有菜单项）打印选中的对象，没选就打印整页。画面是 #210 的同一份 SVG，始终浅色透明底、垫白纸，下载的背景开关不影响它；范围是对象外框四周加 32，只有一张图片或一个框时不加，框裁掉的部分不算；声明尺寸超过输出上限时自动缩小。宿主传可选端口 `print(result,{signal})`，去向 `destination:'print'` 只接受 SVG，和下载、复制共用忙碌与取消；没有端口时动作不可用。

浏览器端口是 `src/new-editor/print.js` 的 `createBrowserPrint({document,timeout,invoke})`，正式应用（经 `src/new-editor/output.js`）和预览页共用：把 SVG 放进一个不能运行脚本、不联网的隐藏页，四周 10 毫米、等比放大或缩小到一页居中，再调用系统打印；`invoke(frame)` 可替换。系统通知打印结束就清掉隐藏页，没通知的由下一次打印或 `dispose()` 清。浏览器不会告知纸有没有打出来，交给系统就算完成。

独立原生打印检查：登记检查机及专用端口后，运行 `HICANVAS_PRINT_PORT=43397 node tools/renderer-preview/print-check.mjs`，在 Playwright 的 WebKit 里跑（#622），证据在 `.scratch/print-smoke/`。它复用复制检查的守卫，页面里放一个照 Swift 外壳打印接口写的替身（`hiCanvasDesktop.print`，#644）：收下整张打印页、记下当时的隐藏页，马上答完、照系统拒绝作答或按住不答（像打印面板还开着）；隐藏页自己的打印一律拒绝。先证明这些替身装上且换不掉才加载产品页；收下的打印页再放到 A4 尺寸的 WebKit 页面里按打印样式量位置、像素，不弹系统打印窗口。打出来几页由真外壳上的外壳检查数（#644）。真实打印机、纸张由用户集中验证。

Slides 容器（#142）在正式编辑事务收尾时整理直接图片/自有 HTML 页，按局部横向中心、同中心按父级 index 排序。默认留白12、间距32；非空框按内容重算且至少1048×600，可以缩回，空框保留大小。页自己的旋转归零，容器及祖先旋转保留。普通元素、组及组内作品不拆成页；显式换父优先于旧提示，只有本次新建且未指定父级的页可自动收纳。锁页需要补位时整笔拒绝，返回 `slides-layout-locked`；不动锁页的后方追加仍可完成。极端负间距按不反转页中心的边界夹住，保存的meta不变；非有限最终几何整笔拒绝。

唯一选中Slides或其直接作品页时，粘贴叶根以它为目标，复用原有居中/光标策略和裁切检查；框外光标仍按既有裁切策略回到可见父级。整套框/组复制保留原根落点和完整子树，后代只映射新编号、父级和已知提示。一次正式命令包含排版的所有连带改动，撤销/重做精确还原，不再另排。旧界面保留计时触发，只用相同纯计算，不再全画板按历史hint收纳。

公开命令/历史/交互与纯计算回归在 `tools/slides-*.test.mjs`，HTTP回归在 `server/editor-slides.test.mjs`，随 `npm test` 执行。登记白板和专用端口后运行 `HICANVAS_SLIDES_PORT=43397 node tools/renderer-preview/slides-check.mjs`（避开43398），页面在 Playwright 的 WebKit 里（#622），证据在 `.scratch/slides-native/`。守卫经窗口的启动脚本装进每一页，每次拒绝经绑定送回，前一页的拒绝在最后照样算数。保留原三页基线、重排三页和删除中间页后的两页，分别核对实际演示、逐页HTML/PNG和断服离线页序，使用 `HICANVAS_SLIDES_PORT=43397 node tools/content-slides-smoke.mjs`，证据在 `.scratch/content-slides-smoke/`；两条串行运行。正式交付另跑 `npm run renderer:smoke`、`npm run check` 和真实提交钩子。本机服务的 `CanvasEditError` 响应新增code字段，状态码映射和原有字段保留；临时预览客户端仅明确放行锁页原因码。

### 新编辑底座的标注与只读截图（#141）

正式应用仍使用旧编辑器；本轮接入新底座及独立合成预览`/?gallery=annotation&case=drawing`。按C或选「标注 C」后拖出箭头，松手输入起点标签；拖动中Esc/pointercancel撤掉草稿，标签中Esc或普通文字的Mod+Enter规则保存并回选择。8屏幕CSS px以下不成形，进入标注会解开工具锁，空标签保留箭头。箭头和首次文字一步撤销，后来改字各自一步；组字中不完成。标注失焦干净结束，保存失败保留草稿；普通文字和连接箭头原规则保持。

`createCanvasAnnotationCapture({session,interaction,preflight,render})`从`engine/index.js`导出。宿主注入公开`preflightCanvasExport`及`renderCanvasExport`，后者可附`document/host`以沿用#210当前媒体帧和网络边界。`run({targetId,origin:'canvas'|'toolbar',signal})`固定本次明确目标和文档，返回PNG`bytes/mime`、`targetId/ids/sourceBounds/bounds/padding/scale/width/height`及资源警告/计数；不借用或改变选择、视角、工具、历史，不下载、不写剪贴板、不保存文件、不提交模型请求。每次调用重新收集；`state.get()`返回busy/lastError，`cancel()/dispose()`只取消本控制器。输入门禁与普通输出相同，工具栏来源可接受普通按钮焦点，编辑/组字/菜单/手势/提交中拒绝。

目标接受图片、生成HTML/影片embed与Slides框，包括无素材图片和空Slides。身份认标注meta，兼容红/黄/橙及箭头红色label；按页面AABB汇集，目标长边夹160–720作附近距离，相关箭头外扩120找文字，不沿文字递归扩散。锁定、零透明及父框裁剪外的标注仍参与计划；渲染保留#210本身的裁剪。先收齐箭头再收文字，结果不依赖图层/创建顺序，不写targetId或自动绑定。

并集四边留白32，留白后最长边≤1000用2倍、≤1600用1.5倍、其他1倍。编码尺寸由#210实际预检向外取整；每边4096和总1600万像素均含边界，超限在渲染前拒绝并提示实际宽高及缩小/移近建议，不偷偷缩放。普通输出仍保持8192/1600万原上限；其超限Error仅附`code='export-size-limit'/width/height/limits`，原消息不变。

原生专项：运行`HICANVAS_ANNOTATION_PORT=43392 node tools/renderer-preview/annotation-check.mjs`，页面在 Playwright 的 WebKit 里（#622），每一轮各开一个 Node 进程。它先以11项拒绝/1项允许验证：结果写到运行目录以外，在写任何东西之前就被拒；父页和子框各自的外连、模型、剪贴板、弹窗、下载都被拦下。然后加载合成标注预览，输出在`.scratch/annotation-smoke/`。原来 Electron 主进程那 4 项（剪贴板、弹窗、外连、打印）随 Electron 去掉；子框的守卫靠 WebKit 在每个框里都跑启动脚本，不用再逐个暂停子框去装。专项与原有`npm run renderer:smoke`分别执行，后者保持原样。离线三组`tools/annotation-*.test.mjs`由统一检查自动发现；独立运行也先用测试隔离入口。正式模型链路、真实输入法和最终界面由后续集中验收。

### 新编辑底座的扁平化（#213、#236、#245）

正式应用仍使用旧编辑器。隔离交互预览的`/?gallery=flatten&case=static`提供「扁平化成图片」按钮与Shift+F；选择同父级的连续对象后，复用画布输出渲染为一张图片，经本机媒体上传租约保存，`flatten_shapes`在一次事务中替换源项。撤销/重做包含源项、绑定和新资产记录；文件沿用保存和历史引用保护。单个已有图片不操作；#236 起按旧版规则分成多张：同一父级下页面外接框横、竖间距都不超过 128 的对象合成一张（首尾相接会连成一片），相隔更远的各成一张，不同父级的各回原父级。一组里夹着未选对象时整次拒绝，不同组之间的层序可以交错（它们至少隔开 128，互不遮挡），单独成组的已有图片不动。一次最多 100 张。

宿主在`createCanvasInteraction({session,flatten:port,...})`注入`{format,preflight,render,begin}`。`preflight/render(snapshot,options)`复用公开输出，`begin({signal,fileCount,guard})`（`fileCount`为张数，全部图片共用一个上传凭证；`guard`是记录条件，宿主原样交给凭证申请）返回`{upload(result),abort()}`；上传回执必须属于本画板并匹配输出类型与尺寸。`interaction.getFlatten()`返回只读可用性，`interaction.flatten({type:'start',origin:'canvas'|'toolbar',signal})`执行（先全部预检，再逐张渲染、上传，全部收齐后用一条`flatten_shapes`提交；成功时返回`shapeIds`、`assetIds`），`{type:'cancel'}`只取消尚未发送的提交。格式由同一个`format:'svg'|'png'`能力参数贯穿预检、渲染与上传，默认PNG固定2倍。七格生产上传核对中，字体和文字五格SVG被CSS或文件预算拒绝，图片/裁剪两格像素一致，因此按批准后备采用PNG；与旧版SVG不同，继续放大可能变糊，不放宽SVG清理限制。

准备期间不打开编辑手势；生效锁、渲染/上传失败、坏回执、目标/工具/选区变化均拒绝整次替换。按记录判冲突（#245）：条件收全部选中对象的子树、祖先、绑定与箭头路线、会解散的组和幻灯片排版，意图写作`{type:'flatten_target',ids}`，申请凭证、每次写文件和提交都核对；别人改无关对象（包括同父的未选兄弟）照样成功，后插进一组源项之间的未选兄弟仍拒绝。选区大到装不下记录条件（合计 20000 条）时，退回比较整板版本。Esc、换工具、换选区在发送提交前可取消；一旦发送，迟到取消不能撤回。提交结果不确定时沿运行时刷新核对，不自动重发。画面按原父级局部坐标生成，保留父级旋转/透明/裁剪；单子组沿用既有解组规则，被解散层的透明度计入新图片。外部箭头仅解绑被替换端并固定原可见端点，另一端绑定保留。合成会触发Slides重新排版时请改选整个Slides框，避免移动未选页面。

离线回归是`tools/flatten-*.test.mjs`、`tools/media-upload-attempt.test.mjs`及原媒体清理回归；真实隔离HTTP在`server/flatten-http.test.mjs`，统一检查自动发现。登记白板与端口后运行`HICANVAS_FLATTEN_PORT=43392 node tools/renderer-preview/flatten-check.mjs`（页面在 WebKit 里开），证据写入`.scratch/flatten-smoke/`；专项也接入`npm run renderer:smoke`。原生入口由`native-suites.mjs`登记，先验证检查进程、父页、子框的14个拒绝探针和允许探针，再运行实际选择、上传、替换、撤销/重做及像素检查。
