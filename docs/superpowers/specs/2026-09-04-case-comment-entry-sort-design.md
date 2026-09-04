# 「我的评论」入口 + 我的发布排序优化 — 设计文档

- **版本**：V2.5.4（规划）
- **日期**：2026-09-04
- **状态**：设计已确认，待评审
- **关联**：V2.5.2「我的发布入口 + 未读角标」、V2.5.3「我的发布改左右子 Tab + gallery」
- **前置**：V2.5.2 已实现 `square_cases.lastReadCommentTime`、`listMyPublished` 附 `unreadCount`、`markCaseCommentsRead`

---

## 1. 背景与问题

V2.5.2/V2.5.3 已在「我的灵感」Tab 内置顶提供「我的发布」子 Tab，屋主可感知新评论。但存在两个缺口：

1. **入口太深**：屋主在「我的」页只能看到吐槽相关统计，没有入口直达自己的已发布案例；须先切到「灵感广场 → 我的灵感 → 我的发布」才能看到，路径长、不易发现。
2. **排序不合理**：`listMyPublished` 目前按发布时间倒序。有讨论（新评论/回复）的案例无法靠前，屋主不易一眼看到"哪个案例正在被热议"。

## 2. 目标与范围

- **目标**：在「我的」页提供「我的评论」直达入口（即我的发布），并按"最后活跃时间"排序展示，让屋主快速感知被评论/讨论中的案例。
- **本期（V2.5.4）做**：
  - 「我的」页吐槽统计区新增「我的评论」统计项（我的发布案例数 + 未读红点）
  - 点击直达灵感广场「我的灵感」Tab 的「我的发布」子 Tab
  - `listMyPublished` 排序改为"最后活跃时间"（有评论按最新评论时间，无评论按发布时间）
- **本期不做**：
  - 独立的"我的评论列表页"（跳转沿用「我的发布」子 Tab，不做新页面）
  - 排序方式记忆、切换开关（用户无此诉求）
  - 分页优化（个人发布量小，全量返回；YAGNI）

## 3. 设计决策（已与产品确认）

| 决策点 | 结论 |
|--------|------|
| 入口位置 | 「我的」页吐槽统计区（我的吐槽/我的回应/被认同）右侧新增第四项「💬 我的评论」 |
| 统计项内容 | 显示我的发布案例数；有未读评论时数字旁叠加未读红点（未读总数） |
| 跳转目标 | 灵感广场「我的灵感」Tab →「我的发布」子 Tab |
| 排序规则 | 每个案例排序键 = max(发布时间, 最新评论时间)，整体倒序（"最后活跃时间"） |
| 实现方式 | `listMyPublished` 拉全量（上限 100）+ 内存排序；不维护冗余排序字段 |

## 4. 入口与跳转设计

「我的」页吐槽统计区由四项组成，前三个点击仍走吐槽逻辑：

```
┌──────────────────────────────┐
│  [我的页面 · 吐槽统计区]       │
│  12       3        5        2   ●1 │
│  我的吐槽  我的回应  被认同   我的评论 │ ← 第四项（发布数，未读红点）
└──────────────────────────────┘
```

**点击「我的评论」**：
- 未登录：`onMyComment` 仍跳转，进入「我的发布」子 Tab 后由现有未登录引导接管（不额外拦截）
- 已登录：`wx.switchTab({ url: '/pages/square/index' })`，自动定位「我的灵感」Tab +「我的发布」子 Tab

**定位机制**（复用现有 `pendingSquareTab` + 新增子 Tab 信号）：
- mine 页 `onMyComment` 写入 `globalData.pendingSquareTab = 'mine'` + `globalData.pendingSquareSubTab = 'publish'`
- `square/index.onShow` 已处理 `pendingSquareTab`（切到 mine Tab 并转发 `onPageShow` 给组件）
- `inspiration-view` 在 `attached` 与 `onPageShow` 时检查 `globalData.pendingSquareSubTab`，存在则 `setData({ activeSubTab })` 并清空信号（幂等，消费一次）

## 5. 排序设计（云函数 `listMyPublished` 改造）

**现状**：`where({ _openid, status:'published' }).orderBy('createTime','desc').skip().limit()` + 本页 unreadCount。

**改后**：
1. `count()` 得 `total`
2. 拉取全部（`limit` 上限 100；个人发布量远小于此）
3. 对每个案例并行查询 `square_comments` 中该 caseId 的**最新评论时间**（含回复，`createTime` 最大），失败降级为 0
4. 计算 `sortTime = max(createTime, latestCommentTime)`，按 `sortTime` 倒序内存排序
5. 保持每条附加 `unreadCount`（`createTime > lastReadCommentTime` 的一级+回复数）
6. 返回 `{ list(全量), total, hasMore:false }`，并新增 `unreadTotal`（Σ unreadCount，供 mine 页统计直接使用）

**效果**：有最新评论的案例排最前（活跃讨论优先）；无评论按发布时间；未读角标/红点逻辑不变。

## 6. 前端改动

| 文件 | 改动 |
|------|------|
| `cloudfunctions/square/index.js` | `listMyPublished` 排序改造 + 返回 `unreadTotal` |
| `pages/mine/index.{js,wxml,wxss}` | 第四统计项「💬 我的评论」；`onMyComment` 写跳转信号；`loadMyPublishStats` 调 `listMyPublished` 取 `total` + `unreadTotal`（失败降级 0） |
| `components/inspiration-view/index.js` | `attached`/`onPageShow` 消费 `pendingSquareSubTab`；`loadMyPublished` 用大 pageSize 拉全量（一次渲染） |
| `pages/square/index.js` | 无需改（onShow 已转发 onPageShow） |

**未读渲染**：mine 统计项红点 = `unreadTotal`；「我的发布」子 Tab 红点 = Σ unreadCount（现有）。

## 7. 交互流程

```
我的 → 我的评论（发布数 2 · 红点 1）
  → switchTab 灵感广场 → 我的灵感 Tab → 我的发布子 Tab（自动选中）
  → 案例按最后活跃时间排序，最热的讨论在前
  → 点进详情 → markCaseCommentsRead 清零 → 返回 → 我的发布红点/统计红点刷新
```

## 8. 边界与错误处理

| 场景 | 处理 |
|------|------|
| 未登录 | 统计显示 0/无红点；点击跳转后由子 Tab 现有未登录引导接管 |
| 历史案例无评论 | sortTime = 发布时间 |
| 评论时间查询失败 | 该案例 latestCommentTime 降级为 0（即按发布时间） |
| 个人发布 > 100 | 仅返回前 100（YAGNI，当前不处理） |
| 云函数失败 | mine 统计静默降级 0；子 Tab 已静默降级 |

## 9. 测试方案

- **云函数**：`listMyPublished` 排序（有评论按最新评论时间 / 无评论按发布时间 / 混合 / latestCommentTime 取含回复 / unreadTotal 汇总）
- **前端**（沿用 Page/Component mock 模式）：
  - mine 页统计项渲染（发布数 + 红点显隐）、`onMyComment` 写入双信号
  - inspiration-view 消费 `pendingSquareSubTab` 切换子 Tab（attached/onPageShow）
- **回归**：square 75 项 + 评论 71 项不回归

## 10. 不做的事（YAGNI）

- 不做独立"我的评论列表页"、不做排序切换开关、不做发布量分页加载更多
- 不维护 `square_cases.lastActiveTime` 冗余字段（内存排序已满足，个人数据量小）
