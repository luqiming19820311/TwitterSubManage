<div align="center">

# 🗂️ TwitterSubManage

**X (Twitter) 订阅分组与博主备注插件：零写操作 · 本地优先 · 按专题刷推**

![Version](https://img.shields.io/badge/version-v0.1.6-blue)
![Manifest](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![Stack](https://img.shields.io/badge/WXT%20%2B%20React%2019-TypeScript-3178C6?logo=typescript&logoColor=white)
![Storage](https://img.shields.io/badge/storage-100%25%20Local-success)
![Stars](https://img.shields.io/github/stars/luqiming19820311/TwitterSubManage?style=flat)
![Last Commit](https://img.shields.io/github/last-commit/luqiming19820311/TwitterSubManage)

[快速开始](#快速开始) · [核心功能](#核心功能) · [使用流程](#使用流程) · [安全与隐私](#安全与隐私) · [开发与测试](#开发与测试) · [常见问题](#常见问题)

</div>

---

## ✨ 这是什么？

一个注入 `x.com` / `twitter.com` 网页端的 **Chrome 扩展程序（Manifest V3）**，让你像使用 PocketTube 管理 YouTube 订阅一样，按专题文件夹管理 X 关注博主、记录私人备注，并随时一键只看某一分组的最新推文。

```text
痛点 1：关注了几百个博主，时间线太杂乱，只想集中看「AI / 独立开发」？
方案  ：展开右侧栏「订阅分组」→ 点击「看本组推文」，直达 X 原生最新搜索流或绑定 List

痛点 2：刷到某位关注者，却忘了“当初为什么关注他 / 他擅长什么”？
方案  ：在关注页、主页或管理弹窗随时写下个人备注，博主改名 @handle 也永不丢失

痛点 3：担心第三方扩展自动翻页、调官方接口导致账号风控或数据外泄？
方案  ：纯被动采集 + 零写请求 + 100% 本地存储，支持一键导出 JSON 随时迁移备份
```

**核心能力**：浏览 X 时被动识别账号（`rest_id`） → 文件夹分组与个人备注 → 一键聚焦阅读本组推文

---

## 🚀 核心功能

<table>
  <tr>
    <td valign="top" width="50%">
      <h3>📌 右侧栏「订阅分组」卡片</h3>
      <ul>
        <li><strong>灵活挂载</strong>：默认置顶在 X 搜索框下方，支持一键切换至 <code>Who to follow</code> 下方</li>
        <li><strong>窄屏兜底</strong>：窗口较窄、X 隐藏右侧栏时，自动切换为页面悬浮入口按钮</li>
        <li><strong>分组速览</strong>：点击展开查看组内博主头像、<code>@handle</code> 与个人备注，支持拖拽与 <code>↑/↓</code> 排序</li>
        <li><strong>一键看推文</strong>：<code>≤ 15</code> 人自动拼接 <code>from:</code> 最新搜索流；<code>&gt; 15</code> 人自动分段或跳转已绑定的 X Private List</li>
      </ul>
    </td>
    <td valign="top" width="50%">
      <h3>🗂️ 全屏管理弹窗与批量归类</h3>
      <ul>
        <li><strong>分组视图</strong>：新建 / 编辑分组、拖拽重排、行内展开编辑成员备注、<code>删除</code> 行内二次确认（绝不取关 X 账号）</li>
        <li><strong>批量归类抽屉</strong>：支持 <code>全部 / 本组 / 未分组</code> 三态筛选、昵称/账号/备注实时搜索与批量勾选</li>
        <li><strong>全量账号表</strong>：支持多维排序、点击弹出多选分类菜单（含菜单内即时新建分组）与行内防抖备注编辑</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td valign="top" width="50%">
      <h3>⚡ 站内快捷体验与主题适配</h3>
      <ul>
        <li><strong>行内快捷标签</strong>：在 <code>/following</code> 列表与博主主页旁注入轻量「分组 / 备注」触发入口</li>
        <li><strong>防丢位置优化</strong>：在 <code>/following</code> 点击博主卡片自动新标签页打开，避免返回时列表被 X 强制刷新</li>
        <li><strong>滚动锚点恢复</strong>：记录并恢复 <code>/following</code> 列表浏览锚点，整理长列表更顺滑</li>
        <li><strong>Shadow DOM 隔离</strong>：零侵入 X 页面样式，自动适配深色（Dark）/ 暗蓝（Dim）/ 浅色（Light）三套主题</li>
      </ul>
    </td>
    <td valign="top" width="50%">
      <h3>💾 本地优先与 JSON 备份</h3>
      <ul>
        <li><strong>纯本地存储</strong>：所有数据仅存于 <code>chrome.storage.local</code>，无后端服务器、无遥测上报</li>
        <li><strong>一键导出备份</strong>：导出结构化 JSON 文件（<code>twittersubmanage-backup-YYYY-MM-DD.json</code>），可存入 Obsidian 等笔记库</li>
        <li><strong>双模式导入</strong>：支持「合并导入」（保留现有备注补齐分组）与「覆盖恢复」</li>
        <li><strong>数据透明可控</strong>：实时统计已采集账号数、数字 <code>rest_id</code> 覆盖数与备注数，支持二次确认清空</li>
      </ul>
    </td>
  </tr>
</table>

---

## ⚡ 快速开始

### 1. 环境准备
- [Node.js](https://nodejs.org/) `18+`
- [pnpm](https://pnpm.io/)
- Chrome / Edge 等 Chromium 内核浏览器

### 2. 克隆并构建扩展

```bash
git clone https://github.com/luqiming19820311/TwitterSubManage.git
cd TwitterSubManage
pnpm install
pnpm build
```

构建完成后，扩展包将生成在 `.output/chrome-mv3` 目录。

### 3. 加载到 Chrome 浏览器

1. 打开浏览器地址栏输入 `chrome://extensions/`
2. 打开右上角 **开发者模式（Developer mode）**
3. 点击左上角 **加载已解压的扩展程序（Load unpacked）**
4. 选择项目根目录下的 `.output/chrome-mv3` 文件夹
5. 打开或刷新 `https://x.com`，即可在右侧栏看到 **「订阅分组」** 卡片

---

## 💡 使用流程

1. **被动采集关注列表**：打开自己的 `https://x.com/following` 页面并像平时一样浏览，屏幕出现过的已关注账号会自动入库。
2. **创建分组并批量归类**：点击右侧栏「管理弹窗」→ `+ 创建新分组` → 点击 `N 账号 >` 打开右侧抽屉，勾选对应博主；也可在 `/following` 列表或博主主页旁直接点快捷标签归类。
3. **随时记录博主备注**：在分组展开列表、全量账号表或站内快捷标签中直接输入备注（自动保存），彻底告别“忘了为什么关注”。
4. **按专题刷推文**：在右侧栏展开任意分组，点击 **「看本组推文」**，即可在新标签页打开该组博主的最新时间线（超过 15 人的大分组建议在分组设置中绑定一个 X Private List URL 以获得最佳体验）。

---

## 🛡️ 安全与隐私

| 设计约束 | 具体实现 |
|---|---|
| **永久主键 (`rest_id`)** | 所有账号均以 X 永久数字 `rest_id` 为主键（临时 DOM 兜底记录会在首次捕获 GraphQL 响应时自动归并升级），**博主改名 `@handle` 不丢分组与备注** |
| **纯被动采集** | 仅在 `MAIN` world 只读旁听用户正常浏览触发的响应 JSON 与可见 DOM，**零自动滚动、零合成网络请求、零 X 写接口调用** |
| **本地优先存储** | 仅使用 `chrome.storage.local` + 手动 JSON 导入/导出，不使用容量受限的 `chrome.storage.sync`，不上传任何用户数据 |
| **最小权限声明** | `manifest` 仅申请 `storage` 权限，且生效域名严格限定在 `https://x.com/*` 与 `https://twitter.com/*` |

---

## 🛠️ 开发与测试

### 常用命令

```bash
pnpm dev        # 启动 WXT 开发模式
pnpm build      # 构建生产产物 (.output/chrome-mv3)
pnpm zip        # 打包可分发的 zip 压缩包
pnpm typecheck  # TypeScript 类型检查
pnpm test       # 运行 Vitest 单元测试（离线 fixture）
pnpm e2e        # 运行 Playwright 离线仿真页面端到端测试
pnpm gate       # 全量门禁：typecheck + test + build + e2e
```

### 目录结构

```text
.
├── design/                # 设计系统 Token 与组件样式 (tokens.css / kit.css)
├── docs/                  # 产品调研提案与 v1 构建计划
├── public/icon/           # 扩展图标资源 (16/32/48/128px)
├── src/
│   ├── adapters/          # X DOM 单点选择器 (x-dom.ts)、GraphQL 解析与 Feed URL 拼接
│   ├── domain/            # 领域类型定义与主键/URL 规范化
│   ├── entrypoints/       # content script 与 MAIN world 只读旁听脚本
│   ├── storage/           # chrome.storage.local 驱动、仓储操作与 JSON 导入/导出
│   └── ui/                # Shadow DOM 宿主、右侧栏、管理弹窗、抽屉与站内快捷入口
├── tests/
│   ├── e2e/               # 本地离线 X 三列仿真测试页与 E2E 用例
│   ├── fixtures/          # 脱敏的 X HTML 与 GraphQL 响应样本
│   └── unit/              # 单元与回归测试套件
├── package.json
└── wxt.config.ts
```

---

## ❓ 常见问题

<details>
<summary><strong>1. 在插件里删除分组或移出成员，会取消关注 X 上的博主吗？</strong></summary>

完全不会。所有分组与备注均为本地管理视图，插件**没有任何 X 写操作权限**，不会影响你在 X 上的任何关注关系。

</details>

<details>
<summary><strong>2. 为什么安装后没有一次性自动导入我所有的关注账号？</strong></summary>

为了避免自动翻页滚动或批量调接口触发 X 风控限制，本插件采用**纯被动采集**策略。你只需正常打开自己的 `/following` 页面往下刷，页面加载过的关注账号就会自动记录入库。

</details>

<details>
<summary><strong>3. 分组超过 15 个博主后，为什么会拆成多段或提示绑定 Private List？</strong></summary>

X 原生搜索 URL 对 `from:` 查询长度有限制，超过约 15 个账号容易被截断或报错。因此插件默认按每段 `≤ 15` 人安全分片；若你经常浏览大分组，在 X 创建一个仅自己可见的 **Private List** 并将链接绑定到分组，即可每次一键直达完整列表流。

</details>

<details>
<summary><strong>4. 换电脑或重装浏览器时如何迁移数据？</strong></summary>

在管理弹窗切换到 **「备份与设置」** 标签页，点击 **「导出 JSON 备份」** 保存文件；在新设备安装插件后，选择 **「导入 JSON 备份」**（支持合并或覆盖）即可完整还原所有分组、排序、绑定链接与个人备注。

</details>
