# 装明白 (Zhuang Ming Bai) — Code Wiki

> 装修验收辅助工具 · 让装修过程更透明、更放心

---

## 目录

1. [项目概述](#1-项目概述)
2. [项目整体架构](#2-项目整体架构)
3. [技术栈](#3-技术栈)
4. [Web 前端 (React)](#4-web-前端-react)
5. [微信小程序 (miniprogram)](#5-微信小程序-miniprogram)
6. [云函数 (cloudfunctions)](#6-云函数-cloudfunctions)
7. [数据层](#7-数据层)
8. [页面路由与导航](#8-页面路由与导航)
9. [项目运行方式](#9-项目运行方式)
10. [依赖关系](#10-依赖关系)
11. [辅助工具脚本](#11-辅助工具脚本)

---

## 1. 项目概述

**装明白**是一款面向装修业主的验收辅助工具，帮助用户系统化地完成装修各阶段的验收检查，避免施工中被漏项、增项、偷工减料等问题困扰。

### 核心功能

| 功能模块 | 说明 |
|---------|------|
| **进度管理** | 5大阶段（前期准备→基础工程→面子工程→安装工程→收尾入住），线性推进 |
| **验收清单** | 6大工种（水电/防水/瓦工/木工/油漆/安装），共65项验收标准，支持快速/详细双模式 |
| **记账管理** | 记录装修花费，按工种分类统计，支持预算与实际对比 |
| **工人管理** | 添加/管理各工种工人信息，含报价和阶段关联 |
| **灵感收集** | 按子阶段收集装修灵感图片 |
| **知识库** | 装修知识浏览，含术语翻译层 |
| **参考图对比** | 部分验收项附带合格/不合格参考图片 |

### 产品版本

- **V1.3 (当前)**: 毛坯房装修验收，65项验收标准，4大Tab（进度/验收/记账/我的）
- **V1.4**: 强化验收流程，增加拍照和备注
- **V2.0**: 计划支持二手房改造

---

## 2. 项目整体架构

```
zmb_mini/
├── src/                          # 🟦 Web前端 (React UI原型)
│   ├── App.tsx                   # 应用主组件 + 底部Tab导航
│   ├── main.tsx                  # 入口文件
│   ├── index.css                 # 全局样式 + Tailwind组件层
│   ├── lib/utils.ts              # 工具函数 (cn)
│   ├── pages/                    # 页面组件
│   │   ├── ProgressPage.tsx      # 进度页
│   │   ├── InspectionPage.tsx    # 验收页
│   │   ├── BookkeepingPage.tsx   # 记账页
│   │   └── ProfilePage.tsx       # 个人中心页
│   └── components/ui/            # 通用UI组件
│       ├── button.tsx
│       └── card.tsx
│
├── miniprogram/                  # 🟩 微信小程序 (生产应用)
│   ├── app.js                    # 小程序入口 + 云开发初始化 + 登录/同步
│   ├── app.json                  # 全局配置 + 页面注册 + TabBar
│   ├── app.wxss                  # 全局样式
│   ├── data/                     # 数据层
│   │   ├── checklist.js          # 65项验收标准数据
│   │   ├── stages.js             # 5大阶段/子阶段定义 + 装修类型
│   │   └── preparation.js        # 前期准备阶段数据
│   ├── pages/                    # 页面模块
│   │   ├── progress/             # 进度页
│   │   ├── checklist/            # 验收清单页 + 结果页
│   │   ├── bookkeeping/          # 记账页
│   │   ├── budget/               # 预算对比页
│   │   ├── worker/               # 工人管理页
│   │   ├── inspiration/          # 灵感收集页
│   │   ├── knowledge/            # 知识库页
│   │   ├── reference/            # 参考图页
│   │   ├── profile/              # 个人资料编辑页
│   │   └── type-select/          # 装修类型选择页
│   ├── packageRefA/              # 分包A - 参考图片资源
│   └── images/                   # 图标资源
│
├── cloudfunctions/               # ☁️ 微信云函数
│   ├── initDB/                   # 数据库初始化
│   ├── user/                     # 用户登录/资料管理
│   ├── checklist/                # 验收结果存取
│   ├── bookkeeping/              # 记账数据CRUD
│   ├── budget/                   # 预算设置与对比
│   ├── progress/                 # 进度数据同步
│   ├── worker/                   # 工人信息管理
│   ├── inspiration/              # 灵感图片管理
│   ├── common/                   # 公共常量/枚举
│   └── quickstartFunctions/      # 快速启动Demo函数
│
├── index.html                    # Web入口HTML
├── vite.config.ts                # Vite构建配置
├── tailwind.config.ts            # Tailwind CSS配置
├── tsconfig.json / tsconfig.app.json  # TypeScript配置
├── postcss.config.js             # PostCSS配置
├── package.json                  # Web前端依赖
├── project.config.json           # 微信小程序项目配置
└── generate_excel.py             # 六维人群画像Excel生成脚本
```

### 架构图

```
┌─────────────────────────────────────────────────────┐
│                   用户终端                            │
│  ┌──────────────────┐  ┌──────────────────────────┐ │
│  │  Web浏览器 (React) │  │  微信小程序 (miniprogram) │ │
│  │  UI原型/演示       │  │  生产应用                  │ │
│  └──────────────────┘  └──────────┬───────────────┘ │
└───────────────────────────────────┼──────────────────┘
                                    │ wx.cloud.callFunction()
                                    ▼
┌─────────────────────────────────────────────────────┐
│           微信云开发 (Tencent CloudBase)              │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐             │
│  │ 云函数    │ │ 云数据库  │ │ 云存储    │             │
│  │ user     │ │ users    │ │ 图片/文件 │             │
│  │ checklist│ │ checklist│ │          │             │
│  │ bookkeep │ │ bookkeep │ │          │             │
│  │ budget   │ │ budgets  │ │          │             │
│  │ progress │ │ stage_pr │ │          │             │
│  │ worker   │ │ workers  │ │          │             │
│  │ inspirat.│ │ inspirat.│ │          │             │
│  └──────────┘ └──────────┘ └──────────┘             │
└─────────────────────────────────────────────────────┘
```

---

## 3. 技术栈

### Web前端 (React)

| 类别 | 技术 | 版本 |
|------|------|------|
| 框架 | React | ^18.3.1 |
| 构建工具 | Vite | ^6.0.5 |
| 样式 | Tailwind CSS | ^3.4.17 |
| 语言 | TypeScript | ~5.6.2 |
| 图标 | lucide-react | ^0.468.0 |
| 工具 | class-variance-authority | ^0.7.1 |
| 工具 | clsx + tailwind-merge | ^2.1.1 / ^2.6.0 |

### 微信小程序

| 类别 | 技术 |
|------|------|
| 框架 | 原生微信小程序 (WXML + WXSS + JS) |
| 基础库 | 3.16.0 |
| 云开发 | wx-server-sdk ~2.4.0 |
| 样式 | rpx 响应式布局 |

### 云函数

| 类别 | 技术 |
|------|------|
| 运行时 | Node.js (微信云函数) |
| SDK | wx-server-sdk ~2.4.0 |
| 数据库 | 云开发 JSON 文档型数据库 |

---

## 4. Web 前端 (React)

Web前端是一个 **UI原型/演示版本**，用于展示产品设计效果，不连接后端数据。

### 4.1 入口文件

- [main.tsx](file:///workspace/src/main.tsx) — 渲染根组件到 `<div id="root">`
- [index.html](file:///workspace/index.html) — HTML入口，标题为"装明白 V1.3 - 装修验收辅助工具"

### 4.2 主组件 App.tsx

[App.tsx](file:///workspace/src/App.tsx) — 应用主组件，负责底部Tab导航和页面切换。

**Tab类型定义**:
```typescript
type TabType = 'progress' | 'inspection' | 'bookkeeping' | 'profile'
```

**四个Tab页面**:
| Tab | 图标 | 组件 | 说明 |
|-----|------|------|------|
| 进度 | Home | ProgressPage | 装修阶段进度展示 |
| 验收 | CheckSquare | InspectionPage | 验收清单检查 |
| 记账 | Wallet | BookkeepingPage | 花费记录统计 |
| 我的 | User | ProfilePage | 个人信息与设置 |

### 4.3 页面组件

#### ProgressPage.tsx
[ProgressPage.tsx](file:///workspace/src/pages/ProgressPage.tsx) — 进度管理页面

- **Stage 接口**: `{ id, name, icon, status, tasks }`
- **阶段列表**: 设计 → 水电 → 泥木 → 油漆 → 安装
- **状态**: `current` (进行中) / `completed` (已完成) / `locked` (锁定)
- **StageDetailPage**: 点击当前阶段进入详情，展示"该做什么/怎么验收/下一步准备"

#### InspectionPage.tsx
[InspectionPage.tsx](file:///workspace/src/pages/InspectionPage.tsx) — 验收检查页面

- **验收模式**: `quick` (快速验收，仅核心项) / `detailed` (详细验收，全部项)
- **优先级筛选**: `all` / `core` / `important` / `optional`
- **InspectionItem 接口**: `{ id, category, name, priority, standard, whyImportant }`
- **InspectionExecutionPage**: 逐项验收执行界面，含进度条、参考图对比、通行/不合格/跳过按钮

#### BookkeepingPage.tsx
[BookkeepingPage.tsx](file:///workspace/src/pages/BookkeepingPage.tsx) — 记账管理页面

- **ExpenseRecord 接口**: `{ id, date, category, subcategory, amount, description }`
- **分类统计**: 硬装/软装/其他支出，含百分比
- **AddExpensePage**: 记账表单，含金额/分类/子类别/日期

#### ProfilePage.tsx
[ProfilePage.tsx](file:///workspace/src/pages/ProfilePage.tsx) — 个人中心页面

- **Worker 接口**: `{ id, name, type, phone, rating, reviewCount, ratingDistribution }`
- **HouseTypeSelector**: 房屋类型选择（毛坯房/二手房）
- **WorkerDetailPage**: 工人详情，拨打电话，评分分布

### 4.4 UI组件

#### Card
[card.tsx](file:///workspace/src/components/ui/card.tsx) — 通用卡片组件，提供 `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`

#### Button
[button.tsx](file:///workspace/src/components/ui/button.tsx) — 通用按钮组件，使用 `class-variance-authority` 实现变体系统：

- **variant**: `default` / `destructive` / `outline` / `secondary` / `ghost` / `link` / `success`
- **size**: `default` / `sm` / `lg` / `xl` / `icon`

### 4.5 工具函数

[utils.ts](file:///workspace/src/lib/utils.ts) — `cn()` 函数，合并 `clsx` 和 `tailwind-merge`，用于条件化CSS类名。

### 4.6 样式系统

[index.css](file:///workspace/src/index.css) — 定义完整的CSS变量系统和组件样式层：

- **主题色**: 专业蓝色系 (`--primary: 210 100% 56%`)
- **功能色**: success (绿), warning (黄), info (蓝), destructive (红)
- **暗色模式**: 通过 `.dark` 类切换
- **组件样式**: 优先级标签、模式卡片、筛选Tab、验收项卡片、底部导航、浮动按钮、进度条、阶段卡片、评分星星

---

## 5. 微信小程序 (miniprogram)

小程序是项目的**生产应用主体**，包含完整的业务逻辑和数据交互。

### 5.1 应用入口

#### app.js
[app.js](file:///workspace/miniprogram/app.js) — 小程序生命周期入口

**关键函数**:

| 函数 | 说明 |
|------|------|
| `onLaunch()` | 初始化云开发环境 (`env: cloud1-d0gc2bbth663a7319`)，调用 `login()` |
| `login()` | 调用 `user` 云函数登录，8秒超时降级为本地模式 |
| `pullCloudData()` | 启动时从云端拉取进度数据同步到本地 storage |
| `syncProgressToCloud()` | 将本地进度数据同步到云端 |
| `callCloudFunction(name, data)` | 封装云函数调用，返回 Promise |

**globalData**:
```javascript
{
  openid: null,       // 用户唯一标识
  isNew: false,       // 是否新用户
  userInfo: null,     // 用户信息
  cloudAvailable: true // 云开发是否可用
}
```

#### app.json
[app.json](file:///workspace/miniprogram/app.json) — 全局配置

**注册页面**: 16个页面，涵盖进度、验收、记账、工人、灵感、知识库、资料编辑等

**分包**:
- `packageRefA`: 参考图片分包
- `packageRefB`: 参考图片分包B

**TabBar**: 4个主要Tab
| Tab | 路径 | 颜色 |
|-----|------|------|
| 进度 | pages/progress/index | #FF6B35 (橙) |
| 验收 | pages/checklist/checklist | #FF6B35 |
| 记账 | pages/bookkeeping/index | #FF6B35 |
| 我的 | pages/mine/index | #FF6B35 |

#### app.wxss
[app.wxss](file:///workspace/miniprogram/app.wxss) — 全局样式，定义了基础的卡片、按钮、徽章、进度条、空状态等样式，主色为 `#FF6B35` (橙色)。

### 5.2 数据层

#### checklist.js — 验收清单核心数据
[checklist.js](file:///workspace/miniprogram/data/checklist.js) — 项目最核心的数据文件，定义6大工种65项验收标准。

**数据结构**:
```javascript
{
  "工种名": {
    icon: "💡",
    summary: "概述",
    items: [{
      id: "sd_01",           // 唯一标识
      name: "验收项名称",
      desc: "通俗解释",
      priority: "core",       // core/important/optional
      why_core: "为什么必须做",
      inspect_method: "检测方法",
      common_problem: "常见坑点",
      reference_images: []   // 参考图文件名
    }]
  }
}
```

**各工种核心项数量**:
| 工种 | 核心项 | 重要项 | 可选项 | 总计 |
|------|--------|--------|--------|------|
| 水电 | 7 | 5 | 3 | 15 |
| 防水 | 5 | 3 | 2 | 10 |
| 瓦工 | 6 | 4 | 2 | 12 |
| 木工 | 5 | 3 | 2 | 10 |
| 油漆 | 5 | 3 | 2 | 10 |
| 安装 | 4 | 3 | 1 | 8 |
| **合计** | **32** | **21** | **12** | **65** |

#### stages.js — 阶段定义
[stages.js](file:///workspace/miniprogram/data/stages.js) — 装修阶段与子阶段定义

**装修类型**:
| 类型 | ID | 说明 |
|------|-----|------|
| 毛坯房装修 | rough | MVP支持 |
| 二手房翻新 | second | MVP支持，含拆旧和换窗 |
| 局部装修 | partial | ⏳ 延后 |
| 精装房改造 | luxury | ⏳ 延后 |

**5大阶段**:
| 阶段 | 子阶段 | 说明 |
|------|--------|------|
| 前期准备 | 精细验房、设计方案确认、物业报备 | 开工前准备 |
| 基础工程 | 拆改、换窗、水电、防水、瓦工 | 隐蔽工程核心 |
| 面子工程 | 木工、油漆 | 可见效果 |
| 安装工程 | 吊顶、橱柜、木门、地板、灯具、卫浴 | 主材安装 |
| 收尾入住 | 保洁、通风、软装 | 入住前收尾 |

**`getStages(type)`**: 根据装修类型返回不同的阶段配置，毛坯房会移除 `second_only` 的子阶段。

#### preparation.js — 前期准备数据
[preparation.js](file:///workspace/miniprogram/data/preparation.js) — 前期准备阶段的任务清单

**3个子阶段**:
- sub_yf (精细验房): 6项检查任务
- sub_sj (设计方案确认): 5项确认任务
- sub_wy (物业报备): 4项办理任务

**关键函数**:
- `getSubStagesWithStatus()`: 获取带完成状态的子阶段列表
- `toggleItem(itemId)`: 切换事项完成状态，自动同步到云端
- `isAllCompleted()`: 检查是否全部完成

### 5.3 页面模块

#### 进度页 (progress/)
[progress/index.js](file:///workspace/miniprogram/pages/progress/index.js) — 装修进度管理核心页面

- **onLoad**: 检查装修类型，未选择则跳转选择页
- **initProgress(type)**: 根据装修类型和存储的进度位置初始化页面数据
- **loadCloudProgress()**: 从云端加载进度数据
- **goToDetail()**: 跳转到子阶段详情页
- **goToChecklist()**: 跳转到验收清单页
- **goToInspiration()**: 跳转到灵感收集页
- **goToWorker()**: 跳转到工人管理页

#### 验收清单页 (checklist/)
[checklist/checklist.js](file:///workspace/miniprogram/pages/checklist/checklist.js) — 验收清单交互页面

- **双模式**: `quick` (快速验收，仅核心项) / `detailed` (详细验收，全部项)
- **筛选**: 按优先级 `all` / `core` / `important` / `optional` 筛选
- **三值勾选**: 通过 / 有问题 / 不确定
- **拍照取证**: 支持拍照上传（最多3张）
- **备注**: 可为问题项添加备注
- **结果保存**: 本地存储 + 云端同步
- **进度推进**: 验收完成后自动推进到下一子阶段

[checklist/result.js](file:///workspace/miniprogram/pages/checklist/result.js) — 验收结果页

- 展示漏项、不确定项、已通过项
- 漏项附带预估价格范围
- 复制确认清单到剪贴板
- 支持继续检查

#### 记账页 (bookkeeping/)
[bookkeeping/index.js](file:///workspace/miniprogram/pages/bookkeeping/index.js) — 记账主页

- 显示今日/本月/总计花费
- 最近10条记录
- 本地数据 + 云端数据双重加载

#### 预算页 (budget/)
- **set**: 设置各工种预算和总预算
- **comparison**: 预算与实际花费对比，状态用绿/黄/红标识

#### 工人管理页 (worker/)
- **index**: 工人列表，按状态筛选
- **add**: 添加工人（姓名/工种/电话/来源/报价/备注）
- **detail**: 工人详情查看

#### 灵感收集页 (inspiration/)
- **index**: 按子阶段查看灵感图片
- **add**: 添加灵感（图片/备注/来源）

#### 知识库页 (knowledge/)
- **index**: 知识列表
- **detail**: 知识详情

#### 参考图页 (reference/)
- 展示合格/不合格参考图片对比

---

## 6. 云函数 (cloudfunctions)

所有云函数统一使用 `wx-server-sdk ~2.4.0`，通过 `cloud.DYNAMIC_CURRENT_ENV` 获取当前环境。

### 6.1 initDB — 数据库初始化
[initDB/index.js](file:///workspace/cloudfunctions/initDB/index.js)

- 自动创建4个核心集合: `users`, `bookkeeping`, `budgets`, `checklist_results`
- 返回各集合的初始化状态

### 6.2 user — 用户管理
[user/index.js](file:///workspace/cloudfunctions/user/index.js)

| 操作 | 类型 | 说明 |
|------|------|------|
| `login` | type: "login" | 获取openid，新用户自动创建记录 |
| `getProfile` | type: "getProfile" | 获取用户资料 |
| `updateProfile` | type: "updateProfile" | 更新用户资料（昵称/头像/城市/面积/房龄/档次） |

**用户数据结构**:
```javascript
{
  openid, nickName, avatarUrl, city, area,
  house_age, tier, current_stage, total_budget,
  created_at, updated_at
}
```

### 6.3 checklist — 验收结果管理
[checklist/index.js](file:///workspace/cloudfunctions/checklist/index.js)

| 操作 | 类型 | 说明 |
|------|------|------|
| `getList` | type: "getList" | 获取清单数据 |
| `saveResult` | type: "saveResult" | 保存验收结果（checked/unchecked/uncertain三分类） |
| `resetData` | type: "resetData" | 重置当前用户所有验收数据 |

### 6.4 bookkeeping — 记账管理
[bookkeeping/index.js](file:///workspace/cloudfunctions/bookkeeping/index.js)

| 操作 | 类型 | 说明 |
|------|------|------|
| `add` | type: "add" | 添加记账记录 |
| `list` | type: "list" | 分页查询记录（默认20条/页） |
| `summary` | type: "summary" | 汇总统计（今日/本月/总计/按工种） |
| `resetData` | type: "resetData" | 重置记账数据 |

**记账记录数据结构**:
```javascript
{
  openid, amount, category, trade, date,
  note, brand, unit_price, unit, created_at
}
```

### 6.5 budget — 预算管理
[budget/index.js](file:///workspace/cloudfunctions/budget/index.js)

| 操作 | 类型 | 说明 |
|------|------|------|
| `set` | type: "set" | 设置各工种预算和总预算 |
| `getComparison` | type: "getComparison" | 获取预算与实际花费对比 |
| `resetData` | type: "resetData" | 重置预算数据 |

**对比状态**: `green` (<80%) / `yellow` (80-100%) / `red` (>100%)

### 6.6 progress — 进度同步
[progress/index.js](file:///workspace/cloudfunctions/progress/index.js)

| 操作 | action | 说明 |
|------|--------|------|
| `getProgress` | getProgress | 获取当前用户进度 |
| `updateProgress` | updateProgress | 更新进度（阶段/子阶段/装修类型） |
| `completeSubStage` | completeSubStage | 标记子阶段为已完成 |
| `syncAllData` | syncAllData | 一次性同步所有进度数据 |
| `getAllData` | getAllData | 获取所有进度数据（启动时拉取） |

### 6.7 worker — 工人管理
[worker/index.js](file:///workspace/cloudfunctions/worker/index.js)

| 操作 | action | 说明 |
|------|--------|------|
| `list` | list | 按状态筛选工人列表 |
| `add` | add | 添加工人 |
| `update` | update | 更新工人信息 |
| `delete` | delete | 删除工人 |

**工人数据结构**:
```javascript
{
  openid, name, trade, phone, source,
  quotePrice, note, portfolio, relatedStages,
  status: 'candidate', rating, createdAt, updatedAt
}
```

### 6.8 inspiration — 灵感管理
[inspiration/index.js](file:///workspace/cloudfunctions/inspiration/index.js)

| 操作 | action | 说明 |
|------|--------|------|
| `list` | list | 按子阶段筛选灵感列表 |
| `add` | add | 添加灵感（图片/备注/来源） |
| `delete` | delete | 删除灵感 |

### 6.9 common — 公共常量
[common/index.js](file:///workspace/cloudfunctions/common/index.js)

- 工种列表: 水电、防水、瓦工、木工、油漆、安装、设计、拆改、软装、其他
- 分类: 主材、辅材、人工、其他
- 房龄: 新房、5年内、10年内、老房
- 档次: 简装、精装、豪装

### 6.10 quickstartFunctions — 快速启动Demo
[quickstartFunctions/index.js](file:///workspace/cloudfunctions/quickstartFunctions/index.js) — 云开发模板Demo函数，包含获取openid、小程序码、集合CRUD操作等示例。

---

## 7. 数据层

### 7.1 本地存储 (wx.Storage)

小程序使用本地存储缓存关键数据，支持离线使用：

| Key | 类型 | 说明 |
|-----|------|------|
| `decoration_type` | string | 装修类型 |
| `currentStageIndex` | number | 当前阶段索引 |
| `currentSubIndex` | number | 当前子阶段索引 |
| `progress_start_date` | string | 进度开始日期 |
| `prep_completed_items` | array | 前期准备已完成项ID |
| `completedSubs` | array | 已完成的子阶段ID列表 |
| `checklist_results_{trade}` | string(JSON) | 各工种验收结果 |
| `checkResults` | object | 全局验收结果汇总 |
| `bookkeepingRecords` | array | 本地记账记录 |
| `bookkeepingSummary` | object | 记账汇总缓存 |

### 7.2 云数据库集合

| 集合名 | 说明 | 主要字段 |
|--------|------|----------|
| `users` | 用户信息 | openid, nickName, city, area, house_age, tier, total_budget |
| `bookkeeping` | 记账记录 | openid, amount, category, trade, date, note |
| `budgets` | 预算设置 | openid, trade_budgets, total_budget |
| `checklist_results` | 验收结果 | openid, trade, checked_ids, unchecked_ids, uncertain_ids |
| `stage_progress` | 进度状态 | openid, currentStageIndex, currentSubIndex, completedSubs |
| `workers` | 工人信息 | openid, name, trade, phone, quotePrice, status |
| `inspirations` | 灵感记录 | openid, subId, images, note, source |

---

## 8. 页面路由与导航

### 小程序页面路由

```
TabBar页面:
  ├── pages/progress/index        → 进度
  ├── pages/checklist/checklist   → 验收
  ├── pages/bookkeeping/index     → 记账
  └── pages/mine/index            → 我的

子页面 (navigateTo):
  ├── pages/type-select/index     → 装修类型选择
  ├── pages/progress/detail       → 阶段详情
  ├── pages/checklist/result      → 验收结果
  ├── pages/bookkeeping/add       → 添加记账
  ├── pages/budget/set            → 预算设置
  ├── pages/budget/comparison     → 预算对比
  ├── pages/worker/index          → 工人列表
  ├── pages/worker/add            → 添加工人
  ├── pages/worker/detail         → 工人详情
  ├── pages/inspiration/index     → 灵感列表
  ├── pages/inspiration/add       → 添加灵感
  ├── pages/knowledge/index       → 知识库
  ├── pages/knowledge/detail      → 知识详情
  ├── pages/reference/index       → 参考图
  └── pages/profile/edit          → 资料编辑

分包:
  └── packageRefA/pages/reference/index → 参考图分包
```

### 用户流转路径

```
启动 → [未选装修类型] → type-select → progress/index
     → [已选装修类型] → progress/index (直接)
     
progress/index → detail → [前期准备] → 准备清单
              → detail → [施工阶段] → 阶段详情
              → checklist/checklist → result
              → inspiration/index
              → worker/index
              
checklist/checklist → result → progress/index
bookkeeping/index → add → budget/comparison
```

---

## 9. 项目运行方式

### 9.1 Web前端 (React)

**环境要求**: Node.js 18+

```bash
# 安装依赖
npm install

# 开发模式运行
npm run dev

# 构建生产版本
npm run build

# 预览构建结果
npm run preview
```

**注意**: 根目录 `package.json` 是微信小程序 Node 项目的配置，Web前端的实际依赖配置在 `package-副本20260607103806.json` 中。运行Web前端时需要先恢复该文件为 `package.json`。

**Web前端依赖** (来自 `package-副本20260607103806.json`):
```json
{
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "lucide-react": "^0.468.0",
    "tailwind-merge": "^2.6.0",
    "tailwindcss-animate": "^1.0.7"
  },
  "devDependencies": {
    "@types/react": "^18.3.18",
    "@types/react-dom": "^18.3.5",
    "@vitejs/plugin-react": "^4.3.4",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.49",
    "tailwindcss": "^3.4.17",
    "typescript": "~5.6.2",
    "vite": "^6.0.5"
  }
}
```

### 9.2 微信小程序

**环境要求**: 微信开发者工具 (基础库 3.16.0+)

1. 打开微信开发者工具
2. 导入项目，选择 `/workspace` 目录
3. 填写 AppID: `wx1b592138bf44886e`
4. 云开发环境ID: `cloud1-d0gc2bbth663a7319`

**云函数部署**:
```bash
# 使用 uploadCloudFunction.sh 脚本
# 或通过微信开发者工具手动上传每个云函数
```

**项目配置**:
- [project.config.json](file:///workspace/project.config.json): 小程序根目录 `miniprogram/`，云函数目录 `cloudfunctions/`
- [project.private.config.json](file:///workspace/project.private.config.json): 私有配置覆盖

### 9.3 辅助脚本

**generate_excel.py**: 生成六维人群画像分析Excel文件
```bash
python generate_excel.py
```
生成7个工作表：生活场景维度、人群身份维度、年龄阶段维度、核心痛点维度、情绪记忆维度、行动障碍维度、用户优先级矩阵。

---

## 10. 依赖关系

### 10.1 模块依赖图

```
miniprogram/app.js
  ├── data/stages.js          (阶段定义)
  ├── data/preparation.js     (准备阶段数据)
  ├── data/checklist.js       (验收清单数据)
  └── cloudfunctions/*        (通过 wx.cloud.callFunction)

pages/progress/index.js
  ├── data/stages.js
  └── data/preparation.js

pages/checklist/checklist.js
  └── data/checklist.js

pages/checklist/result.js
  └── data/checklist.js

cloudfunctions/budget/index.js
  └── cloudfunctions/bookkeeping/  (间接：读取bookkeeping集合)
```

### 10.2 数据流

```
用户操作 → 小程序页面
              ↓
        wx.Storage (本地缓存)
              ↓
        app.callCloudFunction()
              ↓
          云函数层
              ↓
         云数据库 (持久化)
              ↓
         app.pullCloudData() (启动时同步回本地)
```

### 10.3 同步机制

- **写操作**: 页面 → 本地Storage → 异步调用云函数写入云端
- **读操作**: 先读本地缓存，再异步拉取云端数据覆盖
- **降级策略**: 云函数不可用时，完全使用本地Storage，openid 设为 `local_dev_user`

---

## 11. 辅助工具脚本

| 文件 | 说明 |
|------|------|
| [generate_excel.py](file:///workspace/generate_excel.py) | 生成六维人群画像分析Excel (7个Sheet) |
| [uploadCloudFunction.sh](file:///workspace/uploadCloudFunction.sh) | 云函数批量部署脚本 |
| [generate_reference_images.ps1](file:///workspace/generate_reference_images.ps1) | 参考图生成脚本 (PowerShell) |

---

## 附录：项目文档索引

项目根目录包含大量产品设计和运营文档，以下是关键文档：

| 文档 | 说明 |
|------|------|
| 装明白-V1.3-PRD.md | V1.3 产品需求文档 |
| 装明白-V1.4-PRD.md | V1.4 产品需求文档 |
| 装明白-V1.3-产品方案书.md | V1.3 产品方案 |
| 装明白-V1.2-产品方案书.md | V1.2 产品方案 |
| 装明白-6工种必做项清单.md | 验收清单说明 |
| 装明白-技术架构分析V1.md | 技术架构分析 |
| 装明白-六维人群画像分析.xlsx | 人群画像Excel |
| 前期准备阶段-专项设计方案.md | 前期准备设计 |
| 装明白-产品成长日记-20260607.md | 产品开发日志 |
| 装明白-小红书种草文案合集15篇.md | 运营文案 |
| 装明白-V1.3-UI效果图说明.md | UI效果图说明 |
| 杭州锚点项目数据采集表.md | 市场数据 |
| 翻译层内容参考-65项.md | 验收项翻译参考 |