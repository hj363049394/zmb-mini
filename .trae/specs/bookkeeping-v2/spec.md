# 记账功能 V2 升级规格说明

## 确认的决策

| 决策项 | 结论 |
|--------|------|
| 数据存储方案 | 方案B：新增 `stage` 字段，保留 `category` 存子阶段 |
| 历史数据兼容 | 旧记录归入 `stage:"其他"` + `category:"其他"`，首次进入弹窗提示 |
| 预算体系统一 | 删除 `budget/index.js` 简单预算，统一用 `budget/set.js` 工种预算模式 |
| 前期准备阶段 | 包含在记账分类中 |

---

## 需求总览

### REQ-1：图片上传
- 记一笔页面增加拍照/相册上传收据/发票
- 最多 3 张，上传前压缩至 800px 宽度
- 图片非必填
- 详情页展示缩略图，点击可预览大图

### REQ-2：两级分类（阶段 + 子阶段）
- 复用 `stages.js` 的阶段体系，按装修类型动态展示
- 一级：阶段 tabs（前期准备/基础工程/面子工程/安装工程/收尾入住...）
- 二级：子阶段标签（根据所选阶段变化）
- 数据存储：`stage`（阶段名）+ `category`（子阶段名）

### REQ-3：阶段统计板块
- 记账首页只显示最近 5 笔记录
- 下方增加阶段统计：项目 / 实际花费 / 预算费用 / 预算差额
- 一级阶段可折叠，二级子阶段为明细行
- 差额为负绿色，为正红色
- 点击某行可跳转该阶段/子阶段的明细列表

### REQ-4：花费汇总增加预算
- summary-card 增加：总预算 / 已花费 / 剩余金额
- 未设置预算时显示"未设置"，引导跳转

---

## 实施顺序

| 阶段 | 内容 | 依赖 |
|------|------|------|
| P0 | 预算体系统一 + 花费汇总增加预算（REQ-4） | 无 |
| P1 | 两级分类（REQ-2） | P0 |
| P2 | 阶段统计板块（REQ-3） | P1 |
| P3 | 图片上传（REQ-1） | 无 |

---

## P0：预算体系统一 + 花费汇总增加预算

### 涉及文件
- `miniprogram/pages/budget/index.js` — 重写，改为跳转或显示统一预算入口
- `miniprogram/pages/budget/set.js` — 改造，按阶段分组展示子阶段预算
- `miniprogram/pages/budget/set.wxml` — 改造 UI
- `miniprogram/pages/bookkeeping/index.js` — 读取统一预算，计算剩余
- `miniprogram/pages/bookkeeping/index.wxml` — 改造 summary-card
- `miniprogram/pages/bookkeeping/index.wxss` — 新增样式
- `cloudfunctions/budget/index.js` — 数据结构调整

### 统一预算数据结构
```javascript
{
  totalBudget: 200000,
  stageBudgets: {
    "前期准备": {
      "精细验房": 0,
      "设计方案确认": 5000,
      "物业报备": 2000
    },
    "基础工程": {
      "拆改": 5000,
      "水电": 25000,
      "封窗": 15000,
      "防水": 8000,
      "瓦工": 30000
    },
    "面子工程": {
      "木工": 20000,
      "油漆": 15000
    },
    "安装工程": {
      "橱柜安装": 20000,
      "木门安装": 10000,
      "地板安装": 15000,
      "开关插座安装": 3000,
      "灯具安装": 5000,
      "卫浴安装": 8000,
      "窗帘安装": 3000
    },
    "收尾入住": {
      "保洁": 3000,
      "通风": 0,
      "软装": 30000
    }
  }
}
```

### 记账首页 summary-card 改造
```
┌─────────────────────────────────┐
│  花费汇总                        │
│  ¥57,000                        │
│  ┌────────┬────────┬────────┐   │
│  │ 总预算  │ 已花费  │  剩余   │   │
│  │ ¥20万  │ ¥5.7万 │ ¥14.3万│   │
│  └────────┴────────┴────────┘   │
│  今日 ¥0    本月 ¥12,000         │
└─────────────────────────────────┘
```

### 预算设置页改造
- 按阶段分组，每组显示子阶段列表
- 每个子阶段一个输入框，输入预算金额
- 阶段标题显示该阶段预算小计
- 删除旧的 `budget/index.js` 简单分类预算模式，直接跳转到 `budget/set`

---

## P1：两级分类（阶段 + 子阶段）

### 涉及文件
- `miniprogram/pages/bookkeeping/add.js` — 引入 stages.js，两级选择逻辑
- `miniprogram/pages/bookkeeping/add.wxml` — 两级分类 UI
- `miniprogram/pages/bookkeeping/detail.js` — 显示 stage + category
- `miniprogram/pages/bookkeeping/detail.wxml` — 编辑时两级选择
- `miniprogram/pages/bookkeeping/index.js` — 列表显示 stage
- `miniprogram/pages/bookkeeping/index.wxml` — 列表显示 stage
- `cloudfunctions/bookkeeping/index.js` — 增加 stage 字段处理

### 数据模型变更
```javascript
// 旧
{ category: "主材" }

// 新
{ stage: "基础工程", category: "水电" }
```

### 分类选择 UI
```
一级：阶段 tabs
  ┌──────────┬──────────┬──────────┬──────────┬──────────┐
  │ 前期准备  │ 基础工程  │ 面子工程  │ 安装工程  │ 收尾入住  │
  └──────────┴──────────┴──────────┴──────────┘

二级：子阶段标签
  [拆改] [水电] [封窗] [防水] [瓦工]
```

### 历史数据迁移
- 旧记录（无 `stage` 字段）在 `loadRecord` 时检测
- 自动设置 `stage: "其他"`, `category: "其他"`
- 首次进入记账页时弹窗提示用户手动更新历史记录
- 弹窗文案："记账分类已升级为阶段+子阶段，历史记录已归入"其他"分类，建议编辑更新"

---

## P2：阶段统计板块

### 涉及文件
- `miniprogram/pages/bookkeeping/index.js` — 聚合计算逻辑
- `miniprogram/pages/bookkeeping/index.wxml` — 统计板块 UI
- `miniprogram/pages/bookkeeping/index.wxss` — 统计板块样式

### 统计板块 UI
```
┌──────────────────────────────────────┐
│  阶段花费统计                         │
│                                      │
│  ▼ 基础工程        ¥35,000  ¥40,000  │
│    实际：35000  预算：40000  差：-5000│
│    ├ 水电          ¥15,000  ¥18,000  │
│    ├ 防水          ¥8,000   ¥6,000   │
│    └ 瓦工          ¥12,000  ¥16,000  │
│                                      │
│  ▶ 面子工程        ¥22,000  ¥25,000  │
│                                      │
│  ▶ 安装工程        ¥0       ¥30,000  │
│  ...                                 │
└──────────────────────────────────────┘
```

### 聚合逻辑
- 遍历 records，按 `stage` 分组，组内按 `category` 聚合
- 从 `budgetData.stageBudgets` 读取对应预算
- 差额 = 实际花费 - 预算（负绿正红）
- 一级阶段行可折叠/展开
- 点击行跳转该阶段明细列表（新页面或筛选展示）

### 最近记账调整
- 只显示最近 5 笔记录（当前是 10 笔）
- 列表项增加 stage 标签显示

---

## P3：图片上传

### 涉及文件
- `miniprogram/pages/bookkeeping/add.js` — 图片选择、压缩、上传
- `miniprogram/pages/bookkeeping/add.wxml` — 图片上传区域
- `miniprogram/pages/bookkeeping/add.wxss` — 上传区域样式
- `miniprogram/pages/bookkeeping/detail.js` — 图片预览
- `miniprogram/pages/bookkeeping/detail.wxml` — 图片展示
- `miniprogram/pages/bookkeeping/detail.wxss` — 缩略图样式
- `cloudfunctions/bookkeeping/index.js` — images 字段处理

### 交互流程
1. 记一笔页面底部显示"添加凭证"按钮
2. 点击弹出 ActionSheet：拍照 / 从相册选择
3. 使用 `wx.chooseMedia` 选择图片
4. 使用 `wx.compressImage` 压缩至 800px 宽度
5. 上传到云存储（`cloud://xxx/bookkeeping/`）
6. 保存返回的 fileID 到 `images: []` 数组
7. 最多 3 张，已选满后隐藏添加按钮
8. 已选图片显示缩略图 + 删除按钮

### 详情页展示
- 编辑模式下显示已上传图片，支持删除和新增
- 查看模式下显示缩略图网格，点击可预览大图

### 数据字段
```javascript
{
  images: [
    "cloud://xxx/bookkeeping/abc123.jpg",
    "cloud://xxx/bookkeeping/def456.jpg"
  ]
}
```

---

## 验收标准

### P0 验收
- [x] 记账首页 summary-card 显示总预算、已花费、剩余金额
- [x] 未设置预算时，总预算和剩余显示"未设置"，点击跳转预算设置
- [x] 预算设置页按阶段分组展示子阶段预算输入
- [x] 预算保存后，记账首页数据同步更新
- [x] 旧 `budget/index.js` 的简单预算逻辑已移除

### P1 验收
- [x] 记一笔：一级阶段 tabs 可切换，二级子阶段标签同步更新
- [x] 记一笔：选择阶段和子阶段后保存，记录包含 `stage` 和 `category`
- [x] 记账列表：显示 stage 标签
- [x] 详情页：显示阶段和子阶段
- [x] 编辑页：可修改阶段和子阶段
- [x] 历史记录：首次进入弹窗提示，旧记录归入"其他"分类
- [x] 复用 stages.js 数据，与进度模块阶段一致

### P2 验收
- [x] 最近记账只显示 5 笔
- [x] 阶段统计板块正确聚合各阶段/子阶段花费
- [x] 阶段行可折叠/展开
- [x] 差额正负颜色正确
- [x] 有预算时显示预算对比，无预算时预算列显示"-"
- [x] 点击阶段行可查看该阶段明细

### P3 验收
- [x] 记一笔可拍照或从相册选择图片
- [x] 图片上传前压缩
- [x] 最多 3 张，满额后隐藏添加按钮
- [x] 已选图片可删除
- [x] 详情页展示图片缩略图，可点击预览
- [x] 编辑页可管理图片
- [x] 图片上传到云存储，删除记录时同步删除图片