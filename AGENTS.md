# AGENTS.md — DOTA 2 装备图鉴

## 协作与修改范围

- 每次开始任务前先读本文件及适用的子目录 `AGENTS.md`，再核对相关源码、数据、测试和现有改动。交流、项目文档和交付说明使用简体中文，代码标识符沿用项目命名。
- 以用户本次需求为范围，优先复用组件、领域逻辑、脚本和测试。保护用户改动及既有功能，避免无关重构、依赖升级和生成文件改动。
- 按风险使用 Superpowers。文字、样式、字段展示和文档任务走轻量流程，直接检查、修改、验证，无需完整 TDD、详细计划或多 Agent。核心数据和算法变更先明确输入、边界和回归用例，必要时用测试先行。遇到故障先复现并追溯根因。完成时只报告实际验证结果和明确的限制。

## 项目与运行方式

这是静态前端单页应用，使用 React 19、TypeScript、Vite 8、React Flow（`@xyflow/react`）、ELK.js、`pinyin-pro` 和 `lucide-react`。依赖以 [package.json](package.json) 和 [package-lock.json](package-lock.json) 为准。Node.js 至少为 22.12.0，包管理器为 npm。

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 按锁文件安装依赖 |
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm test` | 用 Node.js 内置测试运行器和类型擦除执行 [tests/](tests/) 下的测试 |
| `npm run build` | 执行 `tsc --noEmit` 并构建到 `dist/` |
| `npm run preview` | 构建后预览产物 |

- [vite.config.ts](vite.config.ts) 使用 `host: '0.0.0.0'` 和相对基路径 `base: './'`。局域网设备打开开发服务器终端里对应网卡的 `Network` 地址，端口以终端为准，默认是 5173。保留本地图标和 Worker 的基路径兼容性，避免硬编码主机地址。
- Windows PowerShell 可用 `npm.cmd` 执行同样的脚本。安装时若出现 Rolldown 原生模块 `EPERM unlink`，先退出可能占用该文件的本项目 Vite 进程（在对应终端按 `Ctrl+C`），再重试安装。

## 核心代码导航

外观入口见 [src/Appearance.tsx](src/Appearance.tsx) 和 [src/appearance.css](src/appearance.css)。[index.html](index.html) 首次绘制前读取独立的 `midway.theme`、`midway.motion`，保持默认值和跟随系统映射与组件一致。配色预览复用主题变量，浅色融合路线只调整亮度。完整动效允许短距离移动，简洁动效保留淡入和色彩反馈，关闭动效或系统要求减少动态效果时同时禁用 CSS 和画布缩放动画。修改后验证刷新、系统切换、存储不可用、浅色路线和窄屏菜单。

全站颜色、字体、间距、圆角、阴影及动效时长统一维护在 [src/tokens.css](src/tokens.css)，由 [src/styles.css](src/styles.css) 引入。各功能样式引用语义变量，融合路线颜色仍由布局按归属计算。装备数值强调使用 `ItemFacts.tsx` 的 `EffectText`，仅拆分显示文本，不改写游戏数值。检查窄屏、键盘焦点与减少动态效果偏好。

| 文件 | 职责 |
| --- | --- |
| [src/main.tsx](src/main.tsx)、[src/tabs.ts](src/tabs.ts) | 应用入口、图鉴多选、搜索、标签去重与批量打开、独立配方状态、融合快照和关闭全部 |
| [src/HeroLoadouts.tsx](src/HeroLoadouts.tsx)、[src/LoadoutDialog.tsx](src/LoadoutDialog.tsx)、[src/loadouts.ts](src/loadouts.ts)、[src/loadouts.css](src/loadouts.css) | 首页英雄套装与管理弹窗、共用存档校验、装备顺序及配方恢复 |
| [src/catalog.ts](src/catalog.ts)、[src/MidwayHeroFilter.tsx](src/MidwayHeroFilter.tsx) | 图鉴模式、装备池、用途、阶段与系列排序 |
| [src/midway-shop.json](src/midway-shop.json)、[src/equipment-snapshots.ts](src/equipment-snapshots.ts) | 两页共享的英雄商店池、限时特卖与指定升级、图鉴未包含的独立物品及版本兼容 |
| [src/midway-view.ts](src/midway-view.ts)、[src/midway-view.json](src/midway-view.json) | 奇境图鉴专用图、内部名映射、配方覆盖、古董归属与分区排序 |
| [src/search.ts](src/search.ts)、[src/search-index.ts](src/search-index.ts)、[src/equipment-search.ts](src/equipment-search.ts) | 构建时生成检索键，浏览器按完全匹配、前缀、包含分组，图鉴与图片纠错共用装备索引，物品生成按相同规则独立建索引 |
| [src/CatalogEquipmentGrid.tsx](src/CatalogEquipmentGrid.tsx)、[src/equipment-preview.ts](src/equipment-preview.ts)、[src/styles.css](src/styles.css) | 装备卡片、悬浮详情及其定位、暗色界面和响应式样式 |
| [src/item-mode.ts](src/item-mode.ts)、[src/ItemFacts.tsx](src/ItemFacts.tsx)、[src/ItemIcon.tsx](src/ItemIcon.tsx) | 模式资料选择、价格与槽位展示、共用属性区和本地图标 |
| [src/equipment.ts](src/equipment.ts)、[src/equipment-snapshots.ts](src/equipment-snapshots.ts)、[src/graph.ts](src/graph.ts) | 快照装载与兼容判断、显示图生成、配方校验与局部关系遍历 |
| [src/GraphView.tsx](src/GraphView.tsx)、[src/GraphElements.tsx](src/GraphElements.tsx)、[src/graph-viewport.ts](src/graph-viewport.ts) | React Flow 画布、详情和配方控件、节点及多色连线、视野适配 |
| [src/FusionDetails.tsx](src/FusionDetails.tsx) | 融合图例、按路线计算上下游数量、分组展示实际使用的配方 |
| [src/layout.ts](src/layout.ts)、[src/recipe-layers.ts](src/recipe-layers.ts)、[src/balance-layout.ts](src/balance-layout.ts)、[src/edge-path.ts](src/edge-path.ts) | 单图与融合图生成、归属和高亮、ELK 排序、配方分层、动态间距、避让与三次贝塞尔曲线路径 |
| [src/ImageRecognition.tsx](src/ImageRecognition.tsx)、[src/image-match.worker.ts](src/image-match.worker.ts)、[src/image-match.ts](src/image-match.ts) | 图片输入、人工确认、Worker 解码和视觉匹配 |
| [src/MidwayConsole.tsx](src/MidwayConsole.tsx)、[src/midway-console.ts](src/midway-console.ts)、[src/midway-console.css](src/midway-console.css) | 实用指令页面、白名单、参数与可信度校验和复制 |
| [src/ItemGenerator.tsx](src/ItemGenerator.tsx)、[src/console-items.ts](src/console-items.ts)、[src/console-items.json](src/console-items.json) | 按需加载指令物品快照、英雄与分类筛选、悬浮预览、跨类型多选及逐条生成 |
| [src/AugmentCalculator.tsx](src/AugmentCalculator.tsx)、[src/augment-calculator.ts](src/augment-calculator.ts)、[src/augment-calculator.css](src/augment-calculator.css) | 独立强化计算器、数量组合优化、逐槽核算及排名。由 main.tsx 按需加载并保留输入 |
| [src/HeroStats.tsx](src/HeroStats.tsx)、[src/hero-stats.ts](src/hero-stats.ts)、[src/hero-stats.css](src/hero-stats.css) | 英雄数据排行、按需加载本地统计、排序与阵容场次汇总 |

## 数据结构、来源与更新

- [src/equipment.json](src/equipment.json) 与 [src/midway.json](src/midway.json) 分别存储原版和迷乱奇境装备、配方与版本元数据。[src/midway-catalog.json](src/midway-catalog.json) 补充英雄物品池、槽位和模式详情覆盖。数值 `id` 是游戏物品 ID，内部 `name`（`item_*`）是图、配方、索引和标签的关联键。简中名称只用于展示和检索。
- 配方按成品记录多个可选方案。每个方案由带数量的 `{ item, count }` 组件组成。`scroll` 由提取流程识别，显示图据此过滤图纸、保留其他真实关系。原始配方中的图纸、数量及价格应完整保留。
- `mode: 'midway'` 标记模式专属装备，共有装备通过 `item.midway` 保存模式资料。模式详情覆盖缺省时继承原始资料，显式 `null` 表示资料未确认。价格读取游戏定义的 `ItemCost`。强化槽位表示默认可用总容量，`0` 表示已确认无槽位，`null` 或缺失值表示未确认，原版模式不适用。
- 页面消费本地 JSON 和 PNG。原版图标来自 Valve CDN，模式图标和英雄头像从游戏 VPK 导出，资源分别见 [public/items/](public/items/)、[public/items/midway/](public/items/midway/) 和 [public/heroes/](public/heroes/)。常规启动、测试与页面访问无需获取新的游戏数据。

| 更新命令 | 输入及产物 |
| --- | --- |
| `npm run data:update` | [scripts/update-data.mjs](scripts/update-data.mjs) 需要联网和 `curl`。使用 SteamTracking 提供的构建和 VPK 索引、Dotabuff 的 VPK 镜像，校验文件大小和 CRC32，再同 Valve 装备接口核对 ID 和配方，生成原版快照和图标。 |
| `npm run data:update -- --local "<游戏 game 目录>" "<Source2Viewer-CLI 路径>" <玩法版本>` | 以本地客户端为准时使用。校验本机 VPK 中的普通商店、装备定义、内部 ID 和中文提示，沿用已有官方图标，从本地 VPK 提取缺少的图标。玩法版本应先对照 Valve 公告确认。 |
| `npm run data:midway -- "<游戏 game 目录>" "<Source2Viewer-CLI 路径>"` | [scripts/update-midway.mjs](scripts/update-midway.mjs) 检查客户端与原版快照的构建和修订号，从本地 VPK 和 `dark_carnival` 附加内容生成模式快照及图标。 |
| `npm run data:midway-catalog -- "<游戏 game 目录>" "<Source2Viewer-CLI 路径>"` | [scripts/update-midway-catalog.mjs](scripts/update-midway-catalog.mjs) 验证两份装备快照与本地客户端兼容，再提取英雄池、限时商店、属性覆盖、强化槽位和头像。 |
| `npm run data:midway-view -- "<游戏 game 目录>" "<Source2Viewer-CLI 路径>"` | 在 `data:console-items` 更新共享商店池后运行。[scripts/update-midway-view.mjs](scripts/update-midway-view.mjs) 核对本地构建、英雄池、IsAntique 和有效配方，输出奇境专用规则，随后重启 Vite。 |

- [README.md](README.md) 有路径示例和来源链接。解析规则主要位于 [scripts/dota-data.mjs](scripts/dota-data.mjs)、[scripts/midway-data.mjs](scripts/midway-data.mjs) 和 [scripts/item-details.mjs](scripts/item-details.mjs)。`.dota-source/` 是可再生成的提取缓存。
- 以本地客户端更新图鉴时，依次生成原版、模式、模式补充快照。Steam 如果在提取期间更新客户端，应按新的构建重新执行。模式简中技能提示同时读取主 VPK 和附加包的 `resource/addon_schinese.txt`。缺少官方简中效果说明时，可显示同构建附加包的英文原文并标注，数值始终从当前物品定义解析。
- 更新时先核对构建号与来源元数据，再检查模式快照和补充资料是否兼容。槽位规则来自已核验客户端的 `purchase_extra_data.socket_count` 初始化逻辑。脚本只在核验过的构建上保留推导值，遇到未知构建、配方歧义或缺项时保留未知。禁止凭名称、价格或相似装备猜测资料。纯 UI 修改直接使用已有快照。

## 修改时保留的行为

### 图鉴、搜索和详情

- 首页仅展示迷乱奇境，默认筛选最终装备。用途和合成阶段组内取并集、组间取交集，清空一组代表该组全选。图鉴专用图只使用英雄可用池并集，保留共有装备的奇境资料，按明确的内部名映射去重。当前限时宽容之靴映射到奇境版。物品生成器使用同一奇境图。`equipment.ts` 的完整图仅供底层数据继承和核对。
- 图鉴的合成阶段由奇境图中的真实入边和出边决定。优先采用奇境配方，覆盖值为空数组表示该配方已停用。搜索、图片识别、拓扑和融合标签均使用同一奇境图，禁止修改底层原版资料来去重。
- 图鉴与指令的装备筛选都读取 `midwayHeroes[].items`。通过 `data:console-items` 同步生成商店与指令快照，图鉴三份快照更新后也需重跑。商店和指令物品须与图鉴同构建、同修订，检查英雄名单和装备内部键。直接名单来自 Items 和 Antiques，按有效配方的 ItemResult 递归展开各方案材料，跳过图纸。另并入 LimitedTimeOfferItems 和仅属于该英雄的 m_mapHeroToUpgrade。不要将限时物品的整棵配方树加入公共池。阿哈利姆魔晶使用独立图标，7044 的默认槽位计数明确排除 ID 609，记为 0。
- 未选择英雄时使用单网格。选中英雄后按 `m_Antiques` 与游戏定义 `IsAntique` 分普通装备、古董物品两区。每区先筛选，再按可见系列最高价降序、系列内价格降序排列，未知价格置后。中文和拼音搜索独立于筛选，保留搜索相关度。运行 `node --experimental-strip-types --test tests/midway-shop.test.mjs tests/midway-view.test.mjs` 检查原始英雄池和图鉴专用视图。
- 首页、悬浮卡片和右侧详情使用奇境价格、属性和槽位。卡片零槽位显示 ×0，详情隐藏零槽位，未知显示未确认。保留悬浮延迟、视口避让和触屏点击。

### 配方图、布局和标签

- 融合购买进度见 [src/purchase.ts](src/purchase.ts)、[src/PurchaseBar.tsx](src/PurchaseBar.tsx) 和 [src/purchase-session.ts](src/purchase-session.ts)。每份材料用目标、路径和序号计数，只展开所选配方，不计额外升级。图纸按原始配方的同序号读取实际费用。折叠按路线过滤边，共享材料仍有需求时保留。用 `tests/purchase.test.mjs` 回归。
- 单图和融合节点底色按完整奇境图的 `craftStage` 决定，边框与连线保留路线色。每个融合快照只计算一次完整布局。购买、隐藏和折叠从完整坐标与曲线裁剪，固定层级、目标和中间装备，仅允许受影响的基础材料在安全空位内小幅收拢。保持视口，展开应恢复原坐标。用 `tests/fusion.test.mjs` 检查顺序、避障和复原，浏览器核对平移缩放与曲线同步。
- 对局进度通过 sessionStorage 的 `midway.purchase.v1` 恢复融合目标、配方和购买记录。与永久套装独立，禁止将已购数量写入 localStorage 的套装数据。

- 由当前装备沿上游材料和下游升级分别递归，绘制局部有向无环图。下游是升级路线，其旁支材料由相应装备自己的配方图查看。图中每个内部键一个节点。配方选择按成品保存，上游多配方组件可独立切换，下游默认优先采用能连接当前材料的方案。
- 重复组件在所选配方内汇总为一条关系。数量大于 1 时标在节点上，指向不同成品的需求量通过提示区分。切换配方应同步更新边、节点数量、右侧详情和局部布局。
- 材料在下、成品在上，目标居中高亮。局部层级优先对齐同配方的直接材料，布局再按升级链和分支宽度调整水平间距。共享组件造成同层冲突时保留唯一节点、真实依赖和方向，允许跨层连线。保留平滑贝塞尔路径、缩放、平移和适配视野。
- 图鉴多选按内部键和选中顺序保存，切换筛选、英雄及搜索时保留。多选搜索展示全库匹配项，全选和取消全选只作用于当前结果，清空选择作用于所有已选项。多选批量打开与图片确认复用 `batch`，复用已有标签，按顺序追加并聚焦首件。
- `+` 回到图鉴并保留标签。首次访问才计算布局，仅当前可见标签挂载 React Flow。切换时保留各自的布局、配方、聚焦路线及视口，画布尺寸或图范围变化时重新适配。关闭当前标签切到相邻项，最后一个关闭后回图鉴。关闭全部清空独立标签、融合标签和配方状态，保留图鉴筛选及搜索。
- 首次融合至少两件装备。只保留一个末尾标签 `fusionId`，单开、批量、套装恢复均在其前插入。再次点融合才按当前独立标签及配方更新 `fusion`，已有融合允许更新至一件。目标和配方未变时复用原快照。更新配方时新建 Map。逐目标调用 `traceItem`，按内部键和材料到成品的边去重，每条边分别记录目标、实际配方序号及数量，不跨路线累加或拼接路径。
- 融合图从多个终点计算层级，统一排布并双向校正分支中心。编号跟随当前顺序，保留目标沿用 `colorIndex`。更新后只保留有效的聚焦路线、节点高亮和详情。自动适配的视野重新适配，手动调整后尽量锚定视口中心附近的保留节点。切换图例按归属切换用量和视野，不重排。
- 融合图的「共享」统计目标路线，「用于」仅列图内基础材料的直接出边成品，按横坐标排序，图例聚焦时按可见边过滤。
- 「我的套装」在 localStorage 的 `midway.loadouts.v1` 保存英雄内部名、套装名和有序的独立装备标签，不保存融合标签或画布状态。装备按内部名与数字 ID 核验，按材料名和数量匹配配方，缺失装备提示跳过，失效配方回退默认值。恢复时通过 `restore` 复用 `batch`，按套装顺序排在独立标签末尾，聚焦首件，保留其他标签及原融合快照。读写失败不覆盖旧存档。
- 图鉴选英雄后只列该英雄的套装。点卡片将有效装备载入多选草稿，不直接打开标签。保存或批量打开时原装备沿用套装配方，新装备使用当前标签配方或默认值。重命名只改名称，另存分配新 ID。切换英雄解除编辑关联，保留多选，不自动写回。
- 标签栏「保存套装」直接打开 `LoadoutDialog`，从当前所有独立标签按顺序调用 `captureGear`，忽略融合图快照及首页多选草稿。默认另存新 ID，同名不自动覆盖。覆盖只能选择当前英雄的存档，切换英雄清除覆盖目标，提交时通过 `saveDraft` 复核英雄与 ID。用两个同英雄套装检查覆盖、切换英雄、配方恢复及其他存档未变。
- 融合节点按标签维护多选集合，以快照中材料指向成品的边判断方向。没有入边的叶子沿出边递归高亮升级，有入边的中间节点及根节点仅沿入边递归高亮材料。按方向和目标路线独立遍历取并集，禁止经共享节点串联互斥配方。再点仅移除当前选择，重算并集保留共享路径。画布空白、「全部路线」及画布内 Esc 清空，图例聚焦与节点多选互斥。
- 融合图排序仅在减少相邻层交叉时交换槽位。[src/balance-layout.ts](src/balance-layout.ts) 预留通道，[src/edge-path.ts](src/edge-path.ts) 按高度统一求解跨层三次样条切线。无阻时还原整条贝塞尔，受阻时限制通道内控制点并保持接缝切线连续。避让和视野计算须包含父节点图标行的高度。

### 图片识别

- PNG、JPEG、WebP 支持上传、拖拽及粘贴。浏览器 Worker 通过 `OffscreenCanvas` 解码并缓存本地图标特征。图片只在本地处理。纯色底用边界连通域，渐变面板按平滑侧边估计逐行底色。复杂背景保留 HUD 底色检测和多尺度滑窗，避免用局部滑窗覆盖已定位的完整格子。
- 初检成功不代表网格完整。`completeGrid` 利用尺寸相近、行列对齐的框，从图标间隙估计逐行或逐列底色，在有空余空间时补检。外框包含多个小格时先排除外框，再做重叠去重。仅补入有实际连通域支持的格子，不硬编码行列数，不用相似度丢弃已定位的待确认格。
- 图标内部使用 12×8 分块 RGB 和相关性评分。几何定位的候选框额外按色块残差降低遮挡权重，要求足够的有效覆盖率，不限定文字位置。相似度不是概率。最佳得分和领先差距必须同时达标才能自动勾选，同图标多内部名按并列处理。待确认格保留原裁剪和最多三个候选，可点选、手动搜索或跳过。
- 识别中替换图片要终止旧任务，关闭对话框要释放 Worker、文件和预览地址。匹配性能测试应分别检查图标库加载与本地计算，并对照候选、裁剪框、排列顺序和相似度。
- 运行 `node --experimental-strip-types --test tests/image-match.test.mjs` 检查渐变、外框、多行多列、空位、文字遮挡、同图歧义和未知裁剪。另用 `npm run dev` 打开 `/tests/image-grid.html`，用真实 Worker 验证 [tests/fixtures/](tests/fixtures/) 中的带字网格和无字横排，检查裁剪坐标、数量、内部名及顺序。此浏览器检查独立于 npm test。另测缩放、候选确认及批量打开。分别报告检测、正确、误识别、待确认数量和热库匹配耗时。模糊、强遮挡及小图仍可能漏检，不能将未确认项计作命中。

### 实用指令

- 仅生成本地单人局文本，不启动或操作游戏。指令白名单、来源及参数校验集中在 `src/midway-console.ts`。按[单人指令说明](midway-solo-commands.md)核对同构建的命令和变量标志。本次核对基准为 Windows 客户端 `7029 / 11336523`，独立于装备图鉴版本。
- 排除 Development、DevelopmentOnly、隐藏及其他明确受限入口，即使同时带 Cheat 也不收录。普通 Cheat 命令注明本地主机条件。区分游戏聊天框和控制台，不能凭名称中的 dev、自动补全或静态注册判定可用性。
- 「已验证」仅限用户确认的具体用法。难度 1 的开局、聊天加钱和连续施法保留原标记。物品按 `verifiedItems` 精确匹配，目前只有阿哈利姆神杖、苍洋魔杖和玛尔斯热血竞技场的战矛伤害强化已验证，其他物品一律待验证。单位名来自 `midwayHeroes`。
- 装备、纪念品、镶嵌强化及强化工具仅生成 `dota_create_item <物品内部名称>`。保留内部名大小写，只接受快照白名单，按选择顺序去重并逐行复制。直接生成的装备无槽位，纪念品和强化是最低普通品质，不拼接品质、等级或槽位参数。多档属性仅供对照。四种工具尚待实机验证。
- 运行 `npm run data:console-items -- "<游戏 game 目录>" "<Source2Viewer-CLI 路径>"`。由 [scripts/update-console-items.mjs](scripts/update-console-items.mjs) 与 [scripts/console-items.mjs](scripts/console-items.mjs) 从同构建 VPK、活动附加包与本地化生成独立快照，复用图鉴装备图标和英雄名单，补充图标放在 `public/console/`。英雄名单不一致时先同步图鉴。不要用此脚本覆盖图鉴三份快照。
- `kind` 区分三类。装备白名单、属性、价格和图标从 `midway-view.ts` 的奇境图生成，忽略 `console-items.json` 中的旧装备行。两页共用 `catalogIndex`、`filterCatalog`、`catalogGroups`，物品生成始终分普通装备和古董两区，合成阶段默认全选并支持多选。纪念品和强化按 `heroes` 过滤，null 表示全员，空数组仅在「全部英雄」展示。强化按技能、纪念品归属或明确公共池判断。无独立简中名称的强化按目标和属性组合展示，同名变体用 `variant` 辅助区分，禁止按名称推断归属。构建时生成 `__CONSOLE_KEYS__`，更新后重启 Vite。
- 纪念品可用范围取 `m_Souvenirs` 和 `m_FlexSouvenirPool` 并集。`primaryHeroes` 只记录主池，主池也含共享物品。7044 已核对归属，只有全量可用名单中归属唯一英雄且进入其主池的记录归专属，其他按英雄可用性归通用。不得用筛选后数量推断归属。当前祈求者 5 件，其余英雄各 4 件，更新时重新核对，不硬截数量。
- 镶嵌强化第三级分类单选，默认「所有强化」，切换时保留已多选的物品。`categories` 仍可记录多个分类入口。按真实目标区分技能与纪念品强化，按 `AffixPool` 的 Item、Eldritch、EventNPC 区分物品镶嵌、邪异、奇遇。神谕者 `oracle_diviners_deck_dc` 的强化同时归入技能和塔罗。按独立基类 `item_dark_carnival_socket_tool_*` 收录强化工具，不能只提取 affix。
- 运行 `node --experimental-strip-types --test tests/midway-console.test.mjs tests/console-items.test.mjs` 核对模板、参数、数据、归属和可信度。网页检查纪念品专属与通用分区、强化分类单选、装备阶段多选、跨分类选择、悬浮、单条和多行复制。代码测试不能替代游戏效果验证。

### 英雄数据排行

- `npm run data:stats` 通过 [scripts/update-stats.mjs](scripts/update-stats.mjs) 串行读取 MidwayStats 公开汇总数据。缓存位于 `.dota-source/stats/`，总榜三小时内复用，明细只复用相同更新时间的数据。来源换批时停止，稍后用 `npm run data:stats -- --force` 重取。维护前核对来源使用规则，不抓取个人对局。
- [src/stats-data/](src/stats-data/) 中 index 为总榜、数字为英雄 ID、all 为全英雄纪念品、teams 为阵容。保留来源统计窗口、样本和原始比例。装备看有购买日志的长局，后续纪念品用总样本算选择率、后续样本算胜率差。技能逐次取来源占比，不归一化。阵容按共同胜场除以共同场次计算，只展示总榜中的候选英雄。
- 英雄用来源头像内部名关联本地英雄，装备按 ID，纪念品和强化按内部键。宽容之靴 931 和 12854 共用图鉴详情但分开计数，13165 坚毅之件仅统计展示。跨版本统计通过 hero-stats.ts 的 statsItems 补充已移除的怒意狂击重置时间强化，不加入当前指令白名单。技能按 [scripts/stats-abilities.json](scripts/stats-abilities.json) 映射，新增 ID 需对照游戏 npc_ability_ids、活动自定义 ID、简中能力词条和图标纹理，禁止猜译。见 [public/stats/](public/stats/) 的补充图标。
- 运行 `node --experimental-strip-types --test tests/hero-stats.test.mjs` 验证映射、分母和阵容加权。更新后重新构建，检查英雄切换、排序、全英雄汇总、悬浮详情和打开拓扑标签。统计快照时间与本地物品资料版本分别维护。

### 强化搭配计算器

- 使用用户实测的加法模型，B 为物品基础属性，A 只增强上下直接相邻的 B，G 增强所有 B，无首尾连接和递归增幅。计算器保留用户实测的 1～7 槽，7044 的静态档位与上版相同。亲王短刀递归容量为 8，尚未实测可镶嵌上限。同类同值，不限制库存。界面传入十进制百分数字符串，内部 BigInt 定点计算，预计显示值单独向上取整，不参与排名。
- `optimize` 枚举 b、a 并推导 g，以最大有效相邻数计算理论收益，维护前十种数量组合。保留同分组合，先按 B 数量、再按 A 数量降序。交替构造代表排列后用 `evaluate` 逐槽复核。暴力全排列只可用于测试。混合品质、库存和锁槽会改变可行解或最优性，不能直接套用当前上界。
- 运行 `node --experimental-strip-types --test tests/augment-calculator.test.mjs`。回归检查默认七档、随机对照、小数进位、并列及非法输入。页面复用 public/console 下三张强化图标，更新资源时核对相对路径。

## 验证与当前边界

- 图鉴桌面布局将英雄选择与装备列表分栏，窄屏改用横向英雄栏。检查切换英雄后的滚动位置、长名称、多选和空结果。拓扑图适配应为底部工具栏预留空间，收放详情时检查节点可见性。排行数据条按实际比例绘制，保留数值和正负号。计算器槽位沿用排列顺序，仅标出实际生效的相邻连接。
- 涉及全站布局时用浏览器在 100% 缩放下对照 1366×768、1920×1080、2560×1440 和手机宽度，检查独立滚动区、悬浮详情、弹窗及焦点可见性。

- 文档任务核对路径、命令和描述，并确认改动范围。UI 任务检查实际渲染和受影响的交互，按需运行构建。逻辑或数据任务运行相关用例、`npm test` 和构建。可用 `node --experimental-strip-types --test tests/item-mode.test.mjs` 单独运行模式资料用例。仓库当前使用 Node 测试，没有独立 lint 脚本或端到端测试套件。
- Vite 启动和构建时从 `midway-view.ts` 的 `graph.items` 生成 `__EQUIPMENT_KEYS__`。更新快照后重新构建，不手工维护拼音表。检查首屏依赖时以生产页面实际请求为准，避免将 `pinyin-pro`、React Flow 或 ELK 引入首页入口。多标签回归要检查缩放和平移恢复、窄屏适配、切换到指令页后画布卸载。
- 回归优先覆盖受影响的边界。筛选检查奇境共有装备、古董分区、英雄池、价格排序和搜索独立性；配方检查图纸过滤、重复材料数量、共享组件、跨层曲线及切换；模式资料检查不同价格、零槽位与未知槽位；图片和 LAN 分别用真实样图和同网设备验证。区分自动测试、浏览器手动检查和实际设备结果。
- 标签、套装及融合回归运行 `node --experimental-strip-types --test tests/tabs.test.mjs tests/loadouts.test.mjs tests/fusion.test.mjs`。浏览器可用「臂甲」和「极」的组件配方分别选空灵挂件和护腕，核对两种 ×2、图例聚焦和共享节点。再验证套装编辑与刷新恢复、跨筛选多选、标签复用、多节点取消后共享边保留、全量融合和关闭全部后画布卸载。
- 当前三份图鉴快照均对应 `7.42a / 7044 / 11357690`。运行时比较玩法版本、构建号和源码修订号。模式快照不兼容时只加载原版。只有模式补充快照不兼容时，保留可用配方，跳过过期英雄池、槽位和属性覆盖。构建 `7044` 的 186 件模式装备槽位已按本机 Windows 服务端规则重新核对。
- 原版与模式基础快照保留在底层。图鉴规则、商店池与指令物品使用同一构建 7044，`catalogVersion` 须匹配基础资料。指令标志核对版本单独维护。更新时重新核对内部名映射、配方覆盖、槽位及模式资料，版本不匹配时停止构建并重新生成。
