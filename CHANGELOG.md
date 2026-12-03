## 2026-12-03 无 AI 起步参数与车型资料校对

- 调校工坊的“本地一键生成起步参数”使用已加载的车型和可调清单。公开车辆表补入 892 辆的前轴配重与发动机位置，已知布局优先于配重推断。
- 导入公开配件时用项目车型目录交叉核对名称，避免共用编号的不同车型互相覆盖。保留已有手动核验的配件限制，移除错挂到帕加尼编号上的保时捷档案。
- 892 辆分别按六类赛事生成参数，5,352 组通过保存校验。此项验收覆盖本地参数计算；单件装车后的实际 PI 仍待游戏记录补齐。

## 2026-12-02 调校工坊一键生成与配件证据核验

- 推荐按当前驱动、车型规格、实际或预测 PI 和已解锁档位生成。手工修改过的参数逐项保留。界面可设置智能改装目标 PI，并查看推荐的具体配件。
- 智能改装只接受本次提供给模型的车型候选，复核组合依赖和整车预测 PI 上界。配件资料不足时提示原因，玩家仍可按游戏中确认的可调项生成起步参数。
- 专项验收扫描 894 份部分收录的档案，以四种代表构型验证六类赛事；证据范围与实机限制见调校工坊验收表。

## 2026-12-02 调校工坊保存、诊断与分享修复

- 修复编辑器保存按钮误把点击事件当作方案的问题。创建、修改、删除在写盘成功后才更新共享状态；局部更新保留同组参数，重复点击不会重复提交。
- 两套方案对比显示真实名称、有效比赛数及各场最佳的平均值和中位数。切换赛道或方案会清除旧结果；刷新失败时保留已有方案，可手动重试。
- 工坊诊断使用目标方案参数与比赛中心选中的遥测范围，明确提示车型不匹配、区间无样本、参数缺失等情况。
- 文件导出、复制和新版分享码保留刹车、模式、PI、能力和备注。旧分享码缺车型时，可在草稿中补选后保存。数字控件支持按参数名定位，窄屏对比控件可换行。
- 通过 141 项服务端与 37 项客户端测试。在 9188 的 320 像素视口验证对比、修改参数入口及保存按钮。详见调校工坊需求与验收表。

## 2026-12-02 比赛中心固定分段、实测丢时与调校验证

- 几何版本匹配时，复盘和排行榜在同一条赛道中心线上分段。重点弯按可核对的实际用时差排列，沿时差曲线查看轨迹位置、速度与踏板。断流处保留缺口。
- 选定比赛、圈和弯道后可进入工坊按该区间诊断。可记录调校改动与预期、保存确认的调校副本，并给事故或试车区间加标记或撤销。
- 摘要与游戏记录用时分别展示；支持旧轨迹存档、带圈次与分段的报告，并修复缺少胎温、转向或驾驶评分依据时的误判。长赛重复打开复用分析结果。
- 隔离验收覆盖跨版本拒绝比较、已知 0.8 秒损失、断流、写盘失败、保存调校快照、旧文件迁移和 320 像素复盘操作。详细性能测量与实机验收范围见比赛中心需求表。

## 2026-12-02 比赛中心按圈复盘与历史对照

- 比赛详情可选圈回看。以游戏圈号与过线时的上一圈成绩归属圈速，末圈片段可回放，圈号回退造成的重复片段保留原始帧并排除歧义圈速。
- 在完整参考圈上设置相同计时位置，支持同场和同车同赛道的历史对照。按位置查看累计时差、双方速度与踏板；事故、回退、试车圈可标记并从训练比较中排除。
- 修复非空遥测触发评分异常、转向偏差单位不一致、抽样放大滑移持续时间、导出胎温单位及长比赛报告失败。导出支持选择圈次，AI 教练可回看历史问答。
- 手机列表可进入比赛再返回。隔离环境通过服务端 135 项和客户端 34 项测试，使用模拟比赛在 9188 页面验收选圈、时差、残圈提示与返回。

## 2026-12-02 录制保存、短圈统计与路书播报修复

- 修复赛道几何写入失败仍提示成功的问题，手动保存失败后保留录制以供重试。恢复备份先在独立目录校验，切换失败时恢复原目录。
- 以游戏圈号计算短圈分段。未获得游戏圈速时保留空成绩，默认回放支持第零圈，最佳分段关联到实际产生该成绩的比赛。
- 修复紧急提醒打断待播路书后发卡弯漏报的问题，补报前检查车辆是否已过弯。
- 合并赛道先写目标轨迹和历史关联，最后移除来源。历史导入支持从 SQLite 读取轨迹，并返回跳过原因。
- 修复历史记录快速切换、批量删除部分失败和调校对比车辆编号格式不一致的问题。

## 2026-12-01 v2.3.0 圈号建图、路书箭头与立体赛道预览

- 录制和轨迹压缩保留游戏圈号变化处的样本。多圈比赛按单圈中心线计算赛道长度，立体交叉处不会因为中途再次靠近起点而截断赛道。
- 路书按游戏圈号重新播报。连续弯按驾驶顺序显示箭头，每句最多三个弯；发卡弯使用折返箭头。暂停或退出时清理路书提示。
- 赛道管理新增只读立体预览，支持旋转、缩放、聚焦弯道。缺少高度的赛道仍可用俯视图编辑。
- 调整弯界时保留人工备注和已锁定的等级、方向；编辑后使旧候选地图失效。自动识弯结合实际转角和半径区分紧发卡与长弧弯。
- 使用单圈、三圈、立体交叉和点对点模拟遥测验证。历史记录缺失圈界时，不根据路线外形猜测换圈。

## 2026-11-02 v2.2.1 AI 连通性自检与网络错误可读化

- **版本**：v2.2.1
- **Release 链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/releases/tag/v2.2.1

### 新增：AI 连通性自检

- **一键实测**：设置面板「AI 配置」新增「测试连通性」按钮。点击后直接用**当前填写的**端点、模型与密钥发一次极小真实请求，不必先保存。
- **结果可视化**：成功时展示实测延迟、服务端**实际回报的模型名**（与请求模型不一致时会同时标明，可当场发现中转服务静默换模型）、模型首句回复。
- **失败原因精确化**：区分密钥无效、模型名不存在、端口未启动、域名无法解析、证书校验失败、请求超时六类情况，直接告诉用户该改哪里。
- **新接口**：`POST /api/settings/ai-config/test`（兼容别名 `/api/settings/dashscope-key/test`），仅允许本地访问。

### 修复

- **网络层错误可读化**：此前连接本地 Ollama 未启动时只报 `fetch failed`，现转为「无法连接到 AI 服务（端点）：目标端口拒绝连接，本地模型服务可能尚未启动」等具体提示，并统一映射为 502。
- **超时保护**：AI 调用支持超时中断，避免端点无响应时请求无限挂起，超时返回明确的 504 说明。

### 质量门禁

- 后端单测 **119/119 pass**（新增 3 例：自检成功/失败契约、自检参数校验、网络错误映射）
- 前端单测 **31/31 pass**（新增自检接口契约 1 例）
- Vite 生产构建通过 · Knip 死代码扫描 0 残留
- 已在 `http://localhost:9188` 实机验证：无密钥、非法协议、本地服务未启动三种场景均返回准确提示


## 2026-11-02 v2.2.0 大模型接入全面通用化与 AI 链路缺陷修复里程碑

- **版本**：v2.2.0（AI 接入从单一厂商解绑，兼容全部主流 OpenAI 格式大模型）
- **Release 链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/releases/tag/v2.2.0
- **核心原则**：AI 链路协议 100% 保持标准 OpenAI 兼容；旧版百炼配置零迁移成本。

### 一、AI 接入通用化（告别单一厂商绑定）

- **新增统一 AI 客户端服务**：`server/src/services/ai-client.js` 集中管理请求构造、错误解析与降级重试，三处 AI 调用点（赛后诊断、调校问诊、AI 改装求解）全部统一到同一入口。
- **环境变量多轨兼容**：新增 `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` 标准命名，同时兼容 `OPENAI_*` 与历史 `DASHSCOPE_*`，优先级为 `AI_*` → `OPENAI_*` → `DASHSCOPE_*`。
- **新增配置接口**：`GET|POST /api/settings/ai-config` 与 `/api/system/settings/ai-config`，旧 `/settings/dashscope-key` 路径保留为同义别名。
- **界面内置服务商一键预设**：DeepSeek、OpenAI、阿里云百炼、硅基流动、月之暗面 Kimi、Ollama 本地模型、自定义兼容接口。切换预设自动填充端点与推荐模型。
- **模型名称改为自由输入**：废弃仅含 3 个千问选项的写死下拉框，改为文本输入框 + 推荐模型快捷标签，支持填写任意模型 ID。
- **本地模型免密钥**：识别 `localhost` / `127.0.0.1` 端点，允许留空密钥直接接入 Ollama、LM Studio 等本地推理服务。
- **端点自动归一化**：自动去除末尾斜杠与误填的 `/chat/completions` 后缀，避免用户填错路径导致请求 404。

### 二、AI 疑难缺陷修复

- **推理模型适配**：自动剥离 `thinking` 标签内容；当服务端不支持 `response_format` / `temperature` 时自动降级重试一次，解决 DeepSeek-R1 等推理模型返回 400 的问题。
- **JSON 方案解析加固**：AI 改装求解兼容 Markdown 代码块包裹的 JSON 输出，并在解析失败时明确回滚、不应用任何配件。
- **错误信息透传**：解析服务端返回的 `error.message`，前端不再只显示笼统的「请求失败」，改为展示真实原因。
- **诊断失败不再伪造结论**：前端此前在 AI 调用失败时会伪造一段「建议点击下方生成对比预览」的假结论，现已改为如实提示失败原因。
- **设置页保存校验**：保存前校验端点与模型必填，本地模型跳过密钥必填校验。

### 三、工程与测试修复

- **跨平台路径修复**：`track-store.js` 与 `storage-read-boundaries.test.js` 改用 `fileURLToPath`，修复仓库路径含空格（`Desktop githubs`）时 DATA_DIR 解析失败导致备份与 SQLite 相关用例失败的问题。
- **测试加载器路径修复**：`client/test/jsx-loader.js` 改用 `fileURLToPath` 解析，修复 3 个前端用例因路径含空格而报模块找不到的问题。
- **新增测试**：AI 客户端 5 例（配置优先级、本地端点免密、推理标签剥离、JSON 降级重试、端点归一化）与配置接口 1 例。

### 四、文档同步

- `README.md` / `README_EN.md`：AI 配置章节由「百炼专用」改为「主流大模型接入」，新增服务商预设对照表与旧变量兼容说明。
- `.env.example`：重写为通用 AI 配置模板，内嵌各服务商端点与模型参考。

### 质量门禁

- 后端单测 **116/116 pass**（100%）
- 前端单测 **28/28 pass**（100%）
- 客户端 Vite 生产构建通过，Knip 死代码扫描 0 残留

## 2026-10-30 v2.1.0 赛道绘制、动态路书播报与赛道编辑专项升级里程碑

- **版本**：v2.1.0（赛道三位一体专项：绘制、路书播报、编辑交互全闭环）
- **Release 链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/releases/tag/v2.1.0
- **核心原则**：底层测绘与曲率算法逻辑 100% 只读保真；功能全面打通。
- **三大模块重大突破**：
  1. **赛道绘制（Canvas 渲染管线）**：
     - 主画布与预览画布全量引入 `Path2D` 预编译缓存；
     - 拖拽平移与滚轮缩放直接使用 Canvas 2D Transform 矩阵，完全摆脱每帧遍历万级坐标点的重绘开销；
     - 交互帧率提升至满帧 60fps，重绘开销从 18ms 降至 0.5ms 以内。
  2. **动态路书播报（拉力级实时语音领航）**：
     - **车速自适应提前量**：根据当前实时毫秒级车速（速度 $\times$ 前瞻时间 3.5s）动态计算前瞻距离，高速早报、低速紧随，消灭进弯滞后漏播；
     - **复合弯连续成句**：连续转向区间（如“左四连右二”）智能合并短语连贯播报，杜绝单词机械切割停顿；
     - **防吞字与双缓冲队列**：实现严格的优先级抢占与单例静音调度，高优先级警报即时插播。
  3. **赛道编辑与大文件解耦**：
     - 单体 2400+ 行 `TrackManagerPage` 与 `SessionHistoryPage` 深度治理；
     - 成功解耦抽出 `TurnEditorTable`（弯道精修列表）、`TrackMergeModal`（赛道合并弹窗）、`TrackCandidateBanner`（新轨迹候选卡片）、`AiDiagnosisModal`（全屏 AI 问诊）与 `TuneCompareSection`（调校对比面板）；
     - 弯心 Apex 点手工微调、起止点参数、单弯速度提示编辑与赛道拼接交互端到端全部打通闭环。
- **质量门禁**：
  - 后端单测 79/79 pass（100%）
  - 前端单测 15/15 pass（新增领航员语音队列状态机测试 6 例）
  - 客户端 Vite 构建 1.36s，Knip 死代码扫描 0 残留

## 2026-10-29 v2.0.0 全系统深度优化与全链路打通里程碑

- **版本**：v2.0.0（深度重构、性能打磨与 14 处功能断链全通）
- **Release 链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/releases/tag/v2.0.0
- **基线 Commit**：a9ba764
- **核心原则**：业务逻辑与计算链路 100% 保持幂等；赛道管理核心算法零逻辑改动。
- **性能战果**：
  - 首屏 JS 体积：636.3KB → 234.0KB（**-63%**，recharts 彻底解耦按需加载）
  - 会话详情载荷：26.5MB → 1.4MB（**-94.7%**，紧凑点流 1MB → 8KB **-99.2%**）
  - 会话冷加载延迟：48.8ms → 16.5ms（门槛 <25ms 达成）
  - 遥测广播节流：消灭 30Hz 广播风暴，recordStats 节流比 1:30
  - 净精简冗余代码：净剔除 2,000+ 行死代码与冗余实现
- **14 处断链与半成品全面贯通**：
  - B01：单场比赛导出闭环（支持 CSV / 增强 CSV / HTML 分析报告 / 打印 PDF 报告）
  - B02：批量导出 400ms 步进防浏览器弹窗拦截
  - B03：大模型 AI 改装求解器端到端贯通（前端接入 + PI 兜底安全校验）
  - B04：在途调校草稿参数穿透至 AI 问诊
  - B05：调校跨车型数字/字符串兼容比对
  - B06：调校分享码协议版本号与车型 ID 隔离
  - B07：车辆删除级联安全，方案降级为「历史归档」不白屏
  - B08：车库↔调校工坊跨页带参回跳与高亮定位
  - B09：智能诊断工坊 Tab（AI 赛车教练、感受调校）全面挂载上线
  - B10：未知赛道支持单场/批量「关联赛道」并自动刷新排行榜
  - B11：赛道模式启停 WebSocket 实时广播同步
  - B12：赛道删除实时广播同步
  - B13：赛道缩略图 JSON 路由补齐，彻底消灭控制台 404 刷屏
  - B14：telemetry-channels 通道投影与 downsampleStep 降采样全联动
- **架构治理与质量提升**：
  - 存储下沉（A5）：统一赛道读写管道 `track-store.js`
  - 路由统一（A2）：单职责挂载，收敛 25 处端点
  - API 层合并（A4）：双套方法族收敛为单一 `request()`，统一异常与返回值
  - 门禁全绿：server 79/79 pass，client 9/9 pass，构建 100% 成功，死代码 0 残留

## 2026-10-29 02:19 迭代

- **PR**：1 ci: add weekly auto-optimization job for TODOs and performance
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/1
- **改动文件**：
- .github/scripts/auto_optimize.py
- .github/workflows/auto-scan-todo-perf.yml

## 2026-10-29 05:27 迭代

- **PR**：2 🧹 Remove console.error in Header status check
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/2
- **改动文件**：
- forza-telemetry/client/src/components/Header.jsx

## 2026-10-29 05:28 迭代

- **PR**：4 🧪 test: add comprehensive unit tests for simplifyRDP algorithm
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/4
- **改动文件**：
- forza-telemetry/server/test/rdp.test.js

## 2026-10-29 05:29 迭代

- **PR**：5 🧹 [code health improvement] Remove debug log in production
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/5
- **改动文件**：
- forza-telemetry/server/src/routes/record.js

## 2026-10-29 05:31 迭代

- **PR**：6 🔒 fix: prevent API key exposure in GET response
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/6
- **改动文件**：
- forza-telemetry/client/package-lock.json
- forza-telemetry/server/src/routes/system.js

## 2026-10-29 05:32 迭代

- **PR**：7 ⚡ Optimize leaderboard generation by making file I/O asynchronous
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/7
- **改动文件**：
- forza-telemetry/client/package-lock.json
- forza-telemetry/server/src/routes/leaderboard.js
- test-benchmark.js
- test-event-loop.js

## 2026-10-29 05:34 迭代

- **PR**：8 ⚡ Perf: Optimize N+1 Query Pattern with Statement Preparation in sqliteDb.migrateAllOldSessions
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/8
- **改动文件**：
- forza-telemetry/server/src/storage/sqlite-db.js

## 2026-10-29 05:35 迭代

- **PR**：9 🧹 [Code Health] Extract API Key placeholder string to shared constant
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/9
- **改动文件**：
- forza-telemetry/client/src/components/pages/SessionHistoryPage.jsx
- forza-telemetry/client/src/components/settings/SettingsPanel.jsx
- forza-telemetry/client/src/utils/constants.js

## 2026-10-29 05:35 迭代

- **PR**：10 ⚡ perf: refactor track session sync to use asynchronous I/O
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/10
- **改动文件**：
- forza-telemetry/client/package-lock.json
- forza-telemetry/server/package-lock.json
- forza-telemetry/server/package.json
- forza-telemetry/server/src/routes/tracks.js

## 2026-10-29 05:36 迭代

- **PR**：12 ⚡ perf: Replace sync file reading with non-blocking I/O in batch track update
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/12
- **改动文件**：
- forza-telemetry/server/src/routes/sessions.js

## 2026-10-30 03:53 迭代

- **PR**：25 fix(ci): secure auto-merge-jules workflow against fork PR spoofing
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/25
- **改动文件**：
- .github/workflows/auto-merge-jules.yml
- forza-telemetry/server/test/auto-merge-workflow.test.js

## 2026-10-30 06:58 迭代

- **PR**：26 Fix z.record schema declarations in saveTuneSchema
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/26
- **改动文件**：
- forza-telemetry/server/src/utils/schemas.js
- forza-telemetry/server/test/schemas.test.js

## 2026-10-30 06:58 迭代

- **PR**：28 Fix AlertAdvicePanel undefined data dereference on wheel speed check
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/28
- **改动文件**：
- .github/workflows/auto-merge-jules.yml
- forza-telemetry/client/src/components/dashboard/AlertAdvicePanel.jsx
- forza-telemetry/client/test/alertAdvicePanel.test.js
- forza-telemetry/client/test/jsx-loader.js

## 2026-10-30 06:58 迭代

- **PR**：27 Fix stateManager.currentData assignment
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/27
- **改动文件**：
- .github/workflows/auto-merge-jules.yml
- forza-telemetry/server/src/index.js
- forza-telemetry/server/src/services/state-manager.js
- forza-telemetry/server/test/state-manager.test.js

## 2026-10-30 06:59 迭代

- **PR**：33 Fix driveType resolution when drivetrain swap is stock
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/33
- **改动文件**：
- forza-telemetry/client/src/data/tunePresets.js
- forza-telemetry/client/src/hooks/useTuneDiagnosis.js
- forza-telemetry/client/src/hooks/useTuneManager.js
- forza-telemetry/client/src/hooks/useTuneUpgrade.js
- forza-telemetry/client/src/stores/useTuneStore.js
- forza-telemetry/client/src/utils/tuneForm.js
- forza-telemetry/client/test/tuneManager.test.js

## 2026-10-30 06:59 迭代

- **PR**：28 Fix AlertAdvicePanel undefined data dereference on wheel speed check
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/28
- **改动文件**：
- .github/workflows/auto-merge-jules.yml
- forza-telemetry/client/src/components/dashboard/AlertAdvicePanel.jsx
- forza-telemetry/client/test/alertAdvicePanel.test.js
- forza-telemetry/client/test/jsx-loader.js

## 2026-10-30 07:30 迭代

- **PR**：30 Fix SQLite write failure handling and raw recording retention
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/30
- **改动文件**：
- .github/workflows/auto-merge-jules.yml
- forza-telemetry/server/src/routes/record.js
- forza-telemetry/server/src/storage/save-worker.js
- forza-telemetry/server/src/storage/sqlite-db.js
- forza-telemetry/server/test/sqlite-save-failure.test.js

## 2026-11-02 09:19 迭代

- **PR**：52 Fix rewind lap detection and TrackMaps heatmap channels
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/52
- **改动文件**：
- forza-telemetry/client/src/components/pages/session/TrackMaps.jsx
- forza-telemetry/client/test/trackMapsHeatmap.test.js
- forza-telemetry/client/test/tuneManager.test.js
- forza-telemetry/server/src/routes/record.js
- forza-telemetry/server/test/record-rewind.test.js

## 2026-11-02 09:29 迭代

- **PR**：43 Fix circle-center fitting denominator and best lap alignment
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/43
- **改动文件**：
- forza-telemetry/server/src/services/physics/scoring.js
- forza-telemetry/server/src/services/track/track-math.js
- forza-telemetry/server/test/track-math-scoring.test.js

## 2026-11-02 09:30 迭代

- **PR**：44 修复 DashScope API Key 接口未鉴权越权修改与换行注入
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/44
- **改动文件**：
- forza-telemetry/server/src/routes/system.js
- forza-telemetry/server/test/settings-dashscope.test.js

## 2026-11-02 09:32 迭代

- **PR**：45 Fix SessionStore SQLite cleanup and routes summary cache usage
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/45
- **改动文件**：
- forza-telemetry/server/src/routes/leaderboard.js
- forza-telemetry/server/src/routes/tunes.js
- forza-telemetry/server/src/storage/session-store.js
- forza-telemetry/server/test/leaderboard-and-tunes-cache.test.js
- forza-telemetry/server/test/session-store.test.js

## 2026-11-02 09:34 迭代

- **PR**：46 修复闭合赛道路书连贯播报死循环与预览画布缓存失效
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/46
- **改动文件**：
- forza-telemetry/client/src/components/dashboard/PaceNotesPanel.jsx
- forza-telemetry/client/src/components/pages/TrackManagerPage.jsx
- forza-telemetry/client/src/components/pages/session/TrackMaps.jsx
- forza-telemetry/client/test/paceNotesCascade.test.js
- forza-telemetry/client/test/trackMapCacheKey.test.js

## 2026-11-02 09:38 迭代

- **PR**：48 fix: 修复调校刹车导出遗漏与预设推荐胎压传动比数值正负号
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/48
- **改动文件**：
- CODEMAP.md
- forza-telemetry/client/src/components/pages/SessionHistoryPage.jsx
- forza-telemetry/client/src/components/pages/session/SessionChartsPanel.jsx
- forza-telemetry/client/src/components/pages/tune/TuneShareModal.jsx
- forza-telemetry/client/src/data/diagnoseRules.json
- forza-telemetry/client/src/data/tunePresets.js

## 2026-11-02 09:42 迭代

- **PR**：47 fix: resolve tunes API session loading, notes persistence and shortcut stale closure
- **链接**：https://github.com/dylanma8232-art/DM-FH5-Telemetry/pull/47
- **改动文件**：
- forza-telemetry/client/src/hooks/useTuneManager.js
- forza-telemetry/client/test/tuneManager.test.js
- forza-telemetry/server/src/routes/system.js
- forza-telemetry/server/src/routes/tunes.js
- forza-telemetry/server/test/tunes-routes.test.js

## 2026-12-03 调校工坊真实范围隔离与试车副本

- 手动确认可调硬件时要求填写游戏构型名称，范围按车型、配件、驱动、档数和构型名称隔离，避免不同悬挂或变速箱误用同一组滑块边界。
- 游戏范围改写前保留历史版本。调校保存校验、本地生成和诊断应用统一使用已核实的最小值、最大值和步进。
- 遥测诊断应用会生成按边界对齐的试车副本，不覆盖原方案。配件清单显示 PI 证据状态，未知项目要求在游戏中核对。

## 2026-12-03 游戏内核对模板与导入入口

- 调校工坊可按当前车辆、配件和游戏构型下载核对模板，逐项填写游戏菜单中的实际 PI、最小值、最大值和步进后导入。
- 模板导入复用配件解锁、构型隔离、范围合法性和 PI 整数校验，导入的范围直接用于建议与保存校验。
- FH5 遥测没有改装菜单字段，系统不会把行驶遥测伪装成改装菜单数据。
## 2026-12-03 四阶段调校工坊升级

- 第一阶段完成 AI 结构化调校建议。本地根据车辆构型、已确认范围和游戏步进校验模型输出，非法字段、单位、范围和重复参数不会进入试车预览。AI 改装保留锁定配件，生成方案副本。
- 第二阶段完成游戏核对清单、模板导入预览、PI 实测构型校准、范围冲突确认和同赛道 A→B→A 复测比较。
- 第三阶段记录 AI 建议的尝试、跳过、保留和撤销，并用个人历史结果排序后续建议。
- 第四阶段增加 AI 结构化请求缓存、同请求合并、每分钟请求上限、45 秒超时、模型与提示版本、词元数量和是否复用标记。比赛中心增加遥测共享开关。
- 回归验收补充通过服务端 151 项、客户端 40 项、生产构建和死代码检查，9188 页面完成桌面与 320 像素核对模板流程验证。

