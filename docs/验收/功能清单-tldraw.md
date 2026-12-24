# tldraw 5.1.1 用户可见功能清单

对应工单：[#20](https://github.com/solosvip/hiCanvas/issues/20)。这是替换编辑器时逐项对照的验收基线；条目存在不表示新编辑器已实现或已验收。

切换（#587）以后画板一律由新编辑器打开，tldraw 包不再安装：下文的 `node_modules` 源码路径只是盘点时的出处，记录里的「开发开关 `?editor=new`」是切换前的说法，开关已拿掉。

盘点对象是本分支锁文件安装的 `tldraw@5.1.1` 默认编辑器和随包源码；hiCanvas 露出状态以提交 `761faa5`（标签 `v0.0.16`）为基线。包版本由 `node_modules/tldraw/package.json` 核对。只查源码，不调用真实画板、模型、第三方嵌入或系统剪贴板。置信度：源码入口与静态露出判断为高；实际交互、辅助技术读出、浏览器权限和第三方在线效果未核实。

## 阅读与验收方法

- 每行是一项验收能力；同一项列出的选项、快捷键变体都要覆盖，不把颜色、语言或端点组合展开为重复功能。编号固定，后续新增接续编号。
- 「是」表示 hiCanvas 源码保留了该入口和处理路径；「部分」表示入口或行为被改写、受环境条件限制；「否」表示没有提供。它们不是实机通过标记。
- 操作默认先让画布获得焦点，并满足行内的选中数量、未锁定和编辑状态条件。`Mod` 指 Mac 的 Cmd、其他系统的 Ctrl；`Alt` 在 Mac 是 Option。富文本快捷键以本包实际注册的 `Mod` 为准。
- 下文源码路径前缀：`T/` = `node_modules/tldraw/src/lib/`；`U/` = `T/ui/`；`E/` = `node_modules/@tldraw/editor/src/lib/`；`S/` = `node_modules/@tldraw/tlschema/src/`。`#` 后为可搜索的符号名，括号内是动作 ID、属性或分支关键词；不是行号。
- 每行最后一栏的 `H` 编号对应下一表，给出 hiCanvas 露出判断的文件和符号。新实现的人工验收可按「操作 → 预期」逐行记录到对应版本验收记录，不修改这里的源码事实。

## hiCanvas 露出依据

| 代号 | 文件与符号 | 判断依据 |
| --- | --- | --- |
| H1 | `src/editor/App.jsx#App`；`T/Tldraw.tsx#Tldraw` | 使用 Tldraw 默认工具、形状、动作与外部内容处理；额外传入自定义工具/形状，不整体移除默认集合；未传协作 store 或只读模式。 |
| H2 | `src/editor/Toolbar.jsx#CowartToolbar`；`src/CowartDraggableToolbar.jsx#CowartDraggableToolbar` | 保留默认工具栏中的所有工具；更多工具由溢出区承载。 |
| H3 | `src/editor/StylePanel.jsx#CowartStylePanel` | `select` 工具时直接返回空；其他工具使用 `DefaultStylePanelContent`。因此默认样式选项可设置新对象，但选择模式下的整套已有对象样式修改入口缺失。 |
| H4 | `src/editor/overrides.jsx#cowartUiOverrides` | 保留默认动作；删除上一页/下一页/移到新页动作；箭头的 `A` 快捷键清空并给 AI 图片；PNG 复制及原文件下载在宿主桥环境有替换分支。 |
| H5 | `src/editor/shapes.jsx#CowartConfiguredEmbedShapeUtil`、`CowartEmbedShapeUtil` | 自定义 HTML 嵌入后追加完整 `DEFAULT_EMBED_DEFINITIONS`；普通嵌入仍调用父类组件。 |
| H6 | `src/editor/components.jsx#cowartComponents`、`CowartMainMenu` | 主菜单继续使用 `DefaultMainMenu`；未替换右键、排列、缩放、帮助、富文本与视频工具栏；`SharePanel` 置空；图片工具栏被替换。 |
| H7 | `src/editor/imageToolbar.jsx#CowartImageToolbarContent`、`CowartAltTextEditor` | 保留 `DefaultImageToolbarContent` 和裁剪状态，外加自定义图片操作与替代文本编辑。 |
| H8 | `src/editor/userPreferences.js#createHiCanvasUser`、`useHiCanvasLocale`；`App` | 首次默认简体中文；语言和偏好回写共享 tldraw 用户偏好，使用 inferDarkMode。 |
| H9 | `src/editor/slidesLayout.jsx#cowartTldrawOptions`；`docs/adr/0003-single-canvas.md`；H4 | `maxPages: 1`；不提供页管理，不等于删除 hiCanvas 的画板切换功能。 |
| H10 | `src/editor/assets.jsx#cowartTldrawAssetStore` | 文件上传读为 data URL，解析时支持本机资源；不替换默认媒体 MIME 类型筛选。 |
| H11 | `src/styles.css`（`tl-watermark-unlicensed`）；`src/editor/watermarkLocalization.js#startWatermarkLocalization` | 此基线用 CSS 隐藏未许可入口；仍含本地化逻辑和 SDK 许可检查。这里只描述基线，不作为授权结论。 |
| H12 | `src/editor/App.jsx#App(handleCowartCopy)`；`src/editor/slidesLayout.jsx#copySelectedCowartContent` | 捕获原生 copy 事件，写可再编辑 HTML 载荷但将 text/plain 设为空格并停止后续监听；菜单复制仍走默认剪贴板 API；文字编辑态不拦截。`cowartTldrawOptions(onClipboardPasteRaw)` 在已有本机复制缓存且选中 AI Slides 时改粘缓存内容，绕过实际剪贴板；其他场景继续默认路径。 |

## A. 工具、形状与创建

几何形状以 `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle` 的 20 个值和 `T/shapes/geo/getGeoShapePath.ts#defaultGeoTypeDefinitions` 为准；默认工具栏只直接摆出其中 16 种，余下从几何样式选择器进入。

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| A01 | 选择工具 | 工具栏选择或 V | 切换到选择状态；再次选该工具结束文字工具的粘滞状态 | `U/hooks/useTools.tsx#ToolsProvider(select)` | 是（H1、H2） |
| A02 | 手形工具 | 工具栏手形或 H，拖动画布 | 平移视口，不移动作品 | `U/hooks/useTools.tsx#ToolsProvider(hand)`；`T/tools/HandTool/HandTool.ts#HandTool` | 是（H1、H2） |
| A03 | 画笔 | 工具栏画笔或 D/B/X，拖动 | 产生自由笔迹；支持笔压数据 | `U/hooks/useTools.tsx#ToolsProvider(draw)`；`T/shapes/draw/toolStates/Drawing.ts#Drawing` | 是（H1、H2）；笔压硬件未核实 |
| A04 | 橡皮 | 工具栏橡皮或 E，点按/扫过；Mod 点按 | 普通点按收集命中的多层可擦对象，Mod 点按只擦最上层；拖动出现擦除轨迹 | `T/tools/EraserTool/EraserTool.ts#EraserTool`；`T/tools/EraserTool/childStates/Pointing.ts#Pointing`；`U/hooks/useTools.tsx#ToolsProvider(eraser)` | 是（H1、H2） |
| A05 | 文本 | 工具栏文字或 T；点击/拖出文字框 | 点击创建自动宽度文本，拖动创建限定宽度文本并编辑 | `T/shapes/text/TextShapeTool.ts#TextShapeTool`；`T/shapes/text/toolStates/Pointing.ts#Pointing` | 是（H1、H2） |
| A06 | 便签 | 工具栏便签或 N；点击/拖动 | 创建可编辑文字的便签 | `T/shapes/note/NoteShapeTool.ts#NoteShapeTool`；`U/hooks/useTools.tsx#ToolsProvider(note)` | 是（H1、H2） |
| A07 | 连接箭头 | 工具栏箭头或默认 A；拖动两端 | 创建可绑定的连接箭头 | `T/shapes/arrow/ArrowShapeTool.ts#ArrowShapeTool`；`U/hooks/useTools.tsx#ToolsProvider(arrow)` | 部分（H2、H4）：工具保留，A 被 AI 图片占用 |
| A08 | 线条 | 工具栏线条或 L；拖动 | 创建可编辑顶点的线条 | `T/shapes/line/LineShapeTool.ts#LineShapeTool` | 是（H1、H2） |
| A09 | 画框 | 工具栏画框或 F；拖动 | 创建有标题的容器，框内内容按容器裁切/组织 | `T/shapes/frame/FrameShapeTool.ts#FrameShapeTool`；`T/shapes/frame/FrameShapeUtil.tsx#FrameShapeUtil` | 是（H1、H2、H5） |
| A10 | 荧光笔 | 工具栏荧光笔或 Shift+D | 创建高亮笔迹，保留与普通画笔不同的渲染 | `T/shapes/highlight/HighlightShapeTool.ts#HighlightShapeTool`；`U/hooks/useTools.tsx#ToolsProvider(highlight)` | 是（H1、H2） |
| A11 | 激光笔 | 工具栏激光或 K，拖动 | 产生短暂指示轨迹，不成为永久作品 | `T/tools/LaserTool/LaserTool.ts#LaserTool` | 是（H1、H2） |
| A12 | 媒体工具 | 工具栏媒体或 Mod+U | 打开系统文件选择，按支持格式插入图片/视频 | `U/hooks/useTools.tsx#ToolsProvider(asset)`；`U/context/actions.tsx#ActionsProvider(insert-media)` | 是（H1、H2、H10）；系统选择器未核实 |
| A13 | 矩形 | 工具栏矩形或 R，点击/拖动 | 创建 rectangle 几何对象 | `U/hooks/useTools.tsx#ToolsProvider`；`S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(rectangle)` | 是（H2） |
| A14 | 椭圆 | 工具栏椭圆或 O | 创建 ellipse 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(ellipse)`；`U/hooks/useTools.tsx#ToolsProvider` | 是（H2） |
| A15 | 三角形 | 工具栏三角形 | 创建 triangle 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(triangle)` | 是（H2） |
| A16 | 菱形 | 工具栏菱形 | 创建 diamond 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(diamond)` | 是（H2） |
| A17 | 六边形 | 工具栏六边形 | 创建 hexagon 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(hexagon)` | 是（H2） |
| A18 | 胶囊形 | 工具栏 oval | 创建 oval 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(oval)` | 是（H2） |
| A19 | 斜四边形 | 工具栏 rhombus | 创建 rhombus 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(rhombus)` | 是（H2） |
| A20 | 星形 | 工具栏星形 | 创建 star 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(star)` | 是（H2） |
| A21 | 云形 | 工具栏云形 | 创建 cloud 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(cloud)` | 是（H2） |
| A22 | 心形 | 工具栏心形 | 创建 heart 对象 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(heart)` | 是（H2） |
| A23 | 叉号框 | 工具栏 x-box | 创建含叉号的框 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(x-box)` | 是（H2） |
| A24 | 勾号框 | 工具栏 check-box | 创建含勾号的框 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(check-box)` | 是（H2） |
| A25 | 左向块箭头 | 工具栏 arrow-left | 创建左向几何箭头，区别于连接箭头 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(arrow-left)` | 是（H2） |
| A26 | 右向块箭头 | 工具栏 arrow-right | 创建右向几何箭头 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(arrow-right)` | 是（H2） |
| A27 | 上向块箭头 | 工具栏 arrow-up | 创建上向几何箭头 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(arrow-up)` | 是（H2） |
| A28 | 下向块箭头 | 工具栏 arrow-down | 创建下向几何箭头 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(arrow-down)` | 是（H2） |
| A29 | 五边形 | 几何工具 → 样式面板形状列表 | 创建/改为 pentagon | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(pentagon)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelGeoShapePicker` | 部分（H3）：无工具栏直达；几何工具下可选 |
| A30 | 八边形 | 几何工具 → 样式面板形状列表 | 创建/改为 octagon | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(octagon)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelGeoShapePicker` | 部分（H3） |
| A31 | 第二种斜四边形 | 几何工具 → 样式面板形状列表 | 创建/改为 rhombus-2 | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(rhombus-2)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelGeoShapePicker` | 部分（H3） |
| A32 | 梯形 | 几何工具 → 样式面板形状列表 | 创建/改为 trapezoid | `S/shapes/TLGeoShape.ts#GeoShapeGeoStyle(trapezoid)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelGeoShapePicker` | 部分（H3） |
| A33 | 重用最近几何形状 | G | 进入最近选用的几何工具 | `U/context/actions.tsx#ActionsProvider(select-geo-tool)` | 是（H1、H4） |
| A34 | 从工具栏拖出对象 | 将几何、箭头、线、框、文本或便签工具拖到画布 | 创建默认尺寸对象并跟随指针落下；文本/便签进入编辑 | `U/hooks/useTools.tsx#onDragFromToolbarToCreateShape`、`ToolsProvider(onDragStart)` | 是（H2） |
| A35 | 连续使用工具 | Q、偏好 → 工具锁定，或工具栏锁定控件 | 完成一次创建后保留当前工具；取消锁定恢复默认回选择 | `U/context/actions.tsx#ActionsProvider(toggle-tool-lock)`；`U/components/Toolbar/DefaultToolbar.tsx#DefaultToolbar` | 是（H2、H4）：自定义工具栏仍包裹 DefaultToolbar，保留锁定控件 |
| A36 | 笔迹直线与闭合 | 画笔按 Shift 延续直线；笔迹回到起点 | 直线段/自由段可组合；闭合轮廓按填充样式渲染 | `T/shapes/draw/toolStates/Drawing.ts#Drawing(getIsClosed)` | 是（H1） |
| A37 | 数字切换可见工具 | 画布聚焦且非输入状态，按 1–9、0 | 依次点击当前主工具栏前十个可编号按钮；随窗口宽度与溢出项改变，不固定映射为某种形状 | `U/components/Toolbar/OverflowingToolbar.tsx#OverflowingToolbar`、`NUMBERED_SHORTCUT_KEYS`；`E/options.ts#defaultTldrawOptions(enableToolbarKeyboardShortcuts)` | 是（H2）：拖动手柄不参与编号 |
| A38 | 矩形/勾号框快速互换 | Alt 双击矩形或 check-box | rectangle 与 check-box 互换，保留同一形状 | `T/shapes/geo/GeoShapeUtil.tsx#GeoShapeUtil(onDoubleClick)` | 是（H1） |
| A39 | 双击空白直接写字 | 选择工具下双击未命中对象的空白处 | 创建文本形状并进入文字编辑，无需先切文字工具 | `T/tools/SelectTool/childStates/Idle.ts#Idle(handleDoubleClickOnCanvas)` | 是（H1） |

## B. 选择、直接变换与容器

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| B01 | 点选及取消选择 | V 后点对象/空白处；Esc | 选中对象；点击空白或取消清除选择/退出当前组 | `T/tools/SelectTool/childStates/PointingShape.ts#PointingShape`；`PointingCanvas.ts#PointingCanvas`；`Idle.ts#Idle(onCancel)`（同目录） | 是（H1） |
| B02 | 加选/减选 | Shift 点击或 Shift 框选 | Shift 点击增减；Shift 框选只追加（2026-11-26 旧版实测） | `T/tools/SelectTool/childStates/PointingShape.ts#PointingShape`；`Brushing.ts#Brushing`（同目录） | 是（H1） |
| B03 | 矩形框选 | 在空白处拖框 | 选中与框相交的对象，或按环绕选择偏好要求完全包含 | `T/tools/SelectTool/childStates/Brushing.ts#Brushing(hitTestShapes)` | 是（H1） |
| B04 | 临时反转环绕选择 | 框选时按 Ctrl | 临时反转「相交/完全包含」判据 | `T/tools/SelectTool/childStates/Brushing.ts#Brushing(isWrapping)` | 是（H1） |
| B05 | 自由轨迹选择 | 空白处 Alt 拖动 | 以涂抹轨迹命中对象并选择 | `T/tools/SelectTool/childStates/Brushing.ts#Brushing`；`ScribbleBrushing.ts#ScribbleBrushing`（同目录） | 是（H1） |
| B06 | 全选 | 编辑/右键 → 全选；Mod+A | 选中当前页允许选择的对象 | `U/context/actions.tsx#ActionsProvider(select-all)`；`U/components/menu-items.tsx#SelectAllMenuItem` | 是（H1、H6） |
| B07 | 拖动位置 | 拖动已选对象/选择框 | 所选对象一起移动，保留内部相对位置 | `T/tools/SelectTool/childStates/Translating.ts#Translating` | 是（H1） |
| B08 | 限定移动方向 | 拖动时按 Shift | 锁定水平或垂直方向 | `T/tools/SelectTool/childStates/Translating.ts#moveShapesToPoint` | 是（H1） |
| B09 | 拖动复制 | 按 Alt 拖动已有对象 | 保留原件并移动副本；可在拖动中切换 Alt | `T/tools/SelectTool/childStates/Translating.ts#Translating(startCloning/stopCloning)` | 是（H1） |
| B10 | 连续复制 | 编辑/右键 → 复制副本；Mod+D | 按默认间距复制；连续复制沿用上次偏移 | `U/context/actions.tsx#ActionsProvider(duplicate)` | 是（H4、H6） |
| B11 | 边角缩放 | 拖动选择边框的边/角 | 改变可调整对象尺寸；多选整体变换 | `T/tools/SelectTool/childStates/Resizing.ts#Resizing` | 是（H1） |
| B12 | 等比缩放 | 缩放时 Shift | 锁定比例；本来锁比例的媒体按其规则处理 | `T/tools/SelectTool/childStates/Resizing.ts#Resizing(isAspectRatioLocked)` | 是（H1）；自定义 AI 框另有规则 |
| B13 | 从中心缩放 | 缩放时 Alt | 围绕选择中心改变尺寸 | `T/tools/SelectTool/childStates/Resizing.ts#Resizing(isResizingFromCenter)` | 是（H1） |
| B14 | 鼠标旋转 | 拖动角外旋转柄 | 绕选择中心旋转；Shift 按 15° 吸附 | `T/tools/SelectTool/childStates/Rotating.ts#Rotating` | 是（H1） |
| B15 | 键盘移动 | 方向键；Shift+方向键 | 小步/大步移动；网格模式使用相应网格步长 | `T/tools/SelectTool/childStates/Idle.ts#Idle(nudgeSelectedShapes)` | 是（H1） |
| B16 | 键盘旋转 | Shift+. / Shift+,；加 Alt 微调 | 顺/逆时针转到 15° 刻度；Alt 为更细刻度 | `U/context/actions.tsx#ActionsProvider(rotate-cw/rotate-ccw)` | 是（H4、H6） |
| B17 | 键盘放大 | Mod+Alt+Shift+= | 围绕选择中心按 1.1 倍调整对象 | `U/context/actions.tsx#ActionsProvider(enlarge-shapes/scaleShapes)` | 是（H4） |
| B18 | 键盘缩小 | Mod+Alt+Shift+- | 按放大的倒数比例缩小 | `U/context/actions.tsx#ActionsProvider(shrink-shapes/scaleShapes)` | 是（H4） |
| B19 | 组合 | 编辑/右键 → 组合；Mod+G | 将多个对象组合；仅选一个组时该快捷动作可解组 | `U/context/actions.tsx#ActionsProvider(group)`；`U/components/menu-items.tsx#GroupMenuItem` | 是（H4、H6） |
| B20 | 解组 | 编辑/右键 → 解组；Mod+Shift+G | 拆开组并保留子对象 | `U/context/actions.tsx#ActionsProvider(ungroup)` | 是（H4、H6） |
| B21 | 进入/退出组 | 双击组；选组 Enter；Esc | 可选取组内对象；Esc 退出组级选择 | `T/tools/SelectTool/childStates/Idle.ts#Idle(onDoubleClick/onKeyUp/onCancel)` | 是（H1） |
| B22 | 锁定/解锁对象 | 编辑/右键 → 锁定；Shift+L | 锁定对象免于普通编辑；再次操作可解锁符合条件的选择 | `U/context/actions.tsx#ActionsProvider(toggle-lock)`；`U/components/menu-items.tsx#ToggleLockMenuItem` | 是（H4、H6） |
| B23 | 全部解锁 | 编辑 → 全部解锁 | 解锁当前页所有带锁对象 | `U/context/actions.tsx#ActionsProvider(unlock-all)` | 是（H4、H6） |
| B24 | 删除 | Delete/Backspace；右键编辑 → 删除 | 删除所选可编辑对象 | `U/context/actions.tsx#ActionsProvider(delete)` | 是（H4、H6） |
| B25 | 撤销 | 编辑 → 撤销；Mod+Z | 撤销最近可撤销操作；不可用时入口禁用 | `U/context/actions.tsx#ActionsProvider(undo)`；`U/components/MainMenu/DefaultMainMenuContent.tsx#UndoRedoGroup` | 是（H4、H6） |
| B26 | 重做 | 编辑 → 重做；Mod+Shift+Z | 恢复撤销过的操作；不可用时入口禁用 | `U/context/actions.tsx#ActionsProvider(redo)`；`U/components/MainMenu/DefaultMainMenuContent.tsx#UndoRedoGroup` | 是（H4、H6） |
| B27 | 中止/完成当前操作 | 拖动中 Esc；适用状态下 Enter/松开指针 | 中止恢复起始状态，完成确认变换 | `T/tools/SelectTool/childStates/Resizing.ts#Resizing(onCancel/onComplete)`；`Translating.ts#Translating`（同目录） | 是（H1） |
| B28 | 拖入/拖出画框 | 将普通对象拖进/拖出框 | 改变容器归属，随框移动且在框外部分被裁切 | `T/tools/SelectTool/childStates/Translating.ts#Translating`；`T/shapes/frame/FrameShapeUtil.tsx#FrameShapeUtil` | 是（H1、H5） |
| B29 | 画框标题 | 双击画框标题/按其编辑入口 | 编辑容器名称 | `T/shapes/frame/FrameShapeUtil.tsx#FrameShapeUtil(canEdit)` | 是（H1、H5） |
| B30 | 调整画框边界/内容 | 拖画框边角；按住 Mod 调整 | 普通调整框边界不缩放内容；按 Mod 调边界时保持子对象在画布上的位置，类似裁框 | `T/tools/SelectTool/childStates/Resizing.ts#Resizing`；`T/shapes/frame/FrameShapeUtil.tsx#FrameShapeUtil(canResizeChildren)` | 是（H1、H5）；组合手感未核实 |
| B31 | 画框适配内容 | 编辑/右键编辑 → 适配框内容 | 框边界包住内部内容 | `U/context/actions.tsx#ActionsProvider(fit-frame-to-content)`；`T/utils/frames/frames.ts#fitFrameToContent` | 是（H4、H6） |
| B32 | 移除画框 | 编辑/右键编辑 → 移除画框；Mod+Shift+F | 取消容器，保留内部作品 | `U/context/actions.tsx#ActionsProvider(remove-frame)`；`T/utils/frames/frames.ts#removeFrame` | 是（H4、H6） |
| B33 | 相邻便签创建/吸附 | 便签周围的创建柄；移动便签到另一便签附近 | 可在邻位续建，并按相邻便签的布局位置吸附 | `T/shapes/note/NoteShapeUtil.tsx#NoteShapeUtil(getHandles)`；`T/tools/SelectTool/childStates/PointingHandle.ts#PointingHandle`；`T/tools/SelectTool/childStates/Translating.ts#moveShapesToPoint` | 是（H1） |
| B34 | 便签键盘续建 | 编辑便签时 Tab/Shift+Tab；Mod+Enter/Mod+Shift+Enter | 横向/纵向转到相邻便签，不存在则创建并编辑；横向次序考虑 RTL | `T/shapes/note/NoteShapeUtil.tsx#useNoteKeydownHandler` | 是（H1）；输入法/RTL 手感未核实 |
| B35 | 便签署名 | 已有显示名的用户首次填写非空便签；悬停署名 | 记录首位文字编辑者；显示首名，提示完整名，SVG 导出保留署名；空便签清除署名 | `T/shapes/note/NoteShapeUtil.tsx#NoteShapeUtil(component/onBeforeUpdate/toSvg)`；`E/editor/Editor.ts#Editor(getAttributionDisplayName/getAttributionUserId)`；`E/config/createTLStore.ts#defaultUserStore` | 部分（H8）：保留共享姓名偏好；无个人姓名编辑面板（H6）；署名效果未核实 |
| B36 | 双击画框边界适配 | 选画框后双击左/右边、上/下边或角 | 左右边适配内容宽度，上下边适配高度，并调整对应子对象偏移；双击角执行完整适配 | `T/shapes/frame/FrameShapeUtil.tsx#FrameShapeUtil(onDoubleClickEdge/onDoubleClickCorner)` | 是（H1、H5） |

## C. 排列、层级与吸附

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| C01 | 左对齐 | 至少选 2 个未锁对象 → 排列/右键排列；Alt+A | 左边界对齐 | `U/context/actions.tsx#ActionsProvider(align-left)`；`U/components/ActionsMenu/DefaultActionsMenuContent.tsx#AlignMenuItems` | 是（H4、H6） |
| C02 | 水平居中 | 同上；Alt+H | 水平方向中心对齐 | `U/context/actions.tsx#ActionsProvider(align-center-horizontal)` | 是（H4、H6） |
| C03 | 右对齐 | 同上；Alt+D | 右边界对齐 | `U/context/actions.tsx#ActionsProvider(align-right)` | 是（H4、H6） |
| C04 | 顶对齐 | 同上；Alt+W | 顶边界对齐 | `U/context/actions.tsx#ActionsProvider(align-top)` | 是（H4、H6） |
| C05 | 垂直居中 | 同上；Alt+V | 垂直方向中心对齐 | `U/context/actions.tsx#ActionsProvider(align-center-vertical)` | 是（H4、H6） |
| C06 | 底对齐 | 同上；Alt+S | 底边界对齐 | `U/context/actions.tsx#ActionsProvider(align-bottom)` | 是（H4、H6） |
| C07 | 水平拉伸 | 至少选 2 个 → 排列/右键排列 | 调整宽度，使对象铺满选择范围 | `U/context/actions.tsx#ActionsProvider(stretch-horizontal)` | 是（H4、H6） |
| C08 | 垂直拉伸 | 同上 | 调整高度，使对象铺满选择范围 | `U/context/actions.tsx#ActionsProvider(stretch-vertical)` | 是（H4、H6） |
| C09 | 水平分布 | 至少选 3 个 → 排列/右键；Alt+Shift+H | 在两端范围间均匀分布 | `U/context/actions.tsx#ActionsProvider(distribute-horizontal)` | 是（H4、H6） |
| C10 | 垂直分布 | 同上；Alt+Shift+V | 垂直方向均匀分布 | `U/context/actions.tsx#ActionsProvider(distribute-vertical)` | 是（H4、H6） |
| C11 | 水平堆排 | 符合条件的至少 3 个 → 排列/右键顺序 | 按固定相邻间距排成一行 | `U/context/actions.tsx#ActionsProvider(stack-horizontal)`；`U/components/menu-items.tsx#OrderMenuGroup` | 是（H4、H6） |
| C12 | 垂直堆排 | 同上 | 按固定间距排成一列 | `U/context/actions.tsx#ActionsProvider(stack-vertical)` | 是（H4、H6） |
| C13 | 紧凑排布 | 多选 → 右键排列 → 打包/紧凑排列 | 在保留间隔下紧凑摆放作品 | `U/context/actions.tsx#ActionsProvider(pack)`；`U/components/menu-items.tsx#OrderMenuGroup` | 是（H4、H6） |
| C14 | 水平镜像 | 右键排列 → 水平翻转；Shift+H | 水平方向翻转所选形状 | `U/context/actions.tsx#ActionsProvider(flip-horizontal)` | 是（H4、H6） |
| C15 | 垂直镜像 | 同上垂直翻转；Shift+V | 垂直方向翻转 | `U/context/actions.tsx#ActionsProvider(flip-vertical)` | 是（H4、H6） |
| C16 | 置于最前 | 排列/右键层级；] | 选择移到所在层级最前 | `U/context/actions.tsx#ActionsProvider(bring-to-front)` | 是（H4、H6） |
| C17 | 前移一层 | 同上；Alt+] | 向前调整层序 | `U/context/actions.tsx#ActionsProvider(bring-forward)` | 是（H4、H6） |
| C18 | 后移一层 | 同上；Alt+[ | 向后调整层序 | `U/context/actions.tsx#ActionsProvider(send-backward)` | 是（H4、H6） |
| C19 | 置于最后 | 同上；[ | 选择移到所在层级最后 | `U/context/actions.tsx#ActionsProvider(send-to-back)` | 是（H4、H6） |
| C20 | 对象边缘/中心及间距吸附 | 开启吸附偏好后移动/缩放，靠近其他对象 | 位置被修正并显示对齐或间距指示线 | `T/tools/SelectTool/childStates/Translating.ts#moveShapesToPoint`；`Resizing.ts#Resizing`（同目录）；`E/editor/managers/SnapManager/BoundsSnaps.ts#BoundsSnaps` | 是（H1） |
| C21 | 临时反转吸附 | 移动/缩放时按 Mod；拖控制点时按 Ctrl | 反转当前吸附开关；松开恢复偏好 | `T/tools/SelectTool/childStates/DraggingHandle.tsx#DraggingHandle(update)`；`Translating.ts#moveShapesToPoint`（同目录） | 是（H1） |
| C22 | 网格吸附 | 开网格后移动/创建/缩放 | 根据网格位置对齐；修饰键和其他吸附有优先级 | `T/tools/SelectTool/childStates/Translating.ts#moveShapesToPoint`；`Resizing.ts#Resizing`（同目录） | 是（H1） |
| C23 | 控制点吸附 | 拖动可吸附的线/箭头控制点 | 对自身/其他几何控制点、轮廓吸附并给指示 | `T/tools/SelectTool/childStates/DraggingHandle.tsx#DraggingHandle(update)`；`T/shapes/line/LineShapeUtil.tsx#LineShapeUtil(getHandleSnapGeometry)` | 是（H1） |

## D. 样式选项

以下都是默认样式面板的真实选项，不把 schema 中存在但未出现在 UI 的属性推断成能力。新建前选样式与修改已有选择均属于默认编辑器的验收；hiCanvas 的 H3 差异应一并记录。选中多个对象时，混合值和只支持部分样式的形状也要检查。

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| D01 | 调色板 | 样式 → 颜色；逐色选择 | black、grey、light-violet、violet、blue、light-blue、yellow、orange、green、light-green、light-red、red 共 12 色；白色不出现在面板 | `T/styles.tsx#getColorStyleItems`；`S/styles/TLColorStyle.ts#DefaultColorStyle` | 部分（H3） |
| D02 | 隐藏白色快捷操作 | Alt+T | 给适用选择及下一对象设 white | `U/context/actions.tsx#ActionsProvider(select-white-color)` | 是（H4）；不依赖 H3 面板 |
| D03 | 不透明度 | 样式 → 不透明度滑块 | 10%、25%、50%、75%、100%；混合选择有对应状态 | `U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelOpacityPicker` | 部分（H3） |
| D04 | 填充 | 样式 → 填充及附加下拉 | none、semi、solid、pattern、lined-fill、fill 六种均可选 | `T/styles.tsx#STYLES(fill/fillExtra)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelFillPicker` | 部分（H3） |
| D05 | 填充快捷操作 | Alt+F；Alt+Shift+F | 分别设 fill 和 lined-fill，作用于适用选择及后续对象 | `U/context/actions.tsx#ActionsProvider(select-fill-fill/select-fill-lined-fill)` | 是（H4） |
| D06 | 线型 | 样式 → 线型 | draw、dashed、dotted、solid 四种 | `T/styles.tsx#STYLES(dash)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelDashPicker` | 部分（H3） |
| D07 | 尺寸档位 | 样式 → 小/中/大/特大 | s/m/l/xl 改笔画粗细或文本字号等适用尺寸 | `T/styles.tsx#STYLES(size)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelSizePicker` | 部分（H3） |
| D08 | 字体 | 样式 → 字体 | draw、sans、serif、mono 四种默认字体 | `T/styles.tsx#getFontStyleItems`、`STYLES(font)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelFontPicker` | 部分（H3） |
| D09 | 文本水平对齐 | 文本样式 → 对齐 | start/middle/end 三种；垂直对齐按钮在此面板禁用，不算可用选项 | `U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelTextAlignPicker`；`T/styles.tsx#STYLES(textAlign)` | 部分（H3） |
| D10 | 标签水平对齐 | 带标签形状样式 → 对齐 | 标签 start/middle/end | `U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelLabelAlignPicker`；`T/styles.tsx#STYLES(horizontalAlign)` | 部分（H3） |
| D11 | 标签垂直对齐 | 带垂直标签样式的形状 → 垂直对齐下拉 | start/middle/end；不支持的形状禁用按钮 | `U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelLabelAlignPicker`；`T/styles.tsx#STYLES(verticalAlign)` | 部分（H3） |
| D12 | 几何形状切换 | 几何对象/工具的形状下拉 | 切换 A13–A32 的全部 20 种形状 | `U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelGeoShapePicker` | 部分（H3） |
| D13 | 箭头路径类型 | 箭头样式 → 类型 | arc 弧线、elbow 折肘线两类 | `T/styles.tsx#STYLES(arrowKind)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelArrowKindPicker` | 部分（H3） |
| D14 | 箭头起点端帽 | 箭头样式 → 起点 | none、arrow、triangle、square、dot、diamond、inverted、bar 八种 | `T/styles.tsx#STYLES(arrowheadStart)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelArrowheadPicker` | 部分（H3） |
| D15 | 箭头终点端帽 | 箭头样式 → 终点 | 同上八种，起终点可独立配置 | `T/styles.tsx#STYLES(arrowheadEnd)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelArrowheadPicker` | 部分（H3） |
| D16 | 线条插值 | 线条样式 → 线形 | line 折线、cubic 曲线两种 | `T/styles.tsx#STYLES(spline)`；`U/components/StylePanel/DefaultStylePanelContent.tsx#StylePanelSplinePicker` | 部分（H3） |
| D17 | 样式作用域与混合状态 | 无选择切样式后创建；多选不同样式对象 | 记录下一形状样式；适用选择更新；不支持的选项不显示；混合值不会假装成统一值 | `U/components/StylePanel/StylePanelContext.tsx#StylePanelContextProvider`；`U/components/StylePanel/StylePanelButtonPicker.tsx#StylePanelButtonPicker` | 部分（H3） |

## E. 连接线、标签与文字编辑

富文本来自实际 `tipTapDefaultExtensions`，并继续核对本机 `@tiptap/starter-kit/src/starter-kit.ts` 及对应扩展的键盘/输入规则；不把快捷键帮助面板中「仅展示」的项目当作实现证据。默认关闭 blockquote、codeBlock、horizontalRule，不列为可用能力。

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| E01 | 箭头绑定对象 | 从对象开始/将箭头端点拖到对象上 | 端点绑定到对象；对象移动/缩放后连接跟随 | `T/shapes/arrow/ArrowShapeUtil.tsx#ArrowShapeUtil(onHandleDrag)`；`T/bindings/arrow/ArrowBindingUtil.ts#ArrowBindingUtil` | 是（H1） |
| E02 | 精确绑定/取消绑定 | 拖箭头端点，停留或按 Alt 精确；按 Ctrl 忽略绑定目标 | 区分中心附近/指定位置，离开目标可解除绑定 | `T/tools/SelectTool/childStates/DraggingHandle.tsx#DraggingHandle(update)`；`T/shapes/arrow/arrowTargetState.ts#getArrowTargetState` | 是（H1）；组合修饰键手感未核实 |
| E03 | 调整弧度/折肘 | 拖动箭头中间手柄 | 修改弧度或折肘路径，不等同普通整体缩放 | `T/shapes/arrow/ArrowShapeUtil.tsx#ArrowShapeUtil(getHandles/onHandleDrag)` | 是（H1） |
| E04 | 箭头文字及标签位置 | 双击箭头；拖动箭头标签 | 编辑标签并调整其沿连接路径的位置 | `T/tools/SelectTool/childStates/PointingArrowLabel.ts#PointingArrowLabel`；`T/shapes/arrow/ArrowShapeUtil.tsx#ArrowShapeUtil` | 是（H1） |
| E05 | 线条加点/移点 | 拖线条端点和段间创建柄 | 移动顶点；拖创建柄新增顶点，曲线/折线按样式渲染 | `T/shapes/line/LineShapeUtil.tsx#LineShapeUtil(getHandles/onHandleDragStart/onHandleDrag)` | 是（H1） |
| E06 | 进入/退出文字编辑 | 双击文本/便签/几何标签，或选中后 Enter；Esc/点击外部结束 | 将焦点放到富文本；写回当前形状标签 | `T/tools/SelectTool/childStates/Idle.ts#Idle`；`T/shapes/shared/useEditableRichText.ts#useEditableRichText` | 是（H1） |
| E07 | 自动宽度/固定宽度 | 创建文本时点击或拖动；拖文本横边；编辑 → 自动大小 | 固定宽度时换行；自动大小动作恢复随内容增长 | `T/shapes/text/toolStates/Pointing.ts#Pointing`；`T/shapes/text/TextShapeUtil.tsx#TextShapeUtil(onResize)`；`U/context/actions.tsx#ActionsProvider(toggle-auto-size)` | 是（H1、H4、H6） |
| E08 | 粗体 | 选中文字 → 浮动栏 B；Mod+B | 对选择或后续输入切换粗体 | `U/components/Toolbar/DefaultRichTextToolbarContent.tsx#DefaultRichTextToolbarContent(bold)`；`T/utils/text/richText.ts#tipTapDefaultExtensions` | 是（H1、H6） |
| E09 | 斜体 | 选中文字 → 浮动栏斜体；Mod+I | 切换斜体 | `U/components/Toolbar/DefaultRichTextToolbarContent.tsx#DefaultRichTextToolbarContent(italic)`；`T/utils/text/richText.ts#tipTapDefaultExtensions` | 是（H1、H6） |
| E10 | 行内代码 | 浮动栏 code；Mod+E | 切换行内代码；2026-11-29 实测旧版保留同一段文字上的粗体、斜体、高亮、删除线、下划线和链接，验收以叠加显示为准 | `U/components/Toolbar/DefaultRichTextToolbarContent.tsx#DefaultRichTextToolbarContent(code)`；`T/utils/text/richText.ts#tipTapDefaultExtensions`；`node_modules/@tiptap/extension-code/src/code.ts#Code(excludes)` | 是（H1、H6） |
| E11 | 文字高亮 | 浮动栏高亮；Mod+Shift+H | 切换文字背景高亮 | `U/components/Toolbar/DefaultRichTextToolbarContent.tsx#DefaultRichTextToolbarContent(highlight)`；`T/utils/text/richText.ts#tipTapDefaultExtensions` | 是（H1、H6） |
| E12 | 删除线 | Mod+Shift+S | 切换删除线；默认浮动栏没有删除线按钮 | `T/utils/text/richText.ts#tipTapDefaultExtensions`；`node_modules/@tiptap/extension-strike/src/strike.ts#Strike` | 是（H1） |
| E13 | 下划线 | Mod+U（文字编辑时） | 切换下划线；不是默认浮动栏按钮，画布非编辑态的 Mod+U 是插入媒体 | `T/utils/text/richText.ts#tipTapDefaultExtensions`；`node_modules/@tiptap/starter-kit/src/starter-kit.ts#StarterKit`；`node_modules/@tiptap/extension-underline/src/underline.ts#Underline` | 是（H1） |
| E14 | 标题与普通段落 | 文字编辑时 Mod+Alt+1…6；Mod+Alt+0 | 切换 1–6 级标题或普通段落 | `T/utils/text/richText.ts#tipTapDefaultExtensions`；`node_modules/@tiptap/extension-heading/src/heading.ts#Heading`；`node_modules/@tiptap/extension-paragraph/src/paragraph.ts#Paragraph` | 是（H1） |
| E15 | 无序列表 | 浮动栏列表；Mod+Shift+8；输入规则 | 切换项目符号列表 | `U/components/Toolbar/DefaultRichTextToolbarContent.tsx#DefaultRichTextToolbarContent(bulletList)`；`node_modules/@tiptap/extension-list/src/bullet-list/bullet-list.ts#BulletList` | 是（H1、H6） |
| E16 | 有序列表 | Mod+Shift+7；输入规则 | 切换编号列表 | `T/utils/text/richText.ts#tipTapDefaultExtensions`；`node_modules/@tiptap/extension-list/src/ordered-list/ordered-list.ts#OrderedList` | 是（H1） |
| E17 | 列表缩进/退格及换行 | 列表中 Tab/Shift+Tab、Enter/Backspace | 按当前项层级缩进/提升、续建或退出列表；Shift+Enter 使用段落 Enter | `T/shapes/text/RichTextArea.tsx#handleTab`；`T/utils/text/richText.ts#KeyboardShiftEnterTweakExtension`；`node_modules/@tiptap/extension-list/src/item/list-item.ts#ListItem` | 是（H1） |
| E18 | 富文本链接 | 浮动栏链接或 Mod+Shift+K，输入/修改/移除 URL | 为选中文字设置链接，弹出编辑面板；URL 可自动识别 | `U/components/Toolbar/DefaultRichTextToolbar.tsx#DefaultRichTextToolbar`；`DefaultRichTextToolbarContent.tsx#DefaultRichTextToolbarContent`（同目录）；`T/utils/text/richText.ts#tipTapDefaultExtensions` | 是（H1、H6） |
| E19 | 富文本粘贴与文本方向 | 在文字中粘贴格式化内容/输入 RTL 文字 | 解析支持的富文本；根据内容自动判断文字方向 | `T/shapes/text/RichTextArea.tsx#RichTextArea`；`T/utils/text/richText.ts#tipTapDefaultExtensions` | 是（H1）；输入法/RTL 视觉未核实 |
| E20 | 形状超链接 | 支持 url 的对象 → 编辑链接；点击链接按钮 | 添加/编辑形状 URL，并通过链接按钮打开 | `U/context/actions.tsx#ActionsProvider(edit-link)`；`U/components/EditLinkDialog.tsx#EditLinkDialog`；`T/shapes/shared/HyperlinkButton.tsx#HyperlinkButton` | 是（H4、H6） |
| E21 | 键盘完成文字编辑 | 普通文本/标签编辑中 Mod+Enter | 完成当前文字编辑；便签按 B34 的自定义续建规则处理；不把 Tiptap 底层同名快捷键当成独立软换行入口 | `T/shapes/shared/useEditableRichText.ts#useEditableRichText(handleKeyDown)`；`T/shapes/note/NoteShapeUtil.tsx#useNoteKeydownHandler` | 是（H1） |
| E22 | 双击箭头端点切端帽 | 选箭头后双击起点/终点控制点 | 当前端为 none 时变 arrow，否则变 none；两端独立 | `T/shapes/arrow/ArrowShapeUtil.tsx#ArrowShapeUtil(onDoubleClickHandle)` | 是（H1）；不依赖 H3 面板 |
| E23 | 连续点选延伸线条 | 用线条工具创建后继续 Shift 点击 | 延伸上一条线并增加顶点；过近时调整末点，保留同一线条 | `T/shapes/line/toolStates/Pointing.ts#Pointing`；`T/shapes/line/toolStates/Idle.ts#Idle` | 是（H1） |

## F. 剪贴板、导入、媒体与导出

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| F01 | 复制对象 | 编辑/右键 → 复制；Mod+C | 复制选择，保存可再编辑的 tldraw 内容及可用的文本/HTML 表示 | `U/context/actions.tsx#ActionsProvider(copy)`；`U/hooks/useClipboardEvents.ts#useNativeClipboardEvents`；`T/utils/clipboard.ts#clipboardWrite` | 部分（H4、H6、H12）：原生 Mod+C 保留可编辑载荷，但纯文本变空格；菜单复制另走默认路径；系统权限未核实 |
| F02 | 剪切对象 | 编辑/右键 → 剪切；Mod+X | 写入剪贴板并移除可剪切的选择 | `U/context/actions.tsx#ActionsProvider(cut)`；`U/hooks/useClipboardEvents.ts#useNativeClipboardEvents` | 是（H4、H6）；系统权限未核实 |
| F03 | 粘贴内部对象 | 编辑/右键 → 粘贴；Mod+V | 恢复形状、资源及内部关系；粘贴根对象解锁；新对象选中 | `U/hooks/clipboard/putPastedContent.ts#putPastedExternalContent`；`T/defaultExternalContentHandlers.ts#defaultHandleExternalTldrawContent` | 部分（H1、H4、H6、H12）：普通对象保留；已选 AI Slides 的本机缓存粘贴另有路径；系统权限未核实 |
| F04 | 切换粘贴位置 | Mod+Alt+V | 临时反转鼠标位置/视口中间的粘贴偏好 | `U/context/actions.tsx#ActionsProvider(paste-at-cursor)` | 是（H4）；系统权限未核实 |
| F05 | 纯文本粘贴 | Mod+Shift+V；Mod+Alt+Shift+V | 去除富文本格式；后一组合再反转粘贴位置偏好 | `U/hooks/useClipboardEvents.ts#useNativeClipboardEvents`；`U/context/actions.tsx#ActionsProvider(paste-plain-text-at-cursor)` | 是（H1、H4）；系统权限未核实 |
| F06 | 文本/HTML 贴到画布 | 复制普通文本或非嵌入片段的富文本 → 粘贴 | 创建文本形状，保留受支持格式；长内容按视口换行 | `T/defaultExternalContentHandlers.ts#defaultHandleExternalTextContent` | 是（H1） |
| F07 | 拖入/粘贴多媒体 | 拖文件到画布或粘贴图片/视频；媒体选择器 | 图片支持 JPEG/PNG/WebP/SVG/GIF/APNG/AVIF，视频支持 MP4/WebM/QuickTime；可批量放入，非法格式/数量过多/上传失败有提示 | `T/defaultExternalContentHandlers.ts#defaultHandleExternalFileContent`、`notifyIfFileNotAllowed`；`U/hooks/clipboard/pasteFiles.ts#pasteFiles`；`node_modules/@tldraw/utils/src/lib/media/media.ts#DEFAULT_SUPPORTED_MEDIA_TYPES` | 是（H1、H10）；权限/编码支持未核实 |
| F08 | SVG 导入 | 粘贴 SVG 文本或插入 SVG 文件 | 清理 SVG 后作为图像资产创建，保留尺寸 | `T/defaultExternalContentHandlers.ts#defaultHandleExternalSvgTextContent`、`maybeSanitizeSvgFile` | 是（H1、H10） |
| F09 | Excalidraw 剪贴板导入 | 粘贴 Excalidraw 格式内容 | 转成支持的 tldraw 形状；不是完整 .excalidraw 文件管理器 | `T/defaultExternalContentHandlers.ts#defaultHandleExternalExcalidrawContent`；`U/hooks/clipboard/putPastedContent.ts#putPastedExternalContent` | 是（H1） |
| F10 | URL 粘贴 | 将 URL 粘到空白画布 | 匹配服务时生成嵌入；其他 URL 生成书签卡片 | `T/defaultExternalContentHandlers.ts#defaultHandleExternalUrlContent` | 是（H1、H5）；外部抓取未核实 |
| F11 | 书签卡片 | 粘贴不自动嵌入的 URL | 显示可得到的标题、描述、图片等；失败给提示/回退 | `T/defaultExternalContentHandlers.ts#defaultHandleExternalUrlAsset`；`T/shapes/bookmark/BookmarkShapeUtil.tsx#BookmarkShapeUtil` | 是（H1）；跨域抓取未核实 |
| F12 | 图片替换 | 选一张图片 → 图片工具栏替换 | 用新文件替换媒体，保持形状身份，按替换逻辑处理尺寸/裁剪 | `U/context/actions.tsx#ActionsProvider(image-replace)`；`T/defaultExternalContentHandlers.ts#defaultHandleExternalFileReplaceContent` | 是（H7、H10）；系统选择器未核实 |
| F13 | 自由裁剪与移图 | 图片工具栏裁剪；双击/Enter 或 Ctrl 拖边的适用路径 | 进入 crop 状态；拖边改裁剪框、拖内容改变取景 | `U/components/Toolbar/DefaultImageToolbarContent.tsx#DefaultImageToolbarContent`；`T/tools/SelectTool/childStates/Crop/Crop.ts#Crop` | 是（H7） |
| F14 | 裁剪缩放滑块 | 进入裁剪 → 图像缩放 | 以滑块改变取景缩放，保持合法裁剪范围 | `U/components/Toolbar/DefaultImageToolbarContent.tsx#DefaultImageToolbarContent(handleZoomChange)` | 是（H7） |
| F15 | 裁剪比例 | 裁剪 → 比例菜单 | original、square、circle、landscape(4:3)、portrait(3:4)、wide(16:9) 六种 | `T/shapes/shared/crop.ts#ASPECT_RATIO_OPTIONS`；`U/components/Toolbar/DefaultImageToolbarContent.tsx#DefaultImageToolbarContent(handleAspectRatioChange)` | 是（H7） |
| F16 | 裁剪确认/取消 | 裁剪工具栏确认、Enter/Esc | 完成当前裁剪或退出/取消当前操作，焦点可回到画布 | `U/components/Toolbar/DefaultImageToolbarContent.tsx#DefaultImageToolbarContent(handleKeyDown)`；`T/tools/SelectTool/childStates/Crop/Crop.ts#Crop` | 是（H7） |
| F17 | 图片替代文本 | 图片工具栏 alt/文 → 输入文字 | 保存图片 altText，供屏幕阅读器及描述使用 | `U/components/Toolbar/DefaultImageToolbar.tsx#DefaultImageToolbar`；`U/components/Toolbar/DefaultImageToolbarContent.tsx#DefaultImageToolbarContent` | 是（H7）：自定义编辑器 |
| F18 | 动图播放 | 插入支持的动画图片；系统切换减少动态效果偏好 | 正常显示动画；减少动态效果时显示静态首帧；默认图像没有独立播放按钮 | `T/shapes/image/ImageShapeUtil.tsx#ImageShapeUtil` | 是（H1）；浏览器效果未核实 |
| F19 | 视频播放 | 插入视频，双击进入互动并使用视频控件 | 播放/暂停、时间进度等原生视频操作 | `T/shapes/video/VideoShapeUtil.tsx#VideoShapeUtil`、`VideoShape` | 是（H1）；编解码器未核实 |
| F20 | 视频替换 | 视频工具栏替换 | 重新选视频并替换对应资产 | `U/components/Toolbar/DefaultVideoToolbarContent.tsx#DefaultVideoToolbarContent`；`U/context/actions.tsx#ActionsProvider(video-replace)` | 是（H6、H10）；系统选择器未核实 |
| F21 | 视频替代文本 | 视频工具栏 alt | 编辑保存视频的 altText | `U/components/Toolbar/DefaultVideoToolbar.tsx#DefaultVideoToolbar`；`DefaultVideoToolbarContent.tsx#DefaultVideoToolbarContent`（同目录） | 是（H6） |
| F22 | 下载原媒体 | 图片/视频工具栏下载或右键转换组 → 下载原文件 | 下载原始资产；抓取失败可在新窗口打开 | `U/context/actions.tsx#ActionsProvider(download-original)`；`U/components/menu-items.tsx#DownloadOriginalMenuItem` | 部分（H4、H7）：普通路径保留，宿主桥下载分支只筛图片 |
| F23 | 复制为 SVG | 右键/编辑 → 复制为 → SVG | 将选择（无选择则本页）渲染为 SVG 写入剪贴板 | `U/context/actions.tsx#ActionsProvider(copy-as-svg)`；`U/components/menu-items.tsx#CopyAsMenuGroup` | 是（H4、H6）；系统权限未核实 |
| F24 | 复制为 PNG | 右键/编辑 → 复制为 → PNG；Mod+Shift+C | 将选择（无选择则本页）渲染为 PNG | `U/context/actions.tsx#ActionsProvider(copy-as-png)` | 部分（H4）：宿主桥改用本机写入；权限未核实 |
| F25 | 导出选择 SVG | 右键 → 导出为 SVG | 下载选择的 SVG，无选择时动作回退到本页内容 | `U/context/actions.tsx#ActionsProvider(export-as-svg)`；`U/components/menu-items.tsx#ConversionsMenuGroup` | 是（H4、H6）；下载效果未核实 |
| F26 | 导出选择 PNG | 同上 PNG | 下载所选内容的 PNG | `U/context/actions.tsx#ActionsProvider(export-as-png)` | 是（H4、H6）；下载效果未核实 |
| F27 | 导出整页 SVG | 主菜单 → 全部导出为 → SVG | 导出当前页全部形状，不限当前选择，不跨其他页 | `U/context/actions.tsx#ActionsProvider(export-all-as-svg)`；`U/components/MainMenu/DefaultMainMenuContent.tsx#ExportFileContentSubMenu` | 是（H4、H6、H9） |
| F28 | 导出整页 PNG | 同上 PNG | 导出当前页全部形状 | `U/context/actions.tsx#ActionsProvider(export-all-as-png)` | 是（H4、H6、H9） |
| F29 | 透明背景 | 导出子菜单 → 背景勾选项 | 切换 exportBackground；导出/复制遵循背景设置 | `U/context/actions.tsx#ActionsProvider(toggle-transparent)`；`U/components/menu-items.tsx#ToggleTransparentBgMenuItem` | 是（H4、H6） |
| F30 | 扁平化成图片 | 编辑/右键编辑 → 扁平化；Shift+F | 将选择转换为图像形状，新图被选中；替换前保留撤销点 | `U/context/actions.tsx#ActionsProvider(flatten-to-image)`；`U/hooks/useFlatten.ts#flattenShapesToImages` | 是（H4、H6） |
| F31 | 打印 | Mod+P | 按选择或页面内容生成打印结果；由浏览器打印流程承接 | `U/context/actions.tsx#ActionsProvider(print)`；`U/hooks/usePrint.ts#usePrint` | 是（H4）；新底座见「F31：打印（#212）」，正式应用的新编辑器见「#531」；真实打印机未核实；主菜单未默认放打印项 |
| F32 | 裁剪复位 | 正在裁剪图片时双击边界 | 恢复完整图像范围与未裁尺寸，并相应调整形状位置 | `T/shapes/image/ImageShapeUtil.tsx#ImageShapeUtil(onDoubleClickEdge)` | 是（H1、H7） |

## G. 嵌入

G05–G22 各自是一种服务。触发均为「主菜单 → 插入嵌入（Mod+I）→ 选择该服务 → 填匹配的 URL → 创建」。除 tldraw 的 `embedOnPaste: false` 外，各默认定义开启了 URL 自动嵌入。来源统一为 `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS` 中该行的 `type`；每行列出类型避免混淆。在线服务状态、登录、第三方页面策略及播放效果均未核实，不能据此宣称服务当前可访问。

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| G01 | 嵌入选择与 URL 校验 | 主菜单插入嵌入；Mod+I | 展示服务列表；无效 URL 不允许创建，可返回/取消 | `U/components/EmbedDialog.tsx#EmbedDialog`；`U/context/actions.tsx#ActionsProvider(insert-embed)` | 是（H4、H5、H6） |
| G02 | 互动和尺寸限制 | 双击嵌入后互动，拖动允许的边框 | iframe 获得互动；每种定义决定可缩放、比例、最小尺寸及权限 | `T/shapes/embed/EmbedShapeUtil.tsx#EmbedShapeUtil(canEdit/canResize/onResize/component)` | 是（H5）；外部页面未核实 |
| G03 | 嵌入转书签 | 选嵌入 → 编辑/右键编辑 → 转书签 | 以原 URL 创建书签；异步失败回退该操作 | `U/context/actions.tsx#ActionsProvider(convert-to-bookmark)`；`U/components/menu-items.tsx#ConvertToBookmarkMenuItem` | 是（H4、H5）；外部抓取未核实 |
| G04 | 书签转嵌入 | 选可识别服务的书签 → 转嵌入 | 以该服务尺寸创建嵌入，保留原位置/旋转关系 | `U/context/actions.tsx#ActionsProvider(convert-to-embed)`；`U/components/menu-items.tsx#ConvertToEmbedMenuItem` | 是（H4、H5） |
| G05 | tldraw | 嵌入对话框选 tldraw | 匹配网址转成 tldraw iframe；不靠普通粘贴自动嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(tldraw)` | 是（H5）；在线效果未核实 |
| G06 | Figma | 嵌入对话框选 Figma/粘贴匹配 URL | 创建 Figma 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(figma)` | 是（H5）；在线效果未核实 |
| G07 | Canva | 同上选 Canva | 创建 Canva 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(canva)` | 是（H5）；在线效果未核实 |
| G08 | Google Maps | 同上选 Google Maps | 创建地图嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(google_maps)` | 是（H5）；在线效果未核实 |
| G09 | Val Town | 同上选 Val Town | 创建 Val Town 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(val_town)` | 有意差异：新界面不再列出、新贴的地址变书签，画板上已有的照旧显示（#443，用户 2026-12-08 定） |
| G10 | CodeSandbox | 同上选 CodeSandbox | 创建沙盒嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(codesandbox)` | 是（H5）；在线效果未核实 |
| G11 | Codepen | 同上选 Codepen | 创建 Codepen 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(codepen)` | 是（H5）；在线效果未核实 |
| G12 | Scratch | 同上选 Scratch | 创建 Scratch 嵌入；定义不允许普通调整尺寸 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(scratch)` | 是（H5）；在线效果未核实 |
| G13 | YouTube | 同上选 YouTube | 创建锁定比例的视频嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(youtube)` | 是（H5）；在线效果未核实 |
| G14 | Google Calendar | 同上选 Google Calendar | 创建日历嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(google_calendar)` | 是（H5）；在线效果未核实 |
| G15 | Google Slides | 同上选 Google Slides | 创建演示文稿嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(google_slides)` | 是（H5）；在线效果未核实 |
| G16 | GitHub Gist | 同上选 GitHub Gist | 创建 Gist 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(github_gist)` | 是（H5）；在线效果未核实 |
| G17 | Replit | 同上选 Replit | 创建 Replit 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(replit)` | 是（H5）；在线效果未核实 |
| G18 | Felt | 同上选 Felt | 创建 Felt 地图嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(felt)` | 是（H5）；在线效果未核实 |
| G19 | Spotify | 同上选 Spotify | 创建 Spotify 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(spotify)` | 是（H5）；在线效果未核实 |
| G20 | Vimeo | 同上选 Vimeo | 创建锁定比例的视频嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(vimeo)` | 是（H5）；在线效果未核实 |
| G21 | Observable | 同上选 Observable | 创建 Observable 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(observable)` | 是（H5）；在线效果未核实 |
| G22 | Desmos | 同上选 Desmos | 创建 Desmos 嵌入 | `T/defaultEmbedDefinitions.ts#DEFAULT_EMBED_DEFINITIONS(desmos)` | 是（H5）；在线效果未核实 |
| G23 | 粘贴 iframe 嵌入代码 | 将含 HTTP(S) iframe 的 HTML 或纯文本代码粘到画布 | 取 src 和宽高创建嵌入；非服务列表 URL 使用原 URL 和未知嵌入的 sandbox 默认值，不等于任意 HTML 原样执行 | `U/hooks/useClipboardEvents.ts#extractIframeFromHtml`、`handleClipboardThings`；`T/defaultExternalContentHandlers.ts#defaultHandleExternalEmbedContent`；`T/shapes/embed/EmbedShapeUtil.tsx#EmbedShapeUtil(component)` | 是（H1、H5）；外站策略/权限效果未核实 |

## H. 视口、导航、偏好与多语言

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| H01 | 临时平移与惯性 | 空格拖动/中键拖动；手形拖动后松开 | 不换作品位置地浏览画布；支持对应输入的惯性路径 | `E/hooks/useCanvasEvents.ts#useCanvasEvents`；`E/editor/Editor.ts#Editor`；`T/tools/HandTool/childStates/Dragging.ts#Dragging` | 是（H1）；触控硬件手感未核实 |
| H02 | 滚轮/触控板手势 | 滚轮、双指滚动、捏合 | 按设备模式平移或以指针为中心缩放 | `E/hooks/useGestureEvents.ts#useGestureEvents`；`E/editor/Editor.ts#Editor` | 是（H1、H8）；硬件未核实 |
| H03 | 放大 | 缩放菜单/视图菜单；= 或 Mod+= | 以视口中心放大 | `U/context/actions.tsx#ActionsProvider(zoom-in)` | 是（H4、H6） |
| H04 | 缩小 | 同上；- 或 Mod+- | 以视口中心缩小 | `U/context/actions.tsx#ActionsProvider(zoom-out)` | 是（H4、H6） |
| H05 | 指针位置放大/缩小 | 上述放大/缩小组合加 Shift | 以指针屏幕位置缩放 | `U/context/actions.tsx#ActionsProvider(zoom-in-on-cursor/zoom-out-on-cursor)` | 是（H4） |
| H06 | 恢复 100% | 缩放/视图菜单；Shift+0；双击缩放百分比按钮 | 重置缩放比例 | `U/context/actions.tsx#ActionsProvider(zoom-to-100)`；`U/components/ZoomMenu/DefaultZoomMenu.tsx#ZoomTriggerButton(handleDoubleClick)` | 是（H4、H6） |
| H07 | 适合全部内容 | 缩放/视图菜单；Shift+1 | 当前页全部内容进入视口 | `U/context/actions.tsx#ActionsProvider(zoom-to-fit)` | 是（H4、H6） |
| H08 | 适合所选 | 缩放/视图菜单；Shift+2 | 将选择范围放入视口 | `U/context/actions.tsx#ActionsProvider(zoom-to-selection)` | 是（H4、H6） |
| H09 | 缩放工具 | 按 Z；单击或拖框；Alt 反向 | 点击缩放或缩放到框选区域，结束回原工具 | `U/context/actions.tsx#ActionsProvider(select-zoom-tool)`；`T/tools/ZoomTool/childStates/ZoomBrushing.ts#ZoomBrushing` | 是（H1、H4） |
| H10 | 快速缩放概览 | Shift+Z/缩放工具中按 Shift，移动指针后释放 | 临时展示全局；释放返回原视口或移到新的区域 | `T/tools/ZoomTool/childStates/ZoomQuick.ts#ZoomQuick` | 是（H1、H4） 2026-11-25 运行中的旧版按上述方式未能触发（步骤见 #85），新版暂不实现；用户 2026-12-09 在试用验收页上定先不做（#586）。 |
| H11 | 小地图 | 导航面板展开小地图；点击/拖动/双击、滚轮；Shift 拖动 | 显示内容概览；双击将目标置中，Shift 拖动锁定单轴，滚轮沿用画布导航规则；可折叠 | `U/components/NavigationPanel/DefaultNavigationPanel.tsx#DefaultNavigationPanel`；`U/components/Minimap/DefaultMinimap.tsx#DefaultMinimap`；`U/components/Minimap/MinimapManager.ts#MinimapManager(minimapScreenPointToPagePoint)` | 是（H6）；小窗口按断点隐藏 |
| H12 | 返回内容 | 平移到作品全在视口外 → 返回内容按钮 | 回到选择或当前页内容，缩放不过度放大 | `U/context/actions.tsx#ActionsProvider(back-to-content)`；`U/components/HelperButtons/DefaultHelperButtons.tsx#DefaultHelperButtons` | 是（H4、H6） |
| H13 | 吸附偏好 | 主菜单 → 偏好 → 吸附 | 保存 isSnapMode，影响直接变换 | `U/components/MainMenu/DefaultMainMenuContent.tsx#PreferencesGroup`；`U/context/actions.tsx#ActionsProvider(toggle-snap-mode)` | 是（H4、H6、H8） |
| H14 | 网格模式 | 偏好 → 网格；Mod+' | 显示/隐藏网格并参与网格吸附 | `U/context/actions.tsx#ActionsProvider(toggle-grid)` | 是（H4、H6） |
| H15 | 环绕选择偏好 | 偏好 → 环绕选择 | 保存 isWrapMode，框选默认采用完全包含 | `U/context/actions.tsx#ActionsProvider(toggle-wrap-mode)`；`T/tools/SelectTool/childStates/Brushing.ts#Brushing` | 是（H4、H6、H8） |
| H16 | 专注模式 | 偏好 → 专注；Mod+. | 切换 isFocusMode，收起相关界面并清理对话框/提示 | `U/context/actions.tsx#ActionsProvider(toggle-focus-mode)`；`U/TldrawUi.tsx#TldrawUi` | 部分（H6）：默认 UI 路径保留，自定义界面是否全部隐藏未核实 |
| H17 | 边缘滚动 | 偏好 → 边缘滚动，拖动到视口边缘 | 打开/关闭边缘自动平移 | `U/context/actions.tsx#ActionsProvider(toggle-edge-scrolling)`；`T/tools/SelectTool/childStates/Brushing.ts#Brushing(onTick)` | 是（H4、H6、H8） |
| H18 | 动态尺寸 | 偏好 → 动态尺寸 | 新建对象尺寸随当前缩放调整，维持屏幕上的可用大小 | `U/context/actions.tsx#ActionsProvider(toggle-dynamic-size-mode)`；`E/editor/Editor.ts#Editor(getResizeScaleFactor)` | 是（H4、H6、H8） |
| H19 | 默认粘贴位置 | 偏好 → 在鼠标处粘贴 | 切换指针处/视口中心，临时快捷键见 F04/F05 | `U/context/actions.tsx#ActionsProvider(toggle-paste-at-cursor)` | 是（H4、H6、H8） |
| H20 | 输入设备模式 | 偏好 → 输入设备 → 自动/触控板/鼠标 | null、trackpad、mouse 三档；改变滚轮行为 | `U/components/InputModeMenu.tsx#InputModeMenu` | 是（H6、H8） |
| H21 | 反转缩放方向 | 偏好 → 输入设备 → 反转缩放 | 反转滚轮缩放方向；不适用的模式禁用入口 | `U/components/InputModeMenu.tsx#InputModeMenu`；`U/components/menu-items.tsx#ToggleInvertZoomItem`；`U/context/actions.tsx#ActionsProvider(toggle-invert-zoom)` | 是（H6、H8） |
| H22 | 浅色/深色/跟随系统 | 偏好 → 主题；Mod+/ 切换浅深 | 三种配色偏好；画布、形状色板随模式适配 | `U/components/ColorSchemeMenu.tsx#ColorSchemeMenu`；`U/context/actions.tsx#ActionsProvider(toggle-dark-mode)` | 是（H6、H8） |
| H23 | 减少动画 | 偏好 → 无障碍 → 减少动态效果 | animationSpeed 在 0/1 切换，减弱视口等动画 | `U/context/actions.tsx#ActionsProvider(toggle-reduce-motion)`；`U/components/AccessibilityMenu.tsx#AccessibilityMenu` | 是（H6、H8） |
| H24 | 开关快捷键 | 偏好 → 无障碍 → 快捷键 | 普通快捷动作停止/恢复；必需无障碍动作仍保留 | `U/context/actions.tsx#ActionsProvider(toggle-keyboard-shortcuts)`；`U/hooks/useKeyboardShortcuts.ts#useKeyboardShortcuts` | 是（H6、H8） |
| H25 | 增强无障碍模式 | 偏好 → 无障碍 → 增强模式 | 启用 enhancedA11yMode，样式标题等增强说明出现 | `U/context/actions.tsx#ActionsProvider(enhanced-a11y-mode)`；`U/components/StylePanel/DefaultStylePanelContent.tsx` | 部分（H3、H6、H8）：选择态样式面板仍隐藏 |
| H26 | 快捷键说明 | 主菜单/帮助 → 快捷键；Mod+Alt+/ | 按工具、编辑、视口、变换、文字、无障碍分组展示；工具快捷键按覆盖结果显示 | `U/components/KeyboardShortcutsDialog/DefaultKeyboardShortcutsDialogContent.tsx#DefaultKeyboardShortcutsDialogContent`；`U/context/actions.tsx#ActionsProvider(open-kbd-shortcuts)` | 是（H4、H6） |
| H27 | 界面语言 | 主菜单/帮助 → 语言列表 | 切换下面列出的 49 个 locale；当前项勾选，用户内容不被翻译 | `U/components/LanguageMenu.tsx#LanguageMenu`；`S/translations/languages.ts#LANGUAGES` | 是（H6、H8）；各翻译及 RTL 外观未核实 |
| H28 | 退出手写笔模式 | 检测到笔模式后的辅助按钮 | 清除 isPenMode，恢复普通输入方式 | `U/context/actions.tsx#ActionsProvider(exit-pen-mode)`；`U/components/HelperButtons/DefaultHelperButtons.tsx#DefaultHelperButtons` | 是（H1、H6）；笔设备未核实 |
| H29 | 响应式菜单与溢出 | 缩窄窗口/打开更多工具 | 导航、样式、工具与排列按断点收纳，功能不因窄窗静默丢失 | `U/components/Toolbar/DefaultToolbar.tsx#DefaultToolbar`；`U/components/NavigationPanel/DefaultNavigationPanel.tsx#DefaultNavigationPanel`；`U/components/StylePanel/DefaultStylePanel.tsx#DefaultStylePanel` | 部分（H2、H3、H6）：工具栏和样式面板有改写；窄窗未核实 |
| H30 | 手形连续点击缩放 | 手形工具下双击/三击/四击 | 双击在指针处放大，三击缩小；四击在 100% 时适合全部，否则重置 100% | `T/tools/HandTool/HandTool.ts#HandTool(onDoubleClick/onTripleClick/onQuadrupleClick)` | 是（H1） |

H27 的全部 locale：`id, ms, ca, cs, da, de, en, es, tl, fr, gl, hr, it, hu, nl, no, pl, pt-br, pt-pt, ro, sl, so, fi, sv, vi, tr, el, ru, uk, he, ur, ar, fa, ne, mr, hi-in, bn, pa, gu-in, ta, te, kn, ml, th, km-kh, ko-kr, ja, zh-cn, zh-tw`。切换语言的能力计 1 条，49 种选项都在覆盖范围。

## I. 无障碍与键盘交互

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| I01 | 跳到画布内容 | Tab 到跳转按钮后 Enter | 选中阅读顺序的第一个对象，必要时将其带入视口 | `U/components/A11y.tsx#SkipToMainContent` | 是（H1、H6）；读屏器未核实 |
| I02 | 顺序选择对象 | 已选对象后 Tab/Shift+Tab | 按阅读顺序选择下一/上一对象 | `T/tools/SelectTool/childStates/Idle.ts#Idle(onKeyUp/onKeyRepeat)` | 是（H1） |
| I03 | 按方向选择对象 | Mod+方向键 | 选择对应方向的相邻对象 | `T/tools/SelectTool/childStates/Idle.ts#Idle(onKeyDown)` | 是（H1） |
| I04 | 选择父/子对象 | Mod+Shift+上/下 | 进入第一个子形状或回到父形状 | `T/tools/SelectTool/childStates/Idle.ts#Idle(onKeyDown)` | 是（H1） |
| I05 | 键盘进入样式或媒体栏 | 选形状后 Mod+Enter | 焦点移到样式面板首按钮；单图片/视频移到对应上下文工具栏 | `U/context/actions.tsx#ActionsProvider(adjust-shape-styles)` | 部分（H3、H7）：选择态无样式面板，普通形状没有目标按钮 |
| I06 | 键盘打开右键菜单 | 选形状后 Mod+Shift+Enter | 在选择中心调出右键菜单 | `U/context/actions.tsx#ActionsProvider(a11y-open-context-menu)` | 是（H4、H6） |
| I07 | 读出选择变化 | 用键盘/指针更换选择 | live region 播报类型、序号、数量及文字/替代文本描述 | `U/components/A11y.tsx#DefaultA11yAnnouncer`、`generateShapeAnnouncementMessage`、`useSelectedShapesAnnouncer` | 是（H1、H6）；真实读屏效果未核实 |
| I08 | 重复播报 | 已选对象后 Alt+R | 重新宣布当前选择信息 | `U/context/actions.tsx#ActionsProvider(a11y-repeat-shape-announce)` | 是（H4）；真实读屏效果未核实 |
| I09 | 模拟按下指针 | 按住逗号，再释放 | 在当前指针处派发 pointer_down/up，可配合工具进行操作 | `U/hooks/useKeyboardShortcuts.ts#useKeyboardShortcuts` | 是（H1） |
| I10 | 键盘平移视口 | 空格+方向键 | 移动画布视口而非移动选择 | `E/editor/Editor.ts#Editor`；`U/components/KeyboardShortcutsDialog/DefaultKeyboardShortcutsDialogContent.tsx#DefaultKeyboardShortcutsDialogContent(a11y-pan-camera)` | 是（H1） |
| I11 | 菜单与控件键盘可达 | Tab/方向键/Enter/Esc 操作菜单、工具栏和对话框 | 焦点可导航，禁用项不可触发，菜单/对话框有对应标签与角色 | `U/components/primitives/TldrawUiToolbar.tsx#TldrawUiToolbar`；`U/components/primitives/TldrawUiDropdownMenu.tsx`；`U/components/primitives/TldrawUiDialog.tsx` | 部分（H2、H3、H6、H7）：默认控件继承，改写部分需独立实机验收 |
| I12 | 输入场景不误触画布快捷键 | 正在输入文字、输入法组合、表单编辑或菜单开启时按字母键 | 不应把文本输入当成切换工具；原生复制剪切粘贴另走剪贴板事件 | `U/hooks/useKeyboardShortcuts.ts#shouldSkipEvent`、`areShortcutsDisabled`；`U/hooks/useClipboardEvents.ts#useNativeClipboardEvents` | 是（H1、H4） |

## J. 页面管理（按产品约定不提供）

这是默认编辑器真实存在、但 ADR 0003 明确排除的能力。不得把它们记成新编辑器遗漏，也不得据此重新开放 hiCanvas 页管理。全部露出「否」依据 H9；页面区别于 hiCanvas 画板，后者由另一张功能清单覆盖。

| 编号 | 名称 | 用户怎么触发（默认编辑器） | 预期行为（默认编辑器） | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| J01 | 页面列表与切换 | 点页面名，选另一页 | 切换编辑页并展示当前页标记 | `U/components/PageMenu/DefaultPageMenu.tsx#DefaultPageMenu` | 否（H9）；按产品约定不提供 |
| J02 | 新建页 | 页面列表 → 新建 | 按数量上限新建页并切换 | `U/components/PageMenu/DefaultPageMenu.tsx#DefaultPageMenu(handleCreatePage)` | 否（H9）；按产品约定不提供 |
| J03 | 重命名页 | 双击页名或页菜单重命名 | 行内编辑名称，完成/取消有相应处理 | `U/components/PageMenu/DefaultPageMenu.tsx#DefaultPageMenu(startRenamingPage)`；`PageItemInput.tsx#PageItemInput`（同目录） | 否（H9）；按产品约定不提供 |
| J04 | 复制页 | 页菜单 → 复制 | 复制页与其内容 | `U/components/PageMenu/PageItemSubmenu.tsx#PageItemSubmenu(onDuplicate)` | 否（H9）；按产品约定不提供 |
| J05 | 删除页 | 页菜单 → 删除 | 删除该页；受最后一页等条件限制 | `U/components/PageMenu/PageItemSubmenu.tsx#PageItemSubmenu(onDelete)` | 否（H9）；按产品约定不提供 |
| J06 | 页面排序 | 拖动页行手柄或页菜单上/下移 | 调整页面顺序 | `U/components/PageMenu/DefaultPageMenu.tsx#DefaultPageMenu`；`PageItemSubmenu.tsx#PageItemSubmenu`（同目录） | 否（H9）；按产品约定不提供 |
| J07 | 移动选择到页 | 右键 → 移到页 → 已有页/新页 | 将选择转移到目标页 | `U/components/menu-items.tsx#MoveToPageMenu`；`U/context/actions.tsx#ActionsProvider(move-to-new-page)` | 否（H9、H4）；按产品约定不提供 |
| J08 | 上/下一页快捷键 | Alt+左/上、Alt+右/下 | 切到前后页；末页有内容时「下一页」可新建页 | `U/context/actions.tsx#ActionsProvider(change-page-prev/change-page-next)` | 否（H9、H4）；按产品约定不提供 |
| J09 | 页面列表尺寸与滚动 | 拖列表底部尺寸柄、滚动列表 | 列表高度持久化并适配大量页面 | `U/components/PageMenu/DefaultPageMenu.tsx#DefaultPageMenu`、`readSavedPageMenuListHeight` | 否（H9）；按产品约定不提供 |

## K. 需要协作连接或许可条件的可见能力

多人能力仅在接入 collaboration store/presence 时出现；裸的默认本机 Tldraw 不自动带来多人服务。hiCanvas 的 HTTP 版本冲突保护/MCP 更新不等同于 tldraw presence。

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| K01 | 人员头像和名单 | 有协作连接时打开人员面板 | 显示在线人员、姓名/颜色及连接状态 | `U/components/SharePanel/DefaultPeopleMenu.tsx#DefaultPeopleMenu`；`U/hooks/useCollaborationStatus.ts#useShowCollaborationUi` | 否（H1、H6）：无 collaboration store，SharePanel 为空 |
| K02 | 编辑自己的姓名/颜色 | 人员面板中的个人信息区 | 修改个人显示名与光标颜色 | `U/components/SharePanel/DefaultPeopleMenuContent.tsx#DefaultPeopleMenuContent`；`U/components/SharePanel/DefaultUserPresenceEditor.tsx#DefaultUserPresenceEditor` | 否（H1、H6） |
| K03 | 查看/跟随他人视角 | 人员名单单击定位；双击/跟随按钮；停止跟随 | 跳到对方视口或持续跟随，可退出 | `U/components/SharePanel/DefaultPeopleMenuItem.tsx#DefaultPeopleMenuItem`；`U/context/actions.tsx#ActionsProvider(stop-following)` | 否（H1、H6） |
| K04 | 他人光标/选择与光标聊天 | 协作连接后；桌面按 / 或右键光标聊天 | 显示 presence，输入临时聊天；触屏不打开聊天动作 | `U/context/actions.tsx#ActionsProvider(open-cursor-chat)`；`U/components/menu-items.tsx#CursorChatItem`；`T/overlays/CollaboratorCursorOverlayUtil.ts#CollaboratorCursorOverlayUtil` | 否（H1、H6） |
| K05 | 许可入口/品牌提示 | 满足 SDK 对应许可状态时看画布角落 | SDK 显示对应许可/品牌入口，点击按许可组件行为跳转 | `E/license/Watermark.tsx#Watermark` | 部分（H11）：本基线隐藏未许可入口，SDK 校验保留；许可状态未核实 |

## L. 默认界面能打开的调试功能（条件项）

这些不是仅存在于编程 API：偏好菜单确实能开启 Debug 菜单。它们属于开发诊断，替换编辑器时单列决策，不与普通创作工具混算；本次没有实际执行重置、造错或造数据。

| 编号 | 名称 | 用户怎么触发 | 预期行为 | 来源（文件与符号） | hiCanvas 当前露出 |
| --- | --- | --- | --- | --- | --- |
| L01 | 调试模式 | 偏好 → Debug mode | 显示/隐藏调试面板 | `U/context/actions.tsx#ActionsProvider(toggle-debug-mode)`；`U/components/DefaultDebugPanel.tsx#DefaultDebugPanel` | 是（H4、H6） |
| L02 | JSON 复制 | 开调试后 → 复制为 → JSON | 将选择/当前页的 JSON 内容写剪贴板 | `U/components/menu-items.tsx#CopyAsMenuGroup`；`U/context/actions.tsx#ActionsProvider(copy-as-json)` | 是（H4、H6）；系统权限未核实 |
| L03 | 诊断动作 | Debug → Hard reset / Show toast / Show dialog / Create 100 shapes / Count shapes / Throw error | 分别重置本地编辑器、展示提示/对话框、创建测试形状、统计节点、触发错误；每个按钮独立条件验收 | `U/components/DebugMenu/DefaultDebugMenuContent.tsx#DefaultDebugMenuContent`、`createNShapes` | 是（H6）；未执行破坏性诊断 |
| L04 | 调试/功能标志 | Debug → Debug flags / Feature flags | 枚举当前标志并切换，不把未启用实验行为当成默认创作能力 | `U/components/DebugMenu/DefaultDebugMenuContent.tsx#DebugFlags`、`FeatureFlags`、`DebugFlagToggle` | 是（H6）；未核实各实验标志效果 |

## 只给程序员的接口（不作为验收项）

`T/defaultShapeUtils.ts#defaultShapeUtils`、`T/defaultShapeTools.ts#defaultShapeTools`、`T/defaultTools.ts#defaultTools` 提供扩展注册；`E/editor/Editor.ts#Editor` 提供形状、相机、历史、导出等调用；store/schema/migrations/persistence 提供数据基础；`T/Tldraw.tsx#Tldraw` 与 `U/overrides.ts#TLUiOverrides` 支持替换组件、主题、资源和动作。服务端同步、资产存储及许可参数由宿主接入。这里仅说明扩展面，不把 API 方法数量当成用户功能数量，也不把 `.tldr` 文件打开/保存、云端共享链接、PDF/PPTX 原生导出推断为默认 UI 已有入口。

## 覆盖说明与验收边界

已读入口：工具与形状注册三表、`useTools`；`ActionsProvider` 全动作表、`useKeyboardShortcuts`、默认快捷键对话框；默认主/右键/排列/缩放/帮助菜单及 `menu-items` 的条件分支；默认样式面板与 `STYLES`、几何枚举；选择/移动/缩放/旋转/框选/自由选择/裁剪/快速缩放状态；箭头绑定、线顶点、画框、便签、媒体形状；富文本默认扩展、文字区、浮动栏及 Tiptap 扩展；默认外部内容处理、剪贴板、嵌入定义与对话框；导航、输入设备、配色、语言、无障碍播报、页面、人员与调试入口。hiCanvas 对照入口见 H1–H12。

覆盖 ActionsProvider 中有默认菜单或键盘入口的动作；`open-embed-link` 仅注册而未被默认菜单/快捷键引用，不单列为可触发功能，`select-none` 的用户结果归 B01。

每类数量和「未核实」条目索引在下方汇总；「未核实」描述的是尚未实测的环境效果，不表示靠记忆填入条目。全部交互均尚未在本轮实际点击；即使行中没有额外标注，也不能报告为实机通过。

| 类别 | 条目数 | 其中额外标注「未核实」的编号 |
| --- | ---: | --- |
| A 工具、形状与创建 | 39 | A03、A12 |
| B 选择、直接变换与容器 | 36 | B30、B34、B35 |
| C 排列、层级与吸附 | 23 | 无 |
| D 样式选项 | 17 | 无 |
| E 连接线、标签与文字 | 23 | E02、E19 |
| F 剪贴板、导入、媒体与导出 | 32 | F01、F02、F03、F04、F05、F07、F10、F11、F12、F18、F19、F20、F23、F24、F25、F26、F31 |
| G 嵌入 | 23 | G02、G03、G05、G06、G07、G08、G09、G10、G11、G12、G13、G14、G15、G16、G17、G18、G19、G20、G21、G22、G23 |
| H 视口、偏好与语言 | 30 | H01、H02、H16、H27、H28、H29 |
| I 无障碍与键盘 | 12 | I01、I07、I08 |
| J 页面（产品排除） | 9 | 无 |
| K 协作/许可条件项 | 5 | K05 |
| L 调试条件项 | 4 | L02、L04 |

合计 **253 条**；其中 A–I 普通创作/操作能力 235 条，J 产品排除 9 条，K/L 条件项 9 条。静态露出为「是」209 条、「部分」31 条、「否」13 条；57 条额外标注了环境或交互效果「未核实」。这些计数不包含 H1–H12 证据编号和程序员接口段。

后续默认编辑器验收：在隔离合成画板中按 A–I 操作 → 对照每行预期；J 确认按产品约定缺席；K/L 按是否提供协作/诊断能力决定测项；嵌入只在明确允许联网且有测试资源时检查。hiCanvas 现有缺口（H3 样式、A 键、协作面板等）应由主控在重构验收时明确保留或补齐，不能将此盘点当成用户已经批准的改动。

## 与旧版的有意差异

网格（#171，淡入由#180补齐）：四层低视角淡入已对齐，原粗层有意差异取消。各层使用独立DESIGN令牌和同一线性钳制公式；永久公开渲染探针对照隔离旧版26个实际视角、104项计算透明度，逐层误差上限0.01，包含14个归纳时预留的核对视角。会话偏好仍由宿主公开接口持有，未接正式菜单；点色、固定屏幕半径及四层固定SVG图案不变，避免逐点创建节点。真实设备视觉仍需集中确认。

| 编号 | 差异 | 原因 | 工单 |
| --- | --- | --- | --- |
| A11 | 消退采用1200ms等待、每16.7ms收一点、整批最多500ms的确定性近似，保留串行收短及收短期间恒宽恒色；不宣称精确缓动一致。 | 59组旧版黑盒观察确认行为与有限时序样本，精确曲线未知；主控批准近似。 | #131 |
| A11 | 最多32段，每段1024点；超限淘汰最老完成段或隔点降采样保留首尾。简单圆头折线不复刻旧版轮廓平滑及新末端约16px滞后。 | 上限用于有界内存，属于明确新增规则；旧版L37末端像素与公开点投影不一致，失败样本保留，不放宽阈值冒充复刻。 | #131 |
| I（菜单Esc） | 打开着的菜单按Esc仅关闭菜单，画布选择保持；旧版同一输入还会清选择。 | 保持现有菜单保护契约；旧版同时清选择的两个独立处理器因果未知。普通按钮/链接/关闭触发器Esc继续保护，工具栏Esc才执行画布取消并请求回焦。 | #209 |
| A04 | 尾迹寿命、尖尾和缓动使用有界点列、100ms收短及圆头折线近似，不宣称精确复刻。 | 123组原生观察确认12px、收短/末点/收尾，精确曲线与寿命未知；颜色另以白底截图合成像素对照。 | #130 |
| A04 | Mod统一为Command或Ctrl，不复制macOS单按Control时按下就删且后续输入状态异常的观察现象。 | 旧版三次重复观察不能定位原因，不能推断撤销历史损坏；按新底座统一输入契约处理。 | #130 |
| A04 | 失焦或pointer_cancel统一取消未提交擦除，保留作品及原选区，不增加撤销。 | 旧版只做过离屏焦点模拟，没有可信真实系统失焦/pointer_cancel读数；新实现遵循统一取消契约。 | #130 |
| B25、B26（通用编辑器差异） | 删除后撤销恢复作品及绑定，通常不恢复删除前选区；复制事务的选区跟随继续保留。 | 会话选区不进入文档历史；选择工具删除也如此。本次#130观察发现旧版擦除撤销会恢复原选区，记录为全编辑器差异，不新增橡皮专有选择历史。 | #130观察发现，ADR0010 |
| 通用几何（选择框、吸附、居中） | 旋转椭圆的可见边界用解析计算，比旧版的多边形近似略大；80×60椭圆旋转45°参与两图联合居中时，平移量约差0.18个世界单位。 | 全部操作复用同一几何来源，不在导入器追加凑旧读数的修正。 | #176发现，通用几何口径 |
| F07、F19 | 打开画板和新导入视频均不自动播放；同一时刻只播一个视频，其余保留当前帧。存档playing/autoplay不起播、不改旧存档；人、MCP与AI新建视频的两个默认值都为false。播放与进度只在会话，不进撤销。 | 用户 2026-11-26 决定；有意改变旧版批量导入后全部自动静音循环播放的行为。 | #186 |
| B30 | 先按住 Command 再按画框手柄可直接裁框，并同时翻转对象吸附、绕过网格。 | 保留已验收的手柄优先入口；旧版此时清空选择且不进入缩放。 | #135 |
| B36、B31 | 单轴双击适配修正旧版的位移和撤销不完整；锁定子项也保持画布位置。 | `fit-left` 实测旧版子项 x 从 -30/220 变10/260，框原点不动，一次撤销只恢复框宽；新底座整个动作一次事务。 | #135 |
| B09 | 松开Alt在该按键输入帧立即切回原件移动；旧版原生采样的松键首帧仍显示副本，下一指针帧或松手才完成切回。 | 统一逐帧输入，避免旧副本短暂残留；位置、最终选择、一次撤销及后续复制偏移保持一致。 | #125 |
| C20、C21、H13 | 提示线复用既有 error 色（#c2410c）、1 CSS px brush 线宽及 xs 锚点；Command 释放时在静止指针上立即恢复偏好。偏好由宿主会话持有，经公开接口读写，本单无设置界面。 | 旧版129组离屏原生记录确认红细线、叉形锚点和中点刻度，精确色值/线宽未知；按主控审定复用令牌。旧版 keyUp 后公开修饰键状态等待下一次指针移动才恢复，新底座按按键生命周期立即重算。 | #128 |
| C23、E23 | 控制点吸附用8 CSS px半径，默认关闭、Ctrl临时反转；连续点选仅替换初始种子，后续近点也追加，种子接段使用精确指针位置，不保留旧版约0.1px偏移。 | 旧版三点线距首点(7,3)吸点、(8,3)吸段，阈值只定位在7.62–8.54px区间；连续点选距末点3–32px均追加。不提前引入#128总框架。 | #134 |
| E22 | 端点双击独立切none/arrow。 | 按清单实现；旧版原生与显式CDP观察中进入文字编辑，没有可靠正例，不宣称旧版无此功能，留集中体验确认。标签拖动的旧版正例见 #281。 | #134 |
| C14/C15 | 旋转组镜像按每个后代的页面朝向反射；旧版的结果见 #75 观察记录 | 旧版递归处理父组角度时，部分后代朝向没有正确反射；新实现围绕共同选择外框统一镜像 | [#75](https://github.com/solosvip/hiCanvas/issues/75) |
| A03/A10/A36 | 活动笔画按 Esc 整条丢弃、不提交、不增加撤销；松手后 Esc 保留已完成笔画。旧版「按下→移动→Esc→松开」留下 `isComplete=false` 的半成品，撤销一次才消失。追加直线时只丢弃当前未提交的接段，保留先前完成的部分。 | 主控 2026-11-26 审定；沿用 ADR 0010 的逐手势事务，避免半成品残留。 | #129 |
| F11 | 书签预览图加载失败时显示无图卡片，保留标题和网址；旧版保留破图及替代文字。 | 避免破图文字覆盖卡片；2026-11-25 主控审定。 | #83 |
| F11 | 新底座取得合格预览图和图标后保存为本画板资源。判断依据是当前保存的尺寸：300×46 的卡在保存预览图的同一事务内变成 300×320，一次撤销还原。已有其他尺寸不动，之后清图不自动缩小。 | 旧版 A01 合成网页返回 HTTP 200 并声明预览图、图标；旧版没有请求候选，用网页地址作为图片地址，解码为 0×0，记录为 300×320。A01–A10 未测到正常有图尺寸、取图优先级或图标后备。新版规则为 2026-11-27 主控审定的行为改进。 | #204 |
| F14 | 缩放滑块明确标示 100%–300%，在两端之间线性变化；旧版中点映射非线性。 | 保留旧版测得的完整图像与三倍端点，让百分比直接对应放大倍数。 | #139 |
| F16 | 松手立即保存一次裁剪；Esc 撤掉当前未保存手势，空闲时退出并保留已保存裁剪。 | 遵循新引擎的逐手势事务；旧版空闲时 Esc 会撤销进入裁剪以来的全部改动。 | #139 |
| F12 | 新编辑预览中的图片替换保留身份、画框、镜像和描述，按新原图重新居中；不沿用旧取景。旧版隔离原生选择器补测：240×180外框、原裁剪(.2,.1)–(.8,.9)，换160×320后(.2,.3875)–(.8,.6125)，换4096×256后(.486111,.333333)–(.513889,.666667)。 | #137补齐旧版实际读数后，主控审定继续保留#139的新图居中算法，不逐值沿用旧裁剪。 | #139、#137 |
| G05 tldraw | `www.tldraw.com.example.invalid` 不识别为嵌入服务。 | 精确主机名；旧版本轮会误识别。 | #202安全差异 |
| G07 Canva | `www.canva.com.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G08 Google Maps | `www.google.com.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G09 Val Town | `www.val.town.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G10 CodeSandbox | `codesandbox.io.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G14 Google Calendar | `calendar.google.com.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G15 Google Slides | `docs.google.com.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G16 GitHub Gist | `gist.github.com.example.invalid` 不识别为嵌入服务。 | 精确主机名；合法整份Gist经#220固定随机来源包装加载，不能继承普通外站权限。 | #202安全差异、#220 |
| G17 Replit | `replit.com.example.invalid` 不识别为嵌入服务。 | 精确主机名；旧版本轮会误识别。 | #202安全差异 |
| G18 Felt | `felt.com.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G19 Spotify | `open.spotify.com.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| G21 Observable | `observablehq.com.example.invalid` 不识别为嵌入服务。 | 同上。 | #202安全差异 |
| F10、G23 | HTTP只建书签；iframe只读唯一src，采用服务默认尺寸；未知服务回退书签并提示。混合代码或多个iframe整批拒绝。 | 旧版HTTP可转HTTPS嵌入，未知服务可嵌入，输入宽高生效，多个iframe只取第一个。新版保留一套已知服务权限来源。 | #202安全差异 |
| G06 | Figma内层URL独立校验并按一个查询参数完整编码。 | 旧版拼接会把内层查询/片段误当外层；其他安全参数继续保留。 | #202 |
| G03、G04 | 同ID原子互转保留parent/index、rotation、opacity、meta和选区；新尺寸围绕原页面中心，组与兄弟保持，已有箭头绑定不改锚点、端点随新几何重算。 | 旧版embed→bookmark换ID、opacity从0.7变1、meta清空、选区清空；480×270的(260,190)转成300×46的(350,165)，中心Y从325变188；组内旋转转换拆组、兄弟提升到page，中心偏移(-100,-100)。证据见本节末尾第二段路径conversion-*.json。 | #202，经主控审定修正旧缺陷 |
| F10、F11 | 新书签形状和asset同次提交、同次撤销/重做，撤销后全部记录逐字段还原。 | 旧版迟到网址粘贴撤销删除形状但留下孤立bookmark asset；history-late-cancel.json保留完整前后记录。联网补全和迟到结果归#203。 | #202、#203 |
| G16 | Gist经独立随机来源的固定ID包装显示整份内容，丢query/hash，拒绝指定revision/raw/script地址；无编辑/播放/截图通道。 | 旧版使用srcdoc脚本包装；旧版是否支持`?file=`未观察。新包装的真实GitHub脚本/CSS在线兼容性未知。 | #220，ADR0015 |
| E06–E19、A09/B29（画框标题） | 正文、箭头标签、便签及画框标题的连续全角标点均不挤压，例如「。」」不再挤掉半个字宽。编辑与显示均显式使用 space-all / no-autospace。 | 旧版挤压依赖行尾上下文，静态排版无法可靠复现；编辑仍由浏览器断行，松手显示以统一排版结果为准，极少量换行差异见 ADR 0011。 | #103 |
| D08（字体） | 手写字体用作者 1.011 可变字体的拟合实例，与旧版自然宽度最大差约 1.8 px，字形接近但不完全一致。 | 旧版的手写字体与作者各发布版都不一致，旧版文件不能取用。 | #94、#103 |
| H11 | 小地图滚轮只转交一次现有画布滚轮规则，与相同画布锚点的输入逐项一致。 | 旧版一次原生滚轮产生小地图与画布两次 wheel，平移和缩放重复响应；2026-11-25 主控审定。 | #98 |
| H11 | 小地图拖动期间固定按下时的取景和换算，视口框等量跟随指针；松手后再取景，Shift 锁主要轴。 | 避免旧版取景反馈造成静止指针继续追赶、左右不对称；2026-11-25 主控审定。 | #98 |

| A01/A09、A13–A35（工具栏拖入） | 从工具栏拖到画布外或界面按钮上松手取消；旧版在 x=-20 松手仍保存默认矩形 x=-120/y=330/w=200/h=200，成为画面外的对象。 | 在画布外或按钮上松手表示放弃，避免留下看不见的对象。 | #126 |
| A01/A09、A13–A35（拖入首帧） | 拖入的第一帧即以指针为中心；旧版第一帧预览停在工具栏起手位置，下一帧或松手才跟上指针。 | 让首帧跟手，避免对象闪在工具栏。 | #126 |
| A21（云形创建边界） | 从 (500,350) 拖到 (650,430)，旧版云形 x=500/y=346.24659754821914/w=150/h=87.50680490356174；新版 x=500/y=350/w=150/h=80。 | 旧版的云由对象编号随机决定、不撑满宽高，外框按看得见的外形定；新版的云撑满宽高（#278），外框就是拖出的框，样子见 #381。星形、心形已和旧版一致（#380）。默认点击尺寸、Shift 等比、Alt 种子中心规则保留。 | #126 |

## 新编辑底座手绘覆盖（#129）

正式应用尚未切换新编辑器。下表是独立合成预览的实现与验证入口，不改上文旧版的露出结论。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| TL-A03 | D/B/X 或工具按钮进入画笔；逐帧保留自由采样及压力，松手一笔一次提交、撤销和重做；绘制与点中复用已有笔迹几何 | `tools/draw-interaction.test.mjs`、`tools/draw-context.test.mjs` |
| TL-A10 | Shift+D 或工具按钮进入荧光笔，保留压力数据，显示使用已有等宽、双层叠色；不同笔画分别提交 | 同上；`tools/renderer-preview/draw-smoke.mjs` 的原生压感与叠色 |
| TL-A36 | Shift 自由段与15°约束直线段切换；松手仍持 Shift 可向同一笔迹接段；首尾靠近时实时更新闭合标记 | 同上；三档比例的闭合边界、接段取消和原生逐帧输入 |
| TL-H28 | 笔输入自动进入会话内笔模式，鼠标不再新建笔画；「退出手写笔模式」恢复鼠标输入，不产生画板记录或撤销 | 同上；原生 pen 输入、真实退出按钮与鼠标恢复 |

观察方式与已测数值就近写在 `engine/interaction/stroke-input.js`、`draw.js` 注释中。压力换算和闭合阈值由有限旧版样本近似，几何平滑从 #378 起按旧版；真实手写板、倾斜、橡皮端、高频合并事件与触控手感仍需硬件集中验收。变形仍按 #105 只改 scale，不重写笔迹编码点。

## 新编辑底座文字覆盖（#132）

正式应用仍使用旧编辑器。下表记录独立合成预览与公开动作，不改上文旧版来源。文字编辑 Esc 保存当前会话；画笔 Esc 丢弃未提交笔画，两种事务分别处理。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A01/A05/A39、E06/E21 | 四类对象双击或选中Enter编辑；空白双击直接写字；Esc/Mod+Enter/画布外点击完成，组字及表单焦点保留草稿 | `tools/text-editing.test.mjs`、`tools/renderer-preview/text-editing-smoke.mjs` |
| A38 | Alt双击矩形/勾号框互换，不进入编辑，保留ID和其他属性，一次撤销 | 同上；2026-11-26原生及显式Alt指针协议均未复现旧版正例，按清单实现，留用户集中确认 |
| B29、E04 | 画框标题使用单行input写name；箭头标签使用共享视图写richText，沿路径既有标签位置进入 | 同上；标题点中由宿主注入自然宽测量，守住祖先裁切和遮挡 |
| D07–D11 | 四档字号、四类字体；普通文字水平对齐、几何标签水平和垂直对齐，其他目标禁用不适用选项；样式动作遵守祖先锁及隐藏 | `tools/text-editing.test.mjs`、`tools/renderer-text-editing.test.mjs`、原生文字守卫 |
| E07 | T点击自动宽、长拖固定宽；自动大小动作；编辑内切换及输入一次撤销，空新文字不留历史，已有普通文字清空删除 | 同上；旧版700px长拖为独立正例，新版短拖沿用通用创建4px门槛，未把它当作旧版文字阈值 |
| E08–E19（数据保留部分） | 进入、退出及实际改字保留完整MIT schema节点/标记/属性，不随每次预览重建视图 | 原生文字守卫；排版与显示见 #262 一节，编辑操作见 #150 一节，画布文本粘贴见 #267 一节 |

旧版E21未在原生或显式Meta/Ctrl协议得到完成编辑正例，按清单提供Mod+Enter，留用户集中验证。字体沿用#103公开作者字体，其手写拟合差异仍按上文D08记录；新文字默认draw。编辑时浏览器断行，退出使用统一字宽；远端改文字或删除时保留草稿并停自动提交，远端只改其他字段携最新版本叠文字一次。正式冲突选择界面尚未接入。

## 新编辑底座带格式文字的排版与显示（#262）

粗体、斜体、行内代码、高亮、删除线、下划线、链接、六级标题、两种列表和从右往左的文字，由统一排版算出断行、宽高和每个字的位置；文字对象、几何标签、箭头标签和便签共用，画面、编辑中、导出的 SVG/PNG 都照这份结果画。编辑操作和点开链接见下面 #150 一节；导出里不写出链接地址。

旧版读数（2026-11-29／30，v0.0.106，合成画板、离屏、断外网，只读画面、公开记录和计算样式）：

- 标题 1–6 级是正文字号的 2、1.5、1.17、1、0.83、0.67 倍，粗体，行高是自身字号的 1.35 倍；上边距 5、下边距 10，不随字号变，图形和箭头标签随缩放；相邻取大的，首尾计入高度。
- 列表每层缩进（位数 + 2.25）× 数字宽，数字宽是字号的 0.68（手写体）或 0.6 倍；位数看这一层的项数（10 项 2 位、100 项 3 位），和起始编号无关，无序列表按 1 位。符号依次是实心圆、空心圆、方块，再深仍是方块；编号永远是等宽的阿拉伯数字，起始编号可以是负数。
- 列表文字永远靠左。图形、便签和箭头的标签先收窄到自然宽度再整块对齐；有折行时占满可用宽度。
- 行内代码换成等宽字体，没有底色和边距，能和其他格式叠加。高亮底色 rgb(253,221,0)、圆角 2，折行处不圆角。链接 rgb(49,130,237) 带下划线。标题里的粗体和标题同一个字形。
- 每段按第一个有方向的字决定方向，记录里写明的方向优先；列表的符号永远在左。
- 每行从 1/64 像素的整数倍处开始。

和旧版的 309 个样例（四种字体、四档字号、两种缩放、换行、三种对齐、四类对象，共 1153 行）逐行比对：行数全部相同，另外三种字体的行首、行尾和上下位置差不超过 0.05 像素，例外见下。

与旧版的有意差异：

- **手写体里的行内代码不撑高行**：旧版一行 24 号字从 32.4 变成 33.4，每折一行多 1 像素；新版统一 1.35 倍行高。
- **自动宽度的从右往左文字贴着外框右边**：旧版外框比文字宽 1–2 像素，文字跟着右移 1–2 像素。
- **手写体的行尾最多差 0.5 像素**，48 号粗体标题「H1 Hag 中文 AV12」差 0.9：字体文件与旧版不同（见上文 D08）。
- **引用块、代码块、分割线按普通段落显示**，排版结果的 `unsupported` 写明；旧版遇到这些记录整页崩溃。
- **嵌入方向控制符（U+202A–202E、U+2066–2069）不解释**，文字照记录保留，`unsupported` 写明。
- **标题后不自动补空段落**：旧版编辑后自动加（#150 核对过）。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E08–E13、E18（显示） | 粗体、斜体、代码、高亮、删除线、下划线、链接任意叠加；高亮按段合并，折行和混排不露缝 | `tools/renderer-rich-text.test.mjs`、`tools/renderer-rich-paint.test.mjs` |
| E14（显示） | 六级标题的字号、行高和边距 | `tools/renderer-rich-text.test.mjs` |
| E15–E17（显示） | 两种列表的缩进、符号、编号、嵌套、折行和对齐 | 同上 |
| E19（显示） | 双向算法、括号镜像、希伯来与阿拉伯文字宽度、方向与对齐 | `tools/renderer-text-bidi.test.mjs` |
| 三处一致 | Node 与浏览器 472 组排版逐位相同；画面、真实编辑视图、SVG 导出 1180 例逐字比位置；六张截图比像素 | `tools/renderer-preview/rich-text-smoke.mjs`（`text-check.mjs` 与 `renderer:smoke` 都跑） |

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 44 条，56 处故意改坏全部变红。原生：3681 行、49560 个字母，画面与编辑视图左右差不超过 0.11 像素、上下不超过 1/64 像素，导出不超过 0.09 像素；导出的下划线、删除线、圆点和高亮与画面落在同一像素。 | 正式接入后：打开有标题、列表、代码、高亮、链接的画板 → 和旧版看起来一样；双击进入编辑、再退出 → 文字不跳动；导出 PNG → 和画面一样。希伯来、阿拉伯文字用系统字体，在别的 macOS 版本上看一眼宽度是否合适。 |

## 新编辑底座带格式文字的编辑（#150）

正式应用仍使用旧编辑器。文字对象、几何标签、箭头标签、便签和标注共用一个文字视图；快捷键只在编辑文字时有效，只选中对象时不改文字。下面每条都先在运行中的旧版上读数（合成画板、离屏原生键鼠，2026-11-29 至 11-30），读数就是测试里的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E08–E13 | 粗体 Mod+B（或 Mod+Shift+B）、斜体 Mod+I、代码 Mod+E、高亮 Mod+Shift+H、删除线 Mod+Shift+S、下划线 Mod+U；七种标记可以叠加，再按一次取消；没有选区时用于接着输入的字；`**b**`、`*i*`、`` `c` ``、`~~s~~`、`==h==` 等输入规则；右箭头从代码末尾跳出。粗体、斜体、代码、高亮另有浮动栏按钮 | `tools/renderer-text-format.test.mjs`、`tools/renderer-preview/text-format-smoke.mjs`（同一份用例，前者不开窗口，后者用真实按键） |
| E14 | Mod+Alt+1…6 切换标题，Mod+Alt+0 变回段落；行首 `# `…`###### ` | 同上 |
| E15、E16 | Mod+Shift+8 / Mod+Shift+7 切换两种列表，浮动栏有项目符号按钮；行首 `- `、`* `、`+ `、`3. `（从 3 开始编号）；换种类换整个列表，单项切回段落只提出这一项 | 同上 |
| E17 | 列表里 Tab 缩进、Shift+Tab 提出，跨项选中一起动，第一项不能缩进；列表外 Tab 在所选每段的段首加一个制表符、Shift+Tab 去掉一个；回车续建、空项回车逐级退出；项首退格先提出再并入上一项；Shift+Enter 等于回车；全选时 Tab 不动 | 同上 |
| E18 | 浮动栏链接按钮或 Mod+Shift+K 打开链接面板：回车应用，Esc 放弃，点别处先应用再结束编辑，访问、删除两个按钮；光标或选区在一条链接里时改整条；网址、主机名、邮箱打完空格自动成链接；选择工具下点画布上的链接文字就打开，指针变手形 | 同上；`tools/text-links.test.mjs`、`tools/renderer-text-toolbar.test.mjs` |
| E19（编辑中） | 编辑中粘贴：纯文本按行成段，网址成链接，贴在选中文字上成为它的链接；HTML 保留七种标记、标题、列表、换行和写明的方向，字体、颜色、字号、图片、脚本、打不开的链接不进来；方向按第一个有方向的字决定 | `tools/renderer-preview/text-format-smoke.mjs`（合成粘贴事件） |
| 排版一致 | 上面每一条的结果，Node 与浏览器算出的断行和宽高逐位相同 | 同上 |

与旧版的有意差异：

- **链接地址**：裸主机名补 `https://`，邮箱补 `mailto:`，清空等于删除；`javascript:`、`data:`、`file:`、`ftp:`、带空格或带账号密码的地址标红、不应用。旧版给任何输入都加上 `https://`，空地址也成链接。打开面板时原地址全选，旧版光标在最前。
- **点开画布上的链接**：只打开 http(s)、mailto、tel；被别的对象盖住时不打开；按着 Shift 或 Alt 点只做选择；已选中时点一下只打开，不进入编辑；双击只打开一次。
- **浮动栏**：上方放不下时放到选区下方，旧版压在文字上；图标自己画，16 像素（旧版 15），落在整像素上；按钮「高亮」旧版叫「强调」，提示里写出快捷键；出现和收起没有 0.08 秒淡入淡出。填链接地址时，被作用的文字有浅蓝底标记。
- **不改没动过的内容**：旧版进入编辑后给每段写上 `dir: "auto"`、在标题后补一个空段落，新版都不写。
- **粘贴进来的高亮、对齐等私有属性不进记录**；记录里原有的照旧保留。
- **粘贴进来的链接只留地址，而且要打得开**：http(s)、mailto、tel 以外的（例如 `/rel`、`#x`、`ftp:`）只留文字，旧版留着点不开的链接；class、title、target、rel 不照搬（#267 补齐，和贴到画布上一致）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 107 条，52 处故意改坏全部变红。原生：80 组按键与输入、19 组粘贴，每步都和旧版读数相同；浮动栏的位置、尺寸、投影、时机，链接面板的每条路径，六类对象上链接文字的左右边界。 | 正式接入后：用中文输入法写字并加格式 → 组字不中断；从网页、备忘录、Word 复制带格式的文字贴进正在编辑的文字 → 格式保留、没有多余空行；浮动栏在各种缩放和屏幕边缘 → 不压住文字；点画布上的链接 → 用默认浏览器打开。 |

## 新编辑底座把带格式的文字贴到画布（#267）

正式应用仍使用旧编辑器。画布和正在编辑的文字用同一套读法，同一段 HTML 得到同样的内容。旧版读数在 2026-11-30 取得（v0.0.106，合成画板、合成粘贴事件、离屏、断外网，不碰系统剪贴板），约 150 组，读数就是测试里的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E19、F06（格式） | 七种标记、六级标题、两种列表（嵌套、起始编号）、换行、打得开的链接、写明的方向、从右往左的文字都保留；引用块、代码块、表格、定义列表、上下标等没有对应格式的只留文字；字体、颜色、字号、图片、脚本、样式不进来；网址不自动成链接 | `tools/renderer-preview/clipboard-formats.js` 的同一份用例，贴到画布（`clipboard-smoke.mjs`）和贴进文字（`text-format-smoke.mjs`）各跑一遍 |
| F05 | 按住 Shift 粘贴只要纯文本；保存期间松开的 Shift 也算数，不会留到下一次粘贴。纯文本：一个制表符换成两个空格，各行共有的缩进、行尾空格、末尾空行去掉，Markdown 和 HTML 写法照字面 | `server/engine-external-text.test.mjs`、`clipboard-smoke.mjs` |
| F06（大小） | 套用当前样式和透明度。一段文字最宽取视口的九成，不超过 920、不小于 200；几段文字最宽取视口的九成；超出就按这个宽度换行，不超出就自动宽度 | `server/engine-external-text.test.mjs` |
| F06、H19（落点） | 以视口中心为中心，开了「粘贴至光标处」则以指针为中心；上边不高于视口顶往下 40；正在编辑的组优先，其次是文字左上角所在的画框，选中一叠幻灯片时贴到它里面；整次一条撤销 | 同上 |
| F10、F11 | HTML 里只有一个 http(s) 链接时当网址处理（书签或嵌入）；包在段落里、或有两个链接时是文字 | `clipboard-smoke.mjs` |
| 不信任宿主 | 编辑层重新校验标记、标题级别、列表结构、链接地址和方向，只收编辑器自己做得出的格式，多一个字段就整次拒绝 | `server/engine-external-text.test.mjs` |
| 排版一致 | 每种格式贴进来后，Node 与浏览器算出的断行和宽高逐位相同 | 两个原生入口 |

与旧版的有意差异：

- **只有一行文字才居中**：旧版把只有一段的代码、换行隔开的几行、一个列表也设成居中。
- **从右往左的文字靠它自己的行首（右边）**：旧版把含希伯来、阿拉伯文字的几段存成「行尾对齐」，结果反而贴在左边，同时贴的英文跑到右边。
- **按真正用的字体和字号居中、判断换行**：旧版按默认手写体中号算，用别的样式时落点偏、该换行时不换；左右偏 0.5 的误差也不沿用。
- **链接只留打得开的**：http(s)、mailto、tel 以外的只留文字；单独一个 mailto 或相对地址的链接是文字，旧版贴出它的地址。
- **段末的换行去掉**：旧版留着，显示相同，但编辑时多一个看不见的字符。
- **不写 `dir: "auto"`**；**整段只有空格的 HTML 改用纯文本**，旧版贴出一个空文字对象。
- **纯文本里的回车符当作换行**，旧版留在文字里。
- **写错的列表编号和种类当作没写**（`start="x"`、`type="disc"`），贴进文字也一样。
- **SVG、MathML 和表单控件里的字不进来**（#176 定下的净化规则不变）。
- **Mod+Alt+Shift+V 不反转落点**：旧版实测按住 Alt 粘贴没有变化，落点只看偏好开关，和 F04 的结论一致。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 56 条，120 处故意改坏全部变红。原生：53 段 HTML 贴到画布，内容、对齐、落点、宽度和旧版读数相同，另贴进文字核对内容一致；恶意用例照旧零执行、零请求。 | 正式接入后：从网页、Word、飞书、备忘录、代码编辑器复制带格式的文字，贴到空白画布 → 标题、列表、加粗、链接都在，没有多余空行，落在画面中间；按 Shift 粘贴 → 只有文字；贴希伯来或阿拉伯文 → 靠右。 |

## 新编辑底座复制到别的软件（#429）

正式应用仍使用旧编辑器。旧版复制时纯文字写一个空格（见 H12），别的软件里贴出来看起来是空的。用户 2026-12-04 在本机决策页上看过三种做法，选了贴出写的字。规则写在 `engine/clipboard/plain-text.js`、`engine/clipboard/format.js` 的注释里。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| F01、F02 复制、剪切到别的软件 | 纯文字是选中对象里写的字：便签、文字、形状里和箭头上的字。一段一行，列表带「• 」或「1. 」并按层级缩进；几个对象按从上到下、从左到右，框里的跟在框后面，中间空一行。框名和没有字的对象不算；全都没有字时纯文字是空的 | `server/engine-clipboard.test.mjs` |
| 网页格式 | 显示同样的字，备忘录、Word 这类读网页格式的软件贴出来也是这些字；画板数据编码后放在外层元素的标记里，看不见 | 同上 |
| 贴回 hiCanvas | 照样还原对象。浏览器在前面加字符集标记或片段包装、改属性顺序和引号都认得；前面有别的内容就不当成自己的 | 同上 |

与旧版的有意差异：别的软件贴出写的字，旧版贴出一个空格。和旧版一样的代价：剪贴板管理软件之类只留下纯文字时，从那里贴回 hiCanvas 只贴出这些字，不是原来的对象。

已知没在真机上看：系统剪贴板（自测不读写它）。复制到备忘录再贴回的整条路要手动看一次。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 1 条新增、1 条加强：七个对象（便签前后带空段、列表带嵌套编号和换行、带缩进的形状文字、框和框里左右两段字、没有字的形状）写出的纯文字和网页格式逐字比；贴回还原对象；只剩纯文字时不当成对象；没有字时是空的；浏览器加的包装、属性顺序、单引号照样认；一长串注释不让查找变慢（改前的写法会卡住）。12 处故意改坏全部变红。剪贴板相关 11 个测试文件通过 | 正式接入后：1. 新编辑器里选一张写着字的便签按 ⌘C，到备忘录粘贴 → 贴出便签上的字，没有一串数据；2. 回到 hiCanvas 粘贴 → 贴出一张一样的便签；3. 选一张图片按 ⌘C，到备忘录粘贴 → 什么也没有 |

## 新编辑底座深色画面覆盖（#144）

正式应用仍使用旧编辑器。画布的颜色有浅色和深色两套，由编辑层的主题会话决定用哪一套；选主题的界面归阶段 5。旧版读数在 2026-11-30 取得（v0.0.106，同一张合成画板先浅后深，离屏、断外网，只读画面像素、公开记录和计算样式），读数就是测试里的期望值，写在 `tools/renderer-preview/theme-readings.js`。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| H22（主题） | 三种偏好：浅色、深色、跟随系统；跟随系统时电脑一变画面跟着变。Mod+/ 把当前看到的换成另一套，并记成明确选择，从此不再跟随；按住不放只换一次；写字、表单、菜单、输入法组字时不响应，拖动中、保存中照常切换。偏好只在会话里，不进画板、不进撤销 | `tools/canvas-theme.test.mjs`、`tools/renderer-preview/theme-smoke.mjs`（真实按键，真实切换系统深浅） |
| H22（作品） | 十三种颜色的描边、实心、半透明、填满、内描边、图案、荧光笔、便签，笔迹、线条、箭头、正文、三种标签、文字高亮，画框、书签卡片、占位，两套都等于旧版读数 | `tools/renderer-theme.test.mjs`（画面和导出各查一遍）、`theme-smoke.mjs`（每套约 130 处像素，画面和导出图片各读一遍） |
| H22（界面） | 画板底、手柄填色、光标、选中文字的底色和字色、格式浮动栏、形状链接图标、小地图各有两套；选择框、框选、橡皮、激光、吸附线、网格两套相同 | `tools/design-tokens.test.mjs`、`theme-smoke.mjs` |
| 编辑中切换 | 文字、光标、选中的字、输入焦点、没保存的草稿都不动，只换颜色；四类文字对象各验一遍 | `theme-smoke.mjs` |
| F23–F28、F30（输出） | 下载、复制、扁平化用当前主题的颜色，底色是这套主题的画板底色；开始之后再切换主题不影响已经开始的这张 | `tools/canvas-export.test.mjs`、`tools/canvas-theme.test.mjs` |
| F31（打印）、标注截图 | 始终浅色 | `tools/canvas-print.test.mjs`、`tools/canvas-theme.test.mjs` |

与旧版的有意差异：

- **按住 Mod+/ 不放只换一次**，免得画面来回闪；旧版按住不放会怎样没有测。
- **书签卡片导出时四角是透明的圆角**，卡片里面没有阴影印；以前四角各露一小块白，卡片里有一圈灰（浅色也有，#210 起就有）。
- **认不得的主题直接报错**，不会悄悄画成浅色。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 24 条，375 处故意改坏（两套里每个颜色值都单独改错一次），除 1 处改了等于没改（黑和黄的荧光笔本来同色）外全部变红。原生：两套画面和两张导出图共核对 1240 个像素，真实 Mod+/、真实切换系统深浅、四类文字编辑中切换、格式浮动栏、小地图、挂载与卸载。性能与 v0.0.143 交替测（5000 个元素 8 轮、2000 个 6 轮），平移、缩放、拖动都没有变慢；切换主题 500 个元素 8 毫秒以内，5000 个约 70 毫秒。 | 正式接入后：切到深色 → 画板、文字、便签、画框、书签、小地图都换成深色，没有一块还是亮的；编辑文字时切换 → 光标和没写完的字还在；深色下导出 PNG → 和画面一样；深色下打印 → 仍是白底。深色下长时间看，颜色是否舒服由你定。 |

## 新编辑底座画面细节与旧版一致（#269）

正式应用仍使用旧编辑器。旧版读数在 2026-11-30 取得（v0.0.106，离屏、断外网、合成画板，只读画面像素、计算样式和导出的 SVG），写在代码注释和 `tools/renderer-preview/details-fixture.js` 里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A09（画框） | 边线紧贴画框外缘，灰色，任何缩放都是屏幕 1 像素，选中不变；框里的东西盖不住它。缩放时只改一个变换，不重新排版 | `tools/renderer-details.test.mjs`、`tools/renderer-preview/details-smoke.mjs`、`frame-title-zoom.js`（缩放不碰普通对象） |
| A05、A07、E04（文字） | 正文、几何标签、箭头标签的字四周有一圈画板底色，便签和高亮里的字没有；放大过 2 倍固定为屏幕 2 像素，缩到 0.35 以下不画；下划线、删除线、列表符号同样有一圈，描边不盖住别的字 | 同上两个检查，另有 `text-smoke.mjs`（十六种排版的画面与导出逐像素比） |
| F11（书签） | 两层投影、圆角 6、图和文字之间一条线、没有预览图的地方铺灰、图标底块；卡片矮的时候先少几行说明，再去掉图，从不露半行字 | `renderer-details.test.mjs`、`details-smoke.mjs`（八种卡片 × 两套主题） |
| G01–G23（嵌入） | 同一种两层投影，圆角 8；对象或父框转了角度，投影仍落向正下方 | 同上 |
| 生成的网页、影片（#512） | 网页（连同幻灯片的页）不画投影，导出范围就是它自己；影片是旧版那层往下 10、模糊 30 的深蓝灰投影，跟着影片转；还没加载出来的只有占位，不画投影。2026-12-05 对照旧版：网页下方、影片左边和上边的投影逐像素相同（旧版影片偏了 0.1 像素，贴边那一圈除外），深色同一个颜色几乎看不出 | `renderer-details.test.mjs`、`details-smoke.mjs`（影片左边、上边对照旧版读数，网页下面是画板底色，画面、SVG、PNG 三方比） |
| A12、F07（缺图、缺视频） | 冷灰底、1 宽的边、正中一个图标，小框里图标缩小；链接失效、没有素材、读不到的外链都画它 | 同上，另有 `image-probe.js`、`export-smoke.mjs` |
| A01（选框） | 选框、手柄、控制点是旧版的蓝 #3182ed，两套主题相同 | `selection-smoke.mjs`、`handle-smoke.mjs`、`connection-smoke.mjs` |
| F23–F28、F30、F31（输出） | 导出的 SVG 和 PNG 画同样的描边、边线、投影、圆角、占位，四十张卡片约 0.3 秒；范围把投影和描边包进去 | `details-smoke.mjs`（画面、SVG、PNG 三方逐像素比，两套主题）、`export-smoke.mjs` |

与旧版的有意差异：

- **导出的画框边线和画面一样在框外面**；旧版导出时线骑在框边上。
- **没有预览图的书签显示说明文字，只显示整行**（#221 定下的）；旧版没图时不显示说明。矮卡片也不出现半行字，装得下 44 高的图才留图的位置。
- **缺图的图标正好居中，缺视频的图标跟着画布缩放**；旧版的缺图图标偏右 1 像素，缺视频图标始终是屏幕 15 像素。
- **链接失效的图画占位**；旧版显示浏览器的碎图标，地址是空的只有一个空框，导出时什么都不画。
- **书签卡片导出是矢量**（文字能选、放大清楚），嵌入导出的圆角也是矢量；旧版两者都不进导出。
- **导出时正文、图形标签和便签的基线落在整数位置**，和画面上浏览器画字的位置相同。
- **缩放时描边先不变，停下 0.12 秒后才跟上**：描边粗细一变，浏览器要把所有字重排一遍，2000 段文字时逐帧改会掉到 25 帧；画面的其他部分一直跟手。只在放大过 2 倍、缩到 0.35 以下的来回中看得出来。
- **导出里每组字的描边画一份、引用五份**，文件比画六份小一半：2000 段带粗体的文字 SVG 7.4 MB（没有描边时 2.8 MB、画六份 15.9 MB），约 0.5 秒；PNG 约 1.8 秒（没有描边时 0.5 秒）。
- **导出的 SVG 再贴回画板**：描边和圆角照样在；贴回的图片不许有滤镜（#176），投影藏在卡片后面，不会露出一块没有模糊的灰。
- **PNG 里不同格式相邻的字之间有字距**，和画面、SVG 一样；以前（#262 起）PNG 会丢掉，差约 1 个像素。
- **导出照画面画便签、画框标题和认不出网址的嵌入**（#274）：便签带两层投影和纸上缘的内阴影；画框标题和画面同一位置，太长的切在同一处加省略号，连着的空格不并，名字里的换行分行；认不出网址的嵌入画成和画面一样的卡片。旧版导出与它自己的画面不同：便签投影是另一个滤镜、没有内阴影；画框单独导出时连框带标题都不画，和别的对象一起导出时标题位置不同、不省略；这种嵌入把网页元素原样塞进 SVG。

选框按对象轮廓描、线宽 1.5 见下一节（#273）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 27 条，另在导出、令牌和裁剪检查里补了 7 条；234 处故意改坏全部变红（227 处靠单元，7 处靠真机）。真机：两套主题共 97 组画面与导出（SVG、PNG）逐像素对比，另核对画框边线 36 处、描边 22 处、其余读数 205 处，包括各种格式和列表、从右往左的字、八种书签、转了角度的投影、占位和选框蓝；连续缩放时边线跟手、描边停下才变、平移不惊动任何对象，没有逐帧重排。性能与 v0.0.145 交替测 5000 个元素：缩放、拖动持平；平移呈现帧两版都在 33 到 50 之间跳，24 轮对 23 轮平均是旧版的 96%（#104 定的线是 90%），主线程 59 帧持平。 | 正式接入后：文字压在深色图形或线条上 → 四周有一圈画板底色，字清楚；放大到 4 倍以上再缩回来 → 停手后描边才变细，不闪；画框放大缩小 → 边线始终一条细线，不发虚；书签、嵌入 → 四周有淡淡的影子，转了角度影子仍朝下；把卡片压矮 → 说明一行行减少，不露半行字；断网或删掉素材的图 → 冷灰底加图标；导出 SVG、PNG → 和画面一样。描边在连续缩放时的手感、矮卡片好不好看，由你定。 |

## 新编辑底座悬停与选中的线（#273）

正式应用仍使用旧编辑器。旧版读数在 2026-11-30 取得（v0.0.106，离屏、断外网、合成画板，只读它自己画线的那块画布的像素），写在 `renderer/shape-outline.js`、`renderer/outlines.js`、`engine/interaction/selection-chrome.js` 的注释里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A01（悬停） | 指针下的对象沿自己的轮廓描一圈蓝线；滚动、跳转、对象被挪走或删掉之后，描的是指针下现在的那个；手指不悬停，指针离开画板就没有 | `tools/selection-chrome.test.mjs`、`tools/renderer-preview/outlines-smoke.mjs` |
| A01（选中） | 每个选中的对象各描一圈，选择框另描一层；只选一条线条或箭头没有框；组是虚线框，和别的对象一起选中时再加一个总框 | 同上，另有 `tools/outline-painter.test.mjs` |
| A01（线） | 线宽 1.5 屏幕像素，5% 到 800%、一倍和两倍屏、浅色深色都一样，不靠整像素；挨着的对象共用的边不加重 | `outlines-smoke.mjs`（456 处像素） |
| A01（轮廓的形状） | 图形是画它的那份外形，手绘的跟着圆角、不跟着抖动；文字、便签、图片、视频、画框、书签、嵌入是外框，圆形裁剪是椭圆；笔迹、荧光笔、线条走中线；箭头描身、头和文字框，身在闭合的头和文字框前停下 | `tools/shape-outline.test.mjs` |
| B07、B08、C、D（手势中） | 移动、缩放、旋转、拖端点、其他工具、按住 Z：什么都不画，选择还在；按住手柄、框选、涂抹：线和框，没有手柄；拖画板：照常 | `selection-chrome.test.mjs`（逐状态）、`outlines-smoke.mjs` |
| F06、B13（打字、裁剪） | 打字时只描正在打字的对象，文字对象不描，箭头只描文字框；裁剪只有裁剪框，线宽同样 1.5 | 同上 |

与旧版的有意差异：

- **只有一个点的笔迹，线画在墨点的边上**；旧版在外面画一个圈，圈的大小每个都不一样（同样的中号点量到 5.75 和 6.1）。
- **选择框画成四条实心边**。旧版是描边，画面上有曲线时 GPU 会让其中一行像素变淡（239 变 223），悬停一个椭圆就能看到选择框跟着闪；这里不闪。
- **锁定的对象**：悬停都不描。旧版里锁定的对象被选中时（这次用它的接口选的）只有轮廓，没有框和手柄；新版右键选中锁定的对象时也是这样（#482 一节）。

点中规则见下一节（#276），手柄和操作提示见再下一节（#277）。图形的外形从 #278 起和旧版一致（云朵按旧版的规律画，鼓包的具体位置不同，见 #381），线跟着外形，见「新编辑底座图形的外形（#278）」一节。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 38 条；334 处故意改坏，320 处变红，其余 14 处不影响画面（十处只是少算一遍的捷径，四处由别的条件保证）。真机：29 种状态、456 处像素逐个核对，包括两套主题、8 档缩放、一倍和两倍屏来回换、画板改大小、挨着的对象、组的虚线、箭头跟着目标走、撤销删除后立刻有线、移动画布时线和画面同一帧、没有重新排版。和旧版逐像素比 7 种状态，差 0（旧版自己会闪的那几行除外）。性能与 v0.0.146 交替测 5000 个元素，全选时：平移 16 帧变 59 帧、缩放 16 变 59、悬停 29 变 60、全选按键 107 毫秒变 12 毫秒；什么都不选时帧率相同；#104 的标准对照 12 轮平均，平移 102%、拖动 98.5%、缩放 96%（线是 90%）。 | 正式接入后：指针移过各种对象 → 沿轮廓一圈细蓝线，移开就没；选中一个、多个 → 各有一圈，外面一个总框；拖动、缩放、旋转 → 线消失，松手回来；在深色画板上看线够不够清楚；滚动时指针停着不动 → 悬停的对象跟着换，看会不会觉得晃；选中很多对象后移动画布 → 不卡。线的粗细、移动中不画线的手感，由你定。 |

## 新编辑底座点中规则（#276）

正式应用仍使用旧编辑器。旧版读数在 2026-11-30 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标、笔和手指，逐像素悬停、按下、点一下、拖动后读回状态），写在 `engine/interaction/pick.js`、`engine/interaction/select.js`、`renderer/geo-label.js` 的注释里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A01（离多近算点中） | 离边 8 个屏幕像素以内，任何缩放、鼠标、笔和手指都一样；图形、便签、文字、图片、卡片算边外，空心图形和画框算边的两侧，线条、箭头、笔迹从中线算，荧光笔从墨边算，线条和箭头的两头也是 8 | `tools/pick.test.mjs`、`tools/renderer-preview/pick-smoke.mjs` |
| A01（谁先） | 从上往下找，有实体的（实心、线、文字、画框边）点中就停；空心的线先记着，几条都够得着时近的先、一样近上面的先，它盖过下面的实心和画框边，让给下面的线条和文字 | 同上 |
| A01（画框） | 没选中的画框里面不算点中：不悬停，按住拖是框选，点一下是取消；画框下面的东西点不着；画框名字悬停、按下、拖动都算，四周再多 8 像素 | 同上 |
| A01（空心图形） | 里面不算点中：不悬停，按住拖是框选；写了字的那一块算；在放字的地方点一下松手选中它，写没写字都算，几个叠着时小的先 | 同上 |
| A01、B02（按在选择上） | 按在已选中的对象、选中的画框或组里的对象、多选框里任何地方、单选框里的空处（单条线条和箭头除外）、选中的画框和空心图形里面：选择先不变，拖动移动整个选择，Alt 拖出副本；没拖就松手，才选指着的那个，指着空处取消，Shift 是加上或去掉。别处按下马上选中 | 同上 |
| A39、F06（双击） | 点中的、已选中的里面、放字的地方都能进去写字；画框双击名字、手柄够不着的边或选中后的里面改名，按在边的手柄上是适配内容（#135）；其余新建文字。组里的空心图形在放字的地方双击也一样（#281） | 同上 |
| 右键 | 选择框里保持选择；否则选指着的那个、放字的那个、所在的画框；指着空处取消。菜单在 #143 | 同上 |
| A04（橡皮） | 8 个屏幕像素，空心图形里面、画框里面、名字和文字不擦，规则不变 | `tools/eraser-interaction.test.mjs`、`pick-smoke.mjs` |

规则只在 `engine/interaction/pick.js` 一处；悬停、按下、双击、右键、连接目标、画框收纳、链接遮挡都从它取，橡皮、涂抹是扫过一段，用它的容差。渲染层的 `getShapeHit` 只回答几何：离线多远、在不在里面、在不在墨上、在不在文字上。

与旧版的有意差异：

- **画出来的墨迹总算点中**。旧版只认中线两边 8 像素，放大以后粗线的边缘点不着。
- **线条正好 8 像素也算**；旧版线条要小于 8，其他对象是小于等于 8，这里统一。
- **画框正好压在边上的那一条线算画框**；旧版那一条线上什么都点不中。

再点一下已选中的对象、双击见后面一节（#281）。按住 Command 点和拖见 #289。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 27 条；196 处故意改坏，192 处变红，其余 4 处不影响结果（两处只是少算一遍，一处是防空的保险，一处由选中时再过滤一次保证）。真机 213 处读数：三档缩放下鼠标、笔、手指的最后一个算和第一个不算的像素，空心图形、画框、画框名字、多选框、右键、双击、橡皮逐项核对。性能与 v0.0.147 交替测：悬停 2000、5000 个元素都是 60 帧，每次处理 0.3 毫秒持平（引擎单测多 0.01 毫秒，因为 8 像素内要看的对象比 4 像素多）；5000 个挤在一起时悬停 38 毫秒变 34 毫秒；单击持平；#104 的标准对照 2000 个 12 轮、5000 个 4 轮：平移 2000 个 101%、5000 个 96%，拖动 94%、103%，缩放 100%、106%（线是 90%）。 | 正式接入后：指针慢慢靠近各种对象的边 → 8 个像素开始有悬停线，放大缩小都一样；在画框里、空心图形里按住拖 → 是框选；在空心图形正中点一下 → 选中它，再按住里面拖 → 移动；选中几个对象后按住中间的空处拖 → 一起移动，点一下空处 → 取消；选中画框后按住里面拖 → 移动画框；在画框名字上悬停、拖动、双击。真手指和真笔点得准不准、空心图形点一下才选中顺不顺手，由你定。 |

## 新编辑底座手柄与操作提示（#277）

正式应用仍使用旧编辑器。旧版读数在 2026-11-30 和 12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和手指，只读它自己画线的那块画布的像素，一倍和四倍屏各读一遍），写在 `engine/interaction/` 的 `hints.js`、`selection-handles.js`、`connection-handles.js`、`note-editing.js` 和 `renderer/` 的 `handle-painter.js`、`anchor-painter.js`、`group-frame.js` 的注释里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A08、E02（要连的对象） | 箭头工具停在能连的对象上、画箭头、按住或拖箭头一头时，沿那个对象的轮廓描一圈；按住 Ctrl 或 Command、移开、放下、取消、换工具、指针离开画板就没有。连得到什么见 #285 | `tools/hints.test.mjs`、`tools/renderer-preview/hints-smoke.mjs` |
| E02（箭头到锚点） | 单选绑定了对象的箭头，从尖到锚点沿走线一段浅灰虚线；静止、按住点、移动时有，按住箭身、打字、多选、别的工具没有；移动时锚点另有记号，对着对象是圈、对着一点是叉；连到底的箭头没有 | 同上，另有 `tools/handle-painter.test.mjs` |
| B28（要放进去的画框） | 拖着的东西真的进了画框那一刻起，画框描 2.5 像素的蓝边，指针离开画框或松手就没有；在自己的画框里移动没有，出去再回来有 | 同上 |
| A01（正在里面的组） | 组的外框一圈 1 像素虚线，画在成员下面，跟着成员变，任何工具、移动中都在，出了组就没有 | 同上 |
| A01（四角手柄） | 8 像素方块、1.5 像素边；框小了只剩一个或两个，不画的照样能拖；线条和箭头没有 | `tools/point-handles.test.mjs`、`tools/handle-painter.test.mjs`、`hints-smoke.mjs` |
| E01、E05（端点） | 圆点半径 4，指针 12 像素内有光晕、变抓手，按住一直亮、轮廓还在，拖动时收起；线条能加的点只在指针下出现；箭头短了没有中点 | 同上 |
| B33（便签的点） | 四边中点朝外半个圆点，小便签只剩下面一个 | 同上 |
| A01、B14（手指） | 框上方一个圆形旋转柄，窄了在左边，单张图片和视频在下方、倒过来回到上方；文字两侧有横条；角、点、旋转柄 22 像素内算按到，边不算 | 同上 |

手柄、圆点、提示和 #273 的线在同一块画布上，不再有单独的页面元素；组的外框画在组自己里面。

与旧版的有意差异：

- **手指的点击范围**是 22 像素（直径 44），旧版 20；角往框里只到边长的四分之一，小对象中间留给移动。
- **手指按住点时有光晕，松开就没有**；旧版按住时没有，松开后留着。
- **两个点挨在一起时算近的那个**，线条原有的点先于能加的点；旧版算排在前面的那个。
- **几个长度门槛**：箭头中点手指要 88 像素（旧版 60 没有、200 有），折线中间段 24（旧版 20 没有、30 有），便签四个点 96（旧版 90 一个、100 四个），文字横条 46（旧版 44.5 没有、47.5 有），都取在旧版两个读数之间。
- **锚点正好在对象最左或最上的边上**时，旧版把它往里挪千分之一（0.2 像素以内），这里不挪。

裁剪框见 #287。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 27 条。320 处故意改坏：14 处改的是多余的条件，已经删掉；其余 306 处 295 处变红，剩下 11 处不影响结果（七处只是少算一遍，四处由别的条件保证）。真机 3998 处像素，核对四角、圆点、光晕、半圆、虚线、记号、画框提示、组的外框、手指的旋转柄和横条，包括两套主题、从 25% 到 400%、一倍和四倍屏、转过的对象、按住与拖动中的出现和消失；另外 28 项原生检查全部通过。性能与 v0.0.149 交替测（2000 个 10 轮、5000 个 5 轮）：平移 101%、99%，缩放 100%、100%，拖动 120%、96%（线是 90%，拖动两版都在 34 到 50 帧之间跳）；全选后平移、缩放、悬停都持平，引擎每次悬停多 0 到 2 微秒。 | 正式接入后：选中一个图形 → 四角是小方块，把它缩到很小 → 方块变少；指针移到箭头、线条的端点上 → 圆点外一圈淡蓝光晕、光标变抓手，按住不散；用箭头工具移过几个对象 → 指着谁谁描一圈，拖到另一个对象上 → 换成描它；选中连着对象的箭头 → 从箭头尖到锚点有浅灰虚线，拖动时终点出现小圈或小叉；把东西拖进画框 → 画框变粗蓝边，拖出来就没；双击进组 → 组外一圈细虚线；用手指点图形 → 框上方出现圆形旋转柄，图片的在下方，按住转。在深色画板上各看一遍。光晕浓淡、虚线够不够清楚、手指按不按得准，由你定。 |

## 新编辑底座再点一下与双击（#281）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和手指，13 组、三百多个读数），写在 `engine/interaction/` 的 `select.js`、`double-click.js`、`connection-editing.js`、`pick.js` 和 `renderer/` 的 `note-layout.js`、`text-editing-view.js` 的注释里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E06、B29（再点一下写字） | 只选中一个对象时，再点一下它的字就进入编辑：图形、便签是放字的那一块（没写字也有，图形 100×61、便签 100×61.6，写了字的便签是字加 16 的边），文字是整块，箭头是字的那一块，画框是名字（一两个字母按 32 像素宽）；一点不多、一点不少，按松开的地方算。第一下只选中；按着 Shift、Ctrl、Command 不进，Option 进；选了几个时只选点中的那个；移过 4 像素是拖动；手指一样。图片、视频、网页、书签、线条没有字，不进 | `tools/reclick.test.mjs`、`tools/renderer-preview/reclick-smoke.mjs` |
| E06（光标） | 点进去时，松开的地方在字的那一块里，光标就在那里（短行后面的空白也算，落在最近的字上）；在块外、按 Enter、双击、从名字进画框，全部选中。缩放、旋转都一样 | `reclick-smoke.mjs` |
| B21（组） | 点选中的组，换成选里面的那个，一下一层，嵌套的组一层一层进；空心成员放字的地方也算。按住拖还是整组。Shift 点只选中的组，换成里面的；和别的一起时去掉组、加上成员；同时选中的不会既有组又有它里面的。指针停在选中的组上，线描到里面的对象 | 同第一行 |
| A39、F13、F19、G02（双击） | 双击组里的东西直接打开：图形、文字、便签、箭头、画框写字，图片裁剪，视频、网页互动，点在哪都行；里面是组只进一层。双击线条、笔迹、书签和空处写新字：下面有画框归画框，否则归正在里面的组，再否则归画板。Shift 双击对象只选中 | 同第一行，另有 `tools/image-crop-interaction.test.mjs`、`tools/video-interaction.test.mjs`、`server/editor-embeds.test.mjs` |
| E06、B36（双击手柄） | 双击一个对象的手柄打开它并全部选中，图片裁剪，网页互动；选了几个、组没有。空画框四条边改名、四个角没有；有内容的画框照旧适配内容 | 同第一行 |
| E04（拖箭头的字） | 按住箭头上的字拖，字沿箭头走，箭头不动：没选中、选中、和别的一起选中、在组里都一样，拖完只选这条箭头；离正中不到 10 个屏幕像素回到正中，两端到头为止；一步撤销，Esc 还原。锁定的、被盖住的不拖；悬停和按住是箭头光标，拖动时抓手 | 同第一行 |

双击只由 `double-click.js` 一处决定；字在哪里由渲染层的 `pointOnWords` 回答，`pick.js` 加上画框名字。

与旧版的有意差异：

- **拖箭头的字只看按下的地方**。旧版还看第一次移动时指针在不在字上，移得快就变成移动箭头；位置从按下的地方算起，旧版从越过 4 像素的地方算起。
- **Shift 拖箭头的字不会重复选中同一个**；旧版选择里会有两个一样的 ID。
- **双击没选中的组里的对象，全部选中**；旧版光标落在末尾。
- **Enter 可以给选中的画框改名**；旧版没有反应。

按住 Command 点和拖见 #289；编辑中按在字旁边、手柄上和另一个对象的字上见 #290。顺带修好：没写字的对象进入编辑时，原来选中一小条蓝色、格式条跑到左上角，现在是普通光标；一两个字母的画框名字，点中范围原来比旧版窄。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 18 条（第一下不进编辑、范围外一点点不进、选了几个、拖动、框选停在字上、盖住、链接、几层的组、Shift、双击各种对象、手柄、箭头的字）。故意改坏：先后发现 11 处多余的条件，已经删掉；现在的代码上单元 139 处、真机 13 处全部变红。真机 235 处：17 种字里的光标位置，15 种对象的字的四边（旧版最后一个算和第一个不算的像素），组一层一层进、悬停、拖箭头的字、手柄、手指；另外 26 项原生检查全部通过。悬停、单击的处理时间和 v0.0.150 交替测，2000、5000 个元素持平。 | 正式接入后：点一个有字的图形，再点一下它的字 → 光标在点的地方；点字的外面 → 不进；点空图形的中间 → 光标出来；点一个组，再点里面的一个 → 只选它，再点字 → 写字；双击组里的图片 → 裁剪；按住箭头上的字左右拖 → 字沿箭头走，到中间有一点吸住；双击选中图形的边 → 全选它的字；用手指各试一遍。看手感有没有误进编辑。 |

## 新编辑底座编辑中的按下（#290）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和手指，J14–J21 八组、三百多个读数），写在 `engine/interaction/select.js`、`renderer/text-editing-view.js` 的注释和两份检查里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E06（字旁边） | 编辑图形、便签、箭头的字时，放字的那一块里、字以外的地方也算在写：按一下全选（没写字的放光标），拖动不会移动对象，按着 Shift、用手指一样；这一块以外才是结束编辑。链接面板开着时先应用链接再全选。缩放、旋转、放大的便签都一样；箭头的字删空以后没有这一块 | `tools/renderer-preview/typing-press-smoke.mjs` |
| B11、B14、B33、E01、E05（手柄） | 编辑中没有手柄：按在对象的角、边、边外几个像素、便签的圆点、箭头的两端和画框边上，都只是结束编辑并按在对象上，点一下还选着它，拖动是移动它；旋转的地方等于按空白。结束以后的下一次按下，手柄就在了，存得慢也一样 | `tools/typing-press.test.mjs`、`typing-press-smoke.mjs` |
| E06（另一个对象的字） | 编辑着一个，直接点另一个对象放字的那一块，就改写那一个，不用先选中：图形（没写字、空心的也是）、便签、文字、箭头、画框名字、组里的；光标在点的地方，点在字外是全选。看按下的地方；Shift、Command、Option 一样，Ctrl 只选中；按住拖是移动它（箭头是拖它的字）。点它别的地方照旧只选中。原来写的先存好，两个各是一步撤销；锁定的、被盖住的不算 | 同上 |
| A01（指针） | 编辑中停在手柄该在的地方，是普通箭头；停在别的对象写好的字上是文字光标，停在链接上是小手；没写字的、画框名字上、锁定的是箭头。停在自己的字上是文字光标，字旁边是箭头，别的对象不再描线 | 同上，`reclick-smoke.mjs` |

放字的那一块由渲染层的 `getWordsBox` 一处给出，点不点得中（`pointOnWords`）、编辑视图里的空处、箭头文字的描边都用它；写好的字占的地方是 `pointOnLines`。

与旧版的有意差异：

- **没写字的图形和箭头，从字旁边拖也不动**；旧版有字的不动，没字的和箭头会带着对象走。
- **编辑着一个，拖另一条箭头的字，是沿箭头拖字**；旧版移动箭头。
- **编辑着一个，点没选中的画框的边，照常选中它**；旧版没有反应。
- **点另一个对象里的链接，只打开并选中**，不进入编辑；和平时点链接一样（#150）。
- **正在用输入法组字时，按在字旁边不打断组字**；旧版会把没选好的拼音写进去再全选。

在自己的字上、字旁边、形状里别处按右键：结束编辑、存下字，选中按到的（#400，和旧版一样；右键菜单本身归 #143）。按中键还在写（2026-12-04 旧版读数）；接着打的字照样进字里，旧版此时键盘离开了字（有意差异，见 cowart 清单 #400）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 11 条；89 处故意改坏全部变红，途中发现四处多余的条件，已经删掉。真机 527 处读数（字旁边、手柄、光标、另一个对象的字 292 处，再点一下写字 235 处）；真机 25 处故意改坏，22 处变红，其余 3 处在这个环境里看不出差别（聚焦时不滚动、先后次序、另有一层拦着）。性能与 v0.0.151 交替测：2000、5000 个元素的悬停、单击持平，编辑中的悬停每次多 0.01～0.03 毫秒 | 正式接入后：给图形写字，点字左右一点点 → 全选；往远处点 → 结束；写着字按住图形的右下角拖 → 图形移动，大小不变；写着一个图形，直接点另一个图形的字 → 光标到那里；写着字，把鼠标移到另一个对象的字上 → 变成文字光标。用手指各试一遍。看有没有误改大小、误结束。 |

## 新编辑底座按住 Command 点和拖（#289）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，J22–J28 七组、三百多个读数），写在 `engine/interaction/select.js`、`brush.js` 的注释和两份检查里，就是检查的期望值。不是 Mac 的电脑上是 Ctrl。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| B02（点） | 按住 Command 点，结果和 Shift 点一样：没选的加上，选着的去掉，选着的组换成里面的成员，空处保留选择；没选的要松手才选上。点选着的对象的字不写字，双击等于点两下，不裁剪、不新建文字；链接照样打开 | `tools/command-press.test.mjs`、`tools/renderer-preview/command-smoke.mjs` |
| B02（松手） | 点的结果看松手时按着什么：按着 Command 或 Shift 按下、松手前放开，就是普通的点；松手前才按上，选着的就去掉。按下时已经选上了的，看按下时 | 同上 |
| B03（拖） | 按住 Command 拖，在对象上、选着的对象上、选着的空心图形和画框里面、箭头的字上、空处，都是框选，什么都不移动；选着的先放开，加 Shift 保留。只有选着的组、多选框的空处还是移动（加 Option 复制）。按下时按着才算：以后再按还是移动，按着按下、放开再拖还是框选 | 同上 |
| B11、B14、C20、E05（手柄） | 缩放、旋转的手柄（一个、几个、组、文字两侧、图片旋转）：按下就是框选，选择当场放开，加 Shift 保留，加 Option 是涂抹。便签的圆点、箭头和线条的点：点一下和平时一样，拖是框选；加 Option 就当没有点 | 同上 |
| B03、B04、B05（框选中） | 按着 Command 或 Ctrl 要整个圈住才选上，Shift 按着才保留原来的，Option 按着是涂抹：都随时按、随时放，立刻变。Escape、失焦回到按下以后的选择 | 同上 |
| E06、F13（写字、裁剪中） | 写着字按在自己身上、角上：点是去掉，拖是框选；空处保留选择；另一个对象的字照 #290 打开。裁剪中手柄裁这一次、松手结束裁剪（#301），别处先结束裁剪：图里是去掉、拖是框选，图外保留选择，别的对象是加上 | 同上 |

Command 是哪个键只在 `engine/interaction/modifiers.js` 一处判断；吸附的临时反转、画框手柄裁框、图片手柄裁剪、选择都从它取。框选和涂抹合在 `brush.js`。

与旧版的有意差异：

- **按住 Command 拖画框的手柄是裁框**（B30，#135，已验收）；旧版是框选。画框旋转的地方、几个一起的手柄仍是框选。
- **框选到一半按 Option，涂抹的线从指针当时的位置起**；旧版从上一次移动的位置起，指针没碰到的也可能选上。

在组里框选到组外的对象见 #293；拖便签的圆点见 #292。Mac 上按着 Control 点和拖，#400 起和旧版一样当右键：选中按到的（按在空处就都不选），不拖、不框选（2026-12-04 旧版读数；早先记的「不选」和实测不符）；右键菜单本身归 #143。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 18 条；116 处故意改坏全部变红。真机 401 处读数（点、拖、手柄、圆点、框选途中换键、裁剪、写字）；真机 15 处故意改坏全部变红。性能与 v0.0.152 交替测：2000、5000 个元素的悬停、按下、框选、编辑都在 −2%～+3%，持平 | 正式接入后：按住 Command 点几个对象 → 一个个加上，再点去掉；按住 Command 从一个对象上拖出框 → 对象不动，框完整圈住的才选上，松开 Command 碰到就算；按住 Command 拖一个对象的角 → 框选，不缩放；按住 Command 拖图片的角 → 裁剪，拖画框的边 → 裁框。看有没有误移动、误缩放。 |

## 新编辑底座箭头连到什么（#285）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，K01–K10 十组、约两千个读数），写在 `engine/interaction/pick.js`、`connection-binding.js` 和 `renderer/connection-binding.js` 的注释里，就是检查的期望值。对象本身的外形和旧版一致后（#278），边上的读数会再对一次。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E01、E02（组） | 箭头连到组里指针下的那一个，不管组有几层、箭头自己是不是也在组里；两个成员之间的空隙里什么都不连。解组以后还连着。以前连在整个组上的箭头不变，跟着组走 | `tools/arrow-targets.test.mjs`、`tools/renderer-preview/targets-smoke.mjs` |
| E01（锁定、藏起来） | 自己锁着的跳过，连它下面的；锁着的组、锁着的画框里没锁的能连。看不见的、别的箭头、裁掉的部分不连 | 同上 |
| E01、E02（线条、笔迹） | 离中线不到 8 个屏幕像素就连，任何缩放、粗细、方向和两头外面都一样；连到线上离指针最近的那一点，马上就准，不用等；Option 是指针所在的地方。笔迹画成圈的按图形算，一个点和荧光笔按画出来的算 | 同上 |
| E01（叠着的） | 从上往下：线条、写了字的地方、填了色的和图片便签等，遇到就是它；空心图形在离边不到 8 个单位的里面连它（几个里面连边最近的），再往里先让给下面的实心，都没有才连最小的那个空心。画框下面的不连 | 同上 |
| E01（画框） | 画框里面、边上、名字上都能连，箭头自己在这个画框里也一样；名字下面的 4 像素缝不连 | 同上 |
| E02、A08（Command、Ctrl） | 按着就不连，拖到一半按下马上断开、放开又连上；箭头工具停着时也不描线；Shift 只管方向 | 同上 |
| E01（停在哪） | 线条和笔迹停在线前面 10 加两条线宽的一半；从另一头过来先碰到哪里就停在哪里，一条线来回折几次也一样；起点在里面的，从里面到里面不留空；从里面绕出来再回来的停在回来的地方 | 同上 |

`hold(point, zoom)` 是箭头能连到什么的唯一判断，拖端点和箭头工具都用它。连到对象的哪条线、缺口多大由渲染层的 `getConnectionTarget` 一处给出，画图和编辑用同一个。

与旧版的有意差异：

- **斜线条和弯线条的两头外面也算 8 像素**；旧版只算在线条的外框里，外框外一点都不算。
- **看不见的对象（透明度为 0）不连**；旧版会连。
- **箭头碰到没画完的线条的末端，停在线前面**；旧版从线的末端穿过去，或者缩成很短的一截。
- **一条线、一个对象自己连自己，不绕出去的，箭头停在两端的锚点上，不留缝**；旧版有时画反或不画。
- **起点在对象里面、连到外面的，弯箭头照样停在边前**；旧版弯的不留缝。

斜的、星形、心形等图形的外形从 #278 起和旧版一致，箭头停在画出来的曲线上，曲线图形上和旧版最多差约 1 个单位（有意，见 #278 一节）；折角箭头怎么绕不变，接在哪里见 #286；箭头落到对象上的哪一点、连上以后的层次见 #296、#295。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 12 条（组和嵌套、锁定、五档缩放和各个方向的线条、笔迹和荧光笔、四十多种叠法、画框和名字、按键、箭头工具、停在哪、连上以后移动和撤销）。103 处故意改坏，102 处变红，剩下 1 处在现有对象上看不出差别。真机 81 处读数，18 处故意改坏全部变红；悬停时的描线另在 hints-smoke 逐像素核对。旧版 K01–K11 的读数逐条比对过，和旧版不一样的都写在上面。性能与 v0.0.153 交替测：普通悬停持平；箭头工具移动每次多 0.01 毫秒，拖箭头一头每次多 0.05～0.13 毫秒（2000 个元素 0.41→0.47，5000 个 1.34→1.47） | 正式接入后：把两个图形编成组，从箭头工具拖到其中一个上 → 描的和连的都是那一个，不是整个组；把组里两个之间的空隙当终点 → 不连；把箭头拖到一条线条、一条笔迹上 → 差几个像素也连得上，箭头尖停在线前面一点；按住 Command 拖 → 不连；把箭头拖到叠着的空心框里 → 下面有实心的连下面的。看有没有连错对象、箭头尖碰到线或离得太远。 |

## 新编辑底座箭头落在哪一点（#296）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，L03–L16 十四组，缩放 10%–800%），写在 `engine/interaction/connection-binding.js`、`landing.js`、`pointer-pace.js`、`create-connection.js` 的注释和两份检查里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E01、E02（什么时候算那一点） | 拖着一头到一个对象上，走得慢（每毫秒不到半个屏幕像素）碰上就是指针所在的那一点；走得快先连到对象上，箭头朝正中间，从到它上面起 0.32 秒以后才是那一点，停不停、有没有再动都一样。换到另一个对象、离开再回来，重新看。任何缩放一样 | `tools/arrow-places.test.mjs`、`tools/renderer-preview/places-smoke.mjs` |
| E02（原来就连着） | 原来连着某一点的，在同一个对象里拖一直是那一点；原来连的是对象，从开始拖起 0.32 秒。另一头已经连在同一个对象的某一点上，这一头马上也是 | 同上 |
| E01（箭头工具的起点） | 工具在对象上待满 0.6 秒，动不动都算，或者按住满 0.32 秒再拖，起点就是按下的那一点，否则朝正中间。手指没有「待着」，只看按住多久。只按下、还没拖，什么都不连。按下时、开始拖时按着 Option 就是准的那一点，按着 Command 或 Ctrl 起点不连；以后再按不改起点 | 同上 |
| E02（吸到正中间） | 离外框正中间不到短边的 15%（画布单位，最小 4、最大 16 屏幕像素）就吸到正中间，起点也一样；Option 不吸，线条和笔迹不吸 | 同上 |
| E01（两头同一个对象） | 两头的锚点一模一样时，终点横向让开宽度的 5%，箭头不会缩成一个点 | 同上 |
| E01（画在哪） | 直的、弯的箭头的锚点画在外框里 0.1%～99.9%，存的不变；折角的不收。直的、弯的两头连同一个对象时，没按那一点算的也画到存的那一点 | 同上 |

连着的一头只有还要等的时候才要下一帧，等到了就不再要。

与旧版的有意差异：

- **拖起点到终点那一点上，终点让开，拖开以后终点回到原来的地方**；旧版终点一直留在让开的地方。
- **从一个对象快着换到另一个上，马上朝正中间**；旧版有一下还是那一点，接着才朝正中间。
- **Option、Command 一松开就算松开**；旧版要等 0.15 秒左右。
- **箭头工具按下以后才开始算快慢**；旧版把按下以前怎么走的也算进去。

折角箭头的四个接点见 #286，连上以后的层次见 #295。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 11 条（慢的、快的、停下不动、换对象、离开再回来、原来就连着、另一头连着、箭头工具待着和按住、Option、Command、Ctrl、吸到正中间、两头同一点、画在外框里、五档缩放、手指）。139 处故意改坏，138 处变红，剩下 1 处改了没有效果。真机 62 处读数（真实鼠标的快慢和真实时钟），21 处故意改坏全部变红。性能与 v0.0.154 交替测：2000、5000 个元素的悬停、箭头工具移动、拖箭头一头都在 −4%～+3%，持平 | 正式接入后：抓着箭头一头很快地甩到一个图形上 → 箭头朝着图形正中间，停一下就变成指针所在的那一点；慢慢移进去 → 一碰上就是那一点；移到正中间附近 → 吸到正中间；选箭头工具，停在图形上一会儿再拖出来 → 起点就在按下的地方，不停就拖 → 起点朝正中间。看快慢和等的时间顺不顺手。 |

## 新编辑底座折角箭头的接点（#286）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，L01–L20 二十组，缩放 5%–800%，1、2、4 倍屏，深浅两套），写在 `engine/interaction/landing.js`、`connection-binding.js` 的注释和检查里，就是检查的期望值。先按 #296 算不算指针所在的那一点，算的时候才落在下面这些地方；直的、弯的箭头没有这些。距离都是屏幕像素，短边是对象外框的短边（画布单位，不跟缩放），它的 15% 不小于、不大于括号里的数。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E01、E02（碰得到） | 折角箭头的一头、折角箭头工具，离对象轮廓 8 个画布单位以内就算碰到；斜角按距离；盖在上面的先要 | `tools/elbow-places.test.mjs`、`tools/renderer-preview/elbow-smoke.mjs` |
| E02（落在哪） | 先合适的算：离正中间不到 15%（4～24）→ 正中间；离竖中线、横中线不到 15%（4～16）→ 那条线朝指针一侧的接点，两条都在取近的，一样近取竖的；离某个接点不到 15%（4～24）→ 它；离轮廓不到 15%（4～20），里外都算 → 轮廓上最近的地方；其它 → 指针所在的地方，在对象外面也一样。正好等于不算 | 同上 |
| E02（接点在哪） | 过外框正中间的横线、竖线碰到轮廓最远的地方，跟着对象转；一侧碰不到就没有那一个。对象在屏幕上不足 32 宽，左右两个没有；不足 32 高，上下两个没有。线条、没画完的笔迹没有接点和正中间 | 同上 |
| E02（按键） | Option 是指针所在的地方，不吸也不显示；Command、Ctrl 不连；Shift 不影响 | 同上 |
| E02（连上以后） | 对象移动、改大小，箭头还从那一边接；两头在同一个接点上，终点横向多 0.05。一次保存、一次撤销 | 同上 |
| A08（看得见的） | 按住连着的一头、拖着一头在对象上、箭头工具停在对象上：每个接点一个圆圈，和控制点一样（半径 4、线宽 1.5、里面白色）。吸住的那个多一圈半径 12 的光晕；落在边上，那里一圈半径 8 的光晕，没有圆圈；落在正中间、里面没有光晕。大小不跟缩放，深浅两套。按住没连着的一头没有，拖起来才有；松开、取消、失焦、指针离开画板就没有 | 上面两份、`tools/handle-painter.test.mjs`、`tools/renderer-preview/hints-smoke.mjs` |
| E01（箭头工具） | 停上去马上有圆圈，待满 0.6 秒才有光晕，按下马上有；线条不用等 | 同上 |

接点和光晕画在描边同一块画布上，在描边、虚线和选框上面，控制点下面；颜色和大小都是 DESIGN.md 的令牌。

与旧版的有意差异：

- **对象在指针下面被别处移动、改大小，接点马上跟着**；旧版等指针动了才更新。
- **松开 Option、Command、Ctrl，接点马上回来**；旧版等 0.15 秒左右（和 #296 同一条）。
- **斜的、弯的笔迹两头和外面照 8 个像素算**；旧版还要在它外框附近（和 #285 同一条）。

图形的外形从 #278 起和旧版一致（云朵见 #381）；笔迹的外形从 #378 起和旧版一致，接点跟着一致。按住半秒就算开始拖见 #299，按住 Option 拖端点见 #298。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 8 条（落在哪的五级、不足 32 像素、接点跟着转、外面 8 个画布单位、两头同一个接点、看得见的、箭头工具、连上以后移动和撤销）。161 处故意改坏，154 处变红，6 处改了没有效果，1 处由真机像素核对。真机 126 处读数，接点和光晕在两套主题、1 倍和 2 倍屏逐像素核对（5632 个像素）；32 处故意改坏，31 处在真机上变红，剩下 1 处画面上看不出（状态里留着已经不显示的接点），由单元测试查出。性能与 v0.0.155 交替测：普通悬停持平；拖折角箭头一头每次多 0.02～0.14 毫秒（5000 个元素 1.17→1.31），箭头工具移动每次多 0.003～0.006 毫秒 | 正式接入后：把一条折角箭头的一头拖到一个图形上，停一下 → 四边各有一个小圆圈；靠近哪个就吸到哪个，吸住的有一圈淡蓝；沿着边走 → 贴着边，一小圈淡蓝；靠近正中间 → 吸到正中间；移动、放大那个图形 → 箭头还从那一边接；旋转的图形、便签、画框、图片 → 一样；深色下再看一遍。看圆圈和光晕的大小颜色、吸的距离顺不顺手。 |

## 新编辑底座裁剪框与裁剪中转图片（#287）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标、键盘和触摸，N01–N07 七组，缩放 10%–800%，1、2、4 倍屏，深浅两套），写在 `engine/interaction/image-crop.js`、`selection-handles.js`、`renderer/handle-painter.js` 的注释和检查里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| F13（样子） | 裁剪框和选择框画在同一块画布上：线宽 1.5；四角外面各一个 L，宽 8/3 像素，沿两边各伸 8 像素；四边正中外面各一条短条，一样宽，长 16 像素；都是选择蓝，不向整像素靠，跟着图片转和翻。大小不跟缩放，深浅两套一样 | `tools/crop-frame.test.mjs`、`tools/handle-painter.test.mjs`、`tools/outline-painter.test.mjs`、`tools/renderer-preview/crop-smoke.mjs` |
| F13（图太小） | 宽或高在屏幕上不到 40 像素，只剩左上和右下的 L，没有短条；点的地方不减少 | 同上 |
| F13（什么时候画） | 进入裁剪、悬停、按住时画；拖角、拖边、拖图时不画，框外的原图还在；按住角外的旋转区起，框和框外的原图都不画；松手、取消再画。滑块缩放取景时一直画 | 同上 |
| F13（转） | 裁剪中角外的旋转区能转图片，Shift 按 15 度一格，裁剪的范围不变，一次提交，松手还在裁剪；转到一半按 Esc 转回去，还在裁剪；撤销以后还在裁剪；双击旋转区恢复整张图；按着 Command 按旋转区是结束裁剪、框选 | 同上 |
| F13（光标） | 框里面、外面都是普通光标，拖图时才是移动；边和角的光标跟着图片转 | 同上 |
| F13（手指） | 下面有和选中时一样的旋转柄（太窄的在左边，太小的没有）；角 22 像素内、边从头到尾、旋转柄 22 像素内都能按；角先于边，边和旋转柄谁离得近算谁 | 同上 |

不再有裁剪框专用的页面元素，`overlay-handle-stroke` 令牌删除，新增 `overlay-crop-width`、`overlay-crop-arm`、`overlay-crop-bar`。

与旧版的有意差异：

- **小图的边仍然能按**；旧版宽或高不到 40 像素就按不到边。
- **手指按边，外面 22 像素、里面不超过四分之一（6～22）都算**；旧版里外各 13 像素。
- **圆形裁剪的框不多出旧版那条差 0.09 像素的细边**。
- **保存还没完成时不能接着转或裁**，和选中时转动、缩放一样。

裁剪中按在别处、拖图按 Shift、Command 拖手柄之后、空格拖画板之后见 #301。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 9 条（样子和手柄、40 像素、手指的范围、什么时候画、转动和双击、转到一半的各种打断、Command、光标、锁定和远端改动）。122 处故意改坏，120 处变红，2 处改了没有效果（另有一层兜住）。真机 89 处状态和 788 个像素（1、2、4 倍屏，两套主题，五档缩放，转过、翻过、圆形、六种大小，鼠标和手指），33 处故意改坏全部变红。性能与 v0.0.156 交替测：拖角、拖图持平，裁剪中悬停每次多 0.002～0.003 毫秒，移视角每次多 0.01～0.015 毫秒 | 正式接入后：双击一张图片 → 四角是细的 L，四边中间是短条，粗细、颜色顺眼；拖一条边 → 拖的时候框不见了，松手回来；鼠标移到角外面一点 → 光标变成旋转，拖 → 图片转，松手还在裁剪；再双击那里 → 恢复整张；触屏上双击图片 → 下面有个小圆圈，拖它能转，四条边从头到尾都好按；深色下、缩小放大后再看一遍。 |

## 新编辑底座拖便签的圆点（#292）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，N08–N12 五组），写在 `engine/interaction/note-editing.js`、`note-geometry.js`、`select.js` 的注释和检查里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| B33（拖圆点） | 选中一张便签，按住四边的圆点：不到 4 个屏幕像素是点（在邻位长出一张，或进已有的那张）；过了 4 像素，长出一张新便签，按住的地方在它正中，跟着指针走；新便签选中，拖着时没有选框，原来那张的圆点收起；松手直接写字 | `tools/note-drag.test.mjs`、`tools/renderer-preview/note-smoke.mjs` |
| B33（长什么样） | 颜色、字号、字体、对齐、字的颜色、大小倍数、整体透明度、转角都跟原来那张一样，内容是空的、纸是方的；原来那张在画框或组里，新的也在同一个画框或组里。缩小放大画板、放大过的便签、转过的便签都一样 | 同上 |
| B33（拖着） | 和拖一个选中的便签一样：Shift 只走一个方向，靠近别的便签的邻位不到 10 像素吸过去，进出画框跟着指针；Option 不复制；邻位已经有一张也照样拖出新的 | 同上 |
| B33（保存和撤销） | 长出、拖动和松手后写的第一段字是一次保存、一次撤销；拖着按 Esc，新便签留在当时的位置、选着、不写字，算一次改动；之后松手不再动它 | 同上 |
| B33（Option） | 按住 Option 按圆点算按在便签本身：点了什么都不做，拖是复制这张便签 | `tools/note-drag.test.mjs`、`tools/command-press.test.mjs` |

与旧版的有意差异：

- **拖着按 Esc 以后还是选择工具**；旧版会切到便签工具，下一次点画布又长出一张便签。
- **拖到一半焦点离开画布（切到别的窗口、点进输入框），拖动停下，新便签留在当时的位置**；旧版接着拖、松手写字。新版拖动对象本来就是失焦就停。

旧版离开画框要晚一次移动才算、松开 Shift 要过几十毫秒才解除，普通拖动也是这样，这里没有跟。点圆点的同时画框被别处锁上见 #306。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 8 条（4 像素、四个方向、按住的地方在正中、样式和大小、缩放、转角、Shift、Option、吸附、邻位被占、画框和组、Esc／指针被收走／失焦、来源被改或锁上、松手前没收到移动）；31 处故意改坏全部变红。真机：便签检查加上拖圆点（不到 4 像素不长、长出的位置、拖着没有选框和圆点、跟到松手处、松手写字、一次撤销、Esc 留下、Option 点圆点），12 处故意改坏全部变红。性能与 v0.0.157 交替测 2000、5000 个元素：选中便签时的悬停持平（0%～+2%），拖便签持平（−7%～−4%）；拖圆点长出的便签每步 0.44／1.19 毫秒，和拖一张便签（0.42／1.21 毫秒）一样 | 正式接入后：选中一张便签，按住右边的圆点往右拖 → 一张新便签跟着鼠标走，按住的地方在它正中；松手 → 直接打字；Cmd+Z 一次 → 新便签没了；拖到一半按 Esc → 新便签留在那里、选着；按住 Option 点圆点 → 什么都不长；转过的、放大过的、画框里的便签各试一下 |

## 新编辑底座在组里框选和涂抹（#293）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，N13–N15 三组），写在 `engine/interaction/brush.js`、`targets.js`、`scribble.js` 的注释和检查里，就是检查的期望值。下面「进了组」指点组两下、选着里面的成员。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| B03（进了组框选） | 整张画板上碰到的都算，不只组里的：只碰到组里的，选它们，还在组里；碰到组外的，离开组，选中的东西在哪一层就退到哪一层（都在一个组里就在那个组里，否则回到画板）。组里套组、画框里的组都一样 | `tools/group-brush.test.mjs`、`tools/renderer-preview/selection-semantics-smoke.mjs` |
| B03（松手） | 松手时按最后那一层再算一遍：组员碰到了，但已经离开它的组，就换成整个组。比如同时碰到组里的 b 和组外的 z，拖着时是 b 和 z，松手是整个组和 z | 同上 |
| B03、B04（完全圈住） | 按住 Command 或打开环绕选择：圈住组里的一个成员就算整个组（没进组时也是），只圈住一部分不算；套组算最外层。进了组只圈住成员时就是那个成员 | `tools/group-brush.test.mjs`、`tools/selection-brush.test.mjs`、`tools/renderer-preview/selection-semantics-smoke.mjs` |
| B03（Shift） | 原来选的成员留着，和新碰到的一起；组和它的成员不会同时选上，整个组都选上时只留组 | `tools/group-brush.test.mjs` |
| B05（涂抹） | 涂过的都留着，各按涂到那一刻所在的层算：先涂到 b 再涂到 z 是 b 和 z；离开组以后再涂到组员，就是整个组。松手不再换算 | 同上 |
| B03（Escape） | 拖着按 Escape：原来什么都没留就什么都不选，留在当时那层；按着 Command 拖的，回到原来选的成员、回到组里 | 同上 |

框到以后又退回空处，什么都不选，留在当时那层（碰到过组外的，就已经离开组）。锁住的、看不见的照旧框不到、涂不到。原来「完全圈住要圈住整个组」和「进了组框选不出组」是 2026-11-26 按推断写的，这次按旧版读数改了。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 10 条（只碰组里、碰组外、松手换算、退回空处、Escape、Shift、Command 圈住、涂抹、套组、画框里的组、锁住和看不见的），改了两条旧检查；28 处故意改坏，27 处变红，1 处和原写法等价，已改成更简单的写法。真机在一个画板上从组里框到组外、松手换成整个组、没进组时 Command 圈住一个成员；3 处真机故意改坏全部变红。框选、组里框选、涂抹每一步的耗时与 v0.0.157 交替测 2000、5000 个元素：框选快 5%～7%，组里框选快 5%～10%，涂抹持平 | 正式接入后：把两个图形编组，点两下进到组里，从空处拖框碰到组外的一个图形 → 选中它，离开组；框同时碰到组里一个和组外一个 → 拖着时是这两个，松手是整个组和组外那个；按住 Command 从组外圈住组里一个图形 → 整个组选上；按住 Option 涂抹组里一个再涂组外一个 → 两个都选上 |

## 新编辑底座箭头连上以后的层次（#295）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，K01、K03、N16–N20 七组），写在 `engine/arrow-layers.js` 的注释和检查里，就是检查的期望值。下面「层」指画板本身、一个组或一个画框里面那一排对象，排在后面的盖住前面的。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E01（两头都连上） | 箭头放进两个对象共同在的最里面那一层（同一个组或画框里就在那里，否则在画板上），紧贴在两个里排在上面的那个（或包着它的组、画框）正上方，原来在哪都一样；连到画框本身算画框外面；两头连同一个对象也一样 | `tools/arrow-layers.test.mjs`、`tools/renderer-preview/targets-smoke.mjs` |
| E01（只连一头） | 放进箭头原来所在的层和那个对象所在的层共同的那一层，紧贴在那个对象（或包着它的组、画框）正上方 | `tools/arrow-layers.test.mjs` |
| E01（画的时候） | 用箭头工具画，拖着时就已经在那一层、那个位置，松手一次保存；和旧版一样先连起点、松手连终点，两次各按下面「什么时候重新摆」摆（AL1、AL16–AL19，#309） | `tools/arrow-layers.test.mjs`、`tools/renderer-preview/targets-smoke.mjs` |
| B19、B20、B28（换层） | 连着的对象进出画框、编组、解组，或包着它的组、画框被拖进拖出画框，箭头跟着换层；换层时箭头在画布上一点不动，转过的画框也一样 | `tools/arrow-layers.test.mjs` |
| C16–C19（前后次序） | 连着的对象自己换前后，箭头跟到上面那个的正上方；包着它的组、画框只换前后，箭头不跟；箭头自己置前、置后、前移、后移都挪不动；一次挪了几根的保持原来的先后；没连着的箭头照常挪 | 同上 |
| E02（什么时候重新摆） | 连上、换到别的对象、在对象上换连接点时重新摆；只改样子、只挪位置、断开一头不动；已经在连着的对象上面、中间只隔着箭头（连没连都算）的一点不碰，隔着线条或别的对象才挪到紧贴（AL13、AL14、AL20、AL21，#309）；打开时就放错层的画板，没碰到箭头不改 | 同上 |
| B19（和别的对象编组） | 连着别处的箭头和没连着的对象一起编组，箭头回到原来那层，组里只剩一个就不成组 | 同上 |
| B22（锁住） | 箭头锁着、要进的画框或组锁着，都留在原处 | 同上 |
| B25（撤销） | 连上和换层是同一次改动，撤销一次全部回去，重做全部回来 | 同上 |

连着的对象所在的组只剩它一个、自动解散时，它留在组原来的位置，箭头跟着它，和旧版一样（#308，见「编组和解组放在哪一层」一节）。

复制（Mod+D、按住 Option 拖）连着的箭头，副本连着副本，先放在原箭头正上方，再按同一规则摆（#309，见下一节）；复制粘贴没在旧版量（不读写系统剪贴板），按同一规则摆。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 14 条（两头、一头、连到画框本身、画的时候、进出画框、编组解组、组和套组被拖进拖出画框、自己换前后、组和画框只换前后、箭头自己挪不动、几根一起挪、什么时候重新摆、本来就对不碰、打开时放错的不改、换层不动位置、锁住、撤销重做、和别的对象编组、组自动解散、拖着时的预览、拖着时有对象插进来），改了 6 条旧检查。故意改坏：第一轮 28 处 8 处没抓到，其中 2 处和原写法等价、已删掉多余的判断，1 处查出「组、画框只换前后」没在旧版量过、补量（N19、N20）后按读数改了规则，5 处补了检查；为速度改写以后再做 35 处，33 处变红，2 处只影响快慢、不影响结果。真机：组里用箭头工具从一个画到另一个，拖着时和松手后箭头都夹在 c 和组里更上面的 w 之间，撤销一次就没了；3 处真机故意改坏 2 处变红，第 3 处（本来就在对的位置不动）真机画箭头时走不到，单元检查里已变红。速度与 v0.0.159 交替 5 轮测 2000、5000 个元素：一批改动收尾（挪一个、挪 2000 个、置前）−6%～+3%，拖着连接点在同一个对象上滑、拖动对象的预览 −8%～+7%，都算持平；拖着一头每一步都换到另一个对象时慢 41%～58%（每换一次多 0.3～0.7 毫秒），平常只在换到新对象的那一步发生。第一次测画箭头每步慢 7 倍，改成用画板现成的索引、没有对象换位置就用上一步的结果以后才是这个数。 | 正式接入后：把两个图形编组，点两下进到组里，用箭头工具从一个画到另一个 → 箭头在组里，盖在两个图形上面，原来压着组的东西仍压着箭头；把箭头连着的一个图形拖进画框 → 只有它进去时箭头留在外面，另一头也进去以后箭头跟进画框；把箭头连着的图形置于最前 → 箭头跟到它上面；选中箭头按置于最前或最后 → 箭头不动；撤销一次 → 箭头和层次一起回去 |

## 新编辑底座复制放在哪一层（#309）

正式应用仍使用旧编辑器。旧版读数在 2026-12-03 取得（当前正式版的旧编辑器，离屏、只放行本页、合成画板，原生鼠标和键盘；D01–D21 复制、AR1–AR8 复制连着的箭头、AL1–AL21 箭头什么时候重新摆；编组解组 G01–G17 见下一节），写在 `tools/layer-order.test.mjs` 和 `tools/arrow-layers.test.mjs` 里，就是检查的期望值。「层」的意思同上一节。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| B10（Mod+D）、B09（按住 Option 拖） | 每个副本紧贴在自己的原件正上方，同一层里：一个、几个相邻、几个不相邻、先选上面的、组里、画框里、画板和画框里各一个、整个组、整个画框都一样；连续复制，新副本在上一个副本正上方 | `tools/layer-order.test.mjs`、`server/engine-duplicate.test.mjs` |
| B10、B09（连着的箭头） | 副本连着副本，先放在原箭头正上方，再按上一节的规则摆：中间只隔着箭头就不动，隔着对象就挪到紧贴连着的副本 | `tools/layer-order.test.mjs` |

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 4 条新加（复制放哪、复制连着的箭头、只隔箭头不挪、画箭头两次摆），改了 1 条旧检查的期望（副本在同层最上，是 #309 要改的）。故意改坏 3 处（线条也算可隔、只隔箭头也挪、副本放同层最上），都变红。 | 切换前集中体验：几个叠着的对象，选不挨着的两个按 Cmd+D → 两个副本各自紧贴在原件上面；按住 Option 拖出 → 同样。 |

## 新编辑底座编组和解组放在哪一层（#308）

正式应用仍使用旧编辑器。旧版读数和上一节同一次取得（G01–G17：不相邻的几个编组再解组、组里删到只剩一个、组移动或转过或换过前后再解组、组里换过先后、画框里、套着的组），写在 `tools/layer-order.test.mjs` 里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| B19（编组） | 组放在选中的对象里最上面那个的位置，组里保持原来的先后 | `tools/layer-order.test.mjs` |
| B20（解组、删到只剩一个自动解散） | 成员按组里的先后放回组所在的位置，不回编组前的位置；组移动、转过、换过前后，组里换过先后，在画框里，套着的组，都一样。编组后马上解组、中间没隔着别的对象时，记录逐值还原（`group-provenance.js` 的用途不变） | `tools/layer-order.test.mjs`、`server/engine-groups.test.mjs`、`tools/arrow-layers.test.mjs` |

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 1 条新加（编组解组放哪，17 组读数），改了 3 条旧检查的期望（解组回编组前、组自动解散后回编组前，都是 #308 要改的）。故意改坏 3 处（解组回编组前、成员挨着的判断写错、从不保留原索引），都变红；不改引擎时 6 项红。 | 切换前集中体验：几个叠着、不挨着的对象编组再解组 → 它们挨在一起，在原来最上面那个的位置；组里删到只剩一个 → 它留在组原来的位置。 |

## 新编辑底座鼠标光标（#302）

正式应用仍使用旧编辑器。旧版读数在 2026-12-03 取得（当前正式版的旧编辑器，离屏、只放行本页、合成画板，原生鼠标；C01–C19：选中、转过 30 度、拖着改大小和旋转、拖着对象、箭头的点、裁剪、各工具、放大镜、深色、2 倍屏）：每种情形读画布上实际用的光标。旧版的光标是它自己画的 32px 图，只看样子、没有取用。新底座的光标按用户定的「整个画板只用一套图标」，全部取自 Lucide，样子写在 DESIGN.md。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| 选中时的手柄 | 角和边是改大小的两头箭头，角外是旋转的弧形箭头；跟着对象转到任意角度（转 30 度的对象，左上角是 75 度），不再只取最近的四个方向；旋转区以前是十字 | `tools/canvas-cursors.test.mjs`、`tools/selection-handles.test.mjs`、`tools/crop-frame.test.mjs` |
| 拖动中 | 拖着旋转时弧形箭头跟着转；拖着改大小时不变；拖着对象和裁剪里拖图是四向的移动，松手、取消收回 | `tools/canvas-cursors.test.mjs`、`crop-smoke.mjs` |
| 各工具 | 画东西的工具（画笔、荧光笔、橡皮、文字、便签、箭头、线条、图形、画框、激光、标注）都是十字；抓手张开、拖动时握住；放大镜；选择工具下其余是箭头，文字上是文字光标，链接上是小手 | `tools/canvas-cursors.test.mjs`、`hints-smoke.mjs`、`text-format-smoke.mjs` |
| 样子 | 八种都是 Lucide 的图标（箭头、改大小、移动、十字、放大镜、两只手；旋转 Lucide 没有，按它的规范补画），按 24px 原大放在 32px 方格里，线条落在整像素上；白边加 Mac 系统光标同样的投影；箭头实心，其余是线；改大小只用一张图转；深浅两套画板相同；换不了图时退回最接近的系统光标 | `tools/canvas-cursors.test.mjs` |
| 一套图标 | 整个画板只用 Lucide，界面和渲染层锁定同一版本；引入别的图标库时基础检查报错 | `tools/check-icon-library.test.mjs` |

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 7 条新加（手柄光标和任意角度、拖动中、各工具、每张图取自 Lucide 原图且 24px 原大、补画的旋转图标照规范、图标库只有一套且版本锁定两条），改了 2 条旧检查的期望（以前按屏幕方向取四种名字，旋转区是十字）。故意改坏 12 处（箭头换成别的图、图不在整像素上、白边宽度不对、放大镜填白、改大小不转、补画的图标不在整数格上或偏离中心、放行别的图标库、两个版本可以不同、渲染层不放行 lucide、改大小按 45 度取整、拖对象不显示移动），都变红。逐像素检查：1 倍、2 倍屏的真实像素放大，和旧版并排，深浅两套画板，横竖的线都落在整像素上；第一版自己画的图边缘发虚、手成一团，因此改用 Lucide。 | 在真屏幕上看（截图里没有鼠标，AI 看不到）：选中一个转过的对象，指针放到角上、边上、角外 → 箭头的方向跟着对象斜过去；按住角外拖着转 → 弧形箭头跟着转；在 Retina 屏和深色画板上，八种光标都清楚、不糊。 |

## 新编辑底座按住 Option 从点上拖（#298）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标和键盘，N21、N22 两组共 23 种按法），写在 `tools/option-copy.test.mjs` 里，就是检查的期望值。下面「点」指选中的箭头、线条上能拖的圆点：两头、中点、线条中间的点和能加点的地方。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| B09（按着 Option 按在点上） | 按着 Option 按在箭头、线条的点上拖，和按在它身上一样：复制整条，移动复制出来的，原来的不动，复制出来的不连到经过的对象上；直的、折角的箭头和线条都一样，没选中的也一样 | `tools/option-copy.test.mjs`、`tools/renderer-preview/targets-smoke.mjs` |
| B09（连着对象的箭头） | 从连着的那头（在对象里面）按着 Option 拖，复制的也是这条箭头，不是下面的对象；复制出来的不连，停在原来看得见的地方；原来的还连着 | `tools/option-copy.test.mjs` |
| 拖着途中才按 Option | 还是拖这个点，不复制；箭头的头照样连上 | `tools/option-copy.test.mjs`、`tools/renderer-preview/targets-smoke.mjs` |
| 箭头上的字 | 按着 Option 按在字上拖，选没选中都是拖字，不复制 | `tools/option-copy.test.mjs` |
| 便签的圆点 | 按着 Option 按下是复制整张便签；拖着圆点途中再按，还是长出一张新的去写字（另见 #292） | 同上 |
| 写字时、右键 | 写着箭头上的字时没有点：按着 Option 按在连着的那头，复制的是下面的对象，和写字时按别处一样；右键按在点上拖，不拖点也不复制 | 同上 |
| 保存和撤销 | 复制是一次保存，撤销一次就回去，选中回到原来那条；Esc、失焦全部还原，什么都不存 | 同上 |

拖箭头上的字，旧版从开始拖动的那一刻算起，新版从按下的点算起，差拖动门槛那几个像素：用户定为保留新版，见「新编辑底座拖箭头上的字（#312）」一节。真机检查里有一次截图没画出原来那条箭头，之后 13 次没复现，另见 #313。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 8 条（各种点按着 Option 复制、连着的箭头、途中才按、字、便签圆点、写字时、右键、Esc 和失焦），改了 2 条旧检查。故意改坏：新代码 8 处，6 处变红（其中 2 处是补了写字时、右键两条检查以后），1 处是多写的判断、已删掉，1 处和原写法等价（点只有按着 Option 时才会落到选择工具）；原有的「写字中、裁剪中、临时工具」三处判断各改坏一次，被前面的流程挡住，改坏不改变结果。真机：选中箭头，按着 Option 从头上拖出一条复制、原来的不动、撤销一次就没了；拖着头途中才按 Option 还是拖头；2 处真机故意改坏全部变红。不涉及速度：只在按着 Option 按下那一下多看一次点。 | 选中一条箭头，按着 Option 从它的头上拖 → 多出一条跟着走，原来的不动，撤销一次就没了；先按住箭头的头拖，拖着时再按 Option → 还是在拖这个头；对线条中间的点也试一次 |

## 新编辑底座按住不动半秒算开始拖（#299）

正式应用仍使用旧编辑器。旧版读数在 2026-12-01 取得（v0.0.106，离屏、断外网、合成画板，原生鼠标、键盘和手指，N23–N30 八组共 78 种按法），写在 `tools/long-press.test.mjs` 里，就是检查的期望值。下面说的都是用选择工具按住。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| 按住对象不动 | 按住不动半秒就当成已经开始拖（从按下算起，途中挪不到 4 像素不重新算）：对象、选着的对象、选着对象上的字、按着 Shift、组员（拿起整个组）、两个都选着时框里的空处都一样，这时什么都还没动；之后再挪，从按下的地方算起，挪多少动多少 | `tools/long-press.test.mjs`、`tools/renderer-preview/selection-semantics-smoke.mjs` |
| 按住半秒以后松手 | 不算点一下：不进写字，Shift 不取消选中，选着的组不进组；什么都没动就什么都不存 | 同上 |
| 按着 Command | 有选着的就拖选着的：按在别的对象上、选着的空心图形里面都一样，在组里就还在组里。什么都没选时拿起按着的那个：组员拿起整个组；在组里按组外的，退出这个组 | `tools/long-press.test.mjs` |
| 按着 Option | 到半秒时复制一份叠在原处；松手时复制出来的留在原处，被选中 | 同上 |
| 手柄、转角、点 | 角和边的手柄开始改大小，转角开始转；箭头的头开始拖，在对象里面松手就连上；箭头中点开始拖弯；按着 Command 也是拖点；便签的圆点长出一张新便签，松手去写字 | 同上 |
| 箭头上的字 | 按住半秒是拖整条箭头，不是拖字，选没选着都一样 | 同上 |
| 不算的 | 空白处按住不框选；右键、小地图，以及画图形、箭头、便签、文字的工具，按住和点一下一样；途中换工具、窗口失焦就不等了 | 同上 |
| 手指 | 手指按住一样 | 同上 |
| 保存和撤销 | 之后的拖动一次保存、一次撤销；Esc 全部还原 | 同上 |

这半秒靠画面刷新计时，只有用选择工具按着、还没挪开时才多要刷新，到点、松手、挪开就停。按住箭头连着对象的那一头不动，「停一会儿就落在指针那一点」（#296）从按住满半秒开始计时，因为这时才算开始拖。#281 记过的有意差异「按久了再松手也算点一下」从这一版起取消，和旧版一样。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 9 条（到点前后、松手、途中挪一点点、之后挪动和撤销、Esc、Command 的各种情况、Option、组、空白、四种画东西的工具、手柄和转角、箭头的头和中点、便签圆点、箭头的字、两个选着的空处、手指、右键、取消、小地图、途中换工具），改了 1 条旧检查（#296 箭头的头按住时从什么时候计时）。故意改坏：新代码 32 处全部变红；第一轮漏了 7 处，补了检查。补检查时又去旧版读了按着 Command 的几种情况（N26、N29、N30），据此改了两处：选着的空心图形里面能拖；在组里按着 Command 不会把组弄丢。还改了一处：途中换工具以后不再一直要刷新。真机：真实鼠标按住不到半秒还没开始拖，过半秒开始拖、不再要刷新；松手不保存；按住半秒再挪跟着挪，撤销一次回去；4 处真机故意改坏全部变红。速度：只在按下时记一下时刻，按着不动时每次刷新比一次时间。 | 按住一个图形不动约一秒再拖 → 跟着走，撤销一次回去；按住一个图形不动约一秒直接松手 → 什么都不变，也不进写字；选着一张便签，按住它旁边的圆点不动约一秒再往下拖 → 长出一张新便签；选着一条箭头，把它的头拖进一个图形、按住不动约一秒再松手 → 连上 |

## 新编辑底座裁剪中按在别处、Shift 拖图、Command 拖角和拖画板（#301）

正式应用仍使用旧编辑器。旧版读数在 2026-12-02 取得（仓库里的旧编辑器，离屏、断外网、合成画板，原生鼠标、键盘和触摸，N31–N33 三组），写在 `tools/crop-press.test.mjs` 里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| F13（裁剪中按在框外） | 先结束裁剪，这一下再照普通按下处理：空处取消选择、拖是框选，按着 Shift 保留选择，按着 Option 是涂抹；按在别的对象上选中它、拖就跟着走，按在组员上选中整个组，按着 Shift 是加上；手指一样。框外露出的原图也算框外。右键按在哪里都什么都不做，还在裁剪 | `tools/crop-press.test.mjs`、`tools/renderer-preview/crop-smoke.mjs` |
| F13（Shift 拖图） | 按着 Shift 拖图，取景只沿屏幕上走得多的那个方向动，横竖一样多时走横的；转过的图也按屏幕的横竖。拖到一半按下或放开 Shift 立刻变；Esc 撤掉，还在裁剪；一次提交。拖角、拖边途中按下或放开 Shift，锁不锁比例也立刻变（这一条没在旧版读，照新底座其他拖动的做法） | 同上 |
| F13（Command 拖角或边） | 裁剪中按着 Command 拖角或边：照样裁这一次，松手就结束裁剪，图还选着；拖到一半先松开 Command 也一样；拖到一半按 Esc，裁剪撤掉并结束裁剪。一次提交 | 同上，另有 `tools/command-press.test.mjs` |
| F13（拖画板、改视角） | 裁剪中按住空格拖画板、中键拖画板、程序改视角，之后还在裁剪；这时按 Esc 退出裁剪、图还选着，再按一次才取消选择 | 同上 |

与旧版的有意差异：

- **拖图途中松开 Shift 立刻解除**；旧版要过几十毫秒才解除，普通拖动也是这样（见 #292），这里没有跟。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 5 条（框外的各种按法：空处、Option、Shift、别的对象、组员、Shift 加选、手指点和拖、右键按三处；Shift 四个方向和一样多、转过的图；途中按下和放开 Shift、Esc；Command 拖角、拖边、先松 Command、Esc；拖角途中按下和放开 Shift；空格从空处、图里、角上拖画板，中键，程序改视角，之后两次 Esc；拖走别的对象只保存一次），改了 1 条旧检查（#289 记的是 Command 拖手柄松手后还在裁剪，旧版实测是结束裁剪）。11 处故意改坏全部变红。真机：裁剪检查加了 22 处读数（按在别的对象上并拖走，框外点、拖、按着 Shift 点、右键点，手指点框外，Shift 拖图及途中放开再按下，Command 拖角，空格拖画板后 Esc），2 处真机故意改坏全部变红。不涉及速度：只是裁剪中按下时多判断一次在不在框外 | 正式接入后：双击一张图片进入裁剪 → 点旁边另一个对象 → 裁剪结束、那个对象选中，按住直接能拖走；再进入裁剪，按着 Shift 斜着拖图 → 只沿一个方向动，拖到一半松开 Shift → 马上跟着鼠标斜着走；按着 Command 拖一个角 → 裁掉一块，松手裁剪框消失、图还选着；裁剪中按住空格拖画板 → 松开后裁剪框还在，按 Esc → 裁剪框消失、图还选着 |

## 新编辑底座图形的外形（#278）

正式应用仍使用旧编辑器。旧版读数在 2026-12-03 取得（仓库里的旧编辑器，离屏、合成画板，只读公开的几何读数、画出来的 SVG 路径和计算样式，不看受限源码；十四种图形各八种宽高），写在 `renderer/geo-contours.js` 的注释和 `tools/renderer-geo.test.mjs` 里，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A20（星形） | 正五角星，凹进去的点在一半处；顶点贴着上边，左右各留宽的 0.12%、下面留高的 0.91%，不撑满宽高；外框按看得见的外形算（#380） | `tools/renderer-geo.test.mjs` |
| A19、A31（两种斜四边形）、A32（梯形） | 斜出去的部分是短边的 0.38 | 同上 |
| A25–A28（四个方向的块箭头） | 箭头的头长是短边的 0.38；杆子两边各收进 0.16（左右箭头按高、上下箭头按宽） | 同上 |
| A22（心形） | 四段曲线，从下面的尖起笔，顶上比框低高的 0.56%，外框也从这里起（#380） | 同上 |
| A23、A24（叉号框、勾号框） | 叉从角到角；勾放在以短边为边长、居中的正方形里 | 同上 |
| A14、A18（椭圆、胶囊形） | 四分之一圆各一段曲线；椭圆从左边中点起笔，胶囊形横的从左下、竖的从左上起笔 | 同上 |
| 以上全部 | 起笔的点和走的方向与旧版相同。画面、导出、悬停和选中的线画精确的曲线（蓝线见 #376）；点中、吸附、箭头接点用离这条曲线不到 0.1 个单位的折线。手绘风格和填充图案跟着新外形。已有画板里的图形不移位、不变大小（位置和宽高不变，变的只是框里画的形状） | 同上，另有 `tools/renderer-hand-drawn.test.mjs`、`tools/renderer-preview/geo-probe.js`（画面与点中用的外形一致） |

与旧版的有意差异：

- **云朵的鼓包具体在哪不同**。旧版每朵云的鼓包按对象编号随机放（同样 200×100，三个编号量到三种外框：宽 182.25、187.76、184.04），从外面读不出规则；新版的鼓包个数和大小按旧版的规律，具体位置用自己的随机，并撑满宽高，见「新编辑底座云朵的样子（#381）」一节。
- **点中、吸附、箭头接点按画出来的曲线算**（差不到 0.1 个单位）。旧版按把每段曲线等分成几份的折线算（心形每段 10 份，椭圆和胶囊形按大小 4 份起），100×100 的圆上折线最多凹进曲线约 1 个单位，箭头尖会停在线里面一点；新版箭头尖正好碰到看得见的线。
- **叉号框、勾号框的框和记号分开画**，位置和旧版一模一样。旧版把它们画成一条路径，浏览器给这种路径的边缘只有四档深浅；新版边缘更细，两倍屏上边缘个别像素差半档左右，看不出来。

笔迹和荧光笔的平滑从 #378 起和旧版一致，见「新编辑底座笔迹和荧光笔的平滑（#378）」一节。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 2 条新增：16 种情形（十三种图形、几种宽高）旧版画出的路径原样写进测试，起笔、走向、每个数都要一样，防止外形、起点或方向走样；心形和椭圆的点中轮廓离画出的曲线不到 0.1，防止箭头接点和点中离开看得见的线。每种图形的轮廓上不许有重复的相邻点。按旧版改了 4 处旧期望：星形、心形不撑满宽高，梯形上边从 0.38 处起，勾的位置，虚线椭圆的路径写法。12 处故意改坏（斜边比例、箭杆内缩、星形内角和高度、心形控制点、勾的起点、叉到角、四分之一圆系数、曲线误差、曲线段接头重复、收口、正方形胶囊起点）全部变红。曲线转折线复用三次曲线线条已有的细分办法。和旧版逐个比：115 条旧版路径，多边形每个数一样，曲线每个数差不到 0.00005；52 对（十三种 × 四种宽高）在 Chromium 两倍屏画成像素逐点比，44 对完全一样，余下 8 对是叉号框、勾号框边缘的深浅（原因见上，用旧版自己的路径拆开画也得到同样的差）。 | 打开对照页（实际大小，左旧、中新、右叠加）→ 每一行左右两个一样，叠加只见一种颜色；正式接入后：画星形、斜四边形、梯形、四个块箭头、心形、叉号框、勾号框、椭圆、胶囊形 → 和旧版画出来的形状一样；从外面拉一个箭头连到心形、椭圆上 → 箭头尖碰到线；云朵 → 是新的固定样子 |

## 新编辑底座笔迹和荧光笔的平滑（#378）

正式应用仍使用旧编辑器。旧版读数在 2026-12-04 取得（仓库里的旧编辑器，离屏、合成画板，只读画出来的 SVG 路径、公开的几何读数和悬停线，不看受限源码）：鼠标、手写笔和荧光笔，四种笔粗，放大 1 到 4 倍和横竖拉伸，画笔的实线、虚线、点线，单点、短笔迹、闭合的圈、Shift 直线段、没画完的笔迹，起笔和收笔处的点，一千多条。规则写在 `renderer/freehand.js`、`renderer/freehand-ink.js`、`renderer/freehand-polygons.js` 的注释里，52 条旧版读数原样写进 `tools/fixtures/legacy-strokes.json`。#386（画笔的虚线和点线）在这里一起对照完。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A03（画出来的样子） | 鼠标画的笔迹按旧版平滑：每个点往指针走一段（笔越粗走得越慢）；起笔、收笔各去掉离端点不超过三分之一笔粗的点；线宽随速度变，折回去的地方断开分段画。手写笔线宽按压力（旧版 160 档读数，中间按直线插）。画笔的实线、虚线、点线和荧光笔是一条中线描粗，虚线短划和间隔都是两倍线宽，点线是一个点隔两倍线宽。路径和旧版逐个数一样 | `tools/legacy-strokes.test.mjs` |
| A03（点） | 只点一下画圆点，大小每个对象略有不同，和旧版一样按对象编号算；手写笔的点按起笔附近最重的压力；比线宽两倍还短的笔迹，量的时候按点算 | 同上 |
| A36（直线段和闭合） | Shift 直线段先按横竖拉伸，再两头各往里一个单位、中间按两头密中间疏补点；一段直线段只用前两个点（编辑器本来只存两个）。手写笔画的直线段，补出来的点有自己的压力：两头 0.825、正中 0.5，和两端存的压力无关（#390）。闭合的实线、虚线、点线画成首尾相接的圈，填色和线是同一条 | 同上，另有 `tools/renderer-strokes.test.mjs` |
| A10（荧光笔） | 两层叠色不变（背景 0.82、前面 0.35）；量的外边比画出来的宽半个单位，和旧版一样，所以点中也从这条外边算 8 个屏幕像素 | 同上，另有 `tools/pick.test.mjs` |
| 选框、吸附、对齐、箭头接点、悬停线 | 按旧版量笔迹用的点：普通笔迹是平滑后的中线，没有宽度（水平的一笔高 0）；荧光笔是外边；按点量的是绕起点一圈 8 个点（荧光笔画了几个点的是 13 个）。手写笔量的线比墨迹的起点往里一点。没画完的笔迹量的线比墨迹多往指针走一步 | `tools/legacy-strokes.test.mjs`、`tools/arrow-targets.test.mjs`、`tools/shape-outline.test.mjs` |
| 点中 | 指针碰到画出来的墨迹都算，虚线的空隙不算；其余离中线 8 个屏幕像素（荧光笔离外边），规则同 #276 | `tools/pick.test.mjs`、`tools/renderer-strokes.test.mjs` |
| 已有画板 | 存的点、压力和样式都不变，只是画法和量法照旧版；墨迹伸出外框的部分也能点中、也会重画 | 同上，另有 `tools/scale-strokes.test.mjs`（图鉴几何快照） |

与旧版的有意差异：只有一个点的笔迹，悬停线画在墨点的边上（同 #273 那一节，不变）。

#390（2026-12-04）补齐了两处：手写笔起笔的粗细按起笔后一段（五倍笔粗以内）每个点的压力依次往它靠四分之一，和旧版一样；手写笔线末尾去掉的点按笔迹本身的线宽量（以前按更大的笔粗量，特粗的线末尾少画一个点）。新增 15 条旧版读数，共 67 条。

#390 第二部分（2026-12-04）：手写笔按 Shift 画的直线段，补出来的点按旧版带自己的压力（f 是离较近一端的比例，压力 0.825 − 1.3·f²），鼠标画的不变；起笔后离起点不到起笔半宽一半的点不画（压得重的特粗线起笔少画一个点），起笔朝向下一个画出来的点；手写笔线宽表从 40 档加密到 160 档（放大 50 倍读，四位小数够用），插值误差从约 0.0003 降到 0.00002 个单位。新增 14 条旧版读数，共 81 条。补量的手写笔读数里 270 条有 264 条逐个数一样（差不超过万分之一，主线上原来 151 条）。像素：9 种手写笔直线段和压力变化的笔迹在 Chromium 两倍屏 400% 比，改前差 1.5 万到 2.9 万个像素，改后 4 种完全一样，其余差 1 到 151 个像素，对应的路径数字只差最后一位（0.0001）。

已知还不一致（规则没找出来，不再单独追）：起笔时点很密（十个点挤在一两个单位里，只在起笔极慢时出现）时从哪个点开始画，90 条读数里 6 条差一个点（差不到 1 个单位）。试过按笔粗、线宽、0.75 到 1.3 倍、起笔去抖动范围按墨水宽度等十几种门槛，每种都会弄坏别的读数。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 1 个新文件 52 条：旧版画出来的路径、量的点、外框、悬停线逐个数比，差不超过万分之一（旧版量的点只留四位小数），防止平滑、线宽、点、闭合、直线段、荧光笔外边走样。按旧版改了 9 个测试文件的旧期望（很短的笔迹按点连、圈和 U 形的箭头停点、悬停线带曲线、荧光笔高 27.88、水平笔迹高 0、手写笔点的大小、荧光笔点中的外边、图鉴几何快照、多点直线段改成每边一段）。18 处故意改坏（平滑系数、起笔和收笔去点、点的大小和按编号变化、荧光笔外边的圆头和 13 边、按点量的长度、直线段补点和只用两点、闭合回起点、没画完多一步、闭合画成圈、手写笔悬停线、起笔压力、压力线宽表、虚线长度、荧光笔透明度）全部变红。和旧版比：1000 多条读数；16 种笔迹在 Chromium 两倍屏 400% 逐像素比，14 种完全一样，余下 2 种是 #390 的手写笔压力；6 种荧光笔 5 种完全一样，1 种全屏只有零星一档亮度差。完整检查 308 个文件全部通过。 | 正式接入后：1. 用鼠标快画、慢画、画圈、来回折 → 线的粗细和拐弯和旧版一样。2. 按 Shift 画直线、画闭合的圈并填色 → 和旧版一样。3. 点一下 → 圆点；选中一条水平的笔迹 → 选框贴着中线。4. 荧光笔画一笔、点一下 → 和旧版一样，叠色不变。5. 画笔选虚线、点线画一笔 → 短划和点的间隔和旧版一样。6. 用手写笔轻重变化画、按 Shift 画直线 → 线宽和旧版一样（#390；起笔极慢时起头可能差不到一个单位） |

## 新编辑底座星形、心形的外框（#380）

正式应用仍使用旧编辑器。旧版读数在 2026-12-04 取得（仓库里的旧编辑器，离屏、合成画板，只读公开的几何读数和页面上的位置，用真实的鼠标键盘操作，不看受限源码）：二十种图形四种宽高的外框，转 45° 和 90°，七种拖法和点一下创建，拖手柄缩放和三种翻转，对齐、分布、拉伸，按住 Cmd 吸附，四个方向的精确箭头接点，链接按钮和文字的位置。规则写在 `renderer/bounds.js`、`renderer/geo-contours.js`、`engine/interaction/creation-bounds.js` 的注释里，旧版的值原样写进 `tools/geo-bounds.test.mjs`。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A20、A22 的外框 | 星形、心形的外框是看得见的外形：200×100 的星形左边空 0.24、宽 199.52、高 99.09；心形上边空 0.56、高 99.44。选框和缩放手柄、吸附、对齐、分布、拉伸、箭头接点（不精确接时对准的中心也是）都用它。其余 18 种撑满宽高，不变 | `tools/geo-bounds.test.mjs` |
| 转过的图形 | 外框按旧版量外形用的点算：星形是它的十个角，心形是每段曲线上等分的十个点（所以心形的外框顶比画出来的曲线低万分之八个高，和旧版一样） | 同上 |
| 拖手柄缩放 | 倍数按看得见的外框变了多少算，对象存的宽高框跟着同样缩放、同样移动；往上拖过头翻过来时，星形照样尖朝上，顶贴着存的框顶 | 同上 |
| 拖出创建 | 从 1×1 的种子按看得见的外形长大：从 (500,350) 拖到 (650,430)，看得见的星形左右正好占到拖出的框（两边各差 0.0012），存下 x=499.82、宽 150.36、高 80.73；四个方向、Alt、Shift 都和旧版一样。点一下创建按存的宽高框居中，不变 | 同上、`tools/creation-bounds.test.mjs` |
| 文字和链接按钮 | 文字放在存的宽高框里，和长方形一样。链接按钮在对象自己的右上角、往右一个看得见的宽（旧版如此：200 宽的星形，按钮比星尖往左 0.24；心形的按钮贴着存的框顶） | `tools/geo-bounds.test.mjs` |
| 已有画板 | 存的位置和宽高都不变，图形不移位、不变大小；变的只是选框、吸附、对齐和箭头接点改按看得见的外形算。已经连在星形、心形上的箭头，端点挪到旧版的位置（不到半个单位） | 同上 |

星形的大小改用从旧版外框读数推出的精确值（宽的 1 − cos 18° ÷ 2、高的 1 − (1 + sin 54°) ÷ 4），和原来拟合的值差不到十万分之一。

与旧版的有意差异：云朵撑满宽高（#278 定的，#381 用户看过对照页后保留），拖出时外框就是拖出的框。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 7 条新增，全部是旧版读数，误差不到十亿分之一：二十种图形四种宽高的外框和存的框；星形、心形、长方形转 45°、90° 的外框；四个方向、Alt、Shift 拖出和点一下创建；拖手柄放大、缩小和三种翻转；按住 Cmd 吸附到星形的角；四种对齐、分布、拉伸；四个方向的精确箭头接点；链接按钮的位置。翻转的两种旧版读数带了浏览器单精度鼠标坐标的误差（2⁻¹⁸ 和 2⁻¹⁶），测试里用精确值。按旧版改了 3 处旧期望（拖出星形、心形；缩放后存的框；图形外框）。13 处故意改坏，12 处变红；另 1 处（星形画布按外框定大小）画面没有区别 | 1. 画一个星形，选中 → 蓝色选框贴着五个尖，左右和下面不留空。2. 画一个心形，选中 → 选框上边贴着两个圆顶。3. 拖星形右下角的手柄往上拖过头 → 星形翻过来仍是尖朝上，选框一直贴着它。4. 拖一个长方形靠近星形，按住 Cmd → 吸附线对着星形的尖，不是对着空处。5. 选中星形和一个长方形，左对齐 → 长方形左边对齐星形最左的尖 |

## 新编辑底座虚线和点线的排法（#379）

正式应用仍使用旧编辑器。旧版读数在 2026-12-04 取得（仓库里的旧编辑器，离屏、合成画板，只读画出来的 SVG 路径和计算样式，不看受限源码）：二十种图形的每条边、每段曲线、叉和勾，直的、弯的和折线箭头，直线和曲线线条，长 1 到 400，四种笔粗，虚线和点线，共 3032 段。规则写在 `renderer/geo-metrics.js`、`renderer/dash-pieces.js` 的注释里，旧版的值原样写进 `tools/dash-layout.test.mjs`。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| 每段单独排 | 图形每条边、曲线图形每段（椭圆上下两半；胶囊两头的半圆和两条直边；心形四条曲线；云朵每个鼓包，#381）、线条每一段、折线箭头每条腿（直着接下去的算一条）各排一套；直箭头和弯箭头整条一套 | `tools/dash-layout.test.mjs` |
| 短划和点的大小 | 短划瞄准两倍笔宽、间隔一样长；点瞄准百分之一笔宽、每两个笔宽一个；都不超过这一段的四分之一。放得下几个排几个，短划占一半长，点占二百分之一；不到三个短划时排成「划、空、划」各三分之一；一个都放不下的整段画实线 | 同上 |
| 转角和接头 | 图形的角、线条的接头，两边各伸出半个，两边的短划在角上合成一个；叉的四条臂从角往里让一个，在中心接上；线头和箭头两端不伸出 | 同上 |

已知还差一点（看不出来）：

- **曲线的长度**：旧版用浏览器量曲线长，和新版算的差万分之一个单位，400% 两倍屏上曲线图形和弯的线有 1 到 17 个边缘像素差四分之一档。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 3 条新增：15 种单段（线头、转角、叉臂，四种笔粗，短到整段画、三分之一、一般情形，点在 14 和 16 长时一个和两个）旧版的短划、间隔、偏移逐个数比；椭圆、胶囊、心形、叉号框、勾号框、星形每段的路径和排法；直线和曲线线条、折线箭头（含拉平的）、弯箭头经导出画出的每段。原来按 11-25 截图量的 3 条近似检查换成这些实测值，真机预览检查的两处期望换成旧版规则算出的值。16 处故意改坏，15 处变红，另 1 处（乘百分之一代替除以一百）算出的是同一个数。和旧版比：3032 段的排法逐个数一样（曲线差不到万分之二）；20 种情形在同一页 400% 两倍屏逐像素比，13 种完全一样，其余 7 种（曲线图形、星形、弯的线）差 1 到 17 个边缘像素 | 正式接入后：画虚线、点线的矩形、椭圆、心形、叉号框、勾号框、线条和箭头 → 短划的长短、位置和旧版一样；转角处两边的短划合成一个 |

## 新编辑底座云朵的样子（#381）

正式应用仍使用旧编辑器。用户 2026-12-04 在本机对照页上按实际大小看过旧版和三种画法，选了方案一：按旧版的规律画，每朵按自己的编号略有不同。旧版读数在 2026-12-04 取得（仓库里的旧编辑器，离屏、合成画板，只读画出来的 SVG 路径和虚线设置，不看受限源码）：五个编号、十六种宽高、四种笔粗、三种缩放，共 384 朵。规则写在 `renderer/geo-cloud.js` 的注释里。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A21 鼓包个数 | 和旧版一样：把框的两个短头换成半圆量一圈，除以一个鼓包的长度（细 50、中 70、粗 100、特粗 130，不超过短边，和缩放无关），向上取整，至少 6 个。200×100 细线 11 个、中 8 个、粗和特粗 6 个 | `tools/geo-cloud.test.mjs` |
| A21 鼓包的样子 | 鼓包均匀排在往里缩一点的胶囊形上，每个是一段圆弧，胶囊拐弯处鼓得多；鼓包的接缝按对象编号前后、内外挪一点，所以每朵云略不同，同一朵云每次打开都一样；整朵撑满宽高 | 同上 |
| 虚线、点线 | 每个鼓包单独排一套，接缝两边各伸出半个，和旧版一样 | 同上 |
| 画面、导出、点中、吸附、箭头接点 | 用同一份外形：点中和吸附用的折线离画出的曲线不到 0.1 个单位，外框正好是宽高框；手绘风格跟着新外形 | 同上，另有 `tools/renderer-geo.test.mjs` |
| 已有画板 | 位置和宽高不变，只是框里画的换成一圈鼓包；换笔粗时鼓包跟着重排（旧版也是） | 同上 |

与旧版的有意差异：鼓包具体在哪不同（旧版的随机规则读不出来）；云朵撑满宽高，选框贴着云（#278 定的）。

已知没核对：文字把云撑高时，旧版怎么排鼓包没读到（合成画板里空文字的云撑高会被归零）；新版按看得见的宽高排。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 4 条新增：十六种宽高、四种笔粗、三个编号和缩放，鼓包个数和旧版逐个一样（192 处）；同一编号每次一样，五个编号五种样子；很扁、很窄、很小、很大的都画得出来，外框正好是宽高框，轮廓上没有重复的点；点中轮廓离曲线不到 0.1，框角上点不中；同一个对象换笔粗，外形和虚线跟着换。手写笔点按编号变大小的随机数和云朵共用一份，旧版读数照样逐个一样。12 处故意改坏全部变红（鼓包长度、短边上限、向上取整、最少 6 个、笔粗、换笔粗的缓存、编号、抖动、撑满宽高、按鼓包分虚线、在最远点切开、随机数起点）。和用户选定的方案一逐点比：8 种宽高、4 个编号，差不到 0.025 个单位。四种笔粗的实线、虚线、点线和旧版并排画出来核对过 | 正式接入后：1. 画一朵云 → 一圈大小相近的鼓包，选框贴着云；2. 换成细线 → 鼓包变多变小，换成特粗 → 变少变大；3. 复制一朵 → 新的那朵鼓包位置略不同；4. 设成虚线 → 每个鼓包一段，接缝处两段短划合成一个尖 |

## 新编辑底座弯箭头和箭头的头（#377）

正式应用仍使用旧编辑器。旧版读数在 2026-12-04 取得（仓库里的旧编辑器，离屏、合成画板，只读画出来的 SVG 路径、公开的手柄位置和悬停选中线路径，不看受限源码）：没连东西的箭头，长 2 到 1000，弯度 -150 到 200，四种笔粗，七种箭头样式，共 194 个。规则写在 `renderer/connection-path.js`、`renderer/connection-geometry.js` 的注释里，旧版路径和箭头的点原样写进 `tools/arrow-heads.test.mjs`。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| 箭头的弯度 | 弯度不到 8 个单位（不论多长、多粗）画成直的，点中、文字和中间的弯曲点也按直的算；8 以上是圆弧 | `tools/arrow-heads.test.mjs` |
| 弧形箭身 | 圆弧写成几段三次曲线，每段不超过四分之一圈、各段一样长，数写四位小数；点中和接箭头用离这几段曲线不到 0.025 的折线；箭身上的文字正好落在弧上 | 同上 |
| 箭头的头（七种样式） | 长度是箭身长的五分之一，不短于笔宽、不长于三倍笔宽（以前是三分之一，短箭头的头偏大）；对准以箭尖为圆心、头长为半径的圆和箭身的交点，弯箭头的头顺着弯往里偏一点 | 同上 |
| 悬停和选中的蓝线 | 弯箭头的箭身画精确曲线；停在实心的头或文字框前时，是从同一条曲线上截下的一段 | 同上，另有 `tools/shape-outline.test.mjs` |

已知还差一点（看不出来）：

- **实心的头、方块头、短横头的蓝线边缘**：旧版把箭身和每个头分开描，浏览器给单独描的线边缘更细的深浅；新版把所有蓝线合成一条一起描（全选几千个也不卡，见 #273），400% 两倍屏上头附近有十几到几百个边缘像素差四分之一到半档。
- **带实心头或文字的弯箭头，箭身蓝线**：旧版画整条曲线再把头和文字框下面那段遮掉，新版把线截短；浏览器把两段曲线拆成小直线的方式不一样，400% 两倍屏上箭身边缘几百个像素差四分之一到半档。开口的头（默认样式）完全一样。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 3 条新增：13 个旧版箭头（各种弯度、长短、七种头）的箭身路径逐个数比、头的每个点差不到百万分之一，防止弯度门槛、弧的分段、头的长度和朝向走样；弯箭头蓝线是整条曲线、截断时两头停在头的底边上且贴着原曲线。改了 3 条旧检查：弧上文字的位置（现在正好在弧的正中，以前差 0.024）、短箭头测边界时去掉头（头按旧版至少一个笔宽）、无头箭头的蓝线带上曲线。11 处故意改坏全部变红。和旧版比：194 个箭头的箭身逐个数一样、头差不到百万分之一；画出的蓝线在 400% 两倍屏逐像素比，开口的头 84 组完全一样，其余见上 | 正式接入后：把箭头拉一点点弯（弯度不到 8）→ 还是直的；拉成弯箭头 → 头顺着弯稍微往里偏，和旧版一样；画一个很短的箭头 → 头比以前小，和旧版一样 |

## 新编辑底座手绘图形和曲线线条的蓝线（#376）

正式应用仍使用旧编辑器。旧版读数在 2026-12-03 取得（仓库里的旧编辑器，离屏、合成画板，只读公开的悬停和选中线路径与画出来的 SVG 路径，不看受限源码）：十六种手绘图形，每种四种宽高、四种笔粗，另有放大两倍的；四种三次曲线线条，实线和手绘各四种笔粗。规则写在 `renderer/hand-drawn.js` 的注释里，旧版路径原样写进 `tools/hand-drawn-outline.test.mjs`，就是检查的期望值。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A03（手绘风格）的角 | 每个角是一段二次曲线，控制点就是角。离角多远：两倍笔宽乘以「这个角的度数除以 90 度」，直角和更钝的角就是两倍笔宽，但不超过这条边长的四分之一（两边各算各的）。线条两头不倒圆。画出来的笔迹围着这条线抖，悬停和选中的线就是这条线 | `tools/hand-drawn-outline.test.mjs` |
| A03 的叉号框 | 手绘的叉不到角：横竖都往里缩 0.62 个笔宽，缩过头时停在框边上；勾的位置和普通勾号框一样 | 同上 |
| A03 的星形 | 和普通星形同一个外形（#278 的规则），不再撑满宽高 | 同上 |
| A03 的曲线图形 | 椭圆、胶囊形、心形手绘时，悬停和选中的线就是画它的那几段曲线 | 同上 |
| 线条的曲线样式 | 悬停和选中的线就是画它的那几段三次曲线，手绘的也一样；点中和接箭头用的折线离曲线不到 0.025 | 同上 |
| 以上全部 | 曲线路径里的数和旧版一样写四位小数。椭圆、胶囊形、心形不论什么线型，悬停和选中的线都画精确曲线，和图形本身用同一条路径 | 同上，另有 `tools/shape-outline.test.mjs`、`tools/outline-painter.test.mjs` |

与旧版的有意差异：没有。已知还差一点：星形的外形是 #278 拟合出来的，个别大小差万分之一个单位，400% 两倍屏上 5 组里有 1 到 9 个边缘像素差四分之一档，看不出来。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 4 条新增：11 种手绘图形的旧版蓝线路径（锐角、钝角、短边封顶、两边不一样长、放大两倍、叉缩进、叉缩过头、勾、心形）逐个数比，防止角的大小、起笔、叉的位置走样；三次曲线线条实线和手绘的蓝线；曲线线条折线离曲线不到 0.025（以前把误差放大 20 倍也没有测试会红）；大图形手绘角的折线离曲线不超过误差。改了 4 条旧检查的期望：曲线图形的蓝线带上曲线、曲线线条的蓝线带上曲线、手绘叉缩进、椭圆的蓝线由画它的四段曲线组成（以前是数学上的椭圆，和画出来的差万分之几）。10 处故意改坏全部变红。和旧版逐个比：348 条手绘蓝线、32 条曲线线条每个数一样；444 组在 Chromium 400%、两倍屏画成像素逐点比，439 组完全一样，余下 5 组是星形（原因见上） | 正式接入后：画一个手绘风格的三角形、菱形、星形，鼠标移上去 → 蓝线的角和旧版一样圆，尖角处的圆角比直角小；手绘叉号框 → 叉的两头离框角有一点距离；画一条曲线样式的线条，选中 → 蓝线贴着线走，放大到 800% 看也是顺滑曲线 |

## 新编辑底座拖箭头上的字（#312）

正式应用仍使用旧编辑器。旧版读数在 2026-12-03 取得（仓库里的旧编辑器，离屏、合成画板，原生鼠标，N34 一组十二种按法：五种情形各两种挪法，另有双击以后再按），写在 `tools/label-drag.test.mjs` 里，就是检查的期望值。按着 Option 拖字见 #298 一节。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| E04（没选中的箭头） | 按在字上拖是拖字，松手只选中这条箭头，一次保存 | `tools/label-drag.test.mjs` |
| E04（组里的箭头） | 组选没选中都一样：按在字上拖是拖字，进到组里，松手只选中这条箭头 | 同上 |
| E04（选中的箭头） | 页面上或组里单独选中时，字压在中间那个弯曲用的点上，按下去拖的是这个点，字不动 | 同上 |
| E04（双击以后） | 双击箭头就在改字，页面上和组里一样；过一会儿再按在字上拖，还在改这段字，字和箭头都不动 | 同上 |

与旧版的有意差异：

- **字从按下的点起就跟着指针走**（用户 2026-12-03 定的：越跟手越好）。旧版等指针挪过拖动门槛（2 到 4.5 像素之间）才开始，从那一点算起，所以字比指针落后几个像素：按在 (200,230)、挪到 (206,233)、拖到 (260,232)，旧版字走了 54，新版 60。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 单元回归 3 条新增：没选中、组没选中、组选中时拖字，字的位置、选中谁、在不在组里、保存几次；页面上和组里选中时拖的是弯曲点；双击以后再按在字上还在改字。4 处故意改坏全部变红：字改成从开始拖动处算起（旧版的落后）、组里拖字不进组、弯曲点不跟手、选中时不先看点。 | 正式接入后：没选中的箭头，按在字上慢慢拖 → 字一开始就贴着指针走，没有先粘住再跳；选中的箭头按在字上拖 → 箭头弯起来，字留在中间 |

## 新编辑底座连接线覆盖（#134）

正式应用仍使用旧编辑器。下表是独立合成预览及公开交互入口；既有绘制、绑定路由和#105整体缩放继续复用。默认产品工具仍为select/hand，需显式开放line/arrow。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A07、A08 | 箭头与线条点击/拖动创建，L选择线条，A保留AI图片；一手势一次提交/撤销 | `tools/connection-interaction.test.mjs`、`tools/renderer-preview/connection-smoke.mjs` |
| C23 | 可选控制点吸附参数；自身非邻接顶点/线段、其他可见控制点/真实轮廓；开放曲线不产生虚构闭合边；取消移除指示 | `tools/connection-controls.test.mjs`、原生连接线守卫；总开关归#128 |
| E01、E02 | 从对象起手可同时创建两端绑定，轮廓内/边界绑定、外1px解绑，线条和笔迹 8 像素内（见 #285）；Alt精确、Ctrl忽略目标，停留转精确（见 #296）；移动/缩放/删除及撤销维持记录一致，保留绑定meta | 两组连接线事务测试；组内成员变化取消旧预览，删除文字/便签依赖宿主已准备字体 |
| E03 | 中柄改bend；折肘反解现有路由中柄位置并夹到0–1，不重写路径 | 两组连接线测试、原生连接线守卫 |
| E04 | 标签拖动写labelPosition，双击经#132会话编辑richText，文字与拖动各自整次撤销；怎么拖见 #281 | `tools/connection-controls.test.mjs`、原生连接线守卫；端点双击的旧版正例限制见有意差异 |
| E05 | 端点/顶点移动及段间加点，保留线条身份、负坐标和曲线样式 | 两组连接线测试、原生连接线守卫 |
| E22、E23 | 两端独立切端帽；保持线条工具时Shift继续接段，点选种子替换末点、后续近点及远点均追加；拖画Shift按15度约束 | 两组连接线测试、原生连接线守卫；端帽旧版正例限制见有意差异 |

旧版观察在2026-11-26隔离应用内用合成画板、离屏原生鼠标/键盘及公开只读getShapeHandles/记录读数完成：水平400px箭头中柄下拉100px得到bend100；m号折肘中柄横移50px得到elbowMidPoint约0.635685；Alt需在手柄按下后使用，200ms样本仍中心、300ms转精确。观察方法和已证实数值同时就近写在实现注释；当时没测准毫秒数，后来测准是 320 毫秒（#296）。补测中3–32px近点均追加；锁定目标不绑定，透明目标旧版允许绑定、新版沿用隐藏对象过滤（有意差异）。

## 新编辑底座选择动作覆盖（#124）

正式应用仍使用旧编辑器。以下是合成预览的编辑层实现，状态不替代上文的旧版露出结论；正式菜单和MCP尚未接入。`tools/renderer-preview/actions-check.mjs` 使用真实按钮、原生键鼠及带真实repeat标记的CDP按键，结果和截图保存在 `.scratch/actions-smoke/`；不能据此声称真实键盘手感或最终产品已验收。

| 条目 | 覆盖 | 新底座行为与永久回归 |
| --- | --- | --- |
| TL-B15 | 已实现 | 默认方向键1、Shift为10画布单位；#171会话网格开启后为10/50，保留非格点偏移，与相机比例无关；长按重复只在最后松键提交一次，分开的按键分别提交。`selection-actions.test.mjs`、`action-history.test.mjs`、`grid-interaction.test.mjs`覆盖逐帧、撤销、失焦、取消和父框基准冲突。 |
| TL-B16–B18 | 已实现 | 顺逆15°下一刻度、Alt为15°/16，围绕选择中心按1.1或倒数缩放；复用既有旋转／缩放命令及类型规则。`action-history.test.mjs`；旧版合成原生按键读回的数值与方式写在动作表注释。 |
| TL-B19/B20/B22–B24 | 已实现 | 组合选新组，单组Mod+G切换解组；混选解组先保留非组再追加子项。锁定清选择，全部解锁保留空选择，删除清选择。`selection-actions.test.mjs`、`action-history.test.mjs`。 |
| TL-B27 | 已实现适用状态 | 活动移动／缩放／画笔Enter不提前完成，松手提交；Esc只取消当前预览。画笔／荧光笔空闲Esc退选择工具、保留选择。`action-history.test.mjs`、`selection-actions.test.mjs`及既有工具取消回归。 |
| TL-B31/B32 | 已实现 | 适配框动作显式留白50，内容画布位置不动；移除框选直接内容。命令padding默认0不变。`action-commands.test.mjs`、`action-history.test.mjs`。 |
| TL-C01–C12 | 已实现 | 六对齐、双轴拉伸／分布／堆排，堆排显式间距10；分布和堆排至少三项，双选仍可拉伸。`action-history.test.mjs`、`selection-actions.test.mjs`及既有命令层排版回归。 |
| TL-C13 | 已实现 | `pack_shapes`按画布外框高度、宽度升序，同尺寸保留选择顺序；原选择宽度约束换行，结果整体居中。动作间距10，直接命令默认间距仍16；两者使用同一排法。#154隔离旧版原生菜单28组读数（不同数量／尺寸／位置、重叠、旋转、缩放及换行临界值）逐组由`server/engine-pack.test.mjs`守住坐标、一次撤销重做和重复执行；原生动作守卫检查精确落点及整次撤销重做。 |
| TL-C14/C15 | 已实现 | 双轴镜像复用既有命令，旋转组的既定有意差异仍见上表。`action-history.test.mjs`及既有组镜像回归。 |
| TL-C16–C19 | 已实现 | 置顶置底不变；前移／后移传`mode:overlapping`，只跨过碰到任一已选对象的下一同级对象，保留已选相对顺序；边角接触算重叠，选择外框空隙不算。命令默认adjacent不变。`action-commands.test.mjs`、`action-history.test.mjs`。 |
| TL-I12及跨工具冲突 | 已实现编辑层接线 | 表单、菜单、组字和关闭快捷键先拦截键盘；程序动作拒绝提交中／活动手势／裁剪／文字编辑。Option+A的key=å用code识别；Shift H/V、旋转逗号、对象缩放组合各有唯一拥有者。`action-shortcuts.test.mjs`枚举真实声明表，联合既有键盘／选择／创建／画笔／裁剪／视角回归。 |

用户后续集中体验：在隔离合成小板选几个对象，逐项按上述快捷键及按钮 → 每次完成一次撤销，选择与内容符合表中规则；在表单／输入法内按同样的键 → 输入正常，画板不变。长按、组合键、触控和菜单的最终手感仍需真实设备确认。

## 新编辑底座便签覆盖（#133）

正式应用仍使用旧编辑器；下表只记录独立合成预览和公开动作，不改变上文旧版来源。便签整体缩放沿用 #105，SVG 署名导出 G17 不在本单。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| A06 | 显式开放 note 后 N、工具栏点击/拖入创建固定200方纸；创建与首次文字同次提交及撤销 | `tools/note-interaction.test.mjs`、`tools/renderer-preview/note-smoke.mjs` |
| B33 | 四边中点的控制点邻位续建，间距10×scale，增高纸面按实际高度向下续建；复用既有邻居。单张同层/角度/比例便签移动时，邻位径向距离严格小于10 CSS px吸附；取消恢复、指示不进文档 | 同上；覆盖父级旋转、0.5/2比例、6/6与8/8径向反例、10px边界 |
| B34、E21（便签） | Tab/Shift+Tab横向、Mod+Enter/Mod+Shift+Enter纵向，RTL反转横向；一次键盘续建含源文和邻居一次撤销。IME/重复按键不续建 | 同上；另守住409最新位置重算、失败保留草稿、表单/工具切换不抢焦点及双指导航 |
| B35（屏幕署名） | 仅宿主显式displayName；首次实际输入（含空格）才署名，首名显示/完整名提示，清空移除。仅查看不认领、已有作者不替换，净空往返保留作者及远端最新归属 | 同上；缺姓名留空，编辑层不读账号/OS/runtime actor；G17另单 |

旧版观察使用隔离编译应用、合成画板与离屏原生输入，共64个样本；只读公开记录、控制柄及DOM。确认四向邻位、10×scale间距、增长高度、RTL和已有邻居复用，以及严格径向10 CSS px吸附（Ctrl/Meta在移动中不关闭）。便签Mod+Enter取得结束源编辑并进入下邻居的正例；普通文字的E21补测仍无可靠完成正例，保留#132限制，不扩大结论。旧版隔离资料的显示名为空，未找到姓名编辑入口，故未宣称已原生验证旧版非空姓名偏好。

有意差异：新底座只接宿主姓名，未传时保持null；旧版空姓名隔离用户仍可写不显示姓名的内部作者ID。边中点的标记自 #277 起和旧版一样是朝外的半个圆点。首次编辑后又清空再恢复原文时，以原作者/最新远端归属为准，避免净空操作生成历史或抹去署名。真实输入法候选窗、RTL阅读手感及正式界面留集中人工验收。

## 新编辑器复制手势覆盖（#125）

| 清单条目 | 已实现行为 | 永久守卫 |
| --- | --- | --- |
| TL-B09 | 按下前或拖动中按Alt复制，原件回到起点、选中移动副本；松Alt移除副本并移动原件，反复切换分配新ID。拖动门槛、Shift约束、旋转父框、组／画框子孙、内部绑定保持一致；松手一次提交／撤销／重做，Esc、失焦、冲突取消无残留。 | `tools/duplicate-interaction.test.mjs`，`tools/renderer-preview/duplicate-smoke.mjs`（并入动作原生入口） |
| TL-B10 | Mod+D及公开duplicate动作复用复制命令；默认画布范围宽+10、纵向0，连续复制及移动／微移副本沿用先前偏移；Alt复制以拖动位移建立后续偏移。重新选择及新会话回默认，原件不变、选择副本；组框复制全部后代，内部绑定改指副本、外部解绑保留可见线端。 | 同上及 `server/engine-duplicate.test.mjs`；键盘入口复用声明表与输入上下文门禁 |

2026-11-26在隔离旧版的合成画板，以离屏原生键盘／鼠标和公开只读记录逐帧观察：100宽矩形连续三次Mod+D位于x=210、320、430（原件x=100）；500宽多选每次右移510；z=2偏移不变；移动／微移副本后偏移不变；Alt拖动(70,40)后再Mod+D继续(70,40)。组宽240／框宽350分别右移250／360。绑定箭头存储终点250、可见终点236.5，单独复制及部分复制冻结外部可见端点；内部绑定指向副本。复制ID对应关系与重复偏移只保存在当前交互会话，通过本会话复制回执跟随撤销／重做的副本增删，不写进画板或宿主撤销历史。正式应用仍使用旧编辑器；集中体验需用户在合成小板验证连续复制、Alt往返切换与一次撤销的手感。

## 新编辑底座对象吸附覆盖（#128）

正式应用仍使用旧编辑器；本单只覆盖独立预览及编辑层公开接口。网格 C22/H14/TL-B15 网格部分已拆到 #171；创建 G01 和新增控制点 G07 接入保持后续范围。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| C20 | 移动与缩放吸到对象边、中线及等间距；8 CSS px包含边界；多选/组以共同外框；Shift轴锁、Alt中心及Shift比例保留 | `tools/snapping-interaction.test.mjs`、`tools/renderer-preview/snapping-check.mjs` |
| C21 | 宿主指定主修饰键，默认Mac Command；按下/释放实时反转对象偏好；控制点沿用Ctrl独立反转 | 同上及既有连接线回归 |
| H13 | `snapping`会话偏好，经`getSnappingPreferences`/`setSnappingPreferences`读写；不入画板/撤销，非法patch不部分生效 | 对象吸附逻辑回归；正式菜单另单 |
| C23框架 | 统一计算、描述及清理入口收纳既有控制点和便签邻位策略；兼容`controlPointSnapping`，保留各自半径、优先级和修饰键 | 既有`connection-controls.test.mjs`、`note-interaction.test.mjs`及对应原生守卫 |

对象阈值来自2026-11-26隔离旧版整包的129组原生输入与公开读数：移动7.99/8吸附、8.01/8.25不吸附；缩放8吸附、8.01不吸附，0.5/1/2倍整数边界交叉核对。锁定对象可作参照，画框裁掉的隐藏边不参与吸附，90°缩放保留旋转及固定边；对应行为留有回归。观察不读取受限实现；网格原始读数仅供#171复用，本单未加网格代码或占位参数。

永久原生守卫15例通过，覆盖三档移动/缩放边界、Command静止反转、等间距、保存及整次撤销；公开渲染接口另验证覆盖层复制、非法/溢出更新原子拒绝和不写画板。将实际吸附半径临时改成0时，守卫在首个阈值断言报错；恢复8后重新通过。既有连接线、便签原生守卫各8例通过，控制台错误和外网请求均为零；证据分别在本工作区`.scratch/snapping-smoke/`、`.scratch/connection-smoke/`和`.scratch/note-smoke/`。

开启吸附的5000档双生产宿主三轮交替对照通过本单拖动门槛：paint帧率中位数旧版3.94、新版29.28，比例7.44，高于0.90，无需补测。打开耗时中位数旧版2464ms、新版4935ms，比例2.00；这项仍是限制，不代表#96所有指标通过。正式报告及原始样本在`.scratch/snapping-perf/run-Mg0EWH/`，两端每轮均读回吸附开启状态；最终设备手感及正式界面仍留集中人工验收。

## 新编辑底座网格覆盖（#171）

正式应用仍使用旧编辑器，本单仅扩展独立合成预览和既有公开吸附接口。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| TL-C22 | 10画布单位格点，移动和缩放同一统一入口；移动中对象边/中线/间距优先于更近网格，未吸住的轴才落网格；缩放先指针落格，再施加原约束、判断对象半径，半径内对象覆盖格点；主修饰键按住绕过网格、同时沿用对象偏好反转 | `tools/grid-interaction.test.mjs`；`tools/renderer-preview/snapping-check.mjs`网格场景 |
| TL-H14 | `snapping.grid`会话布尔字段，沿用get/set；纯数据grid描述，渲染层在作品下方画四层点阵；不写画板、不进撤销、不同会话独立 | 同上；公开挂载/覆盖层浏览器契约探针 |
| TL-B15网格 | 方向键10、Shift为50画布单位，非格点偏移保留；按住逐帧预览、松键整次保存撤销；公开微移动作同一规则，关闭后仍1/10 | `tools/grid-interaction.test.mjs`及既有动作/撤销回归 |

旧版网格原始样本复用#128，另用15组隔离旧版原生补测独立复核：原始x321更近网格320，同时开启对象策略仍吸对象边317，四种对象/Command组合落点为320、317、317、321。缩放原始右边387先落390，再判对象383：0.5/1倍落383，2倍距离14 CSS px超出8px半径而保持390；等比角拖动得到宽290、高193.333333，中心缩放保持中心。逐帧守卫先按这两项新反例报红，修正顺序后通过。

永久原生回归30场景（原对象15＋网格15）通过，覆盖三个视角、对象/网格优先级、实体Command与Shift、中心/等比缩放、10/50微移、关闭点阵及保存撤销；公开渲染探针检查四层相机位置、令牌色、固定屏幕半径、基础透明度及非法输入原子拒绝。实改格距10为11，原生守卫按坐标错误报红，逐字恢复后30场景再次通过。1/2倍截图已看：点阵位于作品下方，实心图形内无点阵，选择手柄清晰。证据在工作区`.scratch/grid-legacy/observed.json`、`.scratch/snapping-smoke/`及`grid-native-*.log`。低视角四层淡入已由#180对齐，26个视角的逐层读数守卫见上节；真机视觉与手感仍留集中验收。

## 新渲染层视频覆盖（#120）

正式应用仍使用旧编辑器；以下为独立合成预览、编辑层公开接口及共享本机资源服务。

| 清单项 | 已实现与回归 | 限制或有意差异 |
| --- | --- | --- |
| F19 | 保存外框与cover；旧data URL及本机相对路径；双击原生播放/暂停/跳转，外点/Escape退出；播放进度仅在会话，摄像机不换video节点、无关形状零DOM变更 | 不支持外部视频URL；缺失/损坏显示占位，无未捕获错误；编码支持取决于Chromium |
| F20 | 文件选择替换保留形状ID/x/y，尺寸改新视频自然宽高；资源ID换新、进度归零、保留会话暂停；失败恢复原资源及原进度 | 使用拦截文件选择的合成文件，未操作系统选择窗口 |
| F07（视频部分） | MP4/WebM/MOV文件导入，屏幕落点居中、自然尺寸；两/三个文件紧贴成行、顶部对齐；一次提交/撤销，上传期间版本或选择改变拒绝整次；非法/损坏/上传错误有提示 | 旧版写data URL，新上传改本机文件，避免画板被视频撑大；旧版合成ClipboardItem未取得粘贴正例，新版仅以合成文件粘贴事件验证，不声称真实系统剪贴板已验收 |
| F21 | 工具栏编辑并经命令保存altText，提供视频无障碍名称；保留资源身份，支持清空 | 新预览保存按钮与旧版输入后外点保存的入口不同；正式产品宿主归#143 |

旧版隔离观察确认：320×180外框和320×240外框保持保存尺寸；播放/暂停/3.302536秒跳转没有修改持久time/playing。替换160×320后保留x/y=100/100。两文件落在(550,420)时为(310,260,320,180)、(630,260,160,320)；三文件为(150,260,320,180)、(470,260,160,320)、(630,260,320,180)。替代文字真实输入后外点保存为“合成彩色格视频”。这些读数由`tools/video-*.test.mjs`和`tools/renderer-preview/video-smoke.mjs`守住。

公共`createMediaImport`收编辑语义；临时`video-ui.js`的文件入口已复用媒体上传宿主，描述和播放行为不变。文件读取单独放在`video-file.js`，正式产品接入仍另行完成。上传后最终提交失败的本次文件清理见#196；旧版损坏视频的未捕获异常及上传失败留下缺资源形状均不照搬。

32MiB/64秒相对路径视频在2MiB/s限速、仅缓冲约1.2秒时，无Range的真实中段跳转失败；新增Range后，小文件和大文件的中段、末段、播放后跳转均等待seeking=false及解码完成通过。永久HTTP回归覆盖首尾/后缀/开放范围、非法范围416、HEAD与路径边界。

5000元素同一固定板，3张图片替为3个静音循环视频，0/3交替三轮；未修改记录与相机哈希一致。paint中位数：平移44.62→49.55fps，缩放55.93→44.05fps（下降21.2%，实际播放门禁后的最终六样本；首轮下降16.4%的数据另保留）；只报告本轮负载下的结果，不声称缩放无代价。复用既有输入/时钟/RAF/paint驱动，拖动按原驱动不适用。原始六样本与环境负载在`.scratch/video-performance/report.json`；新旧同场对照归#181；设备手感与真实系统文件粘贴留用户集中验收。

## 新编辑底座内部剪贴板覆盖（#136）

本单按主控16:55审定覆盖TL-F01/F02/F03/F04/H19；TL-E19/F05/F06/F09/F10/G23外部链已拆至#176，编辑文字内的富文本粘贴仍归#150。自有格式不兼容旧data-tldraw，本单不声明外部条目完成。正式应用仍为原编辑器。

| 条目 | 已实现且经永久单测断言的行为 | 原生／人工验证 |
| --- | --- | --- |
| F01 | 复制选中树和内部绑定，外部箭头端点冻结为可见坐标；内容脱离来源记录也可再编辑；自有plain/HTML封装保留Unicode和HTML字面值 | 合成事件边界的原生回归通过；系统互通／权限由用户验证 |
| F02 | 先确认写入成功再带版本删除；拒写、异步版本变化和失焦都不删除；重复动作只做一次IO | 同上 |
| F03 | 父子／绑定／资源重新编号，根解锁、孩子保留锁定；目标已有记录不覆盖；跨板资源包含HTML/CSS/静态模块嵌套依赖；整次记录撤销重做 | 原生跨板、刷新及撤销守卫通过；另三组旧版锁定补测确认粘贴根解锁、子锁保留 |
| F04／H19 | 本轮审定映射为「粘贴至光标处」偏好开关，默认false；原位重复重叠、完全离屏时视口居中、光标处整体居中，支持旋转父链和框外回页；Shift不改变实测落点 | 原生偏好按钮与坐标守卫通过；未经本轮实测的临时Alt热键不实现、不声称兼容 |

永久入口：`server/engine-clipboard.test.mjs`、`server/editor-clipboard.test.mjs`、`server/clipboard-assets.test.mjs`；既有duplicate、运行时及content-assets回归继续保留。原生入口 `node tools/renderer-preview/clipboard-check.mjs` 已通过，材料在 `.scratch/clipboard-smoke/`：宿主对其他／编造画板拒绝且不写；三次报错桩反例精确命中，正常流程核对原位、重复、光标、剪切、整次撤销重做、表单／组字不IO、跨板与刷新；离屏文档焦点模拟配合原生点击/按键，剪贴板事件仍为合成事件。另实测在启动清单写入期间及Electron运行时中断，均不遗留进程或端口。

两项已审定有意差异：跨板重新分配资源编号，避免旧版同编号不同图片串图，包内共享仍只导入一次；新资源记录随对象同次撤销，物理文件保留。原35组旧版读数及新增三组锁定补测均为合成ClipboardEvent／私有DataTransfer边界，结合原生指针／修饰键／菜单；未使用真实系统剪贴板，不据此声明跨应用或系统权限验证。锁定补测先重跑同源码边界证明，再分别观察锁定叶、锁定根框及锁定后代，来源记录不变、整次撤销重做一致，材料在 `.scratch/clipboard/locks-fb1x15wj/`。

## 新编辑底座画框交互覆盖（#135）

旧版已在隔离合成画板完成78组观察，另有19组先按手柄后Command的补证及2组焦点/松键时序补证。每次全新进程先重跑同源码三红一绿平台证明；未读取受限实现，未调用真实系统剪贴板或外部接口。证据在工作区 `.scratch/frames/observed-facts.json` 及其逐条来源。一次旧版 React #300 的不完整批次原样保留，针对同组独立重复三次及后续逐组独立页面均未复现，未认定为稳定旧版缺陷。

| 清单项 | 本次实现与永久守卫 | 当前验证边界 |
| --- | --- | --- |
| B28 | 指针选择前层可用画框，多选只收纳与该目标相交的根；组只换根；保持画布姿态、Alt副本、取消、一次撤销；共享reparent_shapes复查锁/父链，相关子树变化拒绝、无关更新有限重试 | 服务端原子/历史与公开交互逻辑回归通过；原生拖入拖出及一次撤销通过 |
| B30 | 普通缩框保持孩子局部记录；Command先取最终对象/网格吸附，再补偿未锁的直接孩子；锁子随框移动，嵌套子框作为整体补偿 | 八边角、旋转父链、Alt/缩放逻辑回归通过；原生旋转八边角、取消及四种吸附组合通过 |
| B36、B31 | 左右边只适配x，上下边只适配y，角点适配两轴；UI留白10，默认共享命令仍为两轴/零留白；所有直接孩子含锁项保持画布位置，一次撤销还原；第二击按住拖动转普通缩框 | 永久命令、两次完整点击逻辑回归通过；原生旋转八边角适配和两种第二击拖动通过 |
| B29 | 复用#132标题编辑入口，本次只补旧版观察：Enter/Esc都保留输入且可整次撤销，旋转及2倍视角可编辑；锁框不编辑其名称 | 未增加标题实现；真实设备手感留集中验收 |

永久原生入口 `tools/renderer-preview/frame-check.mjs` 仅用内存合成夹具，鼠标/键盘进入同一输入链，只读诊断用于断言；39场景通过，包含旋转边角、先按Command入口、四种对象/网格组合、适配、第二击拖动及整次撤销，材料在 `.scratch/frame-smoke/`。旧版另补两次独立进程观察，确认第二击按住拖动走普通缩框。已变基到含#136/#100/#186的main；新增两文件53项逻辑回归通过，完整检查逐文件核对169文件1629项通过，构建与桌面打包通过。实际设备手感、触控板及前台焦点交给用户集中验收；正式应用尚未切换。

## 新编辑底座栅格图片导入与属性（#137）

正式应用仍使用旧编辑器。本节是新底座实现范围；旧版粘贴观察有缺口，不以合成事件未触发为“不支持”的证据，文件粘贴由#136公开适配器与本单回归承接，真实系统剪贴板未验证。

| 条目 | 新底座行为 | 永久回归入口 |
| --- | --- | --- |
| TL-A12、TL-F07 | 图片选择器、拖入、文件粘贴共用`createMediaImport`；PNG/JPEG/WebP/GIF/APNG/AVIF保留自然尺寸和动画标志，整排无缝/顶部对齐/落点居中，重复落点不避障，大图视口90%适配。支持项失败整批不落形状；不支持类型提示后过滤。单批100、单文件20 MB、边长16384及64 Mi像素预算。 | `tools/image-import.test.mjs`、`tools/image-host.test.mjs`、`server/image-upload.test.mjs`、`tools/renderer-preview/image-smoke.mjs#imageImportSmoke` |
| TL-F08 | #189已接SVG文件净化与两阶段导入，范围及原生验收见下节；SVG文本粘贴策略未变。 | `server/svg-sanitize.test.mjs`、`tools/image-host.test.mjs`；非栅格伪装拒绝沿用 |
| TL-F12 | 文件选择器替换保留身份、外框、位置、镜像和描述；继续#139按新图居中裁剪。 | `tools/image-import.test.mjs`、既有裁剪命令回归、`imageImportSmoke` |
| TL-F17 | `set_image_alt_text`与`interaction.imageAlt`；草稿仅会话持有，Enter或外点一次提交、一次撤销；Escape无记录，输入法组字不确认，冲突/锁定/选择变化/销毁不写回旧草稿。渲染层沿用alt描述。 | `tools/image-alt.test.mjs`、`imageImportSmoke` |

旧版补测采用隔离生产构建、合成资料、离屏原生选择器/CDP文件拖入与只读记录：320×180单张选择置于(480,310)，拖到(550,420)置于(390,330)；320×180与160×320两张左上(310,260)/(630,260)，第三张320×180加入后(150,260)/(470,260)/(630,260)；4096×256保留尺寸，1280×800视口z=.28125。描述Enter及外点保存、Escape取消；原生探针的Meta+A没有清除旧文，故仅主张新内容保存、取消原文的观察结果。

原生入口`node tools/renderer-preview/image-check.mjs --port 43397`已通过：六格式真实浏览器解码及彩色像素、原生选择器/CDP拖入、私有DataTransfer的PNG和PNG+WebM文件粘贴、文件优先HTML、表单/组字不拦截、替换/描述/撤销重做、损坏及第二次上传503整批回滚、刷新恢复。描述输入在1280及390宽度留图，窄屏输入与工具栏不越界、不遮导航；保存由HTTP门禁暂停，期间产生的新文件错误经实际相机刷新仍保留，恢复旧错误清理写法会准确报红。版本是不可计算的令牌，事务同时以HTTP提交次数和整次撤销核对。系统剪贴板API与未捕获错误均为零。

| AI已自测及防止的问题 | 需用户集中体验（操作 → 期望） |
| --- | --- |
| 六格式解码/像素、自然尺寸/批量/大图视角，防空白占位、尺寸缩小及落点偏移 | 正式宿主接入后选择和拖入日常图片 → 显示、位置与缩放手感符合预期 |
| 私有文件粘贴、PNG+WebM一次提交撤销、表单/组字不拦截，防双收和吞表单输入 | 从其他应用复制图片再粘贴 → 系统权限正常、只出现一次，表单粘贴照常 |
| 描述Enter/外点保存、Escape无记录、390宽不越界；替换保留身份/外框/镜像/描述，防属性丢失 | 真实输入法输入描述并用辅助技术读取 → 候选操作和读出正确；窄屏操作顺手 |
| 损坏/503无半批、受控保存中错误不被刷新抹掉、刷新恢复，防误报成功或数据丢失 | 出错后重试 → 反馈易懂，重新导入及撤销行为清楚 |

有意差异：替换继续按新图居中，具体旧版两组裁剪读数见上表F12；SVG在#137后由#189补充，见下节。旧版图片先写data URL，故reference上传503拦截实际命中0次，不能当作上传失败验证；真实画板PUT 503命中3次、显示未保存/重试。本底座先上传后单次提交，读取/上传失败不落形状；上传后最终事务失败只清本次尚未保存文件，规则见#196。真实设备输入法/辅助技术读出与系统剪贴板权限仍需集中体验。

## 新编辑底座SVG文件导入（#189）

实现沿#137/#136的选择器、拖入与公共文件粘贴宿主，File和原始XML不进入编辑层。SVG先经不落盘的`file-import-prepare`净化，浏览器只解码规范dataUrl；未取消且自然尺寸合法才最终上传，服务端再净化一次，不信“已净化”标记。最终资源仍由既有响应沙箱和nosniff隔离；生成内容/历史SVG路径不改。只读图鉴缺少准备服务时明确拒绝SVG。SVG文本粘贴策略未扩展。

| 行为与有意边界 | 永久回归入口 |
| --- | --- |
| 基础几何、Unicode文字、简单标签/class/id CSS、变换、线性/径向渐变、clip/mask、内部use、marker箭头及六格式内嵌栅格；保留尺寸单位/viewBox，由浏览器读取自然尺寸 | `server/svg-sanitize.test.mjs`、`server/svg-styles.test.mjs`、`tools/renderer-preview/svg-smoke.mjs` |
| XML/CSS白名单重建；脚本/事件/foreignObject/外链/动画/xml:base等移除并有类别提示；DTD、自定义实体、坏编码/XML、循环/错类型/悬空引用拒绝，正常预定义和数字字符引用只解码一次 | 同上；27类攻击夹具在`svg-fixtures.js` |
| 有意差异：旧版按图片原样显示filter/pattern/SVG字体，包括滤镜阴影；新底座不开放这些效果，移除并提示。复杂CSS选择器/@规则/外部字体及未知值不开放 | `svg-styles.test.mjs`、`svg-sanitize.test.mjs` |
| 输入/输出2 MiB、单批8 MiB；10000节点/64层/单元素64及总100000属性；CSS 64 KiB/1000规则/10000声明；路径256 KiB/100000参数；直接引用10000/深32/展开25000节点；内嵌1 MiB/16张/16 Mi像素，复用及继承marker同时计开销 | 上述单位边界/加一测试；主机文件数及取消在`tools/image-host.test.mjs` |
| 准备阶段零素材/版本变化；解码失败和取消不最终上传；混合SVG/PNG/WebM一次事务，坏第二项整批无形状；替换沿既有身份/外框/镜像/描述及撤销 | `server/svg-upload.test.mjs`、`tools/image-host.test.mjs`、`tools/image-import.test.mjs`、`svg-smoke.mjs` |
| 桌面格式专用bundle在无源码依赖的新进程完成准备/保存；按实际metafile核对xmldom、PostCSS、nanoid、picocolors、source-map-js及原文许可，五份文件随桌面licenses目录分发 | `tools/svg-pack.test.mjs`；证据`.scratch/svg-observation/bundle-metafile.json`、`bundle-licenses.json` |

原生入口`node tools/renderer-preview/image-check.mjs --port 43397`已通过，保留全部六栅格及既有图片断言。SVG选择器/CDP拖入成功，坏XML不留形状；六组自然尺寸依次为320×180、267×150（viewBox、偏移viewBox及百分比）、192×96（物理单位）、300×150（缺省）。真实渲染截图核对use绿色、线性渐变和marker蓝色箭头；安全图片解码后的像素核对clip/mask透明区域、径向渐变及内嵌PNG。SVG+PNG+WebM私有DataTransfer粘贴只有一次提交，整批撤销重做；坏第二项不落半批，系统剪贴板API调用及未捕获错误为零。视频原生回归也已通过。

同隔离响应的原始恶意SVG阳性对照实测出现1次脚本标记、3次子资源请求尝试（含1次同源），两次外部请求被阻断、fetch失败如实记录；随后27类样本中14类明确拒绝，另外13类最终再净化后直接导航，脚本执行、子资源请求尝试和错误均为零。探针只排除预期顶层导航，在网络阻断前计数。结果和像素图在`.scratch/image-check/svg-native.json`、`svg-security.json`及`svg-renderer-pixels.png`；这些是合成材料的验证，不代表任意SVG均已穷举。

| AI已自测层次及防止的问题 | 需用户集中体验（操作 → 期望） |
| --- | --- |
| 单位/真实HTTP/独立打包：拒绝坏XML、越权资源和引用爆炸，准备零写入；取消/失败无半批，SVG替换保留属性 | 正式宿主接入后选择/拖入常用设计或流程图SVG → 支持的渐变、文字、箭头和尺寸正确，不支持效果有清楚提示 |
| 原生尺寸/像素/箭头、同边界阳性对照与27类恶意样本、混合文件一次撤销及视频回归，防空白导入、箭头丢失、探针失效和危险资源请求 | 从日常应用复制SVG文件再粘贴 → 系统权限正常、只出现一次；一次撤销整批消失。日常字体替代和设备手感一并体验 |

## 橡皮擦的新编辑底座（#130，A04）

旧版123组隔离合成画板原生观察确认：普通点按多层、Meta点按顶层而拖动多层、整段跨越、8屏幕px容差、超过4屏幕px起拖；完全透明可擦，锁定叶及祖先跳过；未聚焦组提升外层根，未锁子项命中级联删除锁住兄弟，直接命中锁住子项跳过；聚焦组只擦子项；画框空心、可见裁剪与旋转父链。按住只有淡化/尾迹，松手才一次删除，一次撤销重做。观察不读受限实现或真实资料，证据在本单`.scratch/eraser-legacy/`。

实现复用增量索引、现有删除级联和runtime事务；移动只维护会话，松手一次delete/commit，取消无历史。永久测试覆盖组的两种锁情况、取消、绑定可见端点及整次撤销、远端目标/后代/新绑定变化拒绝、无关远端变化保留、网络失败与保存响应丢失只重读。移动时全板读取直接抛错；索引透明选项默认关闭，既有选择不因擦除变更。

原生入口为 `tools/renderer-preview/eraser-check.mjs`，使用 `watch:false`、纯合成内存画板、原生鼠标/键盘和只读观察；原生49条断言通过，14份读回样本，0运行/控制台错误、0外部请求：普通/Meta点拖、Esc/V、叶对象/组及荧光背景同时淡化、原透明度0.5乘令牌alpha且取消/松手撤销恢复、画框剪裁、三视角跨小对象、原生笔画擦除与键盘归属。白底尾迹中心旧版RGB(246,246,246)、新版(245,245,245)，逐通道差1；独立读数固化进永久守卫，不依赖旧版包或临时参考。淡化alpha在挂载时解析CSS令牌，改令牌后重新挂载；取消后DOM透明度精确恢复，荧光两层合成像素允许1字节取整差。构建/全量和真实钩子结果以本单派活交付为准。

| AI已自测及防护目的 | 需用户集中验证（操作 → 期望） |
| --- | --- |
| 会话/几何/纯描述及每ID订阅回归，防提前删除、漏跨段、锁/裁剪误擦及整板订阅 | 实际设备按E点按/扫过 → 预览清楚，松手整次删除，手感自然 |
| 模拟远端改动、网络失败、响应丢失和整次撤销，防扩大删除范围、覆盖他人及重复提交 | 擦除后撤销 → 作品恢复；通用选区差异、Control和尾迹近似按上表决定是否接受 |
| 原生49条断言和白底/组/荧光/半透明实际像素通过，防淡化失效、透明度覆盖及取消残留 | 真实窗口切出、触控笔与输入法中按E → 未完成擦除取消，文字输入不被抢走 |

## 新编辑底座样式接口（#127；界面尚未接入）

`createCanvasInteraction`提供`getStyles()`和`setStyles(patch)`。查询返回不可变的`next`及每项的`choices/state/value/supportedCount`；Mixed和unsupported不提供统一value。无选择仅更新本窗口会话，不写文档、不进撤销。选择本身不采纳样式；保存成功才更新下一默认，失败不采纳，文档撤销不倒退默认。下一对象创建见下方#194，AI框尺寸见#195；这些底座接口不代表正式面板已接入。

下一对象的“换页”边界不适用（ADR 0003）：每个画板只有一张无限画布，没有页面管理。换画板已在旧版原生观察；最近工具、相邻便签及续画的补证结论见#194。

| 条目 | 接口范围及与旧版的关系 | 永久回归 |
| --- | --- | --- |
| D01–D06 | 12色面板预设、Alt+T白色、六填充及Alt+F/Alt+Shift+F设值、四线型；只改适用类型，保留labelColor。opacity接受有限[0,1]，五档choices仅为界面预设。**有意差异：旧面板最低10%，新API允许0**。离散动作一次保存/撤销；未提供滑块预览协议。 | `tools/style-query.test.mjs`、`tools/style-session.test.mjs`、`tools/keyboard-context.test.mjs` |
| D07–D12、A29–A32 | 四尺寸/四字体，textAlign仅普通文字，align/verticalAlign仅geo与note；20几何变体复用既有能力和统一排版。 | 同上及`tools/text-editing.test.mjs` |
| D13–D16 | arrowKind映射props.kind，两端各八种端帽独立设置；line/cubic仅line。保留bend、线点、笔迹段、身份、位置、元数据及不相关字段。 | `tools/style-session.test.mjs` |
| D17选择与组锁 | **与旧版一致**：组查询包含锁定后代的兼容样式，动作只改可编辑叶子；group及嵌套group自身opacity不变，因此操作后仍可能Mixed。整份非法patch拒绝、无空历史、失败恢复选择。 | `tools/style-query.test.mjs`、`tools/style-session.test.mjs` |
| 活动文字、键盘归属 | 活动文字/标签/标题的适用样式保留草稿与光标，共用原文字事务；位置远端更新可重放，同字段样式冲突保留草稿停止覆盖。**有意差异：旧版一次编辑可产生多条历史，新版整次编辑只一条**。快捷键沿用code/Option、表单/菜单/文字、IME及禁用保护。 | `tools/text-editing.test.mjs`、`tools/keyboard-context.test.mjs` |

旧版结论来自2026-11-27隔离原生观察；默认夹具字体不可达，精确旧字宽/换行不在已验证范围。API逻辑回归已通过；本单原生、新生产构建、完整检查及真实提交钩子待白板验证，不把API通过写成面板验收。

| AI已自测及防的问题 | 留用户集中验证（操作 → 期望） |
| --- | --- |
| 公共API覆盖类型子集、全部离散选项、组锁与Mixed、非法/失败/忙碌、零提交/一次undo及会话隔离 → 防半批写回、假统一值和默认污染。 | 界面接入后多选混合对象并切样式 → 选项及Mixed易懂，锁项保持原样。 |
| 文字与样式共同保存/取消、失败重试、远端样式冲突及透明度0恢复 → 防草稿/光标丢失、重叠事务和覆盖远端。 | 界面接入后用真实IME、物理Option及辅助技术编辑 → 输入不中断，整次一次撤销的有意差异可接受。 |

## 新编辑底座外部粘贴覆盖（#176）

正式应用仍未切换；本节仅列新底座范围，不把原表旧编辑器的“是”当成本底座全部实现。旧版隔离观察为合成ClipboardEvent与私有DataTransfer，29组主批次中的28组取得完整结果；一组ASCII大文本超时、三组报错和三次导航取消单列，不当作解析安全或完整支持的证据。

| 清单项 | 本次支持范围 | 未覆盖／后续 |
| --- | --- | --- |
| F05、F06 | 外部文字的净化入口：惰性文档解析、丢弃清单、大小和节点上限，重建纯数据 | 格式、纯文本整理、大小、落点和按住 Shift 粘贴见 #267 一节 |
| F09 | Excalidraw基础矩形、椭圆、菱形，保持相对位置、层序、尺寸、归一化旋转及透明度；整批校验后单次导入 | 其他类型及无法表达的特性跳过并汇总提示；不是完整.excalidraw文件导入器 |
| F10、F11 | 普通URL暂作文本；独立iframe代码或HTML iframe明确提示 | 自动书签/外部嵌入归#138 |
| F07、F08 | 文件粘贴保留#137媒体入口，文件优先于文字，不加第二套监听 | SVG文件/纯SVG文字入口归#189；HTML中的SVG/MathML子树整棵丢弃 |

Excalidraw明确转换表（与旧版相同的转换，加上计数提示）：描边`#1e1e1e/#ffffff/#e03131/#1971c2/#2f9e44/#f08c00`对应black/white/red/blue/green/orange；背景`#ffc9c9/#a5d8ff`对应light-red/light-blue，transparent无填充。其余写成`#rgb`/`#rrggbb`（可带透明度）的颜色换成画板13色里最接近的一种（#613，用户2026-12-09在试用验收页选定）：几乎无彩度的按明暗分black/grey/white，有颜色的按色相找最近、同色系深浅两档按明暗挑；背景换出黑白灰（如近乎白色）时沿用描边映射色，免得图形整个变白；读不懂的写法照旧，描边转black、背景使用描边映射色。填充与描边共用一个颜色，因此已知背景覆盖独立描边时也计数提示。hachure与cross-hatch合为pattern，未知fillStyle按solid；roughness 1/2配solid线型合为draw，dashed/dotted保留；opacity除以100。有限正线宽分档≤1.5/≤2.5/≤3.5/其余对应s/m/l/xl，修正旧版线宽8部分写入后报错的缺陷。

不能表达的类型、组/画框归属、圆角、链接、锁定及有效绑定等特性跳过整个元素；引用不存在对象的boundElements只去掉绑定，几何仍导入。删除元素不导入，附件不导入。转换、跳过和丢弃绑定合为一条按类别计数的普通提示，不回显输入原文；全跳过提示“没有可导入的内容”，零提交。其他Excalidraw颜色按色系换成最接近的现有颜色：用户2026-12-09在试用验收页选定，#613做完，Excalidraw调色板12个色系各5档的换色结果由`tools/excalidraw-colors.test.mjs`守着。

Excalidraw整批联合边界中心移至视口中心、父级固定page，不受指针、光标偏好、画框和聚焦组影响；旋转原点按元素中心换算，相机变化只产生统一平移。旋转椭圆边界引用上文“通用几何”有意差异，导入器不单独修正。

本实现的有意差异与边界：坏JSON、结构、ID重复、非有限数、非正尺寸和资源超限整批拒绝，不提交、不改记录/revision/撤销重做，避免旧版部分导入；旧data-tldraw载荷明确不兼容。HTML在无浏览上下文的惰性文档里解析，脚本/样式/资源标签丢弃，原节点不插入活文档，SVG/MathML正文也不保留。普通文本256 KiB且最多100000码点、HTML 1 MiB/10000节点、JSON 4 MiB/100000值、1000元素、深度64，总UTF-8输入4 MiB，均为新的资源预算，不声称是旧版上限。

永久逻辑入口：`server/engine-external-clipboard.test.mjs`、`server/editor-external-clipboard.test.mjs`、`tools/external-clipboard.test.mjs`。原生入口复用`tools/renderer-preview/clipboard-check.mjs`，同源码三红一绿及35组外部夹具已通过：HTML资源/导航/执行陷阱零触发，默认与Excalidraw落点、一次提交、原生撤销重做及拒绝后保留既有redo分支均守住。受控缺失对象update经实际HTTP两次400，旧runtime错误不遮住全跳过通知或成功复制；合成错误调用真实反馈回调后，原生hover刷新仍保留新错误，此项仅证明显示生命周期。临时恢复旧错误优先级或移除HTML粗体转换，分别准确报红，源码逐字恢复后最终入口再次通过，材料在`.scratch/clipboard-smoke/`和`.scratch/clipboard-red-proof/`。

界面按中档验证（沿用已有预览界面，只新增提示和粘贴内容）：实际查看粗斜体/多行与转换提示截图，文字和提示清楚、未见新增裁切。截图前调整合成视角以避开预览状态栏，测完还原；每组原生undo/redo核对后再次undo恢复初态，避免夹具互相叠字。不把截图视角当作改变落点。完整检查176文件1668项、生产构建及桌面打包已通过；真实提交钩子在本地提交时执行。正式应用与系统跨应用剪贴板仍不在本次验证范围。

| AI已自测及防止的问题 | 需用户集中验证（操作 → 期望） |
| --- | --- |
| 纯数据构造器、样式对照、字节/结构限额、单次paste命令、异步取消和通知生命周期离线回归已过，防越权字段、半批写入和迟到粘贴 | 见 #267 一节 |
| 原生HTML净化、资源/导航/执行陷阱及重做分支保留通过，防隐式联网、脚本执行和空历史项；真实系统剪贴板未操作 | 从Excalidraw复制常用基础图形 → 相对位置和整体中心正确，转换/跳过提示易懂，一次撤销整次消失 |
| 既有内部剪贴板及文件入口与新增回归合跑，完整检查/构建通过，防新增解析破坏原入口 | 实际跨应用粘贴、权限、输入法、设备手感与双向视觉 → 不重复导入、不吞表单输入 |

## 媒体导入失败清理（#196）

图片、SVG和视频选择/拖入/替换/共用文件粘贴使用同一临时上传宿主。后续读取/解码/上传失败、取消、60秒总时限及最终提交失败后，服务端仅清本次wx独占创建且未保护的文件。提交成功后永久退出清理范围，回执丢失、撤销再取消或其他操作者先引用均不会误删；无关变化重放成功保留文件。SVG准备仍零落盘，不新增按URL删除接口。

| AI已自测层次及防止的问题 | 需用户集中体验（操作 → 期望） |
| --- | --- |
| 共享所有权测试：wx冲突、同内容既有文件、部分写入、ENOENT、身份/路径变化，防扩大删除范围；剪贴板继续复用同一能力 | 正式宿主接入后导入一批常用媒体并使后项失败 → 原错误清楚、没有半批对象，旧图仍正常 |
| 真实workspace与HTTP：两种锁先后、提交丢回执后撤销重做、实际保存失败、A/B/MCP并发、批次首项先被保护、凭证归属/数量、租约与清理失败，防误删和迟到提交空引用 | 取消、失败后重试，再撤销重做 → 已完成内容保持、操作可恢复 |
| 共用宿主：60秒含提交等待、独立取消signal、销毁后不碰视图、原错误保留、首次409的无关变化重放；原生图片/视频实测第二项503后失败文件404、并发成功200，取消请求503保留原错误与追加提示，同凭证重试后404 | 从其他应用粘贴文件，配合真实系统权限和输入法集中体验 → 只导入一次，反馈能看懂 |

永久回归：`server/asset-attempt-files.test.mjs`、`server/media-import-cleanup.test.mjs`、`server/media-import-http.test.mjs`、`tools/media-upload-cleanup.test.mjs`；既有剪贴板、六栅格/SVG及视频断言保留。原生专项由`media-cleanup-smoke.mjs`接入既有image-check/video-check，核对第二项真实503、第一项资源404、并发成功资源200及撤销重做。图片/视频原生均通过，保留六栅格、SVG27类恶意与阳性对照以及全部视频断言；系统剪贴板调用及未捕获错误为零。故意停用服务端清理时新守卫准确报“本次失败素材仍可读取”，逐字恢复后再次通过。清理请求失败时的原错误/附加提示已实际截图查看：字迹完整，无裁切、重叠或溢出；证据为`.scratch/image-check/media-cleanup-image-error.png`和`media-cleanup-image-warning.png`，视频有对应截图。完整`renderer:smoke`（33组）和`npm run check`（181文件1780项测试及构建/打包）通过；真实提交钩子仍作为本次本地提交门禁，不绕过。

边界与有意差异：本单只处理本进程掌握所有权的导入，沿用现有的跨画板门禁。客户端清理独立2秒，原错误先显示；服务端租约5分钟、每板8个/工作区32个待定尝试、单批100项；仅同一清单自动重试2次、间隔1秒，失败留状态和额度。**服务崩溃或重启时正在进行的导入，可能留下未引用的文件**。视频原独立循环改用与图片相同的60秒总时限。没有内容去重、历史扫描或服务崩溃恢复能力，正式应用仍使用旧编辑器。

## AI框尺寸的编辑底座覆盖（#195）

对应Cowart清单CH-C05，与D01–D17通用样式分别提供入口；公开协议及七档尺寸见《功能清单-cowart-hicanvas.md》的“新编辑底座AI框尺寸接口”。本单范围是唯一选中的可编辑AI图片/网页/影片frame，多选、组、普通对象与Slides不支持。`cowartAiAspectRatio/cowartAiAspectLocked`是文档meta，不进入下一对象默认。比例锁不等同于B12拖动时的Shift等比或对象isLocked。

复用既有frame记录、选择有效性、update命令与运行时单次提交/历史；手输草稿留在交互状态，确认前不改Store，失败保留可重试草稿，冲突不自动重放。目标/祖先改变则丢弃旧草稿，远端孩子及无关记录保持。局部w/h变化保留x/y、旋转、parent/index、孩子和绑定，未调用会缩放孩子或改变锚点的通用缩放。`tools/ai-frame-size.test.mjs`与既有frame/creation/selection/runtime测试共同守卫这些边界。

旧版隔离原生观察确认三类框预设/锁键及整数比值一致；手输真实事件未改变记录。**旧版输入未生效，新版按规则实现**：有限正number、取整、16..16384；锁下存档比值、双轴宽优先、超限反算输入边，无解整次拒绝。详见CH-C05，不把这套新规则称为旧版兼容已验收。

| AI已自测及防的问题 | 留用户集中验证（操作 → 期望） |
| --- | --- |
| 公开API覆盖三类框的21预设、锁/尺寸边界、整份拒绝、零/一次历史、只读查询、独立会话、保存失败与409 → 防错误联动、半次覆盖和默认污染。228项相关接口、39组frame原生、完整renderer:smoke（含creation与内容安全）、183文件/1899项完整检查及生产构建通过；提交前由真实钩子再次检查。 | 正式面板接入后改单/双轴、开关比例锁、确认/取消及撤销 → 数字与作用范围清楚；设备/IME/辅助技术符合预期。 |

本次没有正式尺寸面板或新视觉，不声称已做该面板的原生验收；影片时长另单，创建默认仍由#194处理。

## 激光笔的新编辑底座（#131，A11）

旧版50组矩阵、5组补测及O1/O2各两次，共59组隔离黑盒原生观察：K进入/重复保持、按住超过8秒点列不老化；最后松手后等待约1200ms，先画的段先从起点收短。未开始收短的旧段随新段延后；已经收短的旧段在新段按住时继续消失。活动Esc清全部轨迹，V保留并自然消退。文档和服务revision在K-only场景前后不变；D哨兵验证激光不占撤销、不截断重做。输入框及真实TipTap保留k；离屏组字模拟不能代替系统IME验收。

实现仅维护交互会话，激光工具不持有文档写入口。共用有限点列/外框/圆头绘制，橡皮128点及100ms不变；激光容量和精确收短曲线的差异见上表。12项逻辑与4项渲染永久测试守住等待/串行收短、O1/O2、离开工具继续帧调度、容量、主指针、取消、历史/远端及输入归属，描述复制冻结、坏值拒绝和世界投影；既有橡皮46项原样通过。受控撤销响应期间松手仍结束纯会话段、尾迹消失后停止空帧，不因文档忙碌留下永久按住的状态。

专项原生入口 `tools/renderer-preview/laser-check.mjs` 使用合成内存画板、`watch:false`和原生输入。172条断言、31个场景首次通过，控制台/页面/HTTP错误与外部请求为零；原样橡皮原生49条断言、14份样本也通过。白底中心RGB(255,77,77)、黑底(178,0,0)的旧版独立读数内置永久守卫，逐通道容差3；白/黑底各三倍率的截图横截面积分均通过4 CSS px容差。五组公开挂载探针实际验证空描述不校验、四种坏令牌首绘各报一次、合法首绘可见、固定观察者2→0及文档不变。完整renderer:smoke及构建/全量/真实钩子结果以本单派活交付为准。

| AI已自测及防护目的 | 需用户集中验证（操作 → 期望） |
| --- | --- |
| 逻辑/纯描述回归，防激光落盘、抢撤销、尾迹泄漏、错误输入归属及内存无界；59组旧版观察提供独立行为与颜色证据 | 正式宿主接入后按K快画/连续画、V退出 → 临时红线顺序收短，速度与平滑近似可接受 |
| 原生172条断言及真实像素/首绘令牌/订阅卸载探针通过，防假线宽、缺令牌早崩、订阅泄漏与覆盖层写文档 | 活动画线时Esc → 全部临时轨迹消失；真实中文组字、失焦、触控笔与高频快画 → 文字不被抢、无残留或异常 |

## 下一对象样式的编辑底座覆盖（#194）

对应TL-A29–A32与D01–D17的下一对象部分。通用几何、普通框、四类AI框、文字点击/拖动/工具栏拖入/空白双击、普通便签、线/箭头及手绘/荧光笔，均在起手时读取本交互的一份适用样式快照。移动只更新几何，不重新覆盖样式；起手至提交期间的样式动作被忙碌门禁拒绝。根透明度和props在同一手势保存，仍只需一次撤销。框仅适用整体透明度，普通框的black和AI框的blue/身份/名称/尺寸保留；不把颜色、字体等不适用字段写进去。

| 边界 | 已观察的旧版事实及本次规则 | 永久回归 |
| --- | --- | --- |
| 初始值 | 第0组八工具实际保存共用默认；荧光笔存black而显示黄色。**改为与旧版一致**：新底座原先硬写yellow的起手改取black默认。无需记录“采纳过哪些键”。 | `tools/draw-interaction.test.mjs`、`tools/style-creation.test.mjs` |
| 几何唯一来源 | `setStyles({geo})`与`setCreationOptions({geo})`写同一会话默认，`creation.geo`仅为只读兼容投影；创建选项整份校验，忙碌拒绝不得部分改锁。G进入几何并使用当前geo；R/O明确设矩形/椭圆。 | `tools/creation-interaction.test.mjs`、`tools/style-creation.test.mjs`（20变体） |
| 最近工具 | `useRecentTool()`回取最近工具及几何变体，经同一个默认设置入口回取geo；颜色等取当前默认，不恢复旧样式快照。旧版G也保留四个特殊变体。 | 同上 |
| 相邻便签 | 四边与Tab/Shift+Tab续建继承来源样式，**包括整体透明度**，不覆盖next；已有邻居仅回取并保留原记录样式。普通N新建仍取当前默认。父级/旋转/间距/RTL和署名规则沿原契约。 | `tools/note-interaction.test.mjs` |
| 线及笔迹续段 | 保留既有ID、样式、点/段及笔压；只有新对象取新默认。新箭头同时保留绑定。 | `tools/connection-interaction.test.mjs`、`tools/draw-interaction.test.mjs` |
| 生命周期D17 | 换工具、取消、文档撤销/重做不回退默认；不同交互互相隔离，销毁重建或换画板的新交互恢复初值。旧版实际刷新/换板也重置。默认不进文档、HTTP或撤销；独立命令、MCP、导入和粘贴仍用显式文档规则。换页不适用（ADR0003）。 | `tools/style-creation-lifecycle.test.mjs`、既有样式/剪贴板/导入回归 |

**与旧版的有意差异及阶段5兼容说明**：H3最近工具按钮对pentagon/octagon/rhombus-2/trapezoid显示成rectangle，点击也建矩形；本底座明确的最近工具动作保留实际几何变体，不把该按钮回退复制进样式逻辑。正式界面阶段据此验收按钮呈现。沿#127，opacity API可设0（旧面板最低10%）；自己刚创建的透明文字/便签可完成首次输入，保存后的隐藏对象仍不能重新选择编辑。

| AI已自测及防的问题 | 留用户集中验证（操作 → 期望） |
| --- | --- |
| 公开交互API逐帧覆盖全部入口、20几何、适用字段/透明度、两会话、取消/失败、一次撤销、独立命令与来源继承 → 防漏接、样式漂移、默认污染及半次保存。15文件353项定向通过；文字14组、便签8组、连接8组及笔迹原生回归通过。完整renderer:smoke的33组样本errors/blocked为空，含普通/四类AI框、工具栏拖入、取消/撤销；完整检查192文件2008项、生产构建及桌面bundle通过。提交门禁由真实钩子执行。 | 正式面板接入后先改默认再逐工具新建、回取最近工具 → 样式和几何选择易懂，框身份颜色与比例符合预期。 |
| 新文字/便签透明度0的首次输入、取消、保存及撤销红绿通过；已有隐藏目标的访问门禁不变。未新增正式面板或视觉。 | 正式界面用真实IME、物理快捷键及辅助技术输入 → 默认作用域清楚，首次编辑与一次撤销手感可接受。 |


## 新编辑底座网址嵌入覆盖（#202）

本节只指新底座；正式应用尚未切换。模型、语义创建/同ID互转命令、外部剪贴板分流和G01已接线。初次交付的完整检查192文件1887项、生产/桌面构建、嵌入专项、原剪贴板三红一绿及47场景、独立renderer:smoke的33组通过。孤立书签资源补项通过8文件69项定向回归；最终修订提交的完整检查、embeds专项及smoke由主控合并流水线复核，本次提交钩子由该流水线代替，结论见本单交付报告。

| 清单项 | 当前范围 | 后续范围 |
| --- | --- | --- |
| F10、G23 | 内部格式优先；URL和独立iframe沿#176端口进入同一事务，整体放page的视口中心。HTTP/未知服务只建书签，iframe回退给一条提示。 | 真实系统跨应用粘贴与权限留用户验证。 |
| F11 | #202建立的新书签为300×46、空信息asset；#221现接自动补齐及手动刷新文字，见本文件#221节。 | #204受控图片；F11仍为部分，真实网站兼容性待验。 |
| G01 | 18家服务列表（Gist由#220启用）；Mod+I、选择、返回、有效性、取消、提交与焦点接线。草稿不写Store；提交检查版本与选择。 | #202原生宽窄窗口、按钮Enter、焦点恢复通过；当时Gist禁用，后续覆盖见#220；截图不是正式视觉验收。 |
| G03、G04 | convert_url_shape一条命令保留身份、父链中心、组和层序、透明度与meta；锁定自身/祖先、未知书签、生成内容和过期版本/选择拒绝。公开命令及本机HTTP覆盖绑定和全快照撤销/重做；转出书签同事务删除无人引用的旧asset，共用保留，反复互转无孤立资源。 | 原生守卫确认旧iframe断开，撤销重新挂载、重做再次释放；有意差异见上表。 |
| G05–G15、G17–G22 | 共用模型识别、默认尺寸与规范地址；Scratch不可缩放，YouTube/Vimeo默认锁比例且最小高度200，由模型能力表供既有缩放逻辑消费。渲染仍由原权限构造入口加载。 | 外站线上可用性未验证；互动归#206。 |
| E20、G02、G16 | 形状超链接、双击互动及Gist脚本包装不在本单。 | #205、#206；不能记作#138全完成。 |

| AI已自测的层次及防护 | 需用户集中验证：操作 → 期望结果 |
| --- | --- |
| 公开命令/实际HTTP：组内旋转中心、父级/层序/透明度/meta/绑定不丢，通用update改type拒绝，过期版本409且零提交，整次快照撤销/重做；书签资源随转换清理，共用不删。 | 在正式界面开放后转换带箭头和分组的对象 → 布局与关联稳定，撤销一步完整还原。 |
| 原生G01：18家列表及Gist禁用，Mod+I、校验、返回/取消零写入、有效提交和焦点归还；宽窄窗口无越界。 | 用真实键盘和输入法输入、返回、取消与创建 → 操作顺序自然，读屏/焦点清楚。 |
| 合成ClipboardEvent：URL/iframe分流、只采用src、坏/混合代码整批拒绝；原内部优先级、资源及历史守卫保留。 | 从其他应用真实复制网址和代码 → 只插入一次，系统权限与错误反馈易懂。 |
| 同ID原生转换：原iframe残留0，撤销新挂载、重做释放；书签形状与asset整次撤销/重做。 | 来回转换后编辑/撤销 → 选择和对象身份连续；设备手感与视觉集中确认。 |
| 外部请求0：6次服务导航重定向到本机假页，Figma编码地址指向同一受控假页；主进程、网页及子框剪贴板报错桩先证明。 | 本轮不验证第三方在线可用性；后续联网与真实服务体验分别按#203/#206验收。 |
| renderer:smoke原守卫33组，含500/2000/5000、生命周期/几何/外部服务；内容宿主45检查及9次拒绝写入。 | 阶段5正式界面视觉确认 → 颜色、密度、文案和窄窗使用符合预期。 |

材料入口为 `.scratch/embeds-smoke/`、`.scratch/clipboard-smoke/`、`.scratch/renderer-smoke/`。对话框阴影只在打开状态生效；关闭后不应向裁剪守卫声明可能覆盖整屏。此修正已用基点对照及原2000档逐点AA取证验证，守卫、阈值和几何未变。

旧版首段52组另复核28项，80份输入输出与保存记录的完整哈希一致。书签失败路径观察到浏览器直接GET目标网址，均已取消；未观察到本机或第三方展开接口。成功抓取后的进一步行为未知，不据此推断隐私收益。18家相似域名旧版误识别12家，上表逐项记为有意安全差异。

参数规则：保留普通安全查询及片段；按已审定规则移除redirect/redirect_url/redirect_uri、return/return_to/return_url、next、target、callback、continue等重定向字段（大小写不敏感、可含可选下划线），控制字符字段及带协议/双斜杠的嵌套地址值；Figma的url是唯一经服务内层校验的例外。危险片段移除；路径的控制字符、反斜杠与多重编码分隔符拒绝。YouTube t转start并保留controls/autoplay，Maps pb和Calendar src/ctz/mode等原安全样本继续守住。

第二段30组旧版受控观察留作#203/#205/#206的共同资料；合成夹具通过运行时公开API建立，观察动作由离屏原生指针/键盘送入，粘贴明确是私有DataTransfer及不受信ClipboardEvent。证据位于主仓库 `.scratch/embed-observation/runs/legacy-DbgTj5/`，总表 `second-summary.json`；全部30组的前后保存完整SHA-256一致，含分步154份一致读回。删除即时一个读数尚未保存，最终稳定状态一致；不把即时读数当保存断言。

| 后续清单项/证据 | 旧版实际读数 | 实施边界 |
| --- | --- | --- |
| G02，interaction-double-click/inside/outside/escape-focus/tool/delete/second-down-drag.json | 双击进入editingShapeId，pointerEvents none→auto、tabIndex -1→0；框内点击焦点IFRAME。点外、父页Esc、换工具和删除退出；第二击按住拖动只移动。框内Esc仍保留互动。 | #206实施；本单不增加互动状态或开放指针。所有外部导航被取消，框内容为浏览器阻断页，框内Esc仅参考，不承诺真实服务页。 |
| 服务尺寸，interaction-scratch-resize/video-aspect/minimum.json | Scratch480×270角点拖(+100,+15)仅移动至(360,205)；YouTube/Vimeo480×270同样拖动得到580×326.25；YouTube强缩小停355.55555555555554×200。 | 本单模型规则及原缩放回归覆盖，不在界面按服务写特例。 |
| E20，hyperlink-*.json八组 | geo右键编辑链接可新增、替换、清空与取消；embed无此项；javascript:使继续禁用。锚点44×44，target=_blank、rel=noopener noreferrer；点击/Enter拟打开合成原URL均被拦截。 | #205实施；不宣称已经访问外站，不使用系统剪贴板。 |
| 历史，history-create/embed-bookmark/bookmark-embed/link.json | 四种操作各一次undo完整恢复前快照，一次redo完整恢复后快照。 | 新底座同样一次事务，选择仍是会话状态；互转身份差异见上表。 |
| 异步，history-late-cancel/focus-revision.json | 延迟请求仅以取消恢复后，Esc、换draw焦点或另一个本机HTTP写入者已改revision，旧版仍插入300×46空书签。撤销形状后残留asset。 | 补信息与迟到结果归#203；本单不联网，不制造异步抓取。资产同事务缺陷在本单修正。 |

本次35次外部请求尝试及2次拟新开窗口全部取消，允许的外部请求0；服务端outbound=[]。这些结果证明受控夹具内的行为，真实第三方页面、真实系统粘贴及正式界面的视觉/辅助技术体验留集中验收。

## 新编辑底座画布输出覆盖（#210）

本单实现独立合成预览与公开只读输出接口，正式应用仍用旧编辑器。F25–F29的选择/整页SVG、PNG下载和背景偏好由同一固定快照生成；B35非空便签的首名署名保留在SVG，空便签不显示。锁定项照常输出，opacity=0仍参与范围并保持透明；没有新增隐藏字段。祖先变换、框裁剪、连接线/笔迹/荧光笔顺序及图片裁剪翻转复用现有几何。F23/F24复制接入见下方#211；打印见下方#212；扁平化F30见下方#213部分覆盖。

有意差异（07:58主控审定）：小数范围向外取整，避免切墨迹；文字采用共享排版的SVG text而非foreignObject；网页、影片、幻灯片和视频输出实际画面，不复刻旧版通用出口的“加载中”。已挂载媒体取当前显示画面且不改变播放状态；未挂载影片/视频取初始帧，幻灯片取当前内容页。导出默认浅底取令牌，可透明；PNG默认2倍且不随相机/DPR变化。超过资源/尺寸额度、取消或实例失效整次拒绝，不写画板，不产生半文件。系统后备字体仍受打开文件的设备影响。

网络边界（09:14主控审定）：画板外链图片、书签预览和图标不读取，改成占位并给一条汇总提示；字体只用应用自带清单，画板来源不借导出联网。生成网页、影片、幻灯片沿用显示时的隔离网络边界，内容外部素材可能再次加载，不承诺完全离线输出。原生专项分别计来源，要求画板素材外部请求为0，内容导出目标不超出同夹具显示时的外部目标；测试宿主的拦截和合成重定向不作为生产保证。专项已在合成原生宿主实跑：画板和服务来源外部请求0，内容请求均为同夹具显示目标的子集。

共享截图变化（08:51主控审定，原生红灯后实施）：AI参考图、网页和幻灯片等普通截图同样冻结当前动画帧，不再回到初始样式；入场动画播完后保留最终状态。冻结仅写捕获克隆，原内容不seek、不暂停；影片专用逐帧路径原本已冻结，行为不变。

| AI自测所防的问题 | 用户集中验证（操作 → 期望） |
| --- | --- |
| 离线公开接口覆盖固定快照、选择/整页、空画板、透明/锁、旋转父框裁剪、水平线描边、中文/粗斜体/署名、字体内联、尺寸预检、取消/失败不写历史。原生14红/1绿边界守卫、四次实际下载、SVG/PNG/DPR、外链占位和来源计数通过；媒体当前帧、未挂载影片0帧标记和视频独立首帧像素通过，原实例播放状态不变；取消/销毁/超时拒绝。原共享截图8组、编辑保存回归及30组零差异像素比较通过；专项云端每轮都跑（#896）。 | 正式界面接入后下载SVG/PNG，在其他应用打开 → 范围、文字、透明度与媒体画面符合预期；中文/表情后备字体及视觉效果由用户确认。真实剪贴板和打印留后续集中验收。 |


## 控件焦点与画布快捷键（#209）

旧版黑盒观察区分普通按钮、工具栏按钮、链接、关闭/打开菜单触发器和select；16工具字母、删除、历史及全选在四类非输入控件中交给画布。旧版A直接插入框；本单只对齐归属，沿用新底座已有动作。关闭菜单触发器的历史格先补公开可见哨兵，Enter送真实char，按事件结束后的defaultPrevented采样；废弃前置不足的格子，不把零净差当作已保护。SPAN/SVG子元素和无href可聚焦A另有各两次原生扩展。主控从该规律推定其它快捷键也放行，置信度中；普通/工具栏按钮各Mod+D、Mod+G、Shift+1、Mod+=共8格旧版可信原生抽查全部符合：复制新增对象、组合建立双子组、适配/放大改变相机，控件未额外激活。推断经这8格抽查支持，不等于穷举全部绑定。

编辑层统一决定按键：button、toolbar-button、anchor、关闭menu-trigger保留Enter/Space/四方向及Space组合，其余已有绑定照常；Esc仅toolbar-button放行。select整体保护，expanded仅为菜单触发器事实。显式video/text-editing/canvas、菜单/对话框/文字、组字、快捷键开关及旧form契约保持；自带方向控件只报告ownsArrows，不在宿主另写按键白名单。焦点转移释放临时按键和逗号指针，但新允许控件上的真实活动拖动保留，直到允许的Esc或指针收尾。工具栏Esc实际处理后才发可选onRequestFocus('canvas')，repeat/keyup或未处理不发；预览映射到真实画布焦点，无新增Store观察者。

| AI已自测及防止的问题 | 待验证（操作 → 期望） |
| --- | --- |
| 公开交互与宿主26条短测通过，原keyboard-context14例完整保留；防按钮焦点吞复制/组合/视角、激活键误改画板、方向漏保护、提前取消真实拖动、误取消便签续建、重复回焦及丢失keyup。便签/小地图连同这些焦点用例共62例通过。 | 正式宿主接入后点工具栏→K进入激光、Esc清选择/取消并回焦，随后Enter/Space→只激活当前焦点控件。 |
| 旧版8格可信原生抽查、修后专项386断言/44样本、原样keyboardSmoke、实际TipTap/解码视频及小地图保护通过；已有静默异常负探针、21项拦截守卫，真实CDP组字已见（实测keyCode75）。 | 真实中文输入法组字/选候选→文字和候选保留；未把CDP合成组字称作真实系统输入法。 |
| 真实按钮删除和复制均只做一次、一次撤销恢复；原连续复制/Alt/历史场景保留；真实input有可操作选择时Delete及Mod+D不改文档、选区与版本，两组各6份原生样本通过。select迁移仅改owner期望，48默认键/6组字键保护保留。 | 系统select真正展开后方向/Enter/Esc→原生选值/关闭；目前无法保证弹层离屏受控，留待可控制环境。 |

**未测8格保留**：旧版select的Enter、Space、Space+拖动、Space+四方向共7格，因不能保证系统弹层限制在离屏窗口内而未执行；已开菜单的活动Esc无法同时保留真实展开焦点及原活动预览，按前置失败记未测。系统select真正展开态也未测，等待可控制的环境，不加假open字段或“系统下拉不可用”的永久断言。正式应用仍使用原编辑器。公开守卫覆盖ownsArrows的窗口捕获与显式小地图转交通道，以及受保护文字会话返回画布时的便签续建。select及裸按钮的旧form断言随新契约迁移，真实input负例保留，未放宽原样keyboardSmoke和小地图保护。原生及浏览器首败、pmset核对和修后门禁证据保留于本单派活交付报告；完整检查与真实提交钩子结论以该报告为准。

## 新编辑底座嵌入互动覆盖（#206）

仅新底座与隔离预览，正式应用尚未切换。旧版依据直接采用#202第二段 `interaction-double-click/inside/outside/escape-focus/tool/delete/second-down-drag.json`，不重新读取受限源码或加载外站。Gist安全包装已拆到#220。

| 清单项/场景 | 新底座行为及永久守卫 |
| --- | --- |
| G02进入与退出 | 共用真实点击计数，在第二次抬起且仍为pointing时进入；第二击移动越过4 CSS px（含仅松手带来位移）留给原拖动。`interactingEmbedId`仅在会话，不写Store、版本或历史。 |
| 指针与键盘归属 | 唯一活动iframe为auto/0，其余none/-1，沙箱、allow及referrer不变。iframe按form保护全部画布键；获得子框焦点的blur只释放按键/手势，保持互动。 |
| 明确退出 | 框外可信工具栏“退出嵌入互动”鼠标/Tab+Enter可达；按钮归还画布焦点，画布Esc只退出一次并保留选择，点外继续该次选择/控件输入，不抢表单焦点。子框内Esc仍由网页决定。 |
| 互斥与变化 | 视频互动与嵌入互斥，后台播放与进度不改；文字/裁剪/G01、换工具/选择结束互动。目标或祖先相关记录变化、改源/类型、删除锁定隐藏以及当前iframe重载/失败均退出；无关远端变化、相机/视口变化保持。 |
| G02尺寸及历史 | Scratch不可缩放；YouTube/Vimeo锁比例及最小高度200仍由既有模型控制。变换保持原一事务/一次撤销；undo恢复记录而不恢复互动。 |

| AI自测层次及防住的问题 | 用户集中验证：操作 → 期望 |
| --- | --- |
| `server/editor-embeds.test.mjs`公开接口与真实点击序列：文档零写入、组作用域、无效目标、忙碌/IME拒绝、相关/无关远端变化、输入宿主监听清理及视频播放保留。 | 正式界面开放后双击服务网页，输入并使用其键盘/滚轮 → 网页正常操作，画板不误移动或删除对象。 |
| `embeds-interaction-smoke.mjs`原生专项23阶段通过：父按钮鼠标和Tab+Enter、子框焦点/实际滚动、点外表单、相机保留iframe与子状态、互斥、拖动、尺寸、重载及删除撤销；原创建/转换/剪贴板18阶段同时保留通过。 | 在真实第三方网页获得焦点后，用框外按钮和父画布Esc退出 → 容易返回画板；子页内部Esc不承诺替父页退出。 |
| 完整检查197文件2063项及生产/桌面构建通过；独立`renderer:smoke`三档33样本零错误/越界请求、45条内容安全检查通过，9次测试写入被拒绝；真实提交钩子结果另列于交付报告。 | 窄窗口、不同缩放、读屏与真实设备下重复操作 → 按钮始终可用，尺寸及布局稳定。 |

原生假子页会被父测试读取，仅用于核对本机合成控件；产品代码只读iframe元素本身，不访问子页DOM。原外站地址重定向后的请求仍带跨站标记，会被原同源读取门禁拒绝；测试先保留服务src和权限断言/记账，再仅将三个合成iframe直接导航到确切的本机假页并确认加载及input。门禁没有放宽；原生输入证明限于同源假页，不证明真实跨来源或线上服务兼容。材料在`.scratch/embeds-smoke/`，相关/无关远端记录与祖先失效由Node公开runtime/store回归证明。
### E20：形状超链接（#205，新底座）

单选 geo、note、image、video 后可编辑或清除既有 `props.url`，不增加保存字段；书签改网址归 #221，embed 内容地址不在本单。草稿只属会话，确认一次提交/撤销；取消、空值已清除、规范化等价值均不新增版本。固定目标、选区、工具、锁或远端版本失效时保留草稿，停止自动提交；命令重查祖先锁，已有锁定链接仍可只读打开。复制编码/解码和粘贴通过私有替身走公开接口，保留组孩子链接及独立身份，不读取系统剪贴板。

保留旧版裸域名补 `https://` 的便利，只在交互层预处理；命令及只读入口仍严格校验完整 HTTP(S) URL。相对/协议相对、凭据、非默认端口和内部空格明确拒绝；与旧版相比，规范化等价值不写入、祖先锁提前禁用、链接 Enter 不再顺带进入文字编辑，属于有意差异。旧版未观察的系统IME、粘贴、部分iframe和透明命中不写成永久旧行为断言。

独立链接层在 `aria-hidden` 覆盖层之外，anchor 名称「打开链接」，保留新窗口及 `noopener noreferrer`。命中44、图标15、底块32和颜色来自DESIGN令牌，按文档单位跟随相机、形状/组旋转及frame裁切；完全被裁掉的入口退出Tab顺序。缩小视角时命中小于44屏幕CSS px照搬旧版，以Tab可达作补偿。正式应用尚未切换。

| AI 已自测及防止的问题 | 需用户集中体验的步骤 → 期望 |
| --- | --- |
| 25项公开命令/交互/渲染回归：四类字段保持、危险URL原子拒绝、等价不写、三层祖先锁、一次历史、延迟去重/销毁、草稿冲突、无全板查询、ASCII层序、深冻缓存、无链接零DOM、组旋转/裁切及私有粘贴。防止误写其他字段、覆盖新版本和指针每帧读全板。 | 正式宿主接入后，分别选几何/便签/图片/视频→编辑、取消、清除、一次撤销→原值及本体内容正确，提示易懂。 |
| 9组专项原生及独立renderer:smoke的33场景通过，errors/blocked为空；包含打开漏记红例（拒绝始终保留）、真实Tab/Enter/输入、一次历史、实际文字/本地视频及裁切。原标题缩放守卫发现空链接层DOM写入，补红绿修正后原守卫通过。完整检查204文件2102项、生产/桌面构建通过；真实钩子与提交结果以本单派活交付报告为准。全程仅记录打开意图。 | Tab到「打开链接」→Enter→系统浏览器只开一次，画布不进入文字编辑；缩放/旋转/框内→位置和可点击范围符合预期。真实OS输入法及设备手感另验。 |

## 新编辑底座书签文字补齐与改网址（#221）

仅新底座及隔离合成预览，正式应用尚未切换。F10/F11/G03的新书签成功创建后自动读取文字，内部格式粘贴、载入及历史不触发抓取。#203接口原网络政策不变，不抓图片/图标，F11图片能力仍归#204。**旧版修改书签网址是否立即保存：未观察**；本单“先读后存”的时机由主控审定，不以#202一般链接观察充当这条证据。

| 清单项/场景 | 新底座行为及永久守卫 |
| --- | --- |
| 自动及手动补齐 | 注入可取消URL-only网络端口，公开bookmark刷新/取消动作和两条纯编辑命令。读取期间零事务；同址只改asset文字/src，空字段保留旧字，全空或重复零写入，共用asset复制重绑同事务、其他卡不变。 |
| 改网址 | 对话框草稿不写Store，“保存并补齐”先准备、成功后网址及新文字一事务保存；清旧标题/描述/图片/图标。失败留原因，可重试/取消或明确“仅保存网址”，一次undo/redo完整恢复原URL、asset关系和信息。原生Enter归表单及当前按钮，组字不提交，Esc按原输入归属处理。 |
| 迟到/并发 | 捕获目标/资源/祖先/页面及任务身份，相关变化即永久失效，改走恢复也不接纳；换选择/相机及无关revision保留。忙碌手势完成后用当前确认revision严格提交一次，409不重放。取消、替代、换板销毁Abort；最多4项，不自动排队/重试。 |
| 提示及历史 | 已知机器码映射解释，未知响应原文不显示。本机/内网失败可仅存网址。提交发出后不可取消；回执丢失可能已保存，刷新宿主事实并关闭草稿、提示重新核对。自动创建与补齐各一次undo；改址一次undo，均不重发抓取。 |
| 无图书签 | 描述不再依赖有预览图；既有卡片尺寸、截断与布局不变，紧凑卡不自动增高。与本单前自有渲染层不同（基点84feff7仍要求image且description）；是否对齐旧版应用：本轮未观察，不声称对齐。原生探针逐字核对无图描述，反向验证空描述不产生空节点、普通/紧凑卡均保持记录高度。 |

| AI已自测及防住的问题 | 用户集中验证（操作 → 期望） |
| --- | --- |
| 公开命令/客户端/任务/编辑交互连同原editor-embeds的定向回归通过：原子拒绝、共用资源、一次历史、取消代次、无关变化保留、忙碌等待、409一次提交、内部复制零抓取及回执丢失不误报。追加同网址无操作的坏DTO整批拒绝守卫先红后绿，合法null仍零变化。 | 正式界面接入后粘贴网址 → 先出现网址卡，后显示可取得的文字；连续撤销 → 先撤文字、再撤卡。 |
| normalizeBookmarkMetadata复用normalizeHttpUrl后，#203地址/抓取/头部/路由四份服务端回归41项通过；防地址政策、固定IP/TLS、预算及原父服务门禁被模型改动破坏。客户端只用合成fetch，不证明在线网站兼容性。 | 用允许访问的真实网站刷新 → 可得到的标题/描述出现；本机或内网地址 → 显示原因，可取消或明确仅保存网址。 |
| 原18+23阶段及新增书签17阶段已通过，覆盖共享资源、无图描述、窄窗、Tab/Enter/Esc、有效网址下的Chromium组字、失败/仅网址、迟到取消、紧凑尺寸及粘贴的两次历史；外站和系统剪贴板调用为零。独立renderer:smoke的33样本零错误/越界请求，含无图描述逐字及空描述不增高反向守卫；内容安全45项、9次测试写入拒绝及输出14红1绿通过。完整check的214文件2209项、生产及桌面构建通过；真实提交钩子结果另列于本单交付报告。 | 编辑网址并等待/取消 → 不提前保存；失败后仅保存网址 → 新网址无旧站文字和图片，撤销一次 → 原卡完整恢复。真实系统输入法、跨应用粘贴、读屏及设备手感由用户验收。 |

合成预览与原生证明只替换fetch结果，不替代网络客户端、编辑命令或UI；系统剪贴板及外部请求守卫沿用。材料保存在`.scratch/bookmark-metadata/`及`.scratch/embeds-smoke/`，独立smoke的最终结果在`.scratch/renderer-smoke/`。首败分别为测试重复调试连接、取消断言基线错误和旧无图描述期望，与睡眠无关；原始日志/pmset记录保留，未放宽守卫。


## 控件焦点下的剪贴板与便签续建（#225）

仅新底座与隔离预览，正式应用仍使用原编辑器。F01/F02/F03与B33统一复用编辑层的 `canvasOwnsFocus`：普通button、工具栏按钮、链接、关闭menu-trigger聚焦时，复制/剪切/粘贴仍操作画布选择，文件粘贴沿画布既有落点偏好，便签邻位续建入口仍可见可用。续建完成后的自动进入文字编辑仍要求画布聚焦，不抢回控件焦点。

旧版依据为25格与8格复测；工具栏和关闭菜单触发器另用旧版实际UI补核对，普通button和链接为中性控件。剪贴板读数来自不受信ClipboardEvent及私有DataTransfer；**旧版系统Mod+C/X/V→操作系统剪贴板整条链路未观察**。旧版便签续建入口呈圆点、悬停圆形，不把字面“+”或独立DOM节点当契约。

| AI自测层次及防住的问题 | 用户集中验证（操作 → 期望） |
| --- | --- |
| 公开接口专项76项通过：四类控件C/X/V、拒写不删除、异步失焦/换选区不提交、整次撤销重做、文件落点一致、续建与已有邻居复用，防同类焦点被两个入口单独拒绝。 | 正式宿主开放后选对象、聚焦普通按钮/工具栏/链接/关闭菜单，再复制剪切粘贴 → 仍操作画布所选对象；跨应用文字与图片互通、系统权限需实际确认。 |
| 八类保护逐类断言input、textarea、contenteditable、文字编辑、展开菜单、select、video、组字；保留裁剪、手势与提交中原守卫，以及异步便签完成不抢回按钮焦点的守卫。控件原生专项16组、原clipboard47份样本及原便签8阶段通过，四类控件焦点下的续建入口截图逐格可见；独立renderer:smoke的33组样本、原样keyboardSmoke与45条内容安全检查通过；完整检查和真实钩子结果以派活交付报告为准。 | 选一张便签、焦点停在上述四控件 → 邻位续建入口可见且能点建；进入输入框、展开菜单或组字 → 画布不截获输入。真实中文输入法、系统select弹层与设备手感留集中验收。 |

独立原生入口为 `tools/renderer-preview/control-clipboard-check.mjs`；原clipboard/note专项与原样keyboardSmoke继续保留。原生矩阵的保护类使用真实DOM归属；文字与video归属另有显式宿主标记，实际文字会话和提交状态由公开接口回归覆盖，不把中性DOM夹具当作真实视频播放或系统输入法验证。过程材料仅放不进Git的 `.scratch/control-clipboard-smoke/`。

## G01/G16：整份 GitHub Gist 的隔离包装（#220）

仅新编辑底座与隔离预览。URL与iframe粘贴、G01及书签互转共用模型识别；默认720×500、最小200×200。本单前新底座把合法Gist网址建成无图书签；现在同一地址建Gist嵌入、零asset，与旧版的srcdoc脚本包装形成明确安全差异。接受精确HTTPS主机和有界十六进制ID，可带用户名；丢弃query/hash，只显示整份内容。指定revision、raw、脚本地址及编码分隔符拒绝。旧版是否支持`?file=`：未观察；不把合成响应当成旧版或真实线上可用性证据。

固定发布只接受kind和ID，服务端生成包装及专用CSP，随机实例共用配额、租约和撤销。Gist不经过素材准备器、不获得通道、编辑、播放、截图或父服务能力；只允许本ID官方脚本、固定bootstrap哈希、官方静态样式及data图片。未知依赖显示失败；续租失败撤销实例、移除iframe并退出互动，不改画板。真实GitHub脚本/CSS在线兼容性未知，不能为兼容自动放宽权限。

| AI已自测的层次及防止的问题 | 需用户集中验证：操作 → 期望 |
| --- | --- |
| 公开模型/命令回归覆盖规范URL、创建/互转、孤立资源清理、尺寸与一次撤销；其他17家完整输出散列保留。防止服务识别漂移及保存格式变化。 | 在获准联网的测试资源上，通过对话框或粘贴输入整份Gist → 显示内容；query/hash不选择单文件，指定revision明确拒绝。 |
| 实际HTTP及加载器回归覆盖固定包装/精确CSP、额外字段拒绝、共享配额/登记并发、租约/撤销/关闭、无通道及取消后迟到结果回收。依赖失败和续租失败先补失败回归再修正。 | 真实窗口双击后，用鼠标点进Gist输入框打字、使用快捷键和输入法 → 字符进入子页、不误改画板；这一整项需用户验证。父按钮或画布Esc → 回到画板；滚动、读屏和线上样式效果待体验。 |
| 原创建18、互动23、书签17及Gist24阶段原生专项通过，PID与前后源码指纹核对一致；26次窗口审计均不可见且系统焦点为空。独立renderer:smoke的33样本零错误/越界请求，内容安全45项、输出14红1绿通过；完整检查223文件2337项及生产/桌面构建通过。真实提交钩子结果以本单派活交付报告为准。 | 网络或依赖不可用 → 明确提示失败；删除、互转、换页 → 旧内容结束，不把错误写进画板记录。 |

原生材料只使用固定本地假官方响应，保留原HTTPS请求URL，其他出站拒绝；分别记录尝试、拒绝及本地满足的SHA-256。父DOM/存储与相邻实例隔离、伪消息、父HTTP二道门和子框自身导航分别验证，不能将“父API接受0”夸成“请求尝试0”。通用external图鉴仍18格，其中Gist用`.invalid`相似域名反例；合法Gist由embedsOnly专项负责。取舍见ADR0015。

输入证据按主控20:11批准的后备口径：原生双击形成唯一互动归属，真实DOM聚焦后父焦点为IFRAME、子焦点为INPUT；父webContents发送原生Delete、Mod+Z、H后，画板记录、版本与互动归属不变。Electron42.5.0离屏/隐藏跨进程子框未收到原生字符，`nativeInputVerified=false`、`manualTypingRequired=true`；子目标直接鼠标/文字输入曾使进程SIGSEGV，没有以合成事件代替可信输入。原始失败、崩溃对应信息与pmset核对保留，失败时段未见睡眠，不归为环境原因。真实窗口鼠标聚焦、可信打字、快捷键与输入法整体仍需用户验证。

续租原生反例是在受控浏览器边界拒绝真实PUT响应，确认移除iframe、退出互动、显示失效占位且旧实例返回403，未改服务端TTL；不宣称测到原生PUT的HTTP403。父服务GET/预检及自导航403直接取实际响应头。剪贴板守卫覆盖主进程、主页面及跨进程子框，实际调用为0；已知恶意夹具的CSP拒绝逐类匹配，未分类异常为0。

## F30：单张扁平化（#213，新底座部分覆盖）

只接独立合成预览与公开交互接口，正式应用仍用旧编辑器。按钮和Shift+F共用一次动作；复用#210固定快照和媒体当前帧输出，再走本机媒体租约上传，单个`flatten_shapes`事务替换源项。外部箭头保留，只解绑被替换端并固定原可见端点；被选箭头烘入图片。旋转、父透明、裁剪和局部坐标只作用一次。单个已有图片不操作，上传前后均不使用系统剪贴板、下载目录或模型接口。

与旧版一致：保留选中容器的后代画面；有未选兄弟时组和兄弟逐字段不变，新图片留在组内；子项全选后沿用模型单子组解组，图片移到上一级，变换/透明/相对层序保持，一次撤销恢复完整组。外部箭头另一端绑定保持，单个已有图片不操作。

格式核对：七格#210 SVG经过真实生产上传reference端口，sans/serif/mono及富文本四格因CSS预算拒绝，draw因文件预算拒绝；这五格没有清理后产物，不算像素通过。内嵌图片及裁剪两格上传成功，2倍RGBA差异像素均为0；裁剪格移除image后阳性断言确实失败。原图重复渲染七格均稳定。按18:22批准后备，默认采用2倍PNG；SVG/PNG仍共用一个格式参数。

有意差异（18:22/18:56审定）：旧版生成SVG，本单因上述字体/文字上传限制采用2倍PNG，继续放大可能变糊。旧版同父远距和跨父级可分成多图，本单同父连续对象只合成一图，跨父级或未选兄弟夹层整次拒绝，分多图另由#236处理。旧版整组部分场景无动作，选孩子部分场景把兄弟移到根级；新版整组/整框按容器及后代渲染，保留未选兄弟。旧版等待中改选区、换工具、Esc未撤回迟到写入，锁与并发修改出现部分替换，双触发出现重叠图；新版在发送提交前整次取消或拒绝、单次准备防重复。发送提交后只刷新不重发，不声称关闭或Esc能撤回已经发送的事务。Slides合成若触发未选页面重排则整次拒绝，建议选择整个Slides框。

| AI 已自测及防止的问题 | 需用户验证 |
| --- | --- |
| 离线回归覆盖同父/父子归一、跨父/夹层拒绝、子树与生效锁、局部渲染、组内兄弟及单子组解散、嵌套透明、外部绑定端点、完整撤销重做、等待中取消/锁定/版本变化、坏回执和双触发；共用媒体租约原回归保留。真实HTTP八格防取消/清理/保存交错、409和丢失回执重发；原生17红绿及静态、文字、媒体、整组、组内兄弟和框六格实际上传/像素/历史通过，单图片及夹层负格有真实前置。七格SVG上传核对把拒绝与像素结果分开。独立renderer:smoke原33组和安全/输出/本专项通过，完整check的227文件2348项、构建及桌面打包通过。 | 正式接入后选择日常对象→扁平化→放大查看字形与裁剪→一步撤销/重做，确认位置、遮挡和操作手感；真实作品、输入法和设备效果由用户集中验收。 |

正式入口：`tools/renderer-preview/flatten-check.mjs`通过#223登记表进入共享原生宿主；先做17项主进程/父页/子框红探针和绿探针，再运行合成画板的公开按钮/按键、媒体通道就绪、真实上传/替换/历史及已知非空像素对照。结果在`.scratch/flatten-smoke/`，独立回归在`.scratch/renderer-smoke/`；六格按源非透明像素归一的最大通道差均小于0.005（允许重采样抗锯齿，不称零像素差异）。媒体撤销后必须等待恢复子框的保护及通道就绪才重做；对象字段完整比较且数组顺序不变。原生准备的导航、透明夹具计数、索引及比较顺序失败保留记录，pmset无对应睡眠，不归环境。格式核对与旧观察材料继续保留在主仓库`.scratch/flatten-observation/`。

## F30：按旧版分成多张（#236，新底座部分覆盖）

分组规则写在 `engine/flatten-plan.js` 的 `FLATTEN_MERGE_GAP` 注释旁。旧版读数（2026-11-29，离屏原生 Shift+F，合成画板，缩放 100%，外网全拦截）：同父两个 160×100 对象，横向间距 128 合成一张，128.99、129 分两张；竖向 129、斜向 129/129 分两张，斜向 100/100（角点相距 141）仍合一张，所以横竖两个方向分别按页面外接框判断。80×50 和 320×200 的分界仍是 128；缩放 50%、200% 和 DPR 2 不影响；旋转按旋转后的外接框（0.35 弧度间距 129 合一张）。A—B—C 首尾相接会连成一张，未选的中间对象不连接。

有意差异（2026-11-27 22:04 主控审定，按观察核对后登记；组间交错原定拒绝，2026-11-29 改为放行，因为随机层序的全选有一半以上会被它挡住）：

- **不跨父级合并**：旧版会把画面重叠的不同框里的对象合成一张；新版各回原父级，一张图只属于一个父级。
- **一组里夹着未选的对象就整次拒绝**：旧版照样合成，会盖住中间未选的对象；新版拒绝并提示。不同组之间的层序交错照旧版放行：两组按定义至少隔开 128，互不遮挡，合成后看不出先后。
- **落层取每组最底的源项**：旧版正选、反选会继承不同的层。
- **单独的已有图片不动**：旧版会把每张单独的图片重新编码成新图；新版保留原图，选区里有它也不重做。
- **不加四周 16 的留白**：旧版每张图四周多留 16；沿用 #213 的紧贴画面边缘。
- **回执只有一种形式**：`flatten_shapes` 只接受 `parts`，每张一项；动作结果统一为 `shapeIds`、`assetIds`。

| AI 已自测及防止的问题 | 需用户验证 |
| --- | --- |
| 阈值两侧（128／128.99／129、竖向、斜向）、尺寸、旋转、传递、未选桥接、跨框、框加根级、夹层、图片保留、超过 100 张的计划回归，数值取自上面的旧版读数，不由被测代码生成。命令：2 张和 3 张同一事务、末张坏回执、编号重复、分组对不上、伪造父级层序被忽略、组拆成两张仍保留、解组只烘入被解散层透明度、外部箭头、一次撤销重做。交互：一次开始上传、逐张渲染上传、收齐才提交一次，第 2/3 张渲染或上传失败、坏回执、第二张渲染时目标被改，都零提交、只清理一次、画板不变。真实 HTTP：两张一次保存和撤销重做、末张上传回执丢失时前面的文件也清掉。原生：静态和文字两格各分两张，新增跨框、框加根级和跨组交错三格。 | 选同父相距远的对象、跨框和框外混合 → 扁平化，确认分图符合直觉、位置和遮挡正确、PNG 放大清晰度可接受；一步撤销/重做完整恢复。 |

## F30：扁平化按记录判冲突（#245）

准备和上传期间，AI 或另一个窗口改画板上无关的对象（移动、新建、删除、远处的绑定、同框同组的未选兄弟）不再打断扁平化；改到选中对象、它们的子树、父级、绑定、箭头路线、会解散的组或幻灯片排版，就整次拒绝，画板、历史不变，本次文件清掉，不重发。

| AI 已自测及防止的问题 | 需用户验证 |
| --- | --- |
| 真实隔离 HTTP：12 种无关改动、16 种相关改动，各在申请凭证前、写文件前、写完文件后、提交发出后到进入画板锁之前四个时点发生，逐格核对结果、提交次数、残留文件和一次撤销；后插夹层拒绝；凭证只接受完整条件。三种组结构的全部叶子子集，逐个核对依赖覆盖执行器的实际改动。 | 正式接入后：让 AI 在画板别处持续添加内容，同时扁平化一组对象，应成功且不影响 AI 的内容。 |

## F31：打印（#212）

Mod+P 打印选中的对象，没选就打印整页；画面用 #210 的同一份 SVG，只读，不提交、不下载、不写剪贴板、不改选择和工具。浏览器端口可以替换。

旧版观察：v0.0.106，离屏原生 Mod+P，合成画板，外部网络全拦；`window.print` 换成只记录的替身（按网页标准先后触发 beforeprint、afterprint），另用打印媒体和 A4 尺寸量纸面。读数：

- Meta+P 和 Control+P 都打印；加 Shift 或 Alt、只按 P、输入框里、正在编辑文字时不打印；画笔工具下也打印，工具不变；连按两次打印两次。
- 画板记录、选择、撤销历史都不变；锁定对象照打；打印后页面不留东西。
- 始终浅色、透明底垫白纸：背景开关、深色主题、网格都不影响。页眉页脚不显示。
- 范围是对象外框的并集四周加 32，不看线条粗细和缩放；只有一张图片或一个框（含整页只有它、在组里、旋转后的外接框）时不加；框裁掉的部分不算，完全裁掉的不打印；20 万单位宽也照打。
- 纸面四周留 10 毫米，画面等比缩放到内容宽度（小图会放大）、居中；其他界面全部隐藏。
- 空画板、没有可见内容时什么都不做，也没有提示；坏图按占位照打。

与旧版的有意差异：

- **高图不再超出纸面**：旧版画面框和整张纸一样高，再往下移 10 毫米，高图底部少 20 毫米；新版把留边算在页内，整张画面放进一页。
- **按住不放只打印一次**；输入法组字、展开的菜单和下拉框里不触发（沿用 #211）。
- **没有可打印的内容、打印失败会有一句提示**，旧版没有提示。
- **坏图**：沿用 #210，本机图片读不出来时整次失败并提示；外链图片用占位并提示。
- **超大画板**：声明尺寸自动缩进 8192 边长和 1600 万像素，内容是矢量，纸上清晰度不变；小数范围向外取整，最多差 1 个单位。
- **在独立隐藏页里打印**，不改应用页面；画面里的脚本不会运行，也不联网。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 命令层：选择／整页、透明底、快捷键、焦点归属、忙碌与取消、失败重试、没有端口、拖动中、画面固定；范围逐项对照上面的旧版读数。端口：不完整画面、读不出、超时、取消、销毁、系统拒绝、系统不通知结束、并发。18 处反向改动全部变红。原生专项：真实按键、重复键、焦点、锁定、空页、隐藏页清理、脚本不运行，10 种纸面的位置、像素和 PDF 页数。 | 正式接入后按 Cmd+P → 出现系统打印窗口，预览是一页、白底、居中，只有画板内容；取消后画板不变；存为 PDF 打开，文字清晰；选一个对象再打印 → 只有它；真实打印机出纸；Safari 里同样操作。 |

## 新编辑底座复制为SVG/PNG覆盖（#211）

F23/F24在独立export合成预览由编辑动作表登记，右键/编辑菜单及PNG的Mod+Shift+C进入同一只读输出控制器；每次生成一次，完整#210产物只交给下载或图片写入一个端口，不提交画板。无选择且没有指定对象时用本页全部对象（包括视口外），空页禁用。右键点到选区外的可见对象时用它作只读目标，锁定对象同样可复制，不改变可编辑选区；目标失效时不回退整页。背景、容器裁剪和资源预算复用#210。

旧版35格依据为固定v0.0.106黑箱及第一方15aff9d：30格取得有界行为，F09真实IME及I组4格粘贴受限，不作全部通过结论。有意差异经22:26主控审定：SVG沿旧版写完整text/plain；PNG只写标准image/png，不仿制自定义PNG类型；真实repeat仅写一次而非旧版两次；输入法/焦点沿新底座保护；失败不仿制旧版自动二次尝试。普通对象动作/端口/解析保留，不加跨动作缓存、混合MIME或系统读取，不推断旧版图片后粘贴的结果。

实际write履约后才报告成功；渲染/写入共用busy，未写前取消0调用，写入开始后取消或超时按结果未知反馈。取消信号同样传给端口，迟到履约不能增加成功记录。系统已经发生的写入无法撤销，不读取原剪贴板回滚。

| AI自测与永久守卫 | 用户集中验证（操作 → 期望） |
| --- | --- |
| Node公开接口断言同一个完整结果对象/字节、一次生成、单一去向、固定选区及无事务；异步写入、错误/取消/超时、普通对象端口、快捷键互斥。独立copy-image-check入口以私有写桩检查原生菜单/键盘和完整SVG/PNG，保留实际PID、指纹及失败材料；最终实跑结果见本单交付报告。 | 复制PNG后粘到hiCanvas及另一图片应用 → 有完整图像；复制SVG后粘到文本编辑器及设计工具 → 完整SVG可用；实际IME组字时按Mod+Shift+C → 不触发画布图片复制。系统权限提示和最终视觉/手感一并验收。 |

正式应用仍使用旧编辑器，本单仅交付公开编辑层和合成预览接线。私有写入及非可信composition事件不冒充真实系统剪贴板/IME验证。

## 新界面底部工具栏（#438）

新编辑器（开发开关 `?editor=new`）用自有界面层的底部工具栏（`ui/toolbar.js`，ADR 0021），不再经旧版工具栏。对照旧版发布构建的同一套操作，浅色、深色读数全部相等：位置与宽度适配（含 840、640 宽以下的窄窗口布局，#451）、手柄拖动（含拖到边后往回拖）与方向键、标注（只能点）、分组线、提示、每个按钮名字里的快捷键、哪些工具出锁定按钮、更多面板（指针与方向键）、面板里选的工具留在最后一格、数字键、点 AI 框和拖出图形。产品没开放的工具不摆出来。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| A01–A35 的工具栏入口、H2 溢出区 | 栏上按旧版顺序摆出，窗口窄时少放、其余进更多面板（338 宽及以下 4 个，每多 330/9 宽多一个，最多 13 个）；最后一格放面板里正选着或上次选的工具；会画东西的工具可拖到画板，点 AI 框在视口中央建好 | `tools/ui-toolbar.test.mjs`、`tools/toolbar-picks.test.mjs`、原生 `toolbar` 检查 |
| A35（工具栏锁定控件） | 选着会画东西的工具时出现在长条右端上方，开关和 Q 同一个设置 | 同上 |
| A37 | 1–9、0 按栏上前十个按钮（分组线、手柄不算），随宽度和最后一格变化；快捷键关掉时不处理 | 同上 |
| I 组（工具栏键盘） | 手柄和标注各占一个 Tab 位，工具之间用方向键；面板打开时焦点在第一格，方向键左右走 | 原生 `toolbar` 检查 |
| H29（窄窗口，#451） | 840 宽及以下：左上快捷按钮挪进工具栏左端上方的标签，「操作」面板往上开，拖动工具栏时标签跟着走；640 宽及以下：工具变窄，右上样式面板收起，工具栏右边出一张样式卡片，按钮上是正在用的颜色（选着的颜色不一样时是省略号），名字是它的标题、不弹提示，点开在它上方打开同一个样式面板、焦点落在不透明度滑块上，Esc 关掉回到按钮，和工具栏一起居中（窗口从宽变窄也回到正中）、一起拖动；580 宽及以下导航收起（#442）。Tab 的次序和旧版一样 | `tools/ui-narrow.test.mjs`、原生 `toolbar` 检查 |
| I11（整个界面的键盘次序和提示） | 从画板按 Tab：左上主菜单和快捷按钮 → 右上样式面板 → 左下导航 → 底部工具栏，同旧版；用键挪到按钮上时提示等一会儿（ui-tooltip-delay）才出现，方向键沿一排挪到旁边时立刻跟过去，和指针悬停同一条规矩；样式面板不透明度滑块的把手也有提示（「不透明度 — 100%」），同旧版（#490）。旧版第一站是「跳到画布内容」的按钮，归 #498 | `tools/ui-kit.test.mjs`、原生 `toolbar` 检查 |

与旧版的有意差异：
- 旧版把 AI 图片拖到画板后，最后一格会变成「画框」（AI 框是画框做的）；新版最后一格只跟面板里选的工具走。
- 几个工具的名字按本清单的叫法重写，不沿用旧版含糊或重名的：便笺→便签、卵形→胶囊形、菱形（rhombus）→斜四边形、云→云形、心→心形、X 框→叉号框、复选框→勾号框、向左/上/下/右箭头→左/上/下/右向块箭头、高亮→荧光笔、框架→画框。是否这样改由用户在决策页确认（#434）。
- 工具锁定按钮有自己的无障碍名字「切换工具锁定」（旧版只在悬停提示里有）。

## 新界面左下角导航与返回内容（#442、#550）

新编辑器（开发开关 `?editor=new`）用自有界面层的导航（`ui/navigation.js`、`ui/helper-buttons.js`，ADR 0021），不再经旧版的导航面板。对照旧版发布构建的同一套操作，浅色、深色读数全部相等（缩放菜单的宽度除外，见下）：面板位置、底色和顶边右边那圈画板底色的边、缩放百分比与提示、缩放菜单（指针、方向键、Esc 回到缩放按钮、哪几行变灰）、小地图展开收起、放大缩小按钮和它们在小地图上方往下开的提示、双击百分比回到 100%、⇧1 适合全部内容、⇧ 加 - 和 = 以指针为中心缩放、平移到内容全在视野外时左上角出现返回内容并点回、窗口 840 宽以下只剩缩放、580 宽及以下整块不显示、小地图展开收起刷新后照旧，以及各处的字怎么画（抗锯齿、排版方式）。另用同一批状态的截图逐像素对比，面板、提示、返回内容都在 3 个色阶以内。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| H03、H04 | 缩放菜单和小地图两侧按钮放大缩小；名字旁写 ⌘ = 和 ⌘ -，不按 ⌘ 也照样缩放 | `tools/navigation-controls.test.mjs`、原生 `navigation` 检查 |
| H05 | ⇧ 加 - 或 = 以指针为中心缩小、放大；真键盘按 ⇧ - 送来的是 _，也认（审查时对照旧版发现新编辑器原先不认） | `tools/navigation-controls.test.mjs`、原生 `navigation` 检查 |
| H06 | 缩放菜单「恢复 100%」、⇧0、双击百分比；已在 100% 时这一行变灰 | 同上、`tools/ui-navigation.test.mjs` |
| H07 | 缩放菜单「适合全部内容」、⇧1；画板空时变灰 | 同上 |
| H08 | 缩放菜单「适合所选」、⇧2；没选中时变灰 | 同上 |
| H11 | 导航面板展开小地图（画法和操作见 #98 的小地图），窗口 840 宽及以下连同按钮一起隐藏，580 宽及以下整块导航不显示；展开还是收起记在本机存储里，键名和值照旧版，刷新、换画板后照旧 | `tools/ui-navigation.test.mjs`、原生 `navigation` 与 `minimap` 检查 |
| H12 | 内容全在视野外时左上角出现「返回内容」，点了回到内容、按钮消失 | `tools/ui-navigation.test.mjs`、原生 `navigation` 检查 |
| H28 | 用笔画过以后左上角出现「退出手写笔模式」（#550），这时鼠标不再新建笔画；内容全在视野外时它在「返回内容」上面，隔 8；按下后按钮消失、鼠标照常画，工具不变。离屏旧版用合成的笔输入读过，浅色、深色读数相等（字和宽度除外，见下） | `tools/ui-navigation.test.mjs`、`tools/draw-interaction.test.mjs`、原生 `navigation` 检查 |

与旧版的有意差异：
- 缩放菜单的字按本清单的叫法写：放大、缩小、恢复 100%、适合全部内容、适合所选（旧版译文受限，不沿用）；菜单宽度随字变化，对照检查不比宽度。是否这样写由用户在决策页确认（#434）。
- 「退出手写笔模式」按本清单的叫法写（旧版「退出钢笔模式」，钢笔是 pen 的误译，这里指手写笔）；按钮宽度随字变化，对照检查不比宽度。是否这样写由用户在决策页确认（#434）。

小地图视野框的圆角（#454，2026-12-05 对照旧版补齐）：圆角是框短边的五分之一、最大 3.6 像素，规律在旧版两种缩放、28 种框大小下量出；离内容很远时不再画成胶囊形。逐像素对照旧版（两种缩放各 14 个距离，加正常状态）：左上、右下两角逐点相同；右上、左下两角是旧版自己的着色方式（它把这两个方向的弧边算得和左上不一样，新编辑器镜像过去也对不上），大多数差 4 到 6 个色阶、只落在每角两三个点上，两种大小有 4 个点差到 7 到 10。修之前最大差 21 个色阶。回归测试 `tools/minimap-corner.test.mjs` 锁住大框、小框和竖框的圆角。

## 新界面左上快捷按钮与「操作」面板（#439）

新编辑器（开发开关 `?editor=new`）用自有界面层的快捷按钮和操作面板（`ui/quick-actions.js`、`ui/actions-menu.js`，ADR 0021），不再经旧版的。对照旧版发布构建的同一套操作，浅色、深色读数全部相等（有意不比的见下）：左上区域的位置、底色和右边底边那圈画板底色的边，一行五个按钮和它们名字里的快捷键；什么都没选、选一个、两个、三个、选着一个组时，行里和面板里哪些按钮变灰；面板的位置、底色、每个按钮的位置和快捷键；打开时焦点落在哪、方向键和 Home、End 怎么走；点开面板后指针碰到的第一个按钮提示立刻出现；面板开着时按钮的渐变底块；按了面板里的按钮面板不关、按 Tab 焦点留在面板里、点外面关掉；选一个对象按「编辑链接」面板关掉、链接编辑打开；撤销、重做按下去两个按钮的亮灭，复制副本、删除按下去画板上多一份、少一份。另用同一批状态的截图逐像素对比，行、面板、提示都在 2 个色阶以内。服务的答复带上「这个编辑器还能不能撤销、重做」，撤销、重做按钮据此变灰，不用另外去问。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| B25、B26 | 撤销、重做按钮，名字旁写 ⌘ Z、⌘ ⇧ Z；这个编辑器没有能撤销、重做的改动时变灰，答复里带着，不另外去问 | `tools/history-buttons.test.mjs`、`server/host-undo.test.mjs`、原生 `quick-actions` 检查 |
| B24、B10 | 删除、复制副本按钮，名字旁写 ⌫、⌘ D；没选中可改的对象时变灰 | `tools/ui-quick-actions.test.mjs`、原生 `quick-actions` 检查 |
| C01–C12 | 面板里对齐、拉伸、分布、堆排十二个按钮，名字旁写各自的快捷键；选的对象不够时变灰（对齐、拉伸要两个，分布、堆排要三个） | 同上 |
| C16–C19、B16 | 面板里层级四个、旋转两个按钮；选了一个就能按 | 同上 |
| B19、B20 | 面板最后一格：组合，只选着一个组时换成解组 | 同上 |
| B19、B20、B25、B26 | 撤销、重做组合或解组以后，选中跟着回来的东西：组回来选着组，组拆开选着里面的几个，同旧版；从这一步改了什么读出来，选中仍不进撤销（ADR 0019，#460） | `tools/history-buttons.test.mjs`、原生 `quick-actions` 检查 |
| E20 | 面板里「编辑链接」：选着一个能加链接的对象时可按，按了先关面板，再打开链接编辑（编辑链接的对话框归 #443；对照检查看按 Esc 后对象还选着，证明链接编辑开了） | `tools/ui-quick-actions.test.mjs`、原生 `quick-actions` 检查 |
| I11 | 面板打开时焦点在第一个能按的按钮，左右方向键沿按钮走、到头绕回，Home、End 到两端；按 Tab 焦点留在面板里 | 原生 `quick-actions` 检查 |
| I11 Esc | Esc 先关最上面那层：按钮的提示开着只关提示、焦点不动；面板或菜单开着就关它，焦点回到它的按钮，过一会儿按钮的提示出来；什么都没开着时，焦点在任何按钮上（工具栏、左上、样式面板、主菜单、缩放菜单）按 Esc 交给画板：取消选中、焦点回画板。同旧版（#461） | `tools/focus-keyboard.test.mjs`、`tools/keyboard-context.test.mjs`、原生 `quick-actions` 检查 |
| B10、B24 锁定 | 锁定以后什么都不选，点锁定的对象也选不中，删除、复制副本变灰；⌘A 只选没锁的 | `tools/history-buttons.test.mjs` |

与旧版的有意差异：
- 只选中东西、没改过什么时，旧版撤销按钮会亮（选中也算一次可撤销的改动）；新版选中不进撤销（ADR 0019），撤销照实变灰。
- 点面板外关掉后，焦点留在画板上（旧版回到「操作」按钮）；对照检查不比焦点去向。
- 按 Esc 关面板、关菜单、关链接编辑的那一下，旧版同时取消选中；新版只关最上面那层，选中留着，再按一下 Esc 才取消（#461，由用户在决策页确认）；对照检查不比 Esc 以后选着什么。
- 「逆时针旋转」名字里写 ⇧ ,（旧版这一格漏写了逗号）。
- 面板里的名字按本清单的叫法写（旧版译文受限，不沿用），是否这样写由用户在决策页确认（#434）。

面板里没有的：C13 紧凑排布、C14、C15 翻转，旧版也不在这个面板里，在右键菜单「排列」里（#440）和快捷键 ⇧H、⇧V 上。


## 新编辑器正式应用接上画布输出（#463）

#210–#212 只在合成预览页接上了画布输出；本单让正式应用的新编辑器（开发开关 `?editor=new`）也接上：宿主 `src/new-editor/output.js` 把渲染、下载、写图片剪贴板交给编辑层，图片剪贴板的浏览器端口从预览页目录挪到 `src/new-editor/`，预览页改用这里的。编辑层补上导出为、全部导出为两组动作，主菜单（#457）接在上面。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| F23、F24 | ⌘⇧C 把所选（没选就整页）复制成 PNG；复制为 SVG 从菜单按；图片剪贴板不收的格式不能按，也不先渲染 | `tools/new-editor-output.test.mjs`、`tools/canvas-copy-image.test.mjs`、原生 `copy-image` 检查 |
| F25、F26 | 导出为 SVG、PNG：有所选导所选，没选导整页；下载的文件叫 hiCanvas.svg、hiCanvas.png | `tools/new-editor-output.test.mjs`、原生 `export` 检查 |
| F27、F28 | 全部导出为 SVG、PNG：不管选了什么都导整页 | 同上 |
| F29 | 「透明」一个开关管复制和导出，关掉画板底色后都不带；界面能跟着它变 | `tools/new-editor-output.test.mjs`、`tools/canvas-export.test.mjs` |

空画板四个导出都不能按；锁定的对象照样导出。桌面应用里下载走 Electron 默认的存盘对话框，和旧版同一条路。真的写系统剪贴板和存盘不在自测里做（会碰到这台电脑的剪贴板和文件），留到集中验收：新编辑器里选一个对象按 ⌘⇧C 粘到别的应用、从主菜单导出后在别的应用打开。

还差 F31 打印：预览页的打印端口用一个不能运行脚本的隐藏页放画面再打印，但内容隔离检查（ADR 0013）不许正式应用里出现这种隐藏页的写法，所以新编辑器里 ⌘P 暂时不能用（`tools/new-editor-output.test.mjs` 守着它不先渲染）。是给打印页在检查里开一个经审过的例外，还是照旧版在主页面里打印，由用户在决策页定。（用户 2026-12-07 选了开例外，见下方 #531。）

## 新编辑器正式应用接上扁平化成图片（#465）

#213、#236、#245 只在合成预览页接上了扁平化；本单让正式应用的新编辑器（开发开关 `?editor=new`）也接上：扁平化端口（预检、渲染、把画面作为本画板的图片存进本机服务）从预览页目录挪到 `src/new-editor/flatten-upload.js`，新编辑器的宿主把它交给编辑层，预览页改用这里的，只留一份。格式照预览页默认的 PNG。

| 编号 | 行为 | 测试 |
| --- | --- | --- |
| F30 | 正式应用的新编辑器里选中一个矩形按 ⇧F：矩形换成一张存在本画板里的 PNG，新图被选中 | 原生 `host` 检查（`tools/renderer-preview/host-media-steps.mjs` 的 flattenStep） |
| F30 | 端口认本机服务的画板名：生成的编号和旧版留下的第一个画板 `legacy` 都能扁平化，别的名字在发请求前拒绝 | `tools/media-upload-attempt.test.mjs` |
| F30 | SVG 扁平化先把画面交本机服务清理，回来的必须仍是 SVG 数据地址，否则不存、也不领上传凭证 | `tools/media-upload-attempt.test.mjs` |

主菜单（#457）里「扁平化成图片」接在同一个动作上。

## 新界面主菜单（#457）

新编辑器（开发开关 `?editor=new`）左上角那一行最前面是自有界面层的主菜单（`ui/main-menu.js`，ADR 0021）。对照旧版发布构建的同一套操作（`tools/ui-preview/main-menu-scenario.mjs`，读数在 `main-menu-readings.json`），浅色、深色读数全部相等（有意不比的见下）：按钮的位置、图标、悬停底块，名字写在按钮自己的悬停说明里、不弹提示；菜单和每个子菜单的位置、宽度、底色、圆角、阴影、分隔线；每一行的名字起点、图标位置和画法、快捷键和它的右边距、行高与上下位置、颜色；什么都没选、选一个、两个、一个组、锁定一个后和空画板上，各菜单里出现哪些行、哪些变灰；打开时焦点在哪，方向键上下、进出子菜单、Esc；从菜单按复制副本、删除（画板上多一个、少一个），组合、解组（之后编辑里的行跟着变），锁定、全部解锁（之后又能选中），放大、恢复 100%（缩放跟着变），选中全部、再删除（画板空了），每次菜单关掉、焦点回到菜单按钮；「透明」按了菜单不关、开关图标跟着变、再打开还记得。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| B25、B26 | 编辑 → 撤销、重做，写 ⌘ Z、⌘ ⇧ Z；没有能撤销、重做的改动时变灰 | `tools/ui-main-menu.test.mjs`、原生 `main-menu` 检查 |
| B10、B24 | 编辑 → 复制副本（选着东西时才有，⌘ D）、删除（⌫）：从菜单按下去画板上多一个、少一个；没选中时删除变灰 | 同上 |
| B06 | 编辑 → 选中全部（⌘ A）：按下去全选；空画板上变灰 | 同上 |
| B19、B20、E20 | 选一个能加链接的对象时有「编辑链接」，选两个以上换成「组合」（⌘ G），只选着一个组时换成「解组」（⌘ ⇧ G）；组合、解组从菜单按下去都做了 | 同上；「编辑链接」只比在不在，链接编辑见 #439 一节 |
| B22、B23 | 选着东西时有「锁定/解锁」（⇧ L），从菜单锁定后选不中，「全部解锁」后又能选中；「全部解锁」只在空画板上变灰 | 同上 |
| F30 | 选着东西时有「扁平化成图片」（⇧ F） | 同上；只比在不在，扁平化本身见 #465 一节 |
| E07、B31、B32、G03 | 「编辑链接」（或组合、解组）和「扁平化成图片」之间照旧版次序列出选中的东西合适的几行（#549）：只选一个固定宽度的文字时有「自动大小」，按下去文字随内容变宽、仍选着、一次撤销；画框有「移除画框」（⌘ ⇧ F）和「画框适配内容」（框里有东西才有）；嵌入有「转成书签」、书签有「转成嵌入」 | `tools/ui-main-menu.test.mjs`、`tools/text-auto-size-action.test.mjs`、原生 `main-menu` 检查（拖出一个固定宽度的文字，比「编辑」和按下自动大小以后） |
| H03、H04、H06–H08 | 视图 → 放大、缩小、恢复 100%、适合全部内容、适合所选，快捷键同左下导航；100% 时恢复 100% 变灰，没选中时适合所选变灰，空画板上适合全部内容变灰 | 原生 `main-menu` 检查 |
| F23–F29 | 编辑 → 复制为、导出为（空画板上没有这两项），主菜单 → 全部导出为：各有 SVG、PNG 和「透明」开关；输出行从不变灰（菜单开着时编辑层不接动作，看不出关掉后能不能做），做不了的按了不做；「透明」经编辑层 `getOutputBackground`、`setOutputBackground` 读、改输出的开关 | `tools/ui-main-menu.test.mjs`、`tools/new-editor-output.test.mjs`、原生 `main-menu` 检查；只比在不在、灰不灰，真的复制和下载见 #463 一节 |
| F01–F03 | 编辑 → 剪切、复制、粘贴（⌘ X、⌘ C、⌘ V）；没选中时剪切、复制变灰，粘贴从不变灰 | 同上；只比在不在、灰不灰，自测不碰系统剪贴板 |
| G01 | 创建嵌入（⌘ I）打开嵌入对话框 | 原生 `main-menu` 检查只比这一行在不在；对话框见「新界面的「创建嵌入」对话框（#443 第七部分）」一节 |
| A12、F07 | 上传媒体文件（⌘ U）打开选文件 | 同上；真的选文件留到集中验收 |
| I11 | 打开时焦点在菜单上，方向键下到第一行，→ 进子菜单、← 退回，变灰的行跳过，Esc 关掉、焦点回到菜单按钮 | 原生 `main-menu` 检查 |

与旧版的有意差异：
- 菜单里的字多数和旧版一样（#434）；旧版不通或重名的按本清单的叫法写：复制副本（旧版和 ⌘ C 同叫「复制」）、扁平化成图片（旧版「展开」）、组合、解组（旧版「分组」「取消分组」，和操作面板一致）、自动大小（旧版「切换自动大小」，它只把固定宽度改回随内容变宽，不来回切）、移除画框、画框适配内容、转成书签（旧版「移除框架」「适合于内容」「转换为书签」，同右键菜单）；视图里五行同左下导航的缩放菜单。这些行所在的菜单宽度跟着字走，对照检查不比它们的宽度。是否这样写由用户在决策页确认。
- 选「恢复 100%」后旧版菜单不关、焦点掉到页面上；新版和别的行一样关掉菜单、焦点回到菜单按钮。
- 只选中东西、没改过什么时，旧版撤销会亮；新版选中不进撤销（ADR 0019），撤销照实变灰（同左上快捷按钮）。

菜单最下面一组里的「语言」已由 #548 加上，对照检查和旧版读数整行比（见「新编辑器的界面语言：放出切换」一节；「偏好」由 #458、「键盘快捷方式」由 #459 加上，见后两节）；同一行里设置、画板切换、图片结果三个按钮已由 #446 加上（见「新界面左上的设置、画板菜单和图片结果」一节）。

## 新界面偏好与专注模式（#458）

新编辑器（开发开关 `?editor=new`）主菜单最后一组是「偏好」（`ui/preferences-menu.js`），专注模式时界面只剩左上角一个按钮（`ui/focus-mode.js`）。偏好由编辑层按名字一次读全、随时改（`getPreferences`、`setPreferences`，不进画板、不进撤销）；宿主把它们记在旧版那条本机记录里，字段和写法相同，旧版选过的新编辑器打开就用上，新编辑器改的旧版也认（`src/new-editor/preferences.js`）。对照旧版发布构建的同一套操作（`tools/ui-preview/preferences-scenario.mjs`，读数在 `preferences-readings.json`），浅色、深色读数全部相等（有意不比的见下）：偏好和辅助功能、输入设备、主题三个子菜单的位置、宽度、分隔线、每一行的勾、快捷键、上下位置和颜色；逐项按下去菜单不关、焦点留在那一行、之后各行的勾；输入设备逐个选、反转鼠标缩放只在鼠标时能按；主题三选一；刷新页面后记得哪些；关掉快捷键后按 R、⌘ . 都不起作用；专注模式从菜单打开后界面全部收起、左上角按钮的样子和悬停底块、名字只写在按钮自己的悬停说明里，按下界面回来、焦点在页面上；⌘ . 开、关。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| H13、H15、H17–H19 | 偏好 → 始终吸附、环绕选择、边缘滚动（默认开）、动态尺寸、粘贴至光标处：按下去在编辑层生效，刷新后记得 | `tools/canvas-preferences.test.mjs`、`tools/new-editor-preferences.test.mjs`、原生 `preferences` 检查 |
| A35 | 偏好 → 工具锁定（Q）：按下去锁定工具；同旧版不记，刷新后照默认 | 同上 |
| H14 | 偏好 → 显示网格（⌘ '）：开关网格；同旧版不记 | 同上；网格怎么画、怎么吸附见 #171 |
| H16 | 偏好 → 专注模式（⌘ .）：界面全部收起，只剩左上角「切换专注模式」按钮，按下或再按 ⌘ . 回来；同旧版不记 | `tools/ui-preferences.test.mjs`、`tools/canvas-preferences.test.mjs`、原生 `preferences` 检查 |
| H20、H21 | 偏好 → 输入设备 → 自动（触摸板）、触摸板、鼠标三选一，滚轮跟着变；反转鼠标缩放只在鼠标时能按，不能按时照样显示勾；都记得 | `tools/canvas-preferences.test.mjs`、`tools/new-editor-preferences.test.mjs`、原生 `preferences` 检查 |
| H22 | 偏好 → 主题 → 浅色模式、暗黑模式、系统，⌘ / 在浅深之间切；记得；这台电脑上没选过时照旧版是浅色，不跟系统 | 同上 |
| H23、H24 | 偏好 → 辅助功能 → 减少动画（缩放一下到位）、键盘快捷方式（关掉后字母、⌘ .、⌘ ' 都不起作用）；都记得 | 同上 |
| H25 | 偏好 → 辅助功能 → 增强辅助功能模式：开关在、记得住 | 同上；它让样式面板每一排上面出现名字、正在用的选项多一圈框，见「新界面样式面板（#441）」 |

与旧版的有意差异：
- 旧版译错的两项按作用改了名：「选择换行」→「环绕选择」（框选只选被完全框住的），「降低灵敏度」→「减少动画」（开了以后缩放等不放动画）；其余字和旧版一样（#434）。是否这样写由用户在决策页确认。
- 没有「调试模式」（ADR 0003），对照检查从旧版读数里拿掉这一行，下面几行和分隔线上移一行再比。

还差：进专注模式时关掉开着的提示（H16），随新界面的提示一起做（开着的对话框已由 #459 关掉，见下一节）；增强辅助功能模式让说明出现，随右上样式面板（#441）。

## 新界面键盘快捷方式（#459）

新编辑器（开发开关 `?editor=new`）主菜单最后一组里的「键盘快捷方式」和 ⌘ ⌥ / 都打开快捷键说明（`ui/shortcuts-dialog.js`）；开着哪个对话框由编辑层记（`getDialog`、`setDialog`），⌘ ⌥ / 只开不关，关由对话框自己。对照旧版发布构建的同一套操作（`tools/ui-preview/shortcuts-dialog-scenario.mjs`，读数在 `shortcuts-dialog-readings.json`），浅色、深色读数全部相等（有意不比的见下）：对话框的位置、大小、底色、圆角、阴影和暗底；标题栏的高度、分隔线，标题的位置、字号、颜色；关闭按钮的位置和图标；正文的内边距、三栏、栏距和每栏从哪里起；组标题、行高，名字和快捷键的位置，每一格键的内边距、圆角、字号、颜色；打开时焦点在关闭按钮上、不画焦点框，Tab 到正文（不画框），⇧ Tab 回到关闭按钮才画框；滚轮和 ↓ 滚动正文；R、⌘ ⌥ /、⌘ . 都到不了画板；Esc 关掉、焦点回到画板；点外面关掉；从主菜单那一行打开。窗口窄于 1024 时两栏，截图对照样子和旧版一致。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| H26 | 主菜单 → 键盘快捷方式、⌘ ⌥ /：工具、偏好、编辑、视图、变换、文本格式、辅助功能七组，次序同旧版；每一行写的键和编辑层真按的键同出一张表（`canvasShortcutFor`），编辑层没有的键不列；工具一组是本产品工具栏上有键的工具，照工具栏的次序；方向键连成一格（↑→↓←），> 和 < 写成小号的 ﹥ ﹤，同旧版 | `tools/ui-shortcuts-dialog.test.mjs`、`tools/renderer-text-format.test.mjs`（文本格式一组的每个键编辑文字时都管用）、原生 `shortcuts-dialog` 检查 |
| H16 | 进专注模式时关掉开着的对话框，出来后不再打开 | `tools/ui-shortcuts-dialog.test.mjs` |
| I11 | 焦点框只在用键挪焦点时画：一开始不画，指针按一下就收起，按 Tab（哪里都算）或焦点在界面里时按 ↑ ↓ 才回来，整个新界面同一条规矩，同旧版；对话框打开时焦点在关闭按钮上，Tab 停到能滚动的正文 | `tools/ui-kit.test.mjs`、原生 `shortcuts-dialog` 检查 |

与旧版的有意差异：
- 工具一组列本产品工具栏上的工具（多了标注、AI 图片、荧光笔；画框、便签照工具栏的叫法，旧版写「框架」「便笺」），旧版列 tldraw 的；各组行数不同，第一组的高度对照检查不比。
- 字照本清单和别处界面已定的叫法：旧版译得不通的改了，「飞涨」→「缩放工具」、「指针向下」→「模拟按下指针」、「转换」→「变换」、「强调」→「高亮」、「平移相机」→「平移视图」；视图一组同左下导航的缩放菜单，变换一组同「操作」面板。是否这样写由用户在决策页确认（#434）。
- 编辑层还没有的键不列：快速缩放（H10，旧版也按不出来）、重复播报（I08）。这些功能做出来时，键进了编辑层的表，行就跟着出现；打开右键菜单（I06）已随 #440、转到样式面板（I05）已随 #441 列在辅助功能一组，次序同旧版。旧版这一行写「调整形状样式」，这个键只是把焦点挪进面板，新版写「转到样式面板」。#435 定了照旧版以后，这个键和旧版一样是开始编辑选中形状上的字，焦点不进面板；这一行照旧版仍列着。
- 微调旋转写 ⌥ ⇧ ﹥、⌥ ⇧ ﹤，修饰键次序和新界面别处一样（⌘ ⌃ ⌥ ⇧）；旧版这两行写 ⇧ ⌥。
- 关掉后旧版把焦点还给自己的画板元素，新画板从整个窗口收键、焦点在页面上，按键效果相同；对照检查把两边都当作回到画板，不比页面本身的边框。

## 新界面右键菜单（#440）

新编辑器（开发开关 `?editor=new`）在画板上按右键（Mac 上按着 Control 点也算）先照旧选中按到的，再在按的地方打开右键菜单（`ui/context-menu.js`）；选中东西后按 ⌘ ⇧ Enter 在所选的正中打开，焦点在第一行。开没开、开在哪由编辑层记（`getContextMenu`、`closeContextMenu`），每一行能不能做也问编辑层，和主菜单、「操作」面板同一张动作表。对照旧版发布构建的同一套操作（`tools/ui-preview/context-menu-scenario.mjs`，读数在 `context-menu-readings.json`），浅色、深色读数全部相等（有意不比的见下）：在空处、一个、两个、三个、一个组上打开时菜单和各个子菜单的位置、大小、底色、圆角、阴影、分隔线，每一行的名字位置、快捷键、灰不灰；靠右边、靠下边时怎么让开；选一行以后菜单关上、焦点回到画板；⌘ ⇧ Enter 打开后上下左右键怎么走、Esc 关上；开着时再按右键在新地方重开；空画板只有粘贴；拿着画笔时不开；开着时左键按一下只关菜单。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| I06 | ⌘ ⇧ Enter：选中东西时在所选的正中（随视图换算到屏幕上）打开右键菜单，焦点在第一行；没选中时不开，这个键也不归画板 | `tools/context-menu-interaction.test.mjs`、原生 `context-menu` 检查 |
| B06、B10、B24、F01–F03 | 右键菜单里的剪切、复制、粘贴、复制副本、删除、选中全部，能做时才出现（粘贴一直在） | `tools/ui-context-menu.test.mjs`、原生 `context-menu` 检查 |
| F07（菜单） | 右键菜单、左上菜单的「粘贴」也贴剪贴板里的图片和视频文件（比如刚截的图），和 ⌘V 一样：放在画面正中，开了「粘贴至光标处」放在指针处（#641） | `server/editor-shell-clipboard.test.mjs`、外壳检查的 paste 一段 |
| B19、B20、B22、B31、B32、E07、F30、G03 | 「编辑」子菜单：组合（选的是组时换成解组）、扁平化成图片、编辑链接、自动大小（只选一个固定宽度的文字时才有，#549）、画框适配内容（框里有东西才有）、移除画框、嵌入转书签或书签转嵌入、锁定/解锁，只列选中的东西能做的 | `tools/ui-context-menu.test.mjs`、`tools/context-menu-interaction.test.mjs`、原生 `context-menu` 检查（固定宽度的文字上按右键） |
| C01–C15 | 「排列」子菜单：两个以上能对齐的时有对齐、拉伸、翻转、紧凑排布，三个以上多出分布和堆排；单独一个箭头、直线、画笔线、图片或组只有翻转；单独一个矩形、便签、文字、画框没有这一项 | `tools/ui-context-menu.test.mjs`、`tools/context-menu-interaction.test.mjs`、原生 `context-menu` 检查 |
| C16–C19 | 「层级」子菜单：置于最前、前移一层、后移一层、置于最后，和「操作」面板同名 | 原生 `context-menu` 检查 |
| F23–F25 | 画板上有东西时「复制为」「导出为」两个子菜单，和主菜单同一套（SVG、PNG、透明），没选中时作用于整个画板 | `tools/ui-main-menu.test.mjs`（同一套行）、原生 `context-menu` 检查 |
| F22（右键） | 选中的有图片或视频时，「导出为」下面多一行「下载原图」（#506）：每个有原图的各交给浏览器保存一次，按选的先后，同一个原图只交一次；连着普通形状选也有，锁着的图片、视频也有；没有原图时没有这一行，同旧版 | `tools/ui-context-menu.test.mjs`、原生 `image-toolbar`、`video-toolbar` 检查（在图片、视频上按右键，整份菜单和按下后交出的文件对照旧版） |

与旧版的有意差异：
- 字照本清单和别处界面已定的叫法：「层级」（旧版「重新排序」）、「复制副本」（旧版和复制同名）、「扁平化成图片」（旧版「展开」）、「自动大小」（旧版「切换自动大小」，#549），排列的各行照「操作」面板；编辑、排列两个子菜单的宽度随字，对照检查不比。是否这样写由用户在决策页确认（#434）。
- 空画板上旧版在「粘贴」下面贴着底边画一条分隔线（下面那组是空的），新版不画；对照检查从旧版读数里拿掉这条线和它的 1 像素。
- 拿着画笔等别的工具时旧版留下一个看不见的空菜单，之后再按右键也打不开；开着菜单时用左键关掉以后，旧版也再打不开。新版这两种都照常：别的工具下不开，关掉后下一次右键照常打开。对照检查把这两步放在最后。
- 锁定的对象：右键选中它、在菜单里单独解锁照旧版做了，与旧版不同的几处见 #482 一节。

## 右键选中锁定的对象（#482）

新编辑器里左键、框选照旧选不中锁定的对象；右键按在锁定的对象上（锁定画框里的对象、锁定的组里的对象同样）会选中它，供右键菜单用：只描蓝色轮廓，没有框和手柄，菜单里只有「编辑 ▸ 锁定/解锁」、复制、粘贴、复制为、导出为（图片、视频还有下载原图，#506）、选中全部。菜单一关（Esc、点空处、做完菜单里的一行）就不再选中它；在菜单里解锁以后照旧选中，⇧L 锁上以后不选，和旧版一样。选中的锁定对象按方向键、删除、Enter 都不动它，也不裁剪、不进组、不打字。复制在菜单关上以后照样完成，粘贴出来的是解锁的（F03）。对照旧版发布构建：右键菜单检查多走锁定、Esc、菜单里解锁三步，浅色、深色读数全部相等；画面上的轮廓逐像素对过。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| B22 | 右键选中锁定的对象，菜单「编辑」里单独解锁，解开后照旧选中；锁定画框里的对象自己没锁，不给锁定/解锁 | `tools/locked-menu-choice.test.mjs`、`tools/ui-context-menu.test.mjs`、原生 `context-menu` 检查 |
| F01、F03、F23–F25 | 锁定的对象（自己锁的或在锁定的画框、组里）能复制、复制为、导出为；复制在菜单关上后照样完成 | `tools/locked-menu-choice.test.mjs` |

与旧版的有意差异：
- 锁定的对象菜单里不给「扁平化成图片」，和 ⇧F 一样；旧版给。是否这样由用户在决策页确认。
- 只给能做的行：旧版锁定的画框还给「画框适配内容」「移除画框」，锁定的图片给「排列」，锁定画框里的对象给「编辑链接」和不起作用的「锁定/解锁」；新版这些行都不出现，锁定的东西只能复制和解锁。
- 锁定画框里的对象旧版左键也能选中（同样只有轮廓、什么都改不了）；新版只有右键能选中。
- 菜单开着时右键另一个没锁的对象，旧版之后按 Esc 连它也不选了；新版和平常一样，Esc 只关菜单、它照旧选中。
- 菜单开着时左键按一下，旧版锁定的对象还选着（菜单也再打不开，见 #440 一节）；新版和其他关法一样不再选中。

## 新界面样式面板（#441）

新编辑器（开发开关 `?editor=new`）右上角的样式面板（`ui/style-panel.js`）：拿着画笔、荧光笔、画框或别的会画形状的工具时出现，列的是这个工具画下一个形状用的样式，选中了什么都不算；选择（不管选没选中东西，用户 2026-12-07 定照旧版，#435）、手形、橡皮、激光笔、标注和四个 AI 工具不出现（AI 工具在旧版这里显示画框尺寸，随本单后续部分做）。现在有颜色、不透明度、填充（含更多填充）、线型、尺寸、字体、对齐、上下对齐、形状、箭头的路径和两端、线形，分段和旧版一样：颜色和不透明度一段，填充、线型、尺寸一段，字体和对齐一段，形状（或箭头的路径和两端、或线形）一段，段间一条线；选中一个 AI 框时最下面多 AI 框尺寸一段（Cowart 清单 C05）。哪种工具列哪些由编辑层回答（`getStyles().toolKeys`），选中时列所选支持的。对照旧版发布构建的同一套操作（`tools/ui-preview/style-panel-scenario.mjs`，读数在 `style-panel-readings.json`）：画笔、荧光笔、画框、文字、便签、矩形、线、箭头八种面板，悬停与提示、按下、滑块用键和点轨道、更多填充和上下对齐打开和选择、文字工具变灰的上下对齐按钮、形状、箭头路径、起点、终点、线形五个选择打开和选择，浅色、深色读数全部相等；同样状态的截图逐像素对比在 2 个色阶以内（滑块左端和选中底块左上角个别像素差 7 个色阶）。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| D01 | 十二个色块，四个一排，颜色是画板上这个颜色的笔画色，浅色深色各一套；白色不在面板上 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D03 | 不透明度滑块五档（10%、25%、50%、75%、100%）：拖动、点轨道、方向键、Home、End 都能移，松手时改一次（一次撤销）；选中的不透明度不一样时不放滑钮 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D04 | 填充一排：无、底色、浅色，最后是「更多填充」，打开后在面板左边一排：斜线、浅色加斜线、实色；按钮显示正在用的那种，不是其中之一时显示斜线；选了以后菜单关上、焦点回到按钮 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D06、D07 | 线型四种、尺寸四档各一排 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D08 | 字体四种各一个按钮，按钮上用这种字体写「Aa」 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D09、D10 | 对齐一排：靠左、居中、靠右；文字工具下是正文的对齐，便签和形状工具下是标签的对齐，各自记着 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D11 | 对齐一排最后是上下对齐：便签和形状是能打开的按钮，在面板左边一排靠上、居中、靠下，按钮显示正在用的；只有文字时这个按钮在但变灰 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D12 | 形状：面板宽的一个按钮，左边写「形状」，右边是正在用的形状的图标（选中的形状不一样时显示矩形）；打开后贴着面板左边、和按钮上下居中，二十种四个一排，排法同旧版：矩形、椭圆、三角、菱形，星形、五边形、六边形、八边形，两种斜四边形、圆角长条、梯形，左上下右四个箭头，云、叉框、勾框、心形；正在用的铺底块 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D13 | 箭头路径：同形状的宽按钮，写「路径」，打开后贴着面板左边一排：弧线、折线 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D14、D15 | 箭头两端：一行，左边写「箭头」，右边起点、终点两个小图标按钮，起点的图标朝回指；各自打开后在面板左边一点、和按钮上下居中，八种四个一排：无、箭头、三角、方块、圆点、菱形、倒三角、竖线；两端各自改，和旧版一样不给正在用的铺底块 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D16 | 线形：同形状的宽按钮，写「线形」，打开后贴着面板左边一排：折线、曲线 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| C05（Cowart 清单） | 选中一个 AI 图片、网页或影片框时，面板变宽，最下面多一段：「尺寸」宽、高两个输入框，中间是比例锁；「比例」七种（1:1、3:2、2:3、4:3、3:4、16:9、9:16）三个一排，标出框现在的比例。输入框打字时框跟着预览，回车或离开时改一次（一次撤销），Esc 或填的不是数放回；锁上时改一边另一边按比例跟；尺寸在 16～16384 之间（#195 的规则）。和旧版一样，选择工具下面板不出来，选中 AI 框后换成画笔、矩形等工具，面板上面是这个工具的样式，下面是这一段，按比例、锁和输入框都改得到框；换工具时打到一半的尺寸放回 | `tools/ui-ai-frame-size.test.mjs`、原生 `style-panel` 检查 |
| H25 | 增强辅助功能模式打开时，前三段每一排上面写这一排的名字（颜色、不透明度、填充、线型、尺寸、字体、对齐），最后一段的按钮自己写着名字、不另加；正在用的选项外面多一圈深色的框；不透明度滑块右边少留一点、和名字对齐，照旧版 | `tools/ui-style-panel.test.mjs`、原生 `style-panel` 检查 |
| D17 | 照旧版（用户 2026-12-07 定，#435）：选择工具下选中东西时面板不出；拿着别的工具时面板列这个工具的样式，按了只改下一个形状，选中的形状不变、不占撤销一步。窄窗口里工具栏旁的样式按钮：选择工具下是所选的颜色，拿着别的工具时是这个工具的颜色 | `tools/ui-style-panel.test.mjs`、`tools/style-session.test.mjs`、`tools/ui-narrow.test.mjs`、原生 `style-panel` 检查（选中矩形换画笔按颜色，读画板上矩形的颜色） |
| I05 | 照旧版（#435）：选择工具下选中形状按 ⌘Enter（或 Ctrl+Enter）和 Enter 一样开始编辑上面的字；拿着别的工具时按了不动；焦点从不挪进面板。快捷键说明照旧版仍列「转到样式面板」 | `tools/style-session.test.mjs`、`tools/ui-kit.test.mjs` |

每一排是 Tab 的一站，方向键在排里走、到头绕回，Home、End 到两端；用指针按了以后焦点不离开画板，方向键照样挪选中的东西，和旧版一样。

与旧版的有意差异：
- 字照本清单和别处界面已定的写法：提示写「组 — 名字」，填充叫无、底色、浅色、斜线、浅色加斜线、实色（旧版「半填充」「图案」「线条填充」「填充」等说不清是什么样），字体叫手写、无衬线、衬线、等宽（旧版第一种叫「画笔」），对齐叫靠左、居中、靠右，上下对齐叫靠上、居中、靠下（旧版「开始」「中间」「结束」「顶部」），箭头路径的按钮叫「路径」、选项叫弧线、折线（旧版按钮叫「直线」，选项里却有弧线），两端叫起点、终点（旧版「前端」「末端」），端头叫无、箭头、三角、方块、圆点、菱形、倒三角、竖线，线形的按钮叫「线形」、选项叫折线、曲线（旧版按钮叫「曲线」、选项是「直线」「三次曲线」），形状的名字和工具栏一样，只在面板里的四种叫五边形、八边形、反斜四边形、梯形；「更多填充」按钮就叫这个名字（旧版跟着当前填充叫「填充 — 无」）；旧版提示里选中的那个后面加「（已选中）」，新版不加，读屏照样念出选中。是否这样写由用户在决策页确认（#434）。
- 字体按钮旧版是四个黑方块（图标没画出来），新版用各自的字体写「Aa」；对照检查不比这四个按钮的图标。
- 「更多填充」「上下对齐」的小菜单旧版按 Esc、点画板都关不掉；形状、路径、两端、线形的小菜单旧版按 Esc 能关、点画板关不掉。新版这六个按 Esc、点画板都关。
- 从这些小菜单里用指针选完，旧版按钮下面冒出提示、盖住下面一排；新版焦点照样回到按钮，但不冒提示（和别处点开面板后焦点落进去时一样，#439）。
- 增强辅助功能模式的名字用我们自己的字，和按钮的说法一致：旧版「划线」「大小」「标签对齐」，新版「线型」「尺寸」「对齐」；对照检查不比这几个字。
- AI 框尺寸的输入框：旧版打字时每按一下就写进画板，删空时框缩到最小、比例跟着乱；新版按 #195 的规则，打字时只是预览，回车或离开时改一次，锁着时按比例跟。按比例、锁旧版要过一会儿才写进画板，新版按下就改。

## 新界面图片工具条、视频工具条（#443 第一至三部分）

新编辑器（开发开关 `?editor=new`）只选中一张能改的图片时，它上方出现图片工具条（`ui/context-toolbar.js`、`ui/image-toolbar.js`）：和菜单同一身，对准图片（裁剪时对准裁剪框）的中线，离上边 8，离窗口四边至少 16，跟着画面走，拖动、缩放、旋转时收起；锁着的图片（右键选中）没有。工具条上显示什么由编辑层回答（`getImageToolbar`）。对照旧版发布构建的同一套操作（`tools/ui-preview/image-toolbar-scenario.mjs`，读数在 `image-toolbar-readings.json`），浅色、深色读数全部相等（有意不比的见下）：选中后工具条的位置、底色、圆角、阴影，六个按钮的位置、图标、提示，按标注的两个按钮按下后发出去了和没发成的样子、2.2 秒后回原样、没发成的提示，裁剪时滑块的轨道、线、圆钮和用键、拖动，纵横比菜单的位置、行、打勾、用指针和键选，Esc 和确定，写描述时描述框的样子、Enter、Esc、点画板，画面挪到窗口上边、右边、下边时工具条在哪，拖动时收起，下载和替换交给窗口的东西，锁定后没有；同样状态的截图逐像素对比在 2 个色阶以内。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| H7 | 选中一张能改的图片时出现工具条：替换、裁剪、下载原图、替代文本（图标是「文」），提示在按钮上方；这四个按钮不在 Tab 的顺序里（Tab 在形状之间走），同旧版 | `tools/ui-image-toolbar.test.mjs`、`tools/image-toolbar.test.mjs`、原生 `image-toolbar` 检查 |
| F12 | 替换：打开只选一张图片的选择框，换上后保留框、镜像和描述，新图在框里重新居中（#139 已定） | `tools/new-editor-media-intake.test.mjs`、原生 `image-toolbar` 检查 |
| F13、F14 | 裁剪：进入裁剪，键盘在缩放滑块上；滑块 0～100，拖动或方向键、Page Up/Down、Home、End 改取景，快慢照旧版的曲线（画框露出撑满时的 1 − ⅔·(值/100)^⅔，100 是三倍）；拖一次或按一次键是一步撤销；滑块上 ⌘Z、工具字母照常给画板 | `tools/image-toolbar.test.mjs`、`tools/image-crop-commands.test.mjs`、`tools/image-crop-interaction.test.mjs`、`tools/focus-keyboard.test.mjs`、原生 `image-toolbar` 检查 |
| F15 | 纵横比菜单：开在按钮上方居中，六种比例，框现在的比例前面打勾；选了菜单不关、勾跟过去 | `tools/image-toolbar.test.mjs`、原生 `image-toolbar` 检查 |
| F16 | 确定结束裁剪；滑块上 Enter 结束裁剪，Esc 结束裁剪并把键盘交回画板；纵横比菜单里 Esc 关菜单同时结束裁剪、键盘回画板，同旧版 | `tools/image-toolbar.test.mjs`、原生 `image-toolbar` 检查 |
| F22 | 下载原图：读出原图，按放上画板时的名字交给浏览器保存（桌面版会问存到哪）；读不到时在新窗口打开它的地址；没有原图时按钮变灰 | `tools/new-editor-save-original.test.mjs`、`tools/ui-image-toolbar.test.mjs`、原生 `image-toolbar` 检查 |
| C38（Cowart 清单） | 替代文本：描述框打开时全选，Enter 保存，Esc 不保存，点画板保存，确定保存 | `tools/image-alt.test.mjs`、原生 `image-toolbar` 检查 |
| C10（Cowart 清单） | 按标注修改：等画板存好，把图片和连到它、在它附近的标注截成一张图作参考，按图片的大小请生图模型在它右边 40 生成一张（本机服务先放一个框）；截图太大时什么都不发，提示尺寸和上限；没发成时提示「按标注修改未完成」和原因。按下后变灰不能再按，发出去了显示对勾、变绿，没发成显示警告、变橙，2.2 秒后回原样，提示跟着说状态，同旧版 | `tools/annotation-send.test.mjs`、`tools/new-editor-channel.test.mjs`、`tools/ui-image-toolbar.test.mjs`、原生 `image-toolbar` 检查 |
| C11（Cowart 清单） | 按标注生成网页：同样的截图存进画板的资料，再把提示词（按图片大小在右边生成同尺寸网页）、截图和它包含哪些标注一起交给 Agent；没发成只在按钮上说，不弹提示，同旧版。发给 Agent 和生图模型的字和旧版一字不差（两边共用 `src/agent-prompts.js`） | `tools/annotation-send.test.mjs`、`tools/new-editor-channel.test.mjs`、原生 `image-toolbar` 检查 |
| F20、F21、F22（视频） | 只选中一段能改的视频时，它上方出现视频工具条，和图片工具条同一身（`ui/media-toolbar.js`）：替换（选文件框只选一个、只列 mp4、webm、mov，换上的保留框的位置）、下载原图（按放上画板时的名字交给浏览器保存）、替代文本（图标同旧版，描述框和确定，Enter 保存、Esc 不保存、点画板保存，同图片）；按钮不在 Tab 的顺序里；双击用视频自己的播放控件时工具条收起，Esc 后回来；拖动时收起；锁着的视频没有。对照旧版发布构建的同一套操作（`tools/ui-preview/video-toolbar-scenario.mjs`，读数在 `video-toolbar-readings.json`），浅色、深色读数全部相等 | `tools/image-toolbar.test.mjs`、`tools/ui-image-toolbar.test.mjs`、`tools/new-editor-media-intake.test.mjs`、原生 `video-toolbar` 检查 |

与旧版的有意差异：
- 一次 Esc 只做一件事（同 #461）：滑块上按 Esc 旧版结束裁剪的同时取消选中，新版只结束裁剪，选中和工具条留着；写描述时点画板，旧版保存后这一下也落到画板上（取消选中），新版这一下只保存。由用户在决策页确认。
- 按确定后旧版焦点留在占了它位置的「下载原图」上（工具条换了按钮，焦点没换地方），新版回到页面，键盘照样归画板。
- 滚轮挪动画面时旧版工具条有时停在上一下的高度，选中再看才对；画面挪到一半出了窗口时重新选中，旧版工具条不出来。新版一直跟着画面，只要图片还有一部分在窗口里就在。对照检查只读两边都跟着的几处。
- 旧版进入裁剪后，缩放滑块的第一下改动（键或拖动）不起作用，之后才跟着走；新版每一下都算。对照检查先按一下再按 Home，两边都回到 0 再比。
- 用键挪缩放：旧版不单独记撤销，几下键并进它前面那一步（进入裁剪那一步或上一次拖动），一次 ⌘Z 全退回去；新版按一下是一步（撤销记录由本机服务一条一条记，并进前一步要改它的约定，不值）。由用户在决策页确认。
- 放大过以后（哪怕又缩回 0），旧版菜单里「原比例」不再打勾；新版照画框的比例打勾，放大不改框，所以一直勾着「原比例」。选了别的比例再放大，两边都还勾着那一项。
- 纵横比的名字用我们自己的字：原比例、正方形 1:1、圆形 1:1、横向 4:3、纵向 3:4、宽屏 16:9（旧版是受限的译文）；描述框没写时的提示写「描述这张图片…」。菜单宽度随字，对照检查不比。是否这样写由用户在决策页确认（#434）。
- 图片在画框里按「按标注修改」：旧版按画板上的位置给新图定位，新框却放进画框，于是被画框挪开；新版不给位置，由本机服务放在图片旁边（同在画框里）。
- 旧版两个按标注按钮按过一次以后进了 Tab 的顺序（工具条其他按钮都不在）；新版一直不在，和工具条其他按钮一样。
- 换一张图片时两个按标注按钮都回到原样；旧版「按标注修改」发出去后换图，对勾还会留到 2.2 秒满。
- 「按标注生成网页」截图超过 4096 边长或 1600 万像素：旧版照样发出这张大图，新版和「按标注修改」一样不发，按钮显示没发成。
- 先等画板存好再截图（旧版先截图再存）：发出去的一样，只是正在保存时按下去，要等这一笔存完。
- 视频的描述框没写时的提示写「描述这段视频…」（旧版「输入描述...」是受限的译文），由用户在决策页确认（#434）。写描述时点画板：旧版保存后这一下也落到画板上（取消选中），新版这一下只保存，同图片。

## 新界面网页、影片工具条的「导出」（#443 第四部分之一）

新编辑器（开发开关 `?editor=new`）只选中一个能改的、hiCanvas 生成的网页或影片时，它上方出现「AI 网页工具栏」「AI 影片工具栏」（`ui/media-toolbar.js`），和图片工具条同一身、同样跟着画面；锁着的没有。这一部分做了第一个按钮「导出」（`ui/export-menu.js`）：图标、字和小箭头，按下在它上方、左边对齐开出导出菜单，箭头翻过来；网页的菜单是「导出为图片」「导出为 HTML」，影片的是「导出为影片」「导出为 HTML」。文件由宿主做好交给浏览器保存（`src/new-editor/page-export.js`），名字取网页自己那份文件的名字。对照旧版发布构建的同一套操作（`tools/ui-preview/page-toolbar-scenario.mjs`，读数在 `page-toolbar-readings.json`），浅色、深色读数全部相等（有意不比的见下）：工具条的位置和样子、「导出」的图标和提示、菜单的位置、样子、每一行和指针下的那行、再按「导出」、Esc、点画板关菜单，导出 HTML 和图片时按钮的变化与交出的文件（名字、类型、HTML 的字、图片的尺寸），影片的工具条和菜单，影片导出不成时按钮和上方说明原因的框；同样状态的截图逐像素对比，浅色在 3 个色阶以内。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C17（Cowart 清单） | 导出为 HTML：读出网页存着的那份 HTML，把画板自己的图片写进去，交给浏览器存成 `.html` | `tools/new-editor-page-export.test.mjs`、原生 `page-toolbar` 检查 |
| C18（Cowart 清单） | 导出为图片：按画板上显示的样子截成 PNG，每点 2 个像素（长边过 1000 点 1.5 个，过 1600 点 1 个），同旧版 | `tools/new-editor-page-export.test.mjs`、原生 `page-toolbar` 检查 |
| C26（Cowart 清单） | 导出为影片：在单独的页面里从头逐帧渲染成 MP4（和旧版同一个渲染器），按钮上显示「正在渲染影片 N%」 | `tools/new-editor-page-export.test.mjs`、原生 `page-toolbar` 检查（检查里合成影片渲染不出来，读的是两边一样的说明原因） |
| C27（Cowart 清单） | 影片导出为 HTML：同 C17 | 同 C17 |
| C28（Cowart 清单） | 导出中按钮变灰、写「正在导出」；做完显示对勾、变绿、写「导出完成」，2.2 秒后回原样；没做成变橙，提示和上方的框写原因，框留到下一次导出；换选别的或工具条收起时停掉正在做的 | `tools/ui-image-toolbar.test.mjs`、原生 `page-toolbar` 检查 |

与旧版的有意差异：
- 深色主题下菜单、行、小箭头和说明原因的框跟着变深（旧版没有深色样式，深色下还是白的）。由用户在决策页确认。
- 菜单打开时 Esc 只关菜单，网页还选着（同 #461）；旧版关菜单的同时取消选中。由用户在决策页确认。
- 菜单打开后键盘在菜单里，↑ ↓ 能在行间走、Enter 选（旧版键盘留在画板上，菜单只能用指针）。由用户在决策页确认。
- 换选别的或工具条收起时，导出 HTML 和图片也会停掉（旧版只停影片）。

还差：网页的「按标注修改」「按标注生图」，随 #443 后面的部分做，对照检查暂时从旧版读数里拿掉这两个按钮；「编辑文本」见下一节；影片下方的播放条另开 #510。

## 新界面网页、影片的「编辑文本」（#443 第四部分之二）

工具条「导出」后面是「编辑文本」（图标 T，`ui/page-edit-button.js`）。按它，或双击网页、影片，它接过指针（按「编辑文本」还接过键盘，双击时键盘留在画板，同旧版），里面的字可以点着改：悬停是虚线框、点中是实线框，和旧版用同一个页面内编辑器（`content-channel`）；工具条只剩「完成编辑」（勾），这时它在 Tab 的顺序里。影片进入编辑时先停下。「完成编辑」或在网页里按 Esc：先存再结束，网页还选着；点画板别处：马上结束、随后再存，什么都不选。存的时候照当时的画板版本给网页写一份新文件（本机服务 `PUT /api/html-draft`）；画板版本变了，先读最新，再照新版本存一次。存不上时保存提示写「网页编辑尚未保存」和原因，网页回到编辑，「重试保存」再存；存的过程中按钮变灰、提示「正在保存网页内容」，没存上提示「网页内容保存失败，请重试」并变橙。编辑和保存期间网页不重新加载（宿主 `src/new-editor/page-edit.js`，渲染层留住网页框）。编辑中的网页保留一个看不见的选择框，工具条照样站在它上方。对照旧版发布构建的同一套操作（`tools/ui-preview/page-edit-steps.mjs`，读数并在 `page-toolbar-readings.json`），浅色、深色读数全部相等，三种退出方式存下的网页内容两边一样；编辑中的工具条截图逐像素相同，网页里面也逐像素相同。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C14（Cowart 清单） | 网页的「编辑文本」：点字改，存的是作者的原文、只换改过的字；点到网页自己算出来的字当场说改不了；存不上留在编辑并提示，存上后网页显示改过的内容 | 原生 `content-channel` 检查（`page-source-steps.mjs`、`page-words-steps.mjs`）、`tools/content-places.test.mjs`、`tools/new-editor-page-edit.test.mjs`、`tools/image-toolbar.test.mjs`、`tools/ui-image-toolbar.test.mjs`、原生 `page-toolbar` 检查 |
| C25（Cowart 清单） | 影片的「编辑文本」：先停下再改，存法同 C14 | `tools/new-editor-page-edit.test.mjs`、原生 `page-toolbar` 检查 |
| C22（Cowart 清单，部分） | 文字编辑期间影片停着；播放、暂停按钮本身随 #510 做 | `tools/new-editor-page-edit.test.mjs` |

与旧版的有意差异：
- 编辑中这个网页被别处（比如 Agent）改了一版：不覆盖对方，放下这次的文字修改，提示「这个网页已在别处修改，这次的文字修改没有保存。」，正常退出；旧版一直存不上，也退不出编辑。由用户在决策页确认。
- 存回的是作者的原文，只换改过的字；旧版存的是网页当时的样子，脚本画出来的列表、卡片每改一次就多一份，标题动到一半的样子也写死在文件里（#876）。
- 网页自己算出来的字（脚本加的列表项、算出来的数、从模板拼出来的卡片）点上去不能改，当场提示「这段字是网页自己算出来的，要改请让 Agent 改。」；旧版能改，重新打开就乱（#876）。

还差：网页的「按标注修改」「按标注生图」见下一节；影片播放条见「新界面影片下方的播放条（#510）」一节；投影已按旧版画（#512，见「画面细节」一节的表）。

## 新界面网页的「按标注修改」「按标注生图」（#443 第四部分之三）

网页工具条「编辑文本」后面是「按标注修改」「按标注生图」（`ui/annotation-buttons.js`，和图片的两个按标注按钮同一个零件），影片没有，编辑文字时也不出现。按下后先等画板存好，把网页连同它附近的标注截一张图（编辑层的标注汇集，同图片），存进画板的资料，再把提示词、截图和它是什么一起交给 Agent（宿主 `src/new-editor/annotation-send.js`）：按标注修改要 Agent 在网页右边做一份改过的新网页，请求点名这个网页，这个网页已有一份等着 Agent 的请求时本机服务拒绝再发；按标注生图要 Agent 在右边放一张图片。两份提示词和旧版一字不差，旧编辑器和新宿主都从 `src/agent-prompts.js` 拿。按钮的状态（变灰、对勾、警告三角、2.2 秒回原样）和提示的字同旧版（「按标注修改中」「按标注修改已完成」「按标注修改失败，请重试」，生图同样），没发成只在按钮上说，不弹提示（同旧版）。对照旧版发布构建的同一套操作（`tools/ui-preview/page-annotation-steps.mjs`，读数并在 `page-toolbar-readings.json`）：浅色、深色读数全部相等，包括两次交给 Agent 的提示词、说的是什么和截图带的说明；第二次按标注修改两边都被拒。工具条截图（平时、悬停、发送中、发出去、没发成）和旧版差在 4 个色阶以内。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C15（Cowart 清单） | 网页的「按标注修改」：截图存好，交给 Agent 在旁边做一份改过的新网页，原网页和标注不动 | `tools/annotation-send.test.mjs`、`tools/ui-image-toolbar.test.mjs`、原生 `page-toolbar` 检查 |
| C16（Cowart 清单） | 网页的「按标注生图」：截图存好，交给 Agent 在旁边放一张图片 | 同上 |

与旧版的有意差异：
- 网页连同标注截出来超过 4096 边长或 1600 万像素时不发，按钮显示没发成；旧版照样把这张大图发给 Agent（同图片「按标注生成网页」，由用户在决策页确认）。
- 按过的这两个按钮旧版进了 Tab 的顺序，新版和工具条别的按钮一样一直不在（同图片）。

还差：Agent 收到后做新网页、放图片的那一段不在界面层（MCP 工具和本机服务，新旧共用），不在本节范围；影片播放条 #510。

## 新界面幻灯片工具条的「导出」（#443 第五部分之一）

只选中一个 AI 幻灯片时，它上方出现「AI 幻灯片工具栏」（`ui/media-toolbar.js`），和网页工具条同一身、同样跟着画面，对准幻灯片框（不算上面的标题）。锁着的幻灯片用右键选中时也有，同旧版（网页、图片锁着时没有）：编辑层给它留一个看不见的框让工具条站上去。这一部分做了「导出」（和网页的同一个零件 `ui/export-menu.js`）：菜单是「导出为图片」「导出为 HTML」；幻灯片里还没有页时按钮变灰，按了不开菜单。导出由宿主 `src/new-editor/slides-export.js` 做，按页序（从左到右）一页一页交给本机服务，存进画板导出文件夹里以幻灯片名字命名的新文件夹（同名已有时另起「名字-2」），和旧版一样不经浏览器下载。导出 HTML 后若页面里还有在线地址，按钮的提示写「导出完成；N 项在线资源需要联网：…」，同旧版。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C35（Cowart 清单） | 导出为图片：每页一张 `page-01.png`……；生成的网页照它自己的「导出为图片」截（每点 2 个像素，长边过 1000 点 1.5 个，过 1600 点 1 个），图片页按画板上的样子每点 1 个像素、带画板底色 | `tools/new-editor-slides-export.test.mjs`、原生 `slides-toolbar` 检查（两边存下的每个文件名字、类型、尺寸相同） |
| C36（Cowart 清单） | 导出为 HTML：网页照存着的原样、图片页包成单独一页，交给本机服务打包成 `pages/page-01.html`……，再存翻页用的 `Play.html`（和旧版同一份写法，挪到 `src/slides-export-html.js` 两边共用）；一页一页打包、存盘，最多 200 页，每页最多 32 MiB，整套不限（#874） | `tools/new-editor-slides-export.test.mjs`、`tools/new-editor-channel.test.mjs`（真的本机服务）、原生 `slides-toolbar` 检查（每个文件内容的摘要相同） |
| C28（Cowart 清单） | 导出中、完成、失败的样子同网页的「导出」；导出中按「导出」不再开菜单（网页、影片的也一起改了） | `tools/ui-image-toolbar.test.mjs`、原生 `slides-toolbar` 检查 |

与旧版的有意差异：同网页的「导出」（菜单开着时接过键盘；深色下菜单和小箭头跟着变深）。

「按标注修改」见「新界面幻灯片的「按标注修改」」一节，「演示幻灯片」见「新界面幻灯片的演示页（#447 第四部分）」一节；对照检查读工具条时两个按钮都在。

## 新界面的「编辑链接」对话框（#443 第六部分）

主菜单「编辑」、右键菜单「编辑」和「操作」面板里的「编辑链接」打开它（`ui/link-dialog.js`，和「键盘快捷方式」同一身的对话框，公用零件新添了文字按钮 TextButton 和输入框 TextField）。打开时焦点在 URL 输入框，原地址全选；打的字直接进编辑层的草稿，下面一行随时说地址行不行。回车或「继续」保存（光秃秃的网址补 `https://`），「清除」去掉链接，「取消」、关闭按钮、Esc、点暗下去的画板都不保存；关掉后焦点回到画板，按键直接作用于画板。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| E20（显示与操作） | 宽 300、标题下不画线；URL、输入框、说明「链接将在新标签页中打开。」，地址不行时说「链接必须是有效 URL。」、「继续」变灰；对象原来有链接时换成红色「清除」；Tab 依次取消、继续、关闭、正文 | `tools/ui-link-dialog.test.mjs`、原生 `link-dialog` 检查（浅色深色每个零件的位置、颜色、字和旧版相等） |
| E20（保存） | 回车、「继续」、「清除」、清空后回车存进画板，取消类的都不存，一次撤销 | `tools/shape-links-interaction.test.mjs`、原生 `link-dialog` 检查（两边本机服务存下的地址相同） |
| #439 留下的入口 | 「操作」面板的「编辑链接」先关面板再打开对话框，焦点在输入框；关掉后回到画板（旧版也不回「操作」按钮） | 原生 `link-dialog` 检查 |

与旧版的有意差异：
- Esc 只关对话框，对象还选着；旧版连对象一起放掉（同 #461 定下的「Esc 先关最上面那层」）。
- 存下的地址按浏览器的写法（#205）：光秃秃的网址存成 `https://example.com/`，旧版存成 `https://example.com`，是同一个地址。
- 打不开的地址（`javascript:`、`ftp://`、相对地址、带账号密码或非默认端口的，#205 已定）回车什么也不做、说明里写着不行；旧版回车后整个画板报错、要刷新页面，`ftp://x` 会被存成 `https://ftp://x`。
- 只打了空格算清空（去掉链接）；旧版说地址不行。

「按标注修改」见下一节，「演示幻灯片」见「新界面幻灯片的演示页（#447 第四部分）」一节。

## 新界面的「创建嵌入」对话框（#443 第七部分）

主菜单「创建嵌入」或 ⌘I 打开它（`ui/embed-dialog.js`，和「编辑链接」同一身的对话框，宽 300、标题下不画线）。先是一列服务，每个一行（菜单行那样，指针移上去铺一块浅底）：tldraw、Figma、Canva、Google Maps、CodeSandbox、CodePen、Scratch、YouTube、Google Calendar、Google Slides、GitHub Gist、Replit、Felt、Spotify、Vimeo、Observable、Desmos（没有 Val Town，见下面 #443 一节）；窗口矮时列表滚动。打开时焦点在关闭按钮，下一个 Tab 是列表。按一个服务，同一个对话框换成「创建嵌入 — 服务名」：URL 输入框（焦点在这）和下面一行说明，底下左边「返回」、右边「取消」「创建」。没写时说「粘贴网站 URL 创建嵌入。」，这个服务认不出的地址说「我们无法从该 URL 创建嵌入。」（红字），认得出时这一行空着、「创建」变蓝能按。「创建」或在输入框里回车，按服务的大小在视野正中放一个嵌入并选中它，地址照写的存；「返回」回到列表，「取消」、关闭按钮、Esc、点暗下去的画板都不建；关掉后焦点回到画板，按键直接作用于画板。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| G01（Cowart 清单 G 组，对话框） | 列表、每行的字、标志的位置和悬停、滚动；选服务后的标题、输入框、说明三种说法、三个按钮的颜色与变灰；认不出的地址不能建；返回、取消、关闭、Esc、点暗处；Tab 的先后和关掉后的焦点 | `tools/ui-embed-dialog.test.mjs`、原生 `embed-dialog` 检查（浅色深色每个零件的位置、颜色、字和旧版相等；建好嵌入后选着它，主菜单「编辑」各行连同「转成书签」也和旧版相等，#445） |
| G05–G22（从对话框建） | 建出的嵌入的地址、位置、大小、选中，和旧版本机服务存下的相同（检查里建了 YouTube 和 Desmos 各一个；嵌入页本身不联网打开） | 原生 `embed-dialog` 检查；各服务认哪些地址见 `tools/scale-embed-services.test.mjs` |

与旧版的有意差异：
- 列表第一行没有「AI 网页」：旧版那一行要贴 hiCanvas 自己生成的网页的内部地址，普通人拿不到这种地址；AI 网页从工具栏的 AI 网页框做。
- 每行右边是这家服务自己的官方标志、不垫白底（#449，见「创建嵌入每行都有服务自己的官方标志」一节）；旧版是受限素材里的图标，垫一块白底方块。
- 输入框里回车直接创建（地址认得出时）；旧版回车只是离开输入框，还要再按「创建」。
- CodePen 照它自己的写法（旧版写 Codepen）。
- 旧版改了地址后要停一下才说认不认得出，新版当场说。

## 新界面幻灯片的「按标注修改」（#443 第五部分之二）

幻灯片里有页时，「AI 幻灯片工具栏」上「导出」后面多一个「按标注修改」（`ui/annotation-buttons.js`，和网页的同一种按钮）。按下后宿主（`src/new-editor/annotation-send.js`）照旧版的次序做：把幻灯片和它附近的标注截一张图存进画板资料，在原幻灯片下方放一个新的空幻灯片（编辑层 `engine/interaction/slides-revision.js` 定位置），再把要求、截图和它是什么交给 Agent，请 Agent 把同样页数的修订稿写进新幻灯片。交给 Agent 的话和旧版一字不差（挪到 `src/agent-prompts.js`，旧编辑器和新宿主共用）。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C34（Cowart 清单） | 新幻灯片在原幻灯片下方 80、左边对齐，至少有新建幻灯片那么大（1048 × 600）；那里有画板最外层的东西（碰到边也算，旧版实测）就再往下挪一个高度加 80，最多 60 次；请求点名原幻灯片，画板标出它在等 Agent；Agent 那边没收下（比如原幻灯片已有一个在等）时新放的幻灯片拿走 | `tools/slides-annotation.test.mjs`、原生 `slides-toolbar` 检查（请求的话、截图带的说明、新幻灯片的位置大小和标记、原幻灯片的等待标记，浅色深色和旧版相等） |
| C28（Cowart 清单） | 按钮只在有页时出现；发送中变灰，发出后绿色勾和「按标注修改已发送」，没发成是橙色警告和「按标注修改失败，请重试」，过一会儿回原样 | `tools/ui-image-toolbar.test.mjs`、原生 `slides-toolbar` 检查 |

与旧版的有意差异：
- 按过以后按钮仍不进 Tab 的顺序，和工具条上别的按钮一样；旧版按过后它进了 Tab 的顺序（同网页的按标注按钮）。
- 标注截图把幻灯片和标注一直包到整点的边上，同新版所有导出；旧版幻灯片（和网页）这条路在精确的边上截，边落在两个点之间时，旧版截图可能少一个像素，交给 Agent 的话里写的截图尺寸跟着差 1。对照检查把标注放在两边截出一样大的地方比。

## 新界面影片下方的播放条（#510）

每个影片下面一直有一条播放条（`renderer/film-bar.js`），和旧版一样：和影片同宽、在影片下方 8 点、跟着画面放大缩小，不进导出；它和影片在同一层，后放的东西能盖住它，影片在画框里时画框把它一起裁掉。从左到右：播放/暂停、进度条、「现在 / 总长」时间、静音。影片加载完以前就有，按钮灰着；影片放不了时整条灰着，下面一行字说明原因（悬停播放按钮也是这句）；编辑影片里的字时、影片锁着时整条灰着。播放、暂停、拖进度只是影片自己的事，不写画板、不进撤销；静音写进影片自己的记录（同旧版），一步撤销，撤销后影片跟着变回去，重开画板仍是静音。按在播放条上是播放条的（不选中影片、不拖画面），键盘在它身上时空格、方向键归它；滚轮照样挪画面，右键照样开画板菜单，同旧版。窗口不宽于 600 点时不写时间。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C22（Cowart 清单） | 播放、暂停：影片就绪才能按，按钮跟着影片自己的状态变；放不了时说出原因；编辑文字和锁着时灰着 | `tools/film-bar.test.mjs`、原生 `film-bar` 检查 |
| C23（Cowart 清单） | 进度条：拖到哪一秒画面就到哪一秒，方向键一步步挪；还不知道多长时按 15 秒 | 原生 `film-bar` 检查 |
| C24（Cowart 清单） | 静音：写进影片的记录，一步撤销，撤销后影片跟着；锁着的不写；本机服务不收时说出来 | `tools/film-bar.test.mjs`、原生 `film-bar` 检查 |

与旧版的有意差异（由用户在决策页确认）：
- 深色下播放条跟着变深（底、边、字，说明的字变成橙色），进度条画成一条安静的细轨；旧版深色下仍是白条，进度条是浏览器的近白色轨道。
- 用 Tab 走到播放条的按钮上有一圈焦点框；旧版看不出焦点在哪。
- 锁住影片后播放条马上变灰；旧版要重新打开画板才变灰。
- 放不了的影片一直写出原因；旧版有时只写「影片尚未就绪或命令失败。」（它在影片答话以前就发了静音，自己的先后问题）。

播放条上的时间和说明文字跟着画板光标走，同旧版（光标接到画布上见下一节，#519）。

## 新编辑器正式应用里的画板光标（#519）

#302 做好的光标以前只在渲染层预览页里放到了画布上，正式应用的新编辑器里一直是系统箭头（抓手、改大小、旋转、十字都没有）。现在渲染层多一个 `setCursor`，宿主每次状态变化时把编辑层说的光标交给它（预览页和正式应用走同一处 `src/new-editor/draw-interaction.js`）；光标放在画布元素上，画布里自己不设光标的东西（比如影片播放条上的字）跟着它，同旧版。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| 画板光标 | 空白画板、选中的矩形里面是箭头；角、边是改大小，角外是旋转；抓手张开；画笔十字。和旧版同一处是同一种（旧版按它的图退回的系统光标认，改大小和旋转在旧版里都退回小手） | `tools/host-draw-interaction.test.mjs`、原生 `host` 检查 |

## 新界面 AI 图片框的生成面板（#447 第一部分）

只选中一个 AI 图片框时，它下面出现「AI 图片生成」面板（`ui/generation-panel.js`），宽是画框的 2.6 倍（520 到 640），框下 14、左右居中，出窗口就贴边，跟着画框走，拖动时也跟；专注模式里也在，同旧版。从上到下：生图模型（本机服务里配好的模型，选一个就是所有面板发送用的那个），参考图（「参考图」打开选文件，可多选，只收图片；或把图片粘贴到提示词里；最多 10 张，每张右上角一个移除按钮），提示词，最后一行是发送情况和「生成」。没写字也没参考图、模型还没读到或没有模型时「生成」不能按；Enter 发送，Shift 或 Option 加 Enter、输入法选字时的 Enter 换行。写的字和参考图在选别的东西时留着，给下一个选中的框用。

按「生成」后先等画板存好（宿主 `src/new-editor/image-generation.js`），按本机服务现在的版本把请求交给它的后台生图：用选中的模型，目标是这个框，图的大小就是框在画板上的大小，提示词后面写上「画面比例参考：宽:高。」（没写字时请模型照参考图生成），参考图变成图片地址一起发，和旧版发的一字不差。发送中面板不能写也不能再发；发出去后清掉字和参考图，「已提交生成任务」显示一会儿；画板说这个框正在生成时也不能再发。没发成的说清原因（画板没存好、框已经被删、服务的回答），整张卡片的边变成错误色。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C06（Cowart 清单，图片框这一份） | 参考图选文件、粘贴、最多 10 张、逐张移除，不是图片和超过张数的提示；发送中不能再发；Enter 发送 | `tools/generation-panel.test.mjs`、原生 `generation-panel` 检查 |
| C07（Cowart 清单） | 先存画板再交给本机后台生图，目标、框的比例和大小、选中的模型都在请求里；结果回填由本机服务做（新旧共用） | `tools/generation-panel.test.mjs`、原生 `generation-panel` 检查（拦下两边发出的请求逐项比较） |

改画框名字时点进面板（提示词、模型），名字当场存进画板，同旧版；之前新编辑器会一直停在改名里，发送因此被拒（`tools/text-editing.test.mjs`）。

与旧版的有意差异：
- 深色画板上面板跟着变深（DESIGN.md 的 ui-gen 深色），旧版还是浅色的一张（由用户在决策页确认）。
- 模型列表开着时按 Esc 只关列表，画框还选着；旧版连画框一起放掉（由用户在决策页确认）。
- 打开的模型列表压在下面几行上面；旧版「参考图」的图标会透到列表的第二行上。

网页框、影片框和还没有页的幻灯片的面板见下面三节，「演示幻灯片」见「新界面幻灯片的演示页」一节。

## 新界面 AI 网页框的生成面板（#447 第二部分）

只选中一个 AI 网页框时，它下面出现「AI 网页生成」面板（同一个 `ui/generation-panel.js`），摆法、宽度、跟随、专注模式里都同图片框的面板，只是没有模型那一行，矮一些（226）。从上到下：参考图（选文件、粘贴、最多 10 张、逐张移除，同图片框），提示词（「描述你想生成的网页」），最后一行是发送情况和「发送」。没写字也没参考图时不能按；Enter 发送，规则同图片框。画板说这个框的请求在等 Agent 连上时按钮写「等待连接」，在做时写「处理中」，都不能再发。AI 影片框的面板见下一节。

按「发送」后先等画板存好（宿主 `src/new-editor/image-generation.js` 的 `submitDraft`），每张参考图先存进画板资料（存不下的照样随消息发，提示词里写明没有本地路径），再把旧版那段请求（`src/agent-prompts.js`，新旧共用、一字不差：框的编号、大小和比例，参考图的本地路径，写回这个框的做法，用户的提示词）连同参考图交给 Agent 请求队列，点名这个框、类型 ai_html。发送中写「正在发送」，交出去后清掉字和参考图，「请求已保存」显示一会儿；没发成的说清原因，卡片的边变成错误色。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C06（Cowart 清单，网页框这一份） | 参考图选文件、粘贴、最多 10 张、逐张移除，不是图片和超过张数的提示；发送中不能再发；Enter 发送 | `tools/draft-panel.test.mjs`、原生 `draft-panel` 检查 |
| C12（Cowart 清单，面板发送这一半） | 先存画板，参考图存进画板资料，再把请求和参考图交给 Agent 队列，目标是这个框；写回原框由本机服务做（新旧共用） | `tools/draft-panel.test.mjs`、原生 `draft-panel` 检查（拦下两边存的参考图和交给 Agent 的请求逐项比较） |

与旧版的有意差异：
- 深色画板上面板跟着变深，同图片框的面板（旧版还是浅色的一张）。

## 新界面 AI 影片框的生成面板（#447 第二部分之二）

只选中一个 AI 影片框时，它下面出现「AI 影片生成」面板：网页框那张卡片，高一些（320），参考图下面多一排五个影片风格（产品发布、动态文字、抽象物理、叙事短片、数据流，`ui/film-options.js`），选中的按下；指针停在上面说它适合拍什么，图标的一部分动一下（火箭升空、字母伸缩、轨道摆动、场记板拍合、小点沿线流进方框），系统要求减少动画时不动。提示词「描述影片内容、镜头和节奏，默认 15 秒」；最后一行开头是时长（秒），离开输入框或按 Enter 时存下，四舍五入、收进 1 到 120，写不成数的放回原来的；发送情况和「发送」同网页框。按风格、改时长写进影片框（编辑层 `setFilmOptions`），一次一步撤销；锁住的框不写；发送中风格和时长都不能改。

按「发送」后照网页框：存画板、存参考图，再把旧版那段影片请求（`src/agent-prompts.js` 与 `src/filmConfig.js`，新旧共用：风格、时长、框的大小和比例、参考图、写回这个框的做法）交给 Agent 队列，附带风格、时长、大小，类型 ai_film。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C06（Cowart 清单，影片框这一份） | 参考图、提示词、风格、时长；发送中不能再发也不能改风格时长；Enter 发送 | `tools/film-panel.test.mjs`、原生 `film-panel` 检查 |
| C12（Cowart 清单，影片面板发送这一半） | 先存画板，参考图存进画板资料，再把影片请求和参考图交给 Agent 队列，目标是这个框；写回由本机服务做 | `tools/film-panel.test.mjs`、原生 `film-panel` 检查（拦下两边交给 Agent 的请求逐项比较） |

与旧版的有意差异：
- 深色画板上面板跟着变深（风格按钮、时长输入框都换成深色那一套），同图片框、网页框的面板。
- 旧版一选中静音的影片框，就把它改成不静音（这一下还进撤销）；新版选中不写画板，发出的请求照旧版说不静音，做出来的影片一样。

## 新界面 AI 幻灯片的生成面板（#447 第三部分）

只选中一套还没有页的 AI 幻灯片时（放进去的便签之类不算页；有了图片或网页的页就没有面板），它下面出现「AI 幻灯片生成」面板：网页框那张卡片，提示词「描述你想生成的幻灯片，或将图片和网页放进幻灯片…」，最后一行右边是页数和「发送」（`ui/slides-pages.js`）。页数按钮写「页数 5 页」，按下在它上方打开列表：3 页、5 页、10 页、自定义，选中的打勾、字重一点；按一项、在别处按下或按 Esc 收起。选「自定义」时按钮旁多一个输入框，自动得到焦点、里面的数选中，直接写就替换。每次选中一套幻灯片，页数回到 5 页；发送中页数和输入框都不能动。

按「发送」后照网页框：存画板（没存好说「幻灯片尚未保存，未发送请求。」）、参考图存进画板资料（没有文件名的叫 slides-reference-N.png），再把旧版那段幻灯片请求（`src/agent-prompts.js`，新旧共用：页数、幻灯片的大小与留白、参考图、逐页写回这套幻灯片的做法）连同参考图交给 Agent 队列，附带页数，类型 ai_slides。自定义的页数四舍五入、收进 1 到 50，写不成数的算 1 页。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C06（Cowart 清单，幻灯片这一份） | 参考图、提示词；发送中不能再发也不能改页数；Enter 发送 | `tools/slides-panel.test.mjs`、原生 `slides-panel` 检查 |
| C29（Cowart 清单，面板这一半） | 页数菜单、自定义 1 到 50，页数和参考图进请求，目标是这套幻灯片；Agent 逐页写回由本机服务做（新旧共用） | `tools/slides-panel.test.mjs`、原生 `slides-panel` 检查（拦下两边交给 Agent 的请求逐项比较） |

与旧版的有意差异：
- 深色画板上面板跟着变深（页数按钮、列表、输入框都换成深色那一套），同另外几种面板。
- 页数列表开着时按 Esc 只收起列表，幻灯片还选着；旧版连幻灯片一起放掉，同模型列表（由用户在决策页确认）。

## 新界面的读屏与键盘（#498）

从画板按 Tab，第一站是平时看不见的「将焦点移至画布」（`ui/screen-reader.js`），停到它才出现在左上角；按 Enter 或空格选中阅读次序里的第一个对象、带进视野，键盘回到画板。选中一变，看不见的状态区就告诉读屏软件选了什么（编辑层 `engine/interaction/announcements.js` 给出种类、它自己的字和在 Tab 次序里第几个，界面按旧版的话说出来）；⌥R 再说一遍。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| I01 | 从画板 Tab 先到「将焦点移至画布」：左上角离左边 8、离上边 48，116×40，按钮的底色、字、圆角，键盘的焦点环悬停时也不收，悬停时浮出浅浅一层；Shift+Tab 回到页面本身、再 Tab 到主菜单；按 Enter 或空格选中第一个对象、焦点回画板；画板是空的也回画板；专注模式下也有；它出现时同一处的「返回内容」先让开。画板本身和书签卡片里的链接不是 Tab 的一站（同旧版；形状上的链接标记是，同旧版） | `tools/announcements.test.mjs`、`tools/ui-screen-reader.test.mjs`、`tools/renderer-external.test.mjs`、原生 `screen-reader` 检查（浅色深色读数和旧版相等）、原生 `toolbar` 检查 |
| I07 | 选中一个说「它自己的字, 名字. 第几 / 共几」（文本、便笺、形状上的字按段落分行，画框说名字，图片说替代文字，书签说标题、没有标题说地址，认识的网站说网站名、不认识的说地址），选中几个说「已选择 N 个形状」；移动、改字、清空选择都不说；状态区在第一次选中东西之后才有 | `tools/announcements.test.mjs`、`tools/ui-screen-reader.test.mjs`、原生 `screen-reader` 检查（32 个对象逐个 Tab 的说法和旧版相等） |
| I08 | ⌥R 在选中东西时把上一句再说一遍（状态区换新的，读屏软件会再读）；没选中时不管；快捷键对话框「辅助功能」一组有这一行 | `tools/announcements.test.mjs`、原生 `screen-reader` 检查 |

与旧版的有意差异（阶段 5 决策页）：
- 组合说「组合」；旧版说出没翻译的「tool.group」。
- 网页、影片不把地址当成它的字；旧版把整页源码的 data: 地址念出来。
- 画框里的对象不在 Tab 的次序里，不说位置；组合里的对象按组合内的位置说；旧版说「0 / 总数」。
- 刚画好的对象说一次，带位置；旧版先只说种类、再说一遍带位置。
- 专注模式下照样说；旧版专注模式里状态区没了，什么也不说。
- 快捷键对话框里这一行叫「重复播报」；旧版叫「重复形状」，说的不是它做的事。
- 空画板上按「将焦点移至画布」，焦点回画板；旧版落到页面本身，按键不归画板。

## 新界面左上的设置、画板菜单和图片结果（#446 第一部分）

主菜单按钮后面依次是「设置」、当前画板的名字（画板菜单）和「图片结果」，图标、提示字（按钮自己的 title）、宽窄（名字太长时截断加省略号）都同旧版；三个按钮打开的就是旧版那三块（`src/image-models/SettingsDialog.jsx`、`src/conversations/BoardPopover.jsx`、`src/conversations/ImageResultsDialog.jsx`，从旧编辑器里拆出来、两边共用，不再依赖 tldraw）。按钮由宿主放进界面的那一行（`src/new-editor/MenuExtras.jsx`，界面层只留一个位置 `menuExtras`），用公用零件 IconButton（新添了与名字不同的 title）。专注模式下和整行一起藏起来；窗口窄时快捷按钮挪到工具栏上方，这三个照旧留在左上，同旧版。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| H03（Cowart 清单）画板设置 | 「设置」打开同一个居中可拖动的设置浮层，位置、分类、模型列表、焦点同旧版；Esc 不关（旧版也不关），关闭按钮关掉后焦点回画板 | 原生 `host-menu` 检查（浅色深色读数和旧版相等） |
| H04–H07（Cowart 清单）画板菜单 | 名字按钮在它下面打开同一个画板列表：新建、切换、重命名、删除；切换、新建、删除当前画板前先等画板存好（同 `window.hiCanvasPrepareNavigation`），存不上不切换、在列表里显示原因；Esc 关掉后焦点回名字按钮 | 原生 `host-menu` 检查；切换前等保存见 `tools/new-editor-save-guard.test.mjs` |
| H29（Cowart 清单）图片结果 | 「图片结果」列出本画板生成过的图；「放入画板」把图放进画板：左上角在视野正中，宽不过 512、按比例高，放在最上面并选中，对话框关掉、焦点回按钮；图载不进来时在对话框里照旧版的字说 | `tools/new-editor-image-results.test.mjs`、`tools/selection-semantics.test.mjs`（按编号选中）、原生 `host-menu` 检查（两边本机服务存下的位置、大小、选中相同） |
| 键盘 | Tab 从主菜单起依次走过设置、画板名字、图片结果，再到可用的快捷按钮；焦点框同旧版 | 原生 `host-menu`、`toolbar` 检查（从画板起的 Tab 顺序不再跳过这三个） |

画板首页（没有画板时的空状态）本来就不经过编辑器，新旧一样；这几块面板的样式（`src/styles/models.css`、`conversations.css`）原本就只引用令牌，原样沿用。

## 新界面幻灯片的演示页（#447 第四部分）

选中一套 AI 幻灯片，工具条上「导出」后面是「演示幻灯片」（播放图标在左、字在右，没有页时也在），按下打开演示页（`ui/slides-show.js`）：铺满画板，顶上关闭、幻灯片名字（旧的英文默认名照旧版叫「AI 幻灯片」）、上一页、页数、下一页、「播放」；左边按顺序列出每一页，正在看的一页标出来，按一页就看那一页；中间按页自己的大小放到最大。页是画板上的那一页：图片照它的文件，网页由宿主从隔离内容页画出来（`renderer/slide-page.js`，新旧同一个内容通道），画板上改了跟着变。←、→ 翻页，空格下一页，到头不再翻；Esc 关掉。「播放」请浏览器全屏（不给全屏也照样只放这一页），黑底只放这一页，指针在画面上时顶上出现上一页、页数、下一页、「退出播放」；在页上没被网页自己接住的一下按下翻到下一页（网页里的按钮、链接、表单照常用，同旧版），Esc、「退出播放」或浏览器自己退出全屏都回到演示页。幻灯片被删了演示页就关上。

| 条目 | 新编辑器上的覆盖 | 守卫 |
| --- | --- | --- |
| C32（Cowart 清单） | 演示器显示当前页和总页数；缩略图跳页；←、→、空格翻页，Esc 退出，首末页不越界；空幻灯片 0 / 0、不能播放、中间一句提示；窄窗口顶条和列表变窄 | `tools/ui-slides-show.test.mjs`、`tools/slides-show.test.mjs`、`tools/ui-image-toolbar.test.mjs`、原生 `slides-show` 检查（浅色深色每一步每个零件的位置、颜色、字和旧版相等） |
| C33（Cowart 清单） | 播放请浏览器全屏，不给也照样放；在页上按下翻页，网页和图片都算；控制条上一页、→、退出播放；Esc 和浏览器退出全屏都回到演示页 | 原生 `slides-show` 检查（检查里在页面里接住全屏请求、不真的全屏） |

与旧版的有意差异：
- 深色画板上演示页跟着变深（DESIGN.md 的 ui-show 深色），旧版还是浅色的；播放时两种主题都是黑底，同旧版。
- 演示页是一个对话框：打开时键盘进到演示页里，Tab 在里面转，不跑到后面的画板上；关上时回到「演示幻灯片」按钮。旧版键盘留在原处，开着演示页时别的键还会作用到后面的画板上。
- 幻灯片被删（比如 Agent 或另一个窗口删的）时演示页关上；旧版只是收起，撤销删除后又冒出来。
- 打开演示页不写画板；旧版打开时先把这套幻灯片重新排一遍版。新编辑器每次改动幻灯片时就排好，平常两边一样；只有旧存档里从没排过的一套，新版看到的是它原来的摆法（页的先后两边相同）。

## 新编辑器正式应用接上打印（#531）

#212 的打印只在合成预览页能用；本单让正式应用的新编辑器（开发开关 `?editor=new`）也接上。打印端口从预览页目录挪到 `src/new-editor/print.js`，宿主 `src/new-editor/output.js` 把它交给编辑层，预览页改用这里的，只留一份。它的隐藏小页面是内容隔离检查里唯一写明的例外（用户 2026-12-07 在决策页选定，ADR 0022）：只在这个文件的 `createBrowserPrint` 里，不能跑脚本、不联网，只放画面。

| 编号 | 行为 | 测试 |
| --- | --- | --- |
| F31 | ⌘P 打印所选，没选就打印整页；始终浅色、不带画板底色的 SVG；不提交、不下载、不写剪贴板；空画板不能打印也不先渲染；关掉画板时隐藏页一起收掉 | `tools/new-editor-output.test.mjs`（含不另给打印机时用画板所在页面建隐藏页）、`tools/new-editor-print.test.mjs`、原生 `print` 检查（同一个端口文件） |
| 例外的边界 | 换文件、换函数、加脚本权限、换别的权限、srcdoc 填别的、页面放网址或脚本、页面不是固定字串，检查都报红 | `tools/content-isolation-guard.test.mjs` |

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 宿主把打印交给编辑层、关画板时收掉隐藏页（两处反向改动都变红）；默认打印机建在画板所在页面、权限不能跑脚本、交给系统打印后再收干净；检查的例外只认这一处、七种越界写法都报红；原生 `print` 检查用同一个端口文件，把系统打印换成只记录的替身，量纸面位置、像素和 PDF 页数。 | 用 `?editor=new` 打开一个画板，选一个对象按 ⌘P → 出现系统打印窗口，预览一页、白底、居中，只有这个对象；不选再按 → 整页；取消后画板不变；存为 PDF 打开，文字清晰；真实打印机出纸。 |

## 新编辑器的极简界面（#444）

用户 2026-12-07 在决策页定（#436 A）：另做一个极简界面，证明换一套界面只接编辑层的公开对象就能用，编辑层、渲染层和宿主的其他部分一行不改。它在 `ui/minimal/`：一条浮动在窗口底部正中的工具栏，选择、手形、画笔、矩形、箭头、文本、橡皮七个工具，一条分隔线，再是撤销、重做；没有菜单和面板。样子沿用默认工具栏的那一身（同一套零件和令牌）。只在开发版用地址参数打开：`?editor=new&ui=minimal`，不记住，下次不带参数就回到默认界面；正式应用里没有。

| 编号 | 行为 | 测试 |
| --- | --- | --- |
| 七个工具 | 名字带快捷键（箭头没有快捷键，同默认工具栏）；按下就是这个工具，几何工具的矩形亮「矩形」，换成别的形状时这条上没有亮的；跟画板的浅色深色 | `tools/ui-minimal.test.mjs` |
| 撤销、重做 | 没东西可做时变灰，改过以后撤销亮，撤销后重做亮 | `tools/ui-minimal.test.mjs` |
| 只接公开接口 | `ui/minimal/` 在界面层里只能用零件入口 `ui/kit/index.js` 和文字表 `ui/text.js`，碰默认界面的任何文件检查都报红；`src/` 只能经它的入口和样式进来 | `tools/ui-boundary.test.mjs` |
| 开关 | 只有地址里写 `?ui=minimal` 才用；页面把地址换成画板地址之前就读好 | `tools/ui-minimal.test.mjs` |

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 上面四条测试；另在离屏 Electron 里用开发版打开新编辑器加 `?ui=minimal`（浅色、深色各一遍）：页面上没有默认界面，只有这条工具栏；按矩形后拖一下画出一个矩形，撤销后画板少了它、撤销变灰，重做后又回来；工具亮哪个、撤销重做灰不灰都跟着变；指针移上去有浅底和带快捷键的提示。 | 开发版地址加 `?editor=new&ui=minimal` 打开一个画板 → 底部正中只有一条九个按钮的工具栏，没有菜单和面板；按画笔画一笔 → 撤销亮，按撤销 → 那一笔没了、重做亮；去掉 `&ui=minimal` 再打开 → 回到完整的默认界面。 |

## 新编辑器的界面语言：打通（#537，规格 #536）

用户 2026-12-07 定（#434）：整个应用支持简体中文和英文，第一次打开跟电脑，主菜单「语言」可改并记住；全部做完才放出切换。这一单只打通路，正式用的版本照旧全是中文。

- 界面语言是编辑层的一项偏好（`language`：`zh-cn` 或 `en`），和主题一样不进画板、不进撤销。
- 宿主决定从哪个语言开始：
  - 放出以后，记录里是简体中文或英文就照用（旧版给每条记录写的 `zh-cn` 因此保留）；
  - 否则看电脑的第一个语言，任何一种中文用简体中文，其他用英文。
  - 放出以前一律简体中文，也不写记录。
- 页面根元素的语言标记跟着界面语言。
- 开发版地址加 `?lang=en`，这一次用英文预览；不记住。
- 界面层的字分成两张表，中文原文一张、英文一张，部件按界面语言取。这一单写完了底部工具栏（含全部工具名）的英文，其余部件的英文由 #538 补齐（见下一节）。
- 两项检查（`tools/check-language.mjs`）：
  - 给人看的中文只许在文字表、写明的例外和「还没做」名单里，新写一句就报红；
  - 英文表和中文表一一对应。
  - 「还没做」名单里每一行都要还有中文，做完就得拿掉；名单为空才放出（#548）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/new-editor-language.test.mjs`：防老用户被换成英文、繁体中文系统得到英文、预览的英文被记住、放出前就跟电脑；页面标记跟着变、停下放回。`tools/canvas-preferences.test.mjs`：语言只收两种值，不进画板。`tools/ui-toolbar.test.mjs`：英文下工具栏没有一个中文字，名字、提示、快捷键对应，换回中文照旧。`tools/language-check.test.mjs`：缺一句英文、多一句、填的值对不上、表外新写中文、名单里留着做完的行，都报红。中文的工具栏真机对照检查照旧全等。 | 开发版地址加 `?editor=new&lang=en` 打开一个画板 → 底部工具栏的名字和指针移上去的提示是英文；其余地方暂时仍是中文。去掉 `&lang=en` 刷新 → 全是中文。 |

## 新编辑器的界面语言：新界面其余部件的英文（#538，规格 #536）

界面层（新界面）全部部件都有英文：主菜单（「语言」一行在 #548）、偏好、键盘快捷方式、右键菜单、左上快捷按钮和操作面板、左下导航和小地图、左上的「返回内容」和「退出手写笔模式」、样式面板（含 AI 框尺寸）、图片/视频/网页/影片/幻灯片工具条和导出菜单、按标注修改、创建嵌入、编辑链接、替代文本、四种 AI 生成面板、幻灯片演示、读屏状态区、专注模式、极简界面。正式用的版本照旧全是中文，切换在全部做完以后放出（#548）。

- 英文的叫法照旧版英文界面和功能清单的功能名，同一个东西各处叫法一样（块箭头在工具栏、样式面板、读屏里都叫 Block Arrow）；句子整句写，要填的数（第几页、几秒、几个形状、缩放和不透明度的百分比）是占位，不拼字；在线资源的网址按英文的列举习惯连起来。
- 样子不动：中文下每个部件的字和位置和以前一样，旧版对照检查照旧全等。
- 界面层里只有界面语言的入口能直接读两张文字表，其他文件都经它按当前语言取（基础检查强制），所以不会再有部件漏在中文里。
- 宿主（左上的设置、画板菜单、提示条）、画板上的字、编辑层的提示、服务端和桌面外壳的英文在后面几单（#539–#547）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 每个部件的测试都在英文下画一遍：导航、快捷按钮、样式面板（画笔、文字、箭头、几何）、AI 框尺寸、图片工具条（含裁剪和替代文本）、视频/网页/影片/幻灯片工具条和导出按钮、幻灯片演示（新版建的幻灯片默认名在英文下也是 AI Slides）、读屏、整套界面和专注模式、极简界面、主菜单按钮、键盘快捷方式的七组、创建嵌入、编辑链接、四种 AI 面板——防英文下漏出中文字、关键名字不是对应的英文。`tools/language-check.test.mjs`：英文表里每一句、填上值以后都没有中文。`tools/ui-boundary.test.mjs`：部件直接读文字表就报红。另在离屏 Electron 里用开发版加 `?lang=en` 把 22 个部件的对照步骤走一遍（菜单、子菜单、对话框、工具条、导出菜单都打开过），每一步后找页面上的中文：界面层没有；还在中文的是宿主的按钮和提示条（#540）、渲染层的小地图名字和文字格式条（#545）、画框的名字（画板数据，#547），已记到各单。AI 图片和网页面板、幻灯片演示、编辑链接的步骤按中文读数，英文下走到一半停下，这几处靠上面的部件测试。右键菜单、主菜单和偏好的各行、对话框画在页面的浮层里，测试画不出来，只在这次离屏巡检里走过；留成固定的英文真机巡检记在 #548（放出语言切换前）。中文的全部真机对照检查照旧全等。 | 开发版地址加 `?editor=new&lang=en` 打开一个画板 → 左上菜单、快捷按钮、右边样式面板、底部工具栏、左下导航全是英文；打开主菜单的每个子菜单、右键菜单、从主菜单打开的键盘快捷方式、选一张图片看工具条和替代文本、选一个 AI 图片框看面板 → 都是英文，没有中文字；去掉 `&lang=en` 刷新 → 全部回到中文、样子和以前一样。 |

## 新编辑器的界面语言：宿主和提示条的英文（#540，规格 #536）

新编辑器宿主里给人看的字都有英文：
- 画板打开中和打不开、上次出错的外框；
- 左上的设置、画板菜单和图片结果按钮；
- 提示条（含「关闭」），以及交给 Agent 的请求进度；
- 按标注修改的提示；
- 保存失败和重试、冲突时先备份再加载的说明和两个按钮、离开前等保存；
- 图片和视频拖入粘贴的说明，剪贴板和粘贴 Excalidraw 的说明；
- 导出、打印、扁平化和生图请求的出错说明。

正式用的版本照旧全是中文，切换在全部做完以后放出（#548）。

- 宿主（新编辑器宿主、画板首页、设置、图片结果、模型设置）共用一张两种语言的文字表；这一单写完新编辑器宿主的部分，其余在 #541。
- 出错和提示只带「哪一句＋要填的值」，到显示的地方才按当时的界面语言写成句子：
  - 已经显示着的提示条、保存失败的说明、冲突的说明，换语言时就地换，剩下的时间照旧；
  - 经过编辑层的出错和粘贴说明也带着这两样，所以一样按语言说；
  - 新界面里显示宿主出错的地方（AI 生成面板、导出菜单、模型列表）由宿主按界面语言说，界面层自己不认宿主的表。
  - 切换画板、关窗口前没存上时，桌面外壳和画板菜单直接读出错的字：宿主在拒绝的那一刻按当时的界面语言写好。
- 以前接在一起的句子改成整句加占位：
  - 中文照旧用顿号、分号连；
  - 英文按英文的列举习惯用逗号和 and 连，别人给的原因没有句号就补上。
- 只有程序有毛病才会出的错，统一显示「这一步没做成（代码）」，详细说明写进窗口的日志：
  - 共 17 处，以前各是一句中文的内部说明（如「扁平化渲染回执无效」）；
  - 代码是 clipboard-text、html-sanitizer、html-sanitizer-context、iframe-parser、iframe-parser-context、copy-image-result、flatten-setup、flatten-count、flatten-render、flatten-svg、flatten-receipt、media-import-token、svg-prepared、output-detached、output-attached；
  - 另有两处（svg-preview、video-preview）只在开发用的预览页上会出现。
- 除此以外，中文和以前一字不差（旧版对照、旧测试照旧全等）。
- 英文里的叫法照新界面：图片叫 image，按标注修改叫 Edit by Annotations。
- 宿主给出的每一句的名字都要在中英两张表里、表里每一句都要有地方用，测试强制（写错一个名字就报红）。
- 本机服务和编辑层自己说的原因还是中文，按语言说在 #542–#544；交给生图模型和 Agent 的提示词是写给 AI 看的，不跟界面语言。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/app-language.test.mjs`：出错按语言写出、套着的那句也跟着；程序毛病的统一说法；本机服务没回应和拒绝的说法；剪贴板出错、粘贴 Excalidraw 的说明和存不上的出错经过编辑层还能按语言说；每一句的名字都在两张表里（故意写错一个会报红）；指到一组或对象自带的东西不会出怪字——防英文下漏出中文、换语言后还是旧的。`tools/generation-panel.test.mjs`：模型列表读不到时，英文下的说明是英文、中文一字不差。`tools/new-editor-save-guard.test.mjs`：切换画板前没存上的说明在英文下是英文。`tools/new-editor-toasts.test.mjs`：换语言时提示条就地换、不重新计时。`tools/persistenceFeedback.test.mjs`：英文下没存的几样用逗号和 and 连。`tools/new-editor-conflict-backup.test.mjs`：冲突说明和按钮在英文下、换语言时就地换、按钮能不能按不变。`tools/new-editor-request-feedback.test.mjs`、`tools/annotation-send.test.mjs`、`tools/external-clipboard.test.mjs`、`tools/bookmark-media-client.test.mjs`：每种提示英文一句、中文一字不差。`tools/language-check.test.mjs`：两张表对得上、宿主写新中文报红。 | 开发版地址加 `?editor=new&lang=en` 打开一个画板 → 左上的设置、画板、图片结果按钮是英文；关掉本机服务再画一笔 → 保存失败的说明和按钮是英文。去掉 `&lang=en` 刷新 → 全是中文、和以前一样。 |

## 新编辑器的界面语言：英文排版真机检查（#539，规格 #536）

英文字比中文长。新加一项本机真机检查 english-layout（分 6 份同时跑），在英文下把新界面走一遍，确认字没有被截掉、没有挤出框：
- 21 个部件各按它旧版对照检查的同一套步骤走一遍，外加底部工具栏，都在正常窗口大小；
- 四种窄窗口（宽 1000、820、620、560，各在界面换排法的宽度往下一点：快捷键两栏、演示和小地图、紧凑工具栏和影片播放条、导航），各用一张什么都有的画板（形状、图片、视频、网页、影片、幻灯片）：
  - 全选，打开每个会弹出东西的按钮和它的子菜单；
  - 再逐个选中每种东西、拉到眼前，打开它工具条上会弹出东西的按钮，再打开它的右键菜单；
  - 最后演示幻灯片，打开键盘快捷方式。
- 走步骤时按中文找按钮的地方，自动换成英文表里对应的那句（只换整句，别的句子里碰巧有的词不换）。
- 测试画板上自动起的名字也是英文（幻灯片叫 AI Slides），同英文下新建的画板。

每一步之后看整页，下面这些报红：
- 字被框裁掉，或跑出自己的框、跑出窗口（能滚动的地方不算）；
- 按钮被挤出窗口，或挤出它所在的面板；
- 输入框和多行框的占位字放不下；
- 英文下还露着任何一个中文字，包括只给读屏念的字和读屏念的名字（画板上用户自己的内容不算）。还没写英文的地方只记下、不报红，各由一张工单收回：
  - 画板首页、设置、图片结果、模型设置、画板菜单（#541）；
  - 渲染层的文字格式条和内容通道的出错（#545）。

每次开始前先在页面上放几样故意出错的东西（裁掉的字、跑出框的字、挤出窗口的按钮、挤出面板的按钮、一个中文词），扫描少认出一样就报红，防止检查自己失灵却照样通过。

新出现的字截一张图，选中东西、右键菜单、演示、快捷方式这几步总截一张，出问题时另截一张。图存在运行处的 `.scratch/english-layout-check-<几>-of-6/shots/`，最后的验收页拿它给用户看。

浅色深色轮流：部件按顺序一个浅色、一个深色，窄窗口也是。字的宽窄不随颜色变，而且中文的旧版对照检查已经逐个部件核对过浅色深色的位置和大小一样，所以每个部件不再两种颜色各走一遍，省一半时间；两种颜色都走到了。

这次查出并修好三处，中文的样子不变：
- 网页和影片的工具条靠着窗口右边时，按「导出」变成「正在导出」后工具条变宽，但没重新摆，最右的按钮被挤出窗口 3 像素（英文的字更长才显出来，中文靠得够近也会）。现在工具条大小一变，在窗口画出来之前就重新摆好。
- 窗口窄得放不下带字的整条工具条时（英文的网页工具条在窗口窄于约 640 时），带字的按钮只留图标、各一个按钮宽，名字仍在提示里、读屏照念；窗口够宽了字再回来。以前会伸出窗口左边。
- 样式面板里英文的「Arrowheads」那一排比面板宽，箭头一端的按钮挤出面板 1 像素多。现在面板宽 ui-style-panel 起、字更宽时随字变宽，颜色和各排按钮放在中间、左右留白一样；AI 框的宽面板照旧靠左。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 真机检查 english-layout-1 到 6 在本机全部通过。故意把底部工具栏的「Annotate」改成一长句英文，检查报红 25 处（按钮挤出窗口）——防英文太长没人发现。故意关掉「按钮挤出面板」这一条，开场的探针报红——防检查失灵照样通过。`tools/english-words.test.mjs`：长的先换、带编号的句子也换、只换整句、转义引号里的也换、换进去的英文在三种引号里都还是原字，暂缓的地方和句子写得对——防英文下步骤找不到按钮或把检查脚本换坏。`tools/ci-split.test.mjs`：六份合起来正好每个部件和每种窄窗口各走一遍，用时登记齐——防漏走、重走。中文的旧版对照检查 style-panel、page-toolbar、image-toolbar、video-toolbar、slides-toolbar、link-dialog、embed-dialog、navigation 照旧通过——防修英文时中文的样子变了。 | 开发版地址加 `?editor=new&lang=en` 打开一个画板，画一个箭头 → 右上样式面板的「Arrowheads」一排完整，两个按钮都在面板里，颜色和各排居中、左右留白一样。去掉 `&lang=en` 刷新再画一个箭头 → 样式面板和以前一样宽、一样的位置。英文下把窗口拉窄到 600 左右，选中一个生成的网页 → 工具条只剩四个图标、整条在窗口里，指上去有名字；拉宽 → 字回来。把网页拖到窗口最右边、选中、点导出 → 导出过程中工具条整条都在窗口里。 |

## 新编辑器的界面语言：首页、画板菜单、设置和图片结果的英文（#541，规格 #536）

画板首页、画板菜单（列表、每块画板的操作、重命名、删除确认、新建）、设置（生图模型列表和选择、添加和编辑模型的表单、AI 接入）、图片结果，在英文下全是英文；这些地方的出错也按界面语言说，本机服务自己的说法照原样（#544 再改）。
- 英文下没起名字新建的画板叫「New Board」，中文下照旧叫「新画板」；已有画板的名字不改。
- 宿主向本机服务的请求共用一处：连不上、回答读不出时都说清楚是哪种，不再露出浏览器自带的英文报错；读不出的回答不带状态码，免得 404 页面被当成画板已删除。
- 旧编辑器专用的几处字（拖动工具栏、影片风格、网页草稿合并的出错等）也收进文字表，旧编辑器照旧显示同样的中文。
- 还没做的：第一次打开时服务起的画板名「我的画板」和模型表单的校验说明（必须 https、地址格式、要重新填密钥）是本机服务说的，要等服务知道请求的语言（#544）；通过 MCP 没给名字新建的画板叫什么，MCP 不带界面语言，放到阶段 5 的决策页请用户定；AI 接入里桌面应用自己说的话和要复制给 AI 的那句话由桌面外壳写（#546）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/host-dialogs-english.test.mjs`：首页、画板菜单（列表、新建）、画板的操作菜单、图片结果、模型选择、添加和编辑模型的表单、AI 接入（有没有桌面应用两种）在英文下画出来没有一个中文字、中文下照旧是中文——防漏翻；把一个按钮的字改回中文，测试报红。没起名字的新画板按语言起名、起了名字照用——防英文下新建出中文名。连不上、读不出、服务拒绝、服务没说原因四种出错的说法——防露出浏览器英文报错、防 404 页面被当成画板已删除。`tools/app-language.test.mjs`：宿主用的每一句都在中英两张表里、表里每一句都有地方用。基础检查：这几个文件夹里不许再出现写死的中文。真机检查 english-layout 新加「宿主对话框」一项，英文下逐个打开上面这些状态，没有中文、没有挤出；host-menu 也不再暂缓。中文的旧版对照检查 host-menu 照旧通过——防中文样子变。 | 开发版地址加 `?editor=new&lang=en` 打开画板 → 左上设置：两个标签、模型列表、添加模型的表单（换成 Gemini 看说明）、AI 接入都是英文；画板菜单：列表、「…」里的 Rename 和 Delete Board、删除确认、新建都是英文；不填名字点 Create Board → 新画板叫 New Board。去掉 `&lang=en` 刷新 → 这些地方和以前一字不差。 |

## 新编辑器的界面语言：编辑层的出错和提示的英文（#542，规格 #536）

编辑层（新编辑器里管画板编辑、撤销、交互和保存的那一层）说的出错和提示，在英文下是英文：撤销重做被拒、和别人的改动冲突、正忙、超过上限、书签、扁平化、导出复制打印、按标注修改、裁剪、替代文字、替换图片视频、编辑链接、幻灯片、文字编辑，以及「临时文件没清理干净」的提示。中文和以前一字不差。
- 编辑层的句子写在编辑层自己的两张表里，出错只带「哪一句＋要填的值」；宿主和界面层显示时交给编辑层的说法入口，按当时的界面语言写成句子，套在里面的别层的话也照这样说（ADR 0024）。读出错原文的地方（本机服务、日志、旧版）照旧拿到中文。
- 只有程序有毛病才会出的错（共 91 处，比如宿主传了不该传的值），统一显示「这一步没做成（代码）」，代码说是哪一部分（output、flatten、theme、input、view 等），详细的英文写进窗口日志。主题、偏好以前用顿号列出可选值的说明也归这一类：值只来自界面的固定菜单，人选不出别的。分法的清单记在工单 #542。
- 在应用里新画的 AI 图片框、网页框、影片框、幻灯片（含按标注修改放的新幻灯片），按画它那一刻的界面语言起名（英文是 AI Image、AI Web Page、AI Film、AI Slides），画好以后不跟着变。经 MCP 预留的框照旧中文，等决策页定。
- 还没做的：编辑层的命令、剪贴板和对传入内容的检查里剩下的中文（#543）；本机服务说的原因（#544）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/engine-language.test.mjs`：撤销被拒的说明中文一字不差、英文是英文，套着的那句也是英文；套着宿主出错（本机服务没回应）的冲突说明、套着扁平化取消的清理提示按同一种语言说；交互层记下的上次出错（撤销时对象已被别人改过）由宿主按语言说；程序毛病统一一句带代码、详细英文进日志，表里没有的句名也说这一句、不漏出中文；新画的四种 AI 框按当时的语言起名、画好不跟着变；编辑链接没做成时界面里那句按语言说，有没有宿主给说法都一样——防英文下漏出中文、防换语言后还是旧的。`tools/language-check.test.mjs`：编辑层两张表的句名和要填的值对得上，编辑层里已做的部分出现中文就报红。原有 26 个测试文件改成核对程序毛病的英文详情，其余断言照旧全过——防改说法时改坏了行为。 | 开发版把界面语言换成英文（设置里的语言）→ 画一个 AI 图片框，名字是 AI Image；换回中文再画一个，叫 AI 图片，前一个仍是 AI Image。英文下选中一张图片，点替代文字，粘贴超过 10000 字 → 出错说明是 Alt text can’t be longer than 10000 characters.。中文下重复 → 是「替代文字不能超过 10000 字。」，和以前一字不差。 |

## 新编辑器的界面语言：编辑层的命令、剪贴板和检查的英文（#543，规格 #536）

编辑层的命令（画形状、排版、层级、旋转、缩放、画框、组合、锁定、删除、图片视频、替代文字、链接、书签、嵌入、扁平化、预留生图框）、内部剪贴板和外部粘贴、以及对窗口发来内容的检查，出错时在英文下说英文。中文和以前一字不差。
- 句子写在编辑层的两张表里，出错只带「哪一句＋要填的值」，显示的地方按界面语言说（ADR 0024）。本机服务把这些出错原样回给 Agent，回的仍是中文。
- 这些出错人在界面里、Agent 经本机服务都碰得到，所以全部写成句子，没有一处改成「这一步没做成」。分法记在工单 #543。
- 编辑层交给调用方的「选中对象能做的事」（复制、剪切、粘贴、导出、对齐、分布、旋转、微移、组合、锁定、画框适配等 49 个）的名字按界面语言说；屏幕上的菜单用界面层自己的字，看起来没有变化。
- 内部剪贴板内容无法序列化时，以前显示浏览器的英文原话，现在说「剪贴板内容不是有效数据。」（英文 The copied content isn’t valid data.）。
- 经 MCP 预留的生图框照旧叫「AI 图片」，等 #547 定。
- 还没做的：本机服务说的原因（#544）、渲染层和内容通道（#545）、桌面外壳（#546）、旧界面的其余部分（#547）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/engine-commands-language.test.mjs`：未知操作、批量上限、形状编号已用、找不到形状或记录；层级、旋转、画框留白、位移；图片、替代文字长度；预留生图框每行数量、框名仍是「AI 图片」；网址、链接；内部剪贴板封装、外部内容多余字段、外部文字结构；窗口发来的前置条件；视频、书签、嵌入来源、扁平化；画板快照、媒体放置、粘贴变书签的提示——每类中文和原话一字不差、英文是英文；选中对象能做的事的名字中英各一遍——防英文下漏出中文、防改说法时改坏中文。`tools/language-check.test.mjs`：编辑层已不在待做名单，编辑层里再写中文就报红；两张表的句名和要填的值对得上。其余测试全过——防改说法时改坏了行为。 | 开发版把界面语言换成英文 → 在别处复制一段嵌入代码 `<iframe src="https://example.com/"></iframe>`，粘贴到画板 → 放进来的是书签，提示是 This address was added as a bookmark; only supported HTTPS services can be embedded.。换回中文重复 → 提示是「此网址已作为书签插入；只有支持的 HTTPS 服务可以嵌入。」，和以前一字不差。 |


## 新编辑器的界面语言：画板上渲染出来的字和内容通道的英文（#545，规格 #536）

渲染层（把画板画出来的那一层）和内容通道（网页、影片、幻灯片在隔离页里运行的那条通道）给人看的字，在英文下是英文：读屏念的名字（画布文字、画框标题、形状链接、小地图、打开链接）、文字格式条的按钮和提示、影片播放条和它显示的出错、网页框的占位和加载出错、幻灯片页的提示、生成状态的字、导出和截图的出错、影片导出各步骤的超时。中文和以前一字不差。
- 两层的句子各在自己的两张表里，出错只带「哪一句＋要填的值」，宿主显示时交给那一层的说法入口按语言写成句子（ADR 0024）。读出错原文的地方（日志、旧版）照旧拿到中文。
- 切换界面语言时，画板上这些字当场换，不重新打开画板、不重画内容。
- 隔离页那边传回来的话仍是原来的中文句子（通道消息格式不变，安全检查不用改），画板这边认出是哪一句再按语言说；网页自己说的话照原样显示。
- 只有程序有毛病才会出的错统一说「这一步没做成（哪一部分）」（camera、overlays、output、theme、content-host 等），详细英文进日志。
- 两处排版用的字符表（成对括号、中文标点）不是给人看的字，列为例外。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/renderer-language.test.mjs`：渲染层的出错消息照旧中文、显示时按语言说，要填的数量单复数对，套着的出错同一种语言；程序毛病一句带部分名、英文细节留着；隔离页传回的中文句子认得出是哪一句、程序毛病认得出是哪一部分、网页自己的话照原样；内容通道每一句都不带要填的值、隔着通道都认得回来；应用把渲染层和内容通道的出错交给它们的表；影片播放条的名字和出错跟着语言、英文画出来没有中文；格式条六种格式两种语言都有名字；小地图换语言不重新挂载、只认中文和英文——防英文下漏出中文、防换语言后还是旧的。`tools/language-check.test.mjs`：两层的四张表句名和要填的值对得上，两层出现中文就报红。英文画面真机检查不再放过文字格式条和读屏名字。原有约 20 个测试文件改成核对哪一部分和英文细节，其余断言照旧全过——防改说法时改坏了行为。 | 开发版把界面语言换成英文 → 双击一段文字进入编辑、选中几个字，鼠标停在格式条的按钮上 → 提示是 Bold (⌘B)、Italic (⌘I) 等英文；不退出编辑，在设置里换回中文 → 提示当场变成「粗体（⌘B）」。英文下鼠标停在影片框下方播放条的播放按钮上 → 是 Play Film。英文下新建一个 AI 网页框让它加载 → 加载中的占位是 Loading…。中文下以上各处和以前一字不差。 |

## 新编辑器的界面语言：桌面外壳的英文（#546，规格 #536）

桌面应用外壳给人看的字在英文下是英文：菜单（hiCanvas、编辑、视图、窗口四组）、许可声明窗口的标题和页面、Skill 的选目录框和「保留还是备份并更新」询问框、打不开时的出错框、设置「AI 接入」里外壳给的状态说明、复制给 AI 的接入指令。中文和以前一字不差。
- 页面换语言马上告诉外壳，菜单当场重建；开着的许可声明窗口就地换页，不抢到前面，正在看运行环境许可时不跳回。
- 外壳打开时：页面告诉过它的语言（放出后记住），没告诉过按电脑首选语言，任何一种中文是简体中文、别的是英文，和页面同一条规则（测试逐例比对）。页面在桌面应用里也按外壳给的电脑首选语言开始。放出开关和页面的是同一个（#548）。
- 旧编辑器永远是中文，打开时告诉外壳。
- 「关于 hiCanvas」是系统自带的面板，菜单项名字跟着语言，面板里的字由 macOS 按系统语言显示。
- mcp/ 启动出错（本机服务起不来）仍是中文：规格定的例外。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/desktop-language.test.mjs`：英文菜单没有中文、两种语言的菜单项一样；外壳开始语言的规则和页面逐例一致、放出开关是同一个；桌面里页面用外壳给的电脑语言；换了才重建菜单且主进程接上了；放出后记住、放出前不记；选目录框、状态说明、改过的 Skill 询问框、复制的接入指令按语言说；出错按语言说、表里没有的不漏中文、给错语言说「这一步没做成」；声明窗口按语言开页、换语言就地换不抢前面；页面只在语言变时告诉外壳（平移视角不发）、外壳拒绝不影响页面——防英文下漏中文、防菜单不跟着换、防每帧都发消息。`tools/third-party-notices.test.mjs`：英文声明页列的和中文一样、字是英文、少了它算声明不全。`tools/skill-install.test.mjs`：改过的 Skill 更新时先问、选备份并更新就更新——防询问框又弹不出来。`tools/language-check.test.mjs`：外壳的两张表对得上，desktop/ 再写中文就报红。 | 放出（#548）后在英文的 Mac 上第一次打开桌面应用 → 菜单是 hiCanvas / Edit / View / Window，页面也是英文。主菜单 → Language → 简体中文 → 菜单马上变中文；再换回 English → 菜单马上变英文。打开「Third-Party Notices…」后换语言 → 窗口里的页换成那种语言，窗口不跳到前面。设置 → AI Access：状态说明是英文；点「Copy Setup Instruction」→ 粘贴出来的是英文的接入指令。退出再打开 → 菜单直接是上次的语言。（放出前开发版可用 `?editor=new&lang=en` 预览，菜单跟着变英文，下次打开回到中文。） |

## 新编辑器的界面语言：导出和影片的字（#547，规格 #536）

英文界面里导出的幻灯片网页是英文的：网页的语言标记、Play.html 的上一页、下一页和翻页控制、没起名字的幻灯片导出的文件夹名（AI Slides）。导出影片的出错在英文下是英文。中文和以前一字不差。
- 按导出那一刻的界面语言写；已经导出的文件不改。
- 起了名字的幻灯片照名字导出，名字是旧默认名「AI Slides」的也照名字。
- 旧编辑器永远是中文，导出的也是中文。
- 写给 AI 看的影片提示词照旧中文：规格定的例外。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/export-language.test.mjs`：中文 Play.html 和图片页与改前的哈希一致（防中文被改动）；英文的 lang 和三个按钮名、全文无中文（防英文漏中文）；没名字的幻灯片按导出时语言叫文件夹、起了名字的照名字（防改写已有名字）；影片出错中文原句照旧、英文对得上，时长和尺寸是「这一步没做成」；影片风格名两种语言、和编号一一对应。`tools/film-panel.test.mjs`：给 Agent 的影片提示词逐行一字不差（防搬家时改了提示词）。`tools/language-check.test.mjs`：src/ 顶层新写一句中文就报红。 | 英文界面里，选一个没起名字的 AI 幻灯片 → 导出为 HTML → 文件夹叫 AI Slides，打开 Play.html，指针停在翻页按钮上读屏是 Previous Page / Next Page；换回简体中文再导出 → 文件夹叫「AI 幻灯片」，按钮是上一页 / 下一页。英文界面里在不支持 H.264 编码的浏览器导出影片 → 出错是英文。 |

## 新编辑器的界面语言：本机服务的出错说明（#544，规格 #536）

本机服务（画板服务）给人看的话，在新编辑器用英文时是英文：拒收请求的说明（画板版本冲突、画板名称、资源和导入、剪贴板、离线导出、书签网址、Agent 请求）、意外故障的固定说明、SVG 净化时拿掉了什么和拒收原因、设置里模型表单的校验说明、交生图任务时被拒的原因（没选模型等）。中文和以前一字不差。
- 新编辑器的每个请求带上界面语言（请求头 `x-hicanvas-language`），服务按它说；MCP 和旧版不带，照旧拿到原来的中文。状态码、代码和答复的形状都不变（书签照旧 `{error:{code,message}}`）。
- 服务的句子在它自己的两张表里，出错带「哪一句＋要填的值」，在写答复时按请求的语言写成句子；编辑层的出错交给编辑层的说法入口（ADR 0024）。
- 存下来的生图失败原因和 Agent 投递说明照旧存中文，读出来时按请求的语言说（现在读它们的只有不带语言的 MCP）。AI 图片框生成失败时框上显示的原因写在画板数据里，仍是中文（画板数据不随语言），等渲染层接上。
- 第一次打开时自动建的第一块画板按页面的语言起名（英文 My Board）；MCP 新建画板没给名字时仍叫「新画板」，怎么起名留给决策页。
- 交给 Agent 和生图模型的提示词、新画板的内部页名不随界面语言，列为例外。Gist 加载页服务这边已按请求语言出，渲染层登记它时还没带语言（后续）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `server/service-language.test.mjs`：同一个被拒的请求带英文请求头说英文、不带说原来的中文，状态、代码和版本号不变；编辑层的拒收（撤销没有可撤的）交给编辑层的表；不带语言的调用方拿到的说明逐字和原来一样；意外故障只说固定的一句；SVG 拿掉的东西和拒收原因按语言说；模型表单的校验和字段名按语言说；存下的生图失败原因读成英文、存的和画板里的仍是中文、怎么说不随答复出去；第一块画板英文叫 My Board、起好后不再随语言变，MCP 不带语言仍叫新画板；书签照旧 `{error:{code,message}}`；服务用到的每一句两张表都有、万一缺了也说出名字而不是空着、英文表里没有中文——防 MCP 和旧版的说明被改、防英文下漏出中文、防说法名字写错掉回中文。`tools/service-language.test.mjs`：页面没说语言时请求不带语言头，新编辑器说了以后宿主、通道和上传都带上；新编辑器通道碰到服务拒绝，提示条的话是英文、中文下一字不差。`tools/language-check.test.mjs`：服务的两张表句名和要填的值对得上，server/ 出现表外中文就报红。英文画面真机检查不再放过服务说的话，两个场景模拟的服务回话按请求的语言答（旧版照旧中文）。 | 开发版把界面语言换成英文 → 在设置 → 生图模型里添加一个模型，地址填 `http://example.com/v1` 保存 → 提示「Use HTTPS for a remote API; a local one can use HTTP.」；名称留空保存 → 提示「Name can’t be empty or longer than 80 characters.」。英文下没选模型时在 AI 图片框里点生成 → 提示条是「Add and choose an image model in Settings first.」。换回中文重复一遍 → 和以前一字不差。用 MCP 读画板、提交过期版本 → 说明仍是中文。 |

## 新编辑器的界面语言：图片框上生图失败的原因（#547，规格 #536）

AI 图片框生图失败时框上那句原因，英文下是英文，换回中文当场换回中文原句，一字不差。
- 本机服务在框上留中文原句，再加上「怎么说」；新编辑器按当时的界面语言说。
- 以前存下的只有一句中文，照原样显示，不改写已有画板。
- 旧版和 MCP 照旧读框上的中文原句。
- Agent 交回来的失败说明是 Agent 自己的话，照原样显示（规格 #536 不翻）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `server/service-language.test.mjs`：生图失败后框上仍是中文原句，同时带着怎么说，按它说出来的英文、中文和读任务时说的一字不差——防旧版和 MCP 读到的变了、防英文说错。`tools/renderer-language.test.mjs`：英文下由宿主说成英文、中文下是原句；只存了一句中文的旧框照原样；宿主没给说法或说不出来时显示存的那句，不留空——防旧画板显示不出原因。英文排版真机检查的待做名单清空，英文画面里再有中文就报红。 | 英文界面里用一个填了假地址的生图模型在 AI 图片框里生成 → 框上写 Generation failed，下面一句英文原因 → 主菜单换回简体中文 → 原因当场是中文。 |

## 新编辑器的界面语言：嵌入的 Gist 加载字（#571，规格 #536）

嵌入的 GitHub Gist 加载时和加载失败时那句话，英文下是「Loading the Gist…」「The Gist couldn’t be loaded.」，中文一字不差。
- 按加载那一刻的界面语言；已嵌着的换语言不重新加载，下次加载按新语言。
- Gist 页标上它的语言（读屏按那种语言读）。
- 旧版不带语言，照旧中文。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/content-host-client.test.mjs`：英文下登记和释放 Gist 都带着 en，不给语言时不带——防英文下仍拿到中文页。`server/content-gist.test.mjs`：英文 Gist 页的语言标记、加载字、失败字是英文且没有中文，中文一字不差，不说语言（旧版）照旧中文；两种语言的安全策略哈希都对得上它的启动代码——防英文页的启动代码被浏览器拦下。 | 英文界面里创建嵌入 → GitHub Gist → 贴一个 Gist 地址 → 加载时那一瞬间写 Loading the Gist…；断网再贴一个 → 写 The Gist couldn’t be loaded.。 |

## 新编辑器的界面语言：放出切换（#548，规格 #536）

用户 2026-12-07 定（#434）：整个应用支持简体中文和英文，第一次打开跟电脑，主菜单「语言」可改并记住；全部做完才放出。这一单放出，覆盖 H27。
- 主菜单最下面一组照旧版加上「语言」（在「偏好」和「键盘快捷方式」之间），子菜单只有「简体中文」和「English」，每项用它自己的文字写、不随界面语言，读屏也按那种语言读；当前那项打勾。
- 选了整个应用马上换过去：新界面、宿主的提示和对话框、画板上画出来的字、本机服务说的原因、桌面应用的菜单和窗口。
- 记住：页面把选的语言写进本机偏好记录（hiCanvas 自己的键，第一次打开从旧版那条记录复制过来，#587）；桌面应用另记一份，下次打开在页面载入前菜单就是这个语言。
- 第一次打开（记录里没有语言）跟电脑的第一个语言：任何一种中文用简体中文，别的用英文。旧版给每条记录都写了中文，所以用过旧版的人照旧是中文，要英文在菜单里换。
- 换语言不碰画板：画板、选中、视角、没保存的改动都留着，画布不重新载入。

与旧版的有意差异：
- 旧版「语言」列 49 种语言，新版只有简体中文和英文（规格 #536）。旧版选过别的语言（比如日语）的，新版不认，跟电脑的语言。
- 经 MCP 接入的 AI 看到的工具说明照旧是中文（写给 AI 看，规格 #536 不做）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/new-editor-language.test.mjs`：总开关打开；电脑是英文的新用户是英文、电脑是中文的新用户是中文、旧版写过中文的老用户仍是中文、选过英文的照旧——防放出后老用户被换成英文；按应用打开窗口的方式读记录和电脑语言，结果相同；关着时一律中文。`tools/desktop-language.test.mjs`：外壳和页面的总开关一起打开。`tools/language-check.test.mjs`：放出以后语言检查和英文排版检查的两张待做名单都只能是空的——防还有地方没做完英文就放出；语言名字的例外写明理由。真机 `host`：在一处改动没存上时从主菜单换成英文、再换回中文，子菜单两行各用自己的文字、当前那项打勾，提示换成英文且没有一个中文字，形状位置、视角、画布都不变，选中和视角没有另存，换回后提示和原来一字不差，服务恢复后那处改动照样存上——防换语言丢改动、重载画布。真机 `main-menu`：主菜单和旧版读数整行比，「语言」一行不再拿掉。 | 主菜单 → 语言 → English：整个界面换成英文，画板不动 → 再选 简体中文 换回。关掉再打开应用：还是上次选的语言。 |

## 创建嵌入不再列出 Val Town（#443，用户 2026-12-08 定）

Val Town 官网写着 2027-01-10 关停，用户定现在就拿掉，不等到那天。
- 「创建嵌入」的列表里没有 Val Town，其余 17 家的先后不变。
- 往画板上贴 Val Town 的地址，做成普通书签，不再新建嵌入；书签也不能再「转成嵌入」。
- 画板上已经嵌着的 Val Town 照旧显示、照旧能调大小，也能转成书签。
- 新旧对照里，旧版那一行记为有意差异：它下面的行、列表高度和对话框的位置照少一行比。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/ui-embed-dialog.test.mjs`：列表里的 17 家里没有 Val Town，选它说「此嵌入服务暂不可用。」——防列表还带着它。`server/engine-embeds.test.mjs`：Val Town 地址不论粘贴还是从网页框贴进来都是书签；已有的 Val Town 嵌入照旧认得、渲染层照旧画它、能转成书签；书签转嵌入和对话框选它都被拒——防已有的嵌入跟着消失，或换条路又新建出来。真机检查 embed-dialog 和旧版读数照少一行比。 | 创建嵌入 → 列表里找不到 Val Town；往画板上贴一个 Val Town 地址 → 出来的是书签。 |

## 新编辑器的界面语言：AI 没给名字时的默认名（#573，规格 #536）

用户 2026-12-08 定 B：AI 经接入（MCP）新建画板、预留 AI 图片框而没给名字时，名字跟着页面最近告诉本机服务的界面语言：英文下叫 New Board、AI Image（还没有画板时自动建的第一块叫 My Board），中文下照旧「新画板」「AI 图片」「我的画板」。
- 本机服务只在自己这个进程里记住页面最近说的语言，不写进画板、不写进连接配置；刚启动、页面还没说过时照旧中文。
- AI 给了名字的照它给的；已有画板和框的名字一律不改写（原位替换的占位框留着原来的名字）。
- 页面自己的请求按它自己说的语言起名；旧版不说语言，照旧中文。
- AI 读到的答复和拒收说明照旧中文（写给 AI 看，规格 #536 不做），只有默认名跟着页面。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `server/mcp-default-names.test.mjs`：页面没说过语言时 AI 起的画板名和框名是中文；页面说英文后是英文（第一块画板也是），换回中文又是中文——防英文界面里冒出中文名；AI 给的名字照给的、已有画板和占位框名字不变——防改写用户的名字；旧版请求照旧中文、AI 读到的拒收说明照旧中文——防给 AI 看的话被换成英文。`tools/engine-commands-language.test.mjs`：预留框命令按带来的语言起名，不带时中文。 | 英文界面开着时，让接入的 AI 新建一块画板、不给名字 → 画板菜单里叫 New Board；让它提交一批生图 → 新出来的占位框叫 AI Image。换回中文再让它新建 → 叫「新画板」。 |

## 创建嵌入每行都有服务自己的官方标志（#449，用户 2026-12-08 定）

用户定：每个服务都放它自己的官方标志。接入别家的服务时标出是哪一家，是对品牌的尊重。
- 「创建嵌入」列表的 17 行，每行右边都有这家服务的标志，就在旧版图标的位置（24 见方的格子，标志 20 见方居中），不垫底。
- 标志原色原样，取自各家官方品牌页或官网。只有黑白一色的五家（CodeSandbox、CodePen、GitHub Gist、Vimeo、Observable），浅色画板用深色版、深色画板用白色版，两种颜色都是品牌方自己给的。
- 读屏不念标志，名字已经说了。
- 每个标志从哪来、怎么处理的、品牌方的规定，写在 `licenses/brand-marks.txt`，随应用的第三方许可声明一起带上。其中 tldraw、Google、Scratch、Canva、Desmos 的公开规定写明用标志要先取得许可，用户知道后仍定全部放；哪家要求撤下，就把那一行换成线条图标。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| `tools/ui-brand-marks.test.mjs`：列表里每个服务都有标志、没有多出来的——防漏掉一家或留着已拿掉的 Val Town；许可清单逐行登记了来源、处理和规定，登记的指纹就是显示的这一张——防换了图没改登记；标志里没有脚本、外链、内嵌网页和样式表——防带进能运行的东西；一行的结构、读屏不念、按下就选这个服务。原生 `embed-dialog` 检查：浅色深色下标志格子的位置和旧版图标相同、指针移上时的颜色相同——防标志挤歪名字或错位 | 主菜单「创建嵌入」→ 17 行每行右边都有这家服务的标志，清楚不糊，和名字上下对齐；⌘/ 切到深色再打开 → CodeSandbox、CodePen、GitHub Gist、Vimeo、Observable 变成白色，其余不变 |

## 阶段 5 界面层逐条验收的收尾（#445）

两份功能清单 350 条里，232 条归界面层或宿主（2026-12-07 初稿逐条核对）。到 2026-12-08：
- 4 条缺口都补上了：E07「自动大小」进了主菜单和右键菜单（#549）；H28「退出手写笔模式」有了按钮（#550）；界面语言 H27 和 Cowart H02 由规格 #536 做完（v0.0.302 放出）。
- 主菜单「编辑」里随选中东西出现的几行，都和旧版对照过：画框的「移除画框」「画框适配内容」在 `main-menu` 检查里（#549）；嵌入的「转成书签」在 `embed-dialog` 检查里，建好嵌入后选着它读一次（本单）。书签的「转成嵌入」没有放进旧版对照：做书签要去取网页资料，检查不联网；这一行和「转成书签」是同一种行，出现的条件由 `tools/ui-main-menu.test.mjs` 守（认得出服务的书签有、认不出的没有）。
- 8 条原来只有一句通用人工步骤的：画板新建、改名、删除（H04、H06、H07）和模型添加、编辑、删除（H17、H19、H20），用户 2026-12-08 在隔离试用服务里亲手验过，没问题。设置里的「AI 接入」两条（H39、H41）新旧编辑器用的是同一份界面，部署、复制接入指令要在桌面应用里做，而新编辑器只在开发版打开，留到阶段 6 切换后在桌面应用里验：设置 → AI 接入 → 显示部署状态和目录，部署成功后「复制接入指令」能按、贴出来是接入指令；更改目录选一个新位置，旧位置没改过的变成链接；取消不影响用画板；应用菜单「AI 接入…」在没有画板时也能打开。
- 18 条按产品不做（多页面、协作、调试菜单，ADR 0003）。

| AI 已自测及防止的问题 | 需用户验证（操作 → 期望） |
| --- | --- |
| 原生 `embed-dialog` 检查：建好 Desmos 嵌入后选着它，主菜单「编辑」每一行（含「转成书签」）的有无、变灰、键、位置和颜色，浅色深色都和旧版相等，只有菜单宽度按各自的字——防这一行掉了或排错位置；故意改坏一个旧版读数时这项检查会报错。`tools/ui-main-menu.test.mjs`：认得出服务的书签有「转成嵌入」、认不出的没有——防书签转嵌入的入口丢了 | 阶段 6 切换后在桌面应用里：设置 → AI 接入，按上面几步看部署、复制接入指令和更改目录 |

## 阶段 6 用户试用验收（#586，2026-12-09）

用户在试用版 0.0.320 上按本机验收页逐条验，2026-12-09 交回结论：主清单 42 条里通过 10 条、跳过 32 条、有问题 0 条。另有 37 条手感项放在「日常用着留意」，用户没有报问题。跳过的是用户没有验，不算通过；它们的自动检查照旧在仓库里守着，切换后用着发现问题再记工单。

「涉及条目」沿用验收页的写法；「清单」一栏说条目在哪份清单里：tldraw 指本清单，Cowart 指 `功能清单-cowart-hicanvas.md`，两份指两份都有。

| 验收项 | 内容 | 涉及条目 | 清单 | 结论 |
| --- | --- | --- | --- | --- |
| N1 | 设置面板的新样子 | H03 · #607 | Cowart | 通过 |
| A1 | 用中文输入法写字并加格式 | E08–E19（编辑中） | tldraw | 通过 |
| A2 | 便签的创建、四向续写和输入法 | A06、B33、B34（便签） | 两份 | 通过 |
| A3 | 标注：拖出箭头后用输入法写字 | C08（Cowart） | Cowart | 通过 |
| A4 | 输入法组字时按快捷键不抢字 | I12 及各处输入保护 | tldraw | 通过 |
| A5 | 对话框和小输入框里用输入法 | E20、G01、F11、F17、C05 | 两份 | 通过 |
| B1 | 便签复制到备忘录再贴回 | F01、F02 | tldraw | 通过 |
| B2 | 别的软件里带格式的文字贴到画布 | E19、F05、F06 | tldraw | 用户跳过，未验 |
| B3 | 带格式的文字贴进正在写的字 | E19（编辑中粘贴） | tldraw | 用户跳过，未验 |
| B4 | 从别的软件复制图片、SVG、视频文件再粘贴 | F07、F08、F19 | tldraw | 用户跳过，未验 |
| B5 | 用系统选文件框和拖入放日常图片、SVG、视频 | A12、F07、F08、F12、F20 | tldraw | 用户跳过，未验 |
| B6 | 从别的软件复制网址和 iframe 代码 | F10、G23 | tldraw | 用户跳过，未验 |
| B7 | 从 Excalidraw 粘贴基础图形 | F09 | tldraw | 用户跳过，未验 |
| B8 | 复制成 PNG、SVG 粘到别的应用 | F23、F24 | tldraw | 用户跳过，未验 |
| B9 | 焦点停在按钮上时复制粘贴和便签续建 | F01–F03、B33 | tldraw | 用户跳过，未验 |
| C18 | 触控板和鼠标看画板 | H01、H02 | tldraw | 用户跳过，未验 |
| D5 | 鼠标光标 | 画板光标 | tldraw | 用户跳过，未验 |
| E1 | 用 VoiceOver 读画板 | I01、I07、I08、F17 | tldraw | 用户跳过，未验 |
| E2 | 对话框和嵌入的键盘、读屏 | G01、G02、E20 | tldraw | 用户跳过，未验 |
| F1 | 导出后在别的应用里打开 | F25–F29、F22 | tldraw | 用户跳过，未验 |
| F2 | 打印 | F31 | tldraw | 用户跳过，未验 |
| G1 | 设置里的 AI 接入：状态和复制接入指令（桌面应用） | H41 | Cowart | 用户跳过，未验 |
| G2 | AI 接入：更改目录、取消、旧位置变链接（桌面应用） | H39 | Cowart | 用户跳过，未验 |
| G3 | 装上试用版后 Skill 跟着升级 | H38、H40 | Cowart | 用户跳过，未验 |
| G4 | 用自己的真实模型生图 | C07、H18、H21 | Cowart | 用户跳过，未验 |
| G5 | 图片按标注修改（真实模型） | C09、C10 | Cowart | 用户跳过，未验 |
| G6 | 交给你接入的 AI 做网页、影片、幻灯片 | C11、C12、C15、C16、C21、C29、C34 | Cowart | 用户跳过，未验 |
| G8 | AI 在别处写画板时扁平化 | F30 | tldraw | 用户跳过，未验 |
| G9 | 英文界面下 AI 不给名字时的默认名 | 界面语言 | tldraw | 用户跳过，未验 |
| H2 | 演示幻灯片和全屏播放 | C32、C33 | 两份 | 用户跳过，未验 |
| H3 | 幻灯片跨应用复制 | C30、F03 | 两份 | 用户跳过，未验 |
| H4 | 导出影片 MP4、幻灯片和网页 HTML 在外部打开 | C17、C26、C36 | Cowart | 用户跳过，未验 |
| I1 | 和嵌入的真实网页互动 | G02 | tldraw | 用户跳过，未验 |
| I2 | GitHub Gist 嵌入 | G16 | tldraw | 用户跳过，未验 |
| I3 | 书签从真实网站取标题、改网址 | F10、F11 | tldraw | 用户跳过，未验 |
| I5 | 点链接用系统浏览器打开 | E18、E20 | tldraw | 用户跳过，未验 |
| J1 | 手写笔画笔迹 | A03、A10、A36 | tldraw | 用户跳过，未验 |
| J2 | 退出手写笔模式 | H28 | tldraw | 用户跳过，未验 |
| J3 | 用手指操作（触屏） | A01、B14、F13 | tldraw | 用户跳过，未验 |
| K1 | 桌面应用的菜单跟着语言变 | 界面语言（桌面外壳） | tldraw | 通过 |
| K2 | 菜单、关窗、Dock 重开、退出前保存 | H36 | Cowart | 通过 |
| K3 | 关窗后生成继续、AI 打开画板窗口 | H26、H37、M10 | Cowart | 通过 |

同一页上用户定的事：
- 快速缩放看全局（H10）：先不做，见 H10 行。
- 从 Excalidraw 粘贴的其他颜色：换成画板里最接近的颜色，#613 已做（v0.0.323），见 F09 的转换表说明。
- 清掉 0.0.317、0.0.318 两个旧安装包：已删。0.0.16（切换前备份）和 0.0.320 留着；0.0.316 当时没列在验收页上，也还留着。
- 正式切换以后的退路：同意。应用里不再能换回旧编辑器，新版出了挡事的问题时装回切换前备份的 0.0.16；规则已在 #587 里照改。

用户随后（2026-12-09）定：正式切换（#588）先停，先把桌面外壳从 Electron 换成 Swift＋系统 WebKit（#375），做好后新编辑器和新外壳一起装成正式版。
