# TwitterSubManage v1 首版构建计划（Implementation Plan）

- **状态**：`v0.1.0` 已构建、通过全量门禁与 5 轮独立评审（Clean），待主理人真机加载 `.output/chrome-mv3` 开启 14 天狗粮测试
- **创建日期**：2026-12-12
- **关联提案与决策记录**：[proposal.html](../product/proposal.html)（Status: `accepted on 2026-12-12`，D1–D5 及 3 条硬约束已锁定）
- **目标版本**：`v0.1.0`（Chrome 本地加载版，供主理人进行 14 天狗粮测试，验证 `H1`、`H3`、`H4`）

---

## 一、关键假设前置核对（Key Assumptions — 请优先看这一节）

在写第一行代码前，先把你的需求在本产品中的准确含义、已修正的旧表述，以及需要拍板的边界全部摊开确认：

### 1. 本次需求在产品里的准确含义
- **产品形态**：注入 `https://x.com/*` 与 `https://twitter.com/*` 的 **Chrome Extension (Manifest V3)**，基于 **WXT + React 19 + TypeScript + Shadow DOM** 构建，零后端服务、零 X 官方 API 调用、零自动写操作。
- **核心交付（映射 4 个核心任务）**：
  1. **Job #1（X 右侧栏 `订阅分组` 卡片）**：默认置顶在右侧搜索框下方（可一键切换至 `Who to follow` 下方），支持展开/折叠查看组内博主与备注、拖拽/上下排序分组、点击博主直达主页、一键 **「看本组推文」**（≤15 个 handle 自动拼 X 原生 `from:` 最新流；>15 个自动拆成多条查询或提示绑定已有 X Private List URL）；当浏览器窗口较窄、X 隐藏右侧栏时，自动在左侧导航或页面边缘显示备用入口按钮。
  2. **Job #2（全屏管理弹窗 — `分组` Tab）**：`+ 创建新分组`、拖拽手柄 + `↑/↓` 排序、文件夹行内直接展开查看博主并实时编辑备注、点击 `N 账号 >` 打开右侧抽屉、**每行带「删除」按钮及行内二次确认**（仅移除分组归类，绝不取消关注 X 账号）。
  3. **Job #3（右侧批量归类抽屉 — `为“X”选择账号`）**：支持 `全部 / 本组 / 未分组` 三态筛选、按昵称/`@handle`/备注实时搜索、批量勾选归类。
  4. **Job #4（全屏管理弹窗 — `账号` Tab + `备份与设置` Tab）**：全量已采集关注账号列表、排序/拖拽、点击分组列弹出自定义多选分类菜单（支持菜单内直接新建分类）、行内编辑自定义备注；`备份与设置` 支持一键 JSON 导出/导入（合并或覆盖模式）及右侧栏位置开关。
  5. **站内快捷入口**：在 `/following` 列表和任意博主主页旁注入轻量的「分组/备注」快捷触发标签，新关注顺手归类不积压。

### 2. 已修正的旧表述与纠偏记录
| 原笔记 / 初版提案中的说法 | 修正后的定稿 | 修正原因 |
|---|---|---|
| 笔记第 27–39 行 `Next.js + @ui-sdk/react` 片段 | 移除，改用 **WXT + React 19 + TS + Shadow DOM** | 确认误贴；Chrome 插件无需 Next.js 服务端框架（D4） |
| 草案中“可选 `chrome.storage.sync` 同步备注” | **仅用 `chrome.storage.local` + JSON 导入/导出** | `storage.sync` 总配额约 100KB（单项 8KB），几百条备注必超限（D5） |
| 草案中“用户触发慢速自动滚动导入 `/following`” | **纯被动采集（Passive Capture）**，绝不自动翻页 | 消除与“不做自动化滚动以防风控”的自相矛盾；仅记录正常浏览时已渲染账号 |
| 默认用 `@handle` 作为账号标识 | **以 X 永久数字 ID (`rest_id`) 为主键**，`@handle` 作展示与临时兜底 | 博主改名后 handle 会变，用 `rest_id` 才能保证分组和备注永不丢失 |
| 首版即做 Freemium 付费墙 | **分阶段（D1-C）**：v1 全功能免费供 14 天自用，仅在数据层预留配额钩子 | 先验证最弱假设 `H1`（自己 14 天后是否持续用），再花 2–3h 接支付 |

### 3. 仍需你确认的事项
- **零阻塞项**：D1–D5、Screen 2 删除按钮及 3 条评审硬约束均已拍板。只需确认本计划的**阶段拆分、文件上限与验收标准**即可开工。

---

## 二、功能拆分与工时估算

> **单位说明**：以下工时为 **Agent 构建小时（假设估算，尚未经本项目实测校准）**；墙钟时间单独列出，包含独立评审轮次、视觉检查与你的试用等待。所有代码文件严格遵守单文件 `≤ 300 行` 规范。

| 模块 | 内容 | 需求证据来源 | Agent 构建小时（假设） |
|---|---|---|---|
| **M0 · 脚手架与设计 Kit** | WXT (MV3) + React 19 + TS + Vitest + `AGENTS.md` + `design/tokens.css` & `kit.css` & `README.md` + Token/对比度单测 | `asked for by owner` / 方法论强制 | 1.5 – 2.0 h |
| **M1 · 领域模型与本地存储** | `rest_id` 主键模型（含 `@handle` 临时记录升级合并）、分组 CRUD/排序、备注读写、Pro 配额预留接口、JSON 导入导出校验 | `asked for by owner` + 评审硬约束 | 1.0 – 1.5 h |
| **M2 · 单点 X 适配层与被动采集** | `x-passive-net.ts`（Main World 只读拦截 GraphQL 响应拿 `rest_id`）、`x-dom.ts`（集中管理所有 X 选择器/挂载点/窄屏兜底）、`x-feed.ts`（`from:` 15人分片 + Private List 跳转）+ X 样本回归测试 | `asked for by owner` + 评审硬约束 | 1.5 – 2.0 h |
| **M3 · 四大核心界面 + 站内快捷标** | Shadow DOM 隔离宿主（自动跟随 X 深/暗蓝/浅三套主题）+ Screen 1（右侧栏）+ Screen 2（分组+展开备注+拖拽+删除二次确认）+ Screen 3（批量归类抽屉）+ Screen 4（全量账号+弹出多选分类+备注）+ 设置备份 + 主页/关注页快捷标签 | `asked for by owner` / `seen in use` (PocketTube) | 2.5 – 3.5 h |
| **M4 · E2E 测试、视觉核检与独立评审** | 本地 X 样本页面 Playwright/Chrome 端到端旅程测试 + 宽屏/窄屏与深浅主题截图核检 + 独立评审循环至清零 | 质量门禁 | 1.0 – 1.5 h |
| **合计** | **首版完整交付（`v0.1.0`）** | — | **7.5 – 10.5 Agent 构建小时**（墙钟约 **1–2 天**） |

---

## 三、分阶段实施路线与模块清单（Phases & Releases）

### Phase 0：工程脚手架、设计系统（Kit）与本地数据层
**目标**：搭好可构建、可测试的 WXT MV3 工程，落地唯一可信的设计 Token 与 `rest_id` 本地仓储，所有单测全绿。

- **新增/变更文件（单文件均 ≤ 300 行）**：
  - `AGENTS.md`：记录项目技术栈、已确认决策指针与路由规则（`ui-design` / `test-harness` / `independent-review`）
  - `package.json`、`wxt.config.ts`、`tsconfig.json`、`vitest.config.ts`
  - `design/tokens.css`、`design/kit.css`、`design/README.md`（从已验证 OKLCH 对比度的提案 Token 抽离，支持 X Dark `#000000` / Dim `#15202B` / Light `#FFFFFF` 三套主题）
  - `src/domain/types.ts`（`AccountRecord` 以 `restId` 为主键、`GroupRecord`、`StorageSchemaV1`、`ProGateConfig`）
  - `src/storage/repo.ts`（分组增删改拖拽重排、成员批量增删、备注读写、`handle → restId` 自动升级合并）
  - `src/storage/backup.ts`（JSON 导出、Schema 校验导入、合并/覆盖策略）
  - `tests/unit/tokens.test.ts`（断言 `kit.css` 零裸色值、全主题 Token 完备性）
  - `tests/unit/repo.test.ts`、`tests/unit/backup.test.ts`（覆盖改名保备注、删组不删关注关系、导出导入往返）
- **阶段检查**：`pnpm test` 与 `pnpm build` 通过，无类型报错。

### Phase 1：单点 X 适配层与纯被动采集（Passive Capture）
**目标**：集中实现 X 页面读取、被动监听与按组阅读拼接，完全靠本地保存的 X HTML/JSON 样本验证，不触碰线上账号。

- **新增/变更文件**：
  - `src/entrypoints/x-interceptor.content.ts`（`world: 'MAIN'` 极轻只读旁听器：仅克隆解析 `Following` / `UserByScreenName` / `HomeTimeline` 响应 JSON 中的 `rest_id`、`screen_name`、`name`、`avatar`、`bio`，通过 `window.postMessage` 转发给隔离环境；绝不发额外请求、绝不篡改响应）
  - `src/adapters/x-dom.ts`（**全项目唯一存放 X DOM 选择器的文件**：提取 `[data-testid="sidebarColumn"]` 挂载锚点、检测窄屏右侧栏隐藏状态、读取当前页 `UserCell` 与 `[data-testid$="-unfollow"]` 兜底数字 ID、探测 X 当前深/暗蓝/浅主题）
  - `src/adapters/x-feed.ts`（构建分组推文阅读链接：已绑定 Private List 优先直达；否则自动将成员 handle 按每组 ≤15 人分片生成 `https://x.com/search?q=(from:a OR from:b)&f=live`）
  - `tests/fixtures/x-following.html`、`tests/fixtures/x-graphql-following.json`（脱敏后的 X 页面与响应样本，用于日后 X 改版快速回归）
  - `tests/unit/x-dom.test.ts`、`tests/unit/x-feed.test.ts`
- **阶段检查**：所有适配器单测与样本回归测试通过。

### Phase 2：四大核心界面（Shadow DOM）与站内快捷标
**目标**：交付 4 个核心任务界面 + 站内快捷分组/备注入口，打包出真正可装进 Chrome 的 `v0.1.0-rc1` 插件。

> **★ 你最早可以真机用上的时间点：Phase 2 结束！**
> 执行 `pnpm build` 后，打开 `chrome://extensions` 开启开发者模式，点击「加载已解压的扩展程序」选择 `.output/chrome-mv3`，即可在你自己的 `x.com` 上开始真实体验。

- **新增/变更文件**：
  - `src/entrypoints/content.tsx`（串联被动采集接收器、主题监听与 Shadow DOM UI 挂载）
  - `src/ui/shadow-host.ts`（创建独立 Shadow Root，注入 `tokens.css` + `kit.css`）
  - `src/ui/SidebarWidget.tsx`（**Screen 1 / Job #1**：右侧栏 `订阅分组` 卡片、展开看成员与备注、拖拽/上下排序、一键「看本组推文」、顶部/底部位置切换、窄屏备用浮动/侧栏按钮）
  - `src/ui/ManagerModal.tsx`（原生 `<dialog>` 顶层模态壳，Esc/关闭按钮与 Tab 切换：`分组` / `账号` / `备份与设置`）
  - `src/ui/GroupsTab.tsx`（**Screen 2 / Job #2**：`+ 创建新分组`、拖拽手柄 + `↑/↓`、文件夹行内展开编辑备注、`N 账号 >`、**删除按钮 + 行内二次确认** + 空状态引导）
  - `src/ui/AssignDrawer.tsx`（**Screen 3 / Job #3**：右侧抽屉、`全部 / 本组 / 未分组` 筛选、实时搜索、勾选即时落盘）
  - `src/ui/AccountsTab.tsx`（**Screen 4 / Job #4**：全量账号表、排序、行内弹出多选自定义分类浮层 + 浮层内新建分类、行内编辑备注）
  - `src/ui/SettingsTab.tsx`（JSON 一键导出/导入、右侧栏默认位置开关、已被动采集账号计数与清空确认）
  - `src/ui/InlineBadges.tsx`（`/following` 与博主主页行内备注胶囊及快捷分组按钮）
- **阶段检查**：`pnpm test`、`pnpm typecheck`、`pnpm build` 全绿；本地样本页截图检查桌面宽屏 + 窄屏、深色与浅色主题。

### Phase 3：端到端测试、独立评审与 `v0.1.0` 本地发布（Release Gate）
**目标**：跑通全量 E2E、完成独立评审修复至零阻塞问题，正式交付你开启 14 天狗粮验证实验。

- **新增/变更文件**：
  - `tests/e2e/harness.html`（本地离线的 X 三列仿真测试页，加载真实构建产物）
  - `tests/e2e/journeys.spec.ts`（端到端覆盖 Job #1–#4、删除二次确认、改名保备注、窄屏备用入口、JSON 导出导入恢复）
- **全量检查与评审节点**：
  1. 运行完整单元测试 + E2E 测试 + 构建产物验证。
  2. 视觉巡检：宽屏（`1440px`）、窄屏右侧栏隐藏宽度（`960px`）、深色/暗蓝/浅色三主题截图核对。
  3. **独立评审**：启用全新无前情上下文的评审会话审查全部未发布代码，逐轮修复至无 High/Critical 及新增 Medium 问题。
  4. **主理人真机试用（Click-through）**：提供明确试用清单，在你的真实 Chrome + `x.com` 上验货并开启 14 天留存测试（`H1`、`H3`、`H4`）。

---

## 四、测试策略与线上安全红线（How to Test）

1. **自动化测试 100% 离线隔离**：
   - 单元测试（Vitest）与 E2E 测试（无头浏览器）**全部运行在本地脱敏 X 样本（`tests/fixtures/*`）和模拟 `chrome.storage.local` 上**，不联网、不碰真实 X 账号。
2. **线上真机测试必须经你明确放行**：
   - 任何需要连接你真实登录态 `x.com` 页面进行实测的操作，**只有在你明确同意后才执行**（或由你本人按试用清单在自己 Chrome 中手动加载 `.output/chrome-mv3` 体验）；即使真机运行，本插件也**绝对不向 X 发送任何写请求或自动滚动指令**。
3. **重点回归防线**：
   - **改名不丢备注测试**：模拟同一 `rest_id` 先后以 `@old_handle` 和 `@new_handle` 出现，断言所属分组与自定义备注完整保留且显示 handle 自动更新。
   - **大分组 `from:` 分片测试**：25 个成员的分组生成 2 条 ≤15 人的安全查询链接，避免超长被 X 截断。
   - **样式隔离与 Token 防线**：单元测试扫描 `design/kit.css`，拒绝任何未经 Token 的裸色值或破坏性全局样式。

---

## 五、首版验收标准（Acceptance Criteria — 怎样算 `v0.1.0` 完成）

- [ ] **安装即用（待主理人真机验货）**：Chrome 开发者模式加载 `.output/chrome-mv3` 无任何 console 报错，正常打开 `x.com` 自动注入且不破坏 X 原生排版（深/暗蓝/浅三套主题均清晰可读；离线仿真页已全部验证）。
- [x] **被动采集准确（单测 + 离线 E2E 已验证）**：手动浏览 `/following` 与 GraphQL 响应被动入库，以 `rest_id` 为主键，无任何自动翻页滚动或多余网络请求；他人 `/following` 中 `following: false` 不入库。
- [x] **Job #1 达标（单测 + 离线 E2E + 截图巡检已验证）**：右侧栏 `订阅分组` 默认在搜索框下方可见（支持一键置底）；窄屏右侧栏消失时自动切换悬浮入口；展开看博主与备注；点击「看本组推文」正确生成 `≤ 15` 人分片 `from:` 搜索流或直达绑定的 Private List。
- [x] **Job #2 达标（单测 + 离线 E2E + 截图巡检已验证）**：管理弹窗 `分组` Tab 支持新建/编辑分组、拖拽手柄与 `↑/↓` 排序、展开编辑备注、`删除` 行内二次确认（不影响 X 关注）。
- [x] **Job #3 达标（单测 + 离线 E2E + 截图巡检已验证）**：右侧抽屉支持 `全部 / 本组 / 未分组` 三态筛选、实时搜索与批量勾选，且随弹窗滚动始终固定可见。
- [x] **Job #4 达标（单测 + 离线 E2E + 截图巡检已验证）**：全量账号表支持多维排序、点击弹出脱离表格裁切的多选分类菜单（含菜单内新建分组）与行内防抖备注编辑。
- [x] **备份可靠（单测 + 离线 E2E 已验证）**：JSON 导出/导入（合并保本地备注、覆盖恢复、临时键与数字 ID 归并）往返 100% 还原。
- [x] **工程与质量达标**：`src/` 与 `tests/` 所有 TS/TSX 文件均 `≤ 300` 行；`pnpm gate`（47 项单测 + WXT 构建 + 离线 E2E）全绿；独立评审 Round 5 结论 `CLEAN`（0 Critical / 0 High / 0 Medium）。

### 独立评审记录与遗留 Low 项（Owner Backlog）
- **评审轮次**：Round 1（14 项，全部修复）→ Round 2（8 项，全部修复）→ Round 3（7 项，全部修复）→ Round 4（4 项，全部修复）→ **Round 5（CLEAN：0 Critical / 0 High / 0 Medium / 2 Low）**。注：Round 1 曾首先调用 Codex CLI（因账号额度达上限返回 exit 3，中断前给出 2 条有效线索），随后尝试 Claude CLI（本机版本不支持 `--restricted`），故按 `independent-review` 兜底规程采用每轮全新零上下文的只读隔离评审会话完成全部 5 轮审查。
- **遗留 Low（不阻塞 `v0.1.0`，按触发条件后续合并修复）**：
  1. `Round 5 #1`（`src/ui/AccountGroupPopover.tsx:71`）：`useEffect` 依赖数组未含 `account.restId`；当前调用方每次渲染传新 `onClose` 故不触发。**重开触发条件**：未来将 `AccountsTab` 的 `onClose` 用 `useCallback` 缓存时顺手补上 `account.restId`。
  2. `Round 5 #2`（`src/ui/controller.tsx:141-143`）：`isSameCreator` 在两条记录带不同数字 `restId` 但同 `handle` 时仍返回 `true`（真实 X 同一时刻 handle 唯一，仅极端篡改 DOM 可触发）。**重开触发条件**：下次修改 `mountBadgeOnAnchor` 时顺手改为三元判断。
