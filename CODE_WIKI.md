# 装明白 - 装修避坑指南小程序 Code Wiki

## 1. 项目概述

### 1.1 项目简介

**装明白** 是一款面向装修用户的微信小程序，旨在帮助用户在装修过程中识别和规避各类陷阱，提供装修进度管理、费用记账、预算控制等核心功能。

### 1.2 核心价值

- **避坑指南**: 涵盖水电、防水、瓦工、木工、油漆、安装六大工种，共102项检查点
- **进度管理**: 10个装修阶段的可视化进度追踪
- **智能记账**: 装修费用分类统计与预算对比
- **数据同步**: 支持云端数据同步，多设备数据一致

### 1.3 技术栈

| 分类 | 技术 | 版本 |
|------|------|------|
| 前端框架 | 微信小程序 | 基础库 2.2.3+ |
| 后端服务 | 微信云开发 | CloudBase |
| 数据库 | NoSQL | 文档型数据库 |
| 开发语言 | JavaScript | ES6+ |

---

## 2. 项目架构

### 2.1 整体架构图

```
┌─────────────────────────────────────────────────────────────────┐
│                        微信小程序前端                            │
├─────────────┬─────────────┬─────────────┬─────────────┬─────────┤
│   避坑指南   │   装修进度   │    记账     │    我的     │ 预算管理 │
│  (detect)   │  (progress)  │(bookkeeping)│  (mine)     │ (budget) │
└──────┬──────┴──────┬──────┴──────┬──────┴──────┬──────┴────┬────┘
       │             │             │             │           │
       └─────────────┴─────────────┴─────────────┴───────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                    微信云开发 Cloud Functions                    │
├─────────────┬─────────────┬─────────────┬─────────────┬─────────┤
│    user     │   progress  │ bookkeeping │  checklist  │  budget │
│  用户管理   │   进度管理   │   记账管理   │   清单管理   │ 预算管理 │
└──────┬──────┴──────┬──────┴──────┬──────┴──────┬──────┴────┬────┘
       │             │             │             │           │
       └─────────────┴─────────────┴─────────────┴───────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                        CloudBase 数据库                          │
├─────────────┬─────────────┬─────────────┬───────────────────────┤
│   users     │ bookkeeping │  budgets    │   checklist_results    │
│  用户表     │   记账表    │   预算表    │      清单结果表        │
└─────────────┴─────────────┴─────────────┴───────────────────────┘
```

### 2.2 目录结构

```
zmb_mini/
├── cloudfunctions/           # 云函数目录
│   ├── bookkeeping/          # 记账云函数
│   ├── budget/               # 预算云函数
│   ├── checklist/            # 清单云函数
│   ├── common/               # 通用数据云函数
│   ├── initDB/               # 数据库初始化
│   ├── progress/             # 进度云函数
│   ├── quickstartFunctions/  # 快速启动模板
│   └── user/                 # 用户云函数
├── miniprogram/              # 小程序前端目录
│   ├── data/                 # 本地静态数据
│   │   ├── checklist.js      # 避坑清单数据
│   │   └── stages.js         # 装修阶段数据
│   ├── images/               # 图片资源
│   │   └── icons/            # 图标资源
│   ├── pages/                # 页面目录
│   │   ├── bookkeeping/      # 记账页面
│   │   ├── budget/           # 预算页面
│   │   ├── checklist/        # 清单页面
│   │   ├── detect/           # 避坑指南页面
│   │   ├── mine/             # 个人中心页面
│   │   ├── progress/         # 进度页面
│   │   └── profile/          # 个人资料页面
│   ├── app.js                # 小程序入口文件
│   ├── app.json              # 小程序配置文件
│   ├── app.wxss              # 全局样式
│   └── sitemap.json          # 站点地图
├── project.config.json       # 项目配置
└── README.md                 # 项目说明
```

---

## 3. 核心模块详解

### 3.1 小程序入口 (app.js)

**文件位置**: `miniprogram/app.js`

**核心职责**:
- 云开发初始化
- 用户登录流程管理
- 全局状态管理
- 云函数调用封装

**关键函数**:

| 函数名 | 功能说明 | 参数 | 返回值 |
|--------|----------|------|--------|
| `onLaunch()` | 小程序启动时执行，初始化云开发 | 无 | 无 |
| `login()` | 用户登录，获取openid | 无 | 无（通过回调返回） |
| `callCloudFunction(name, data)` | 封装云函数调用 | `name`: 云函数名, `data`: 请求参数 | Promise |

**全局数据结构**:

```javascript
globalData: {
  openid: null,      // 用户唯一标识
  isNew: false,      // 是否新用户
  userInfo: null,    // 用户信息
  cloudAvailable: true // 云服务是否可用
}
```

---

### 3.2 避坑指南模块 (detect)

#### 3.2.1 页面结构

| 页面 | 文件路径 | 功能说明 |
|------|----------|----------|
| 首页 | `pages/detect/index` | 展示六大工种入口 |
| 清单页 | `pages/checklist/checklist` | 具体检查项列表 |
| 结果页 | `pages/checklist/result` | 检查结果汇总 |

#### 3.2.2 避坑数据结构 (checklist.js)

**文件位置**: `miniprogram/data/checklist.js`

数据包含六大工种：水电、防水、瓦工、木工、油漆、安装

**单项检查点结构**:

```javascript
{
  id: "sd_01",                    // 唯一标识
  name: "强弱电屏蔽管",            // 检查项名称
  desc: "强电和弱电的线管交叉处...", // 描述
  level: "red",                   // 风险等级: red/yellow/green
  reason: "100%增项，不做不合规",   // 风险原因
  consequence: "信号干扰，网速慢",  // 后果
  inspection: "检查强弱电交叉处...", // 验收方法
  quote_aliases: ["弱电屏蔽", ...], // 报价别名
  common_trap: "报价只列线管不列屏蔽", // 常见陷阱
  check_suggestion: "强弱电交叉处有没有做屏蔽处理？" // 检查建议
}
```

**风险等级说明**:

| 等级 | 标识 | 含义 | 优先级 |
|------|------|------|--------|
| red | 🔴 | 必须检查，不做必出问题 | 高 |
| yellow | 🟡 | 建议检查，大概率增项 | 中 |
| green | 🟢 | 可选检查，可能增项 | 低 |

---

### 3.3 装修进度模块 (progress)

#### 3.3.1 页面结构

| 页面 | 文件路径 | 功能说明 |
|------|----------|----------|
| 首页 | `pages/progress/index` | 进度总览与阶段切换 |
| 详情页 | `pages/progress/detail` | 阶段详情与验收标准 |

#### 3.3.2 阶段数据结构 (stages.js)

**文件位置**: `miniprogram/data/stages.js`

共10个装修阶段：

| 阶段ID | 阶段名称 | 图标 | 主要任务 |
|--------|----------|------|----------|
| 1 | 设计确认 | 📐 | 量房、方案定稿、材料选型 |
| 2 | 拆改 | 🔨 | 墙体拆除、铲墙皮、砌新墙 |
| 3 | 水电 | 💡 | 电路水路走向确认、打压测试 |
| 4 | 防水 | 🚿 | 防水涂料、闭水试验 |
| 5 | 瓦工 | 🧱 | 地面找平、瓷砖铺贴 |
| 6 | 木工 | 🪚 | 吊顶龙骨、柜体制作 |
| 7 | 油漆 | 🎨 | 墙面找平、乳胶漆涂刷 |
| 8 | 主材安装 | 🚪 | 地板、橱柜、卫浴安装 |
| 9 | 软装 | 🛋️ | 家具进场、装饰摆放 |
| 10 | 入住 | 🏠 | 开荒保洁、甲醛检测 |

**阶段数据结构**:

```javascript
{
  id: 1,                          // 阶段ID
  name: "设计确认",                // 阶段名称
  icon: "📐",                      // 图标
  tasks: ["量房确认", "设计方案定稿", ...], // 主要任务
  inspection: ["尺寸是否准确", ...],       // 验收要点
  nextPrep: ["预约拆改师傅", ...]         // 下一阶段准备
}
```

---

### 3.4 记账模块 (bookkeeping)

#### 3.4.1 页面结构

| 页面 | 文件路径 | 功能说明 |
|------|----------|----------|
| 首页 | `pages/bookkeeping/index` | 费用汇总与记录列表 |
| 添加页 | `pages/bookkeeping/add` | 新增记账记录 |

#### 3.4.2 记账记录结构

**云端存储结构**:

```javascript
{
  openid: "用户openid",           // 用户标识
  amount: 2000,                   // 金额（元）
  category: "主材",               // 分类：主材/辅材/人工/其他
  trade: "水电",                  // 工种：水电/防水/瓦工/木工/油漆/安装/设计/拆改/软装/其他
  date: "2024-01-15",            // 日期
  note: "水管材料",               // 备注
  brand: "",                     // 品牌（预留）
  unit_price: 0,                 // 单价（预留）
  unit: "",                      // 单位（预留）
  created_at: Date               // 创建时间
}
```

---

### 3.5 预算模块 (budget)

#### 3.5.1 页面结构

| 页面 | 文件路径 | 功能说明 |
|------|----------|----------|
| 设置页 | `pages/budget/set` | 设置各工种预算 |
| 对比页 | `pages/budget/comparison` | 预算与实际支出对比 |

#### 3.5.2 预算数据结构

**预算设置结构**:

```javascript
{
  trade_budgets: {
    "水电": 50000,
    "防水": 8000,
    "瓦工": 15000,
    // ... 其他工种
  },
  total_budget: 150000,          // 总预算
  created_at: Date,               // 创建时间
  updated_at: Date                // 更新时间
}
```

**预算对比结果结构**:

```javascript
{
  total_budget: 150000,          // 总预算
  total_spent: 85000,             // 总支出
  trades: [
    { trade: "水电", budget: 50000, spent: 42000, percentage: 84, status: "yellow" },
    // ... 其他工种
  ]
}
```

**状态说明**:

| 状态 | 条件 | 含义 |
|------|------|------|
| green | 支出 < 80%预算 | 正常 |
| yellow | 80% ≤ 支出 < 100%预算 | 接近预算 |
| red | 支出 ≥ 100%预算 | 超支 |

---

## 4. 云函数详解

### 4.1 用户云函数 (user)

**文件位置**: `cloudfunctions/user/index.js`

**功能列表**:

| 操作类型 | 函数 | 功能说明 |
|----------|------|----------|
| login | `login(openid)` | 用户登录，新用户自动创建 |
| getProfile | `getProfile(openid)` | 获取用户信息 |
| updateProfile | `updateProfile(openid, event)` | 更新用户信息 |

**用户表结构**:

```javascript
{
  openid: "用户唯一标识",
  nickName: "",                  // 昵称
  avatarUrl: "",                 // 头像URL
  city: "杭州",                  // 城市
  area: 0,                       // 房屋面积（㎡）
  house_age: "",                 // 房龄：新房/5年内/10年内/老房
  tier: "",                      // 装修档次：简装/精装/豪装
  current_stage: 1,              // 当前装修阶段
  total_budget: 0,               // 总预算
  created_at: Date,              // 创建时间
  updated_at: Date               // 更新时间
}
```

### 4.2 进度云函数 (progress)

**文件位置**: `cloudfunctions/progress/index.js`

**功能列表**:

| 操作类型 | 函数 | 功能说明 |
|----------|------|----------|
| getStatus | `getStatus(openid)` | 获取当前进度状态 |
| completeStage | `completeStage(openid, event)` | 完成指定阶段 |
| resetData | `resetProgressData(openid)` | 重置进度数据 |

### 4.3 记账云函数 (bookkeeping)

**文件位置**: `cloudfunctions/bookkeeping/index.js`

**功能列表**:

| 操作类型 | 函数 | 功能说明 |
|----------|------|----------|
| add | `addRecord(openid, event)` | 添加记账记录 |
| list | `listRecords(openid, event)` | 获取记录列表（分页） |
| summary | `getSummary(openid)` | 获取费用汇总（今日/本月/总计） |
| resetData | `resetBookkeepingData(openid)` | 重置记账数据 |

### 4.4 预算云函数 (budget)

**文件位置**: `cloudfunctions/budget/index.js`

**功能列表**:

| 操作类型 | 函数 | 功能说明 |
|----------|------|----------|
| set | `setBudget(openid, event)` | 设置预算 |
| getComparison | `getComparison(openid)` | 获取预算与支出对比 |
| resetData | `resetBudgetData(openid)` | 重置预算数据 |

### 4.5 清单云函数 (checklist)

**文件位置**: `cloudfunctions/checklist/index.js`

**功能列表**:

| 操作类型 | 函数 | 功能说明 |
|----------|------|----------|
| getList | `getList(event)` | 获取清单数据（返回工种名） |
| saveResult | `saveResult(openid, event)` | 保存检查结果 |
| resetData | `resetData(openid)` | 重置清单数据 |

### 4.6 通用数据云函数 (common)

**文件位置**: `cloudfunctions/common/index.js`

**功能**: 返回系统通用配置数据

**返回数据结构**:

```javascript
{
  trades: ["水电", "防水", "瓦工", "木工", "油漆", "安装", "设计", "拆改", "软装", "其他"],
  categories: ["主材", "辅材", "人工", "其他"],
  houseAges: ["新房", "5年内", "10年内", "老房"],
  tiers: ["简装", "精装", "豪装"]
}
```

---

## 5. 数据库设计

### 5.1 集合列表

| 集合名 | 用途 | 说明 |
|--------|------|------|
| users | 用户信息 | 存储用户基本信息和装修状态 |
| bookkeeping | 记账记录 | 存储每笔装修支出记录 |
| budgets | 预算设置 | 存储各工种预算分配 |
| checklist_results | 清单结果 | 存储避坑清单检查结果 |

### 5.2 数据库权限策略

| 集合 | 读写权限 | 说明 |
|------|----------|------|
| users | 仅创建者可读写 | 保护用户隐私 |
| bookkeeping | 仅创建者可读写 | 用户数据隔离 |
| budgets | 仅创建者可读写 | 用户数据隔离 |
| checklist_results | 仅创建者可读写 | 用户数据隔离 |

---

## 6. 数据流转流程

### 6.1 用户登录流程

```
小程序启动 → app.onLaunch() → wx.cloud.init() → 调用 user 云函数 → 获取 openid → 更新 globalData
                                                                           ↓
                                                          检查用户是否存在 → 新用户创建记录
                                                                           ↓
                                                          触发 loginCallback 回调
```

### 6.2 进度更新流程

```
用户点击「完成阶段」→ 确认对话框 → 调用 progress 云函数 → 更新 users.current_stage
                                                              ↓
                                                         更新本地存储 currentStage
                                                              ↓
                                                         刷新页面显示
```

### 6.3 记账流程

```
用户填写表单 → 调用 bookkeeping 云函数 → 保存到 bookkeeping 集合
                                                         ↓
                                                    更新用户本地存储
                                                         ↓
                                                    刷新首页汇总数据
```

### 6.4 避坑清单检查流程

```
选择工种 → 加载 checklist.js 数据 → 用户勾选检查项 → 保存到本地存储
                                                      ↓
                                                 点击「查看结果」→ 跳转到结果页
                                                      ↓
                                                 调用 checklist 云函数保存结果
```

---

## 7. 项目运行与部署

### 7.1 开发环境配置

**前提条件**:
- 安装微信开发者工具
- 注册微信小程序账号
- 开通云开发服务

**配置步骤**:

1. 打开微信开发者工具，导入项目
2. 在 `miniprogram/app.js` 中配置云开发环境ID:
   ```javascript
   wx.cloud.init({
     env: "your-env-id",  // 替换为实际环境ID
     traceUser: true,
   });
   ```
3. 创建云开发环境，配置数据库集合权限

### 7.2 云函数部署

**手动部署**:
```bash
# 在微信开发者工具中右键云函数文件夹
# 选择「上传并部署：云端安装依赖」
```

**自动部署脚本**:
```bash
# 使用 uploadCloudFunction.sh 脚本
sh uploadCloudFunction.sh
```

### 7.3 本地开发模式

当云开发不可用时，系统自动切换到本地模式：

```javascript
// app.js 中的降级处理
if (!wx.cloud) {
  this.globalData.openid = "local_dev_user";
  this.globalData.cloudAvailable = false;
}
```

本地数据存储使用 `wx.setStorageSync()` / `wx.getStorageSync()`。

---

## 8. 核心设计模式

### 8.1 数据同步策略

**策略**: 本地缓存 + 云端同步

```
┌─────────────────────┐          ┌─────────────────────┐
│      小程序前端      │          │       云数据库       │
├─────────────────────┤          ├─────────────────────┤
│  wx.setStorageSync  │ ←─────── │   db.collection     │
│      (本地缓存)      │          │      (云端存储)      │
└─────────────────────┘          └─────────────────────┘
         │                                  │
         └──────────────────────────────────┘
                  定时/事件触发同步
```

**同步时机**:
- 页面显示时 (`onShow`)
- 数据修改后
- 网络恢复后

### 8.2 错误处理机制

**网络错误处理**:
- 云函数调用失败时自动降级到本地模式
- 8秒超时自动切换本地模式
- 错误日志输出到控制台

**数据一致性保障**:
- 本地存储作为临时缓存
- 云端数据作为权威来源
- 冲突时以云端数据为准

---

## 9. 未来规划

### 9.1 功能迭代路线图

| 版本 | 功能 | 状态 |
|------|------|------|
| V1.0 | 避坑指南、进度管理、基础记账 | ✅ 已完成 |
| V2.0 | 智能预算建议、AI助手 | ⏳ 开发中 |
| V3.0 | 装修社区、案例分享 | 📋 规划中 |

### 9.2 技术优化方向

- 引入状态管理（如 Redux 或 MobX）
- 添加数据统计分析模块
- 支持离线数据同步
- 优化首屏加载性能

---

## 附录：核心配置文件

### app.json 页面路由

```json
{
  "pages": [
    "pages/detect/index",      // 避坑指南首页
    "pages/progress/index",    // 进度首页
    "pages/bookkeeping/index", // 记账首页
    "pages/mine/index",        // 个人中心
    "pages/checklist/checklist",
    "pages/checklist/result",
    "pages/progress/detail",
    "pages/bookkeeping/add",
    "pages/budget/comparison",
    "pages/budget/set",
    "pages/profile/edit"
  ],
  "tabBar": {
    "list": [
      { "pagePath": "pages/detect/index", "text": "避坑指南" },
      { "pagePath": "pages/progress/index", "text": "装修进度" },
      { "pagePath": "pages/bookkeeping/index", "text": "记账" },
      { "pagePath": "pages/mine/index", "text": "我的" }
    ]
  }
}
```

---

**文档版本**: v1.0  
**生成时间**: 2024年  
**项目状态**: 持续开发中