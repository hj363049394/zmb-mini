# 产品吐槽TAB页 · 筛选器上提 & 公告降级 设计文档

> 日期：2026-08-18
> 涉及文件：`miniprogram/pages/tucao/index.wxml` / `index.wxss` / `index.js`
> 模式：方案B + 选项2（筛选器贴顶，公告下移并默认收起）

---

## 1. 设计目标

1. **主任务路径最短**：进入"产品吐槽"TAB 的主流用户（提建议 / 看反馈）首屏即见筛选器+帖子列表
2. **跨Tab一致性**：与"装修吐槽"TAB 的筛选器贴顶布局保持一致
3. **保留公告曝光**：版本更新 + 下期规划仍可见，但默认收起为单行横条，避免霸占首屏
4. **零侵入原有功能**：不改公告内容本身、不改帖子列表渲染逻辑、不改筛选逻辑

---

## 2. 当前布局 vs 目标布局

### 当前布局（方案A）

```
顶部标题区
双Tab切换（装修吐槽 | 产品吐槽）
─── 产品吐槽内容区 ───
1. 近期更新卡（展开，5项+条目，约180px高）
2. 下期规划卡（约90px高）
3. 反馈类型筛选标签栏（5个标签）
4. 产品吐槽列表
```

首屏被公告卡占满，用户需向下滚动才能看到筛选器和帖子。

### 目标布局（方案B + 选项2）

```
顶部标题区
双Tab切换（装修吐槽 | 产品吐槽）
─── 产品吐槽内容区 ───
1. 反馈类型筛选标签栏（5个标签）   ← 上提，紧贴Tab
2. 产品吐槽列表（首屏可见1-2条）
3. 下期规划卡（保持原样式，作为列表流中的置顶公告）
4. 近期更新卡（默认收起，单行横条）   ← 下移+收起
```

---

## 3. 详细设计

### 3.1 WXML 结构调整

涉及文件：[miniprogram/pages/tucao/index.wxml](file:///workspace/miniprogram/pages/tucao/index.wxml#L138-L238)

当前 `block wx:else`（产品吐槽内容区）的DOM顺序调整：

**调整后顺序**：
1. `ptag-scroll`（反馈类型筛选标签栏）— 上提至第一位
2. `post-list`（产品吐槽列表）— 紧随筛选器
3. `announcement-card`（下期规划）— 列表流后置（保持原样式）
4. `version-update-card`（近期更新）— 下移，默认收起态

**近期更新卡收起态新增 DOM**：
```xml
<view class="version-update-card {{versionExpanded ? 'expanded' : 'collapsed'}}">
  <!-- 收起态：单行横条 -->
  <view class="version-update-collapsed" wx:if="{{!versionExpanded}}" bindtap="toggleVersionExpand">
    <text class="collapsed-icon">🎉</text>
    <text class="collapsed-title">近期更新</text>
    <text class="collapsed-tag">V{{latestVersion}}</text>
    <text class="collapsed-count">{{latestItemCount}} 项改进</text>
    <text class="collapsed-arrow">展开 ↓</text>
  </view>
  <!-- 展开态：保留原完整结构 -->
  <block wx:if="{{versionExpanded}}">
    <!-- ...原 ver-head / ver-item / ver-toggle 结构保留... -->
  </block>
</view>
```

### 3.2 WXSS 新增样式

涉及文件：[miniprogram/pages/tucao/index.wxss](file:///workspace/miniprogram/pages/tucao/index.wxss#L434)

新增 `.version-update-card.collapsed` 与 `.version-update-collapsed` 系列样式：

```css
/* 收起态：降级为单行横条，高度约36px */
.version-update-card.collapsed {
  margin: 10px 12px 0;
  padding: 8px 14px;
  background: linear-gradient(135deg, #F0FDF4, #ECFEFF);
  border-radius: 8px;
  border-left: 3px solid #10B981;
}

.version-update-collapsed {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #047857;
}

.collapsed-icon { font-size: 13px; }
.collapsed-title { font-weight: 700; }
.collapsed-tag {
  font-size: 10px; font-weight: 700; color: #fff;
  background: #10B981; padding: 1px 6px; border-radius: 3px;
}
.collapsed-count { color: #6EE7B7; }
.collapsed-arrow {
  margin-left: auto;
  font-weight: 600;
  color: #047857;
}

/* 展开态沿用原 .version-update-card 样式 */
.version-update-card.expanded {
  /* 复用现有 .version-update-card 样式，无需重复定义 */
}
```

### 3.3 JS 逻辑调整

涉及文件：[miniprogram/pages/tucao/index.js](file:///workspace/miniprogram/pages/tucao/index.js)

#### 数据调整

`data` 中新增两个字段：

```javascript
data: {
  // ... 现有字段
  versionExpanded: false,           // 默认收起（当前代码已是 false，保持）
  latestVersion: '',                // 最新版本号，供收起态展示
  latestItemCount: 0                // 最新版本条目数，供收起态展示
}
```

#### onLoad / 数据加载处补充计算

在 `VERSION_UPDATES` 数组定义后，或在 `onLoad` 中计算最新版本信息：

```javascript
// 计算"近期更新"概要信息（供收起态展示）
var latest = VERSION_UPDATES[0] || {};
this.setData({
  latestVersion: latest.version || '',
  latestItemCount: (latest.items || []).length
});
```

#### toggleVersionExpand 保持不变

现有 `toggleVersionExpand` 方法已是切换 `versionExpanded` 布尔值，无需改动。

### 3.4 数据流图

```
VERSION_UPDATES 数组（已存在）
      │
      ├──▶ latestVersion / latestItemCount （新增，初始化时计算）
      │
      └──▶ versionUpdates 列表（已存在，渲染展开态）

用户操作                          UI 反馈
─────────                       ─────────
首次进入页面      →  versionExpanded=false → 显示单行横条
点击"展开 ↓"      →  toggleVersionExpand → versionExpanded=true → 显示完整卡
点击"收起 ↑"      →  toggleVersionExpand → versionExpanded=false → 回到横条
切换其他分类标签  →  不影响公告展开态（公告与列表数据解耦）
```

---

## 4. 兼容性与一致性分析

### 4.1 与"装修吐槽"TAB 的一致性

调整后，两个 TAB 的首屏结构对齐：

| 位置 | 装修吐槽TAB | 产品吐槽TAB（调整后） |
|---|---|---|
| 1 | 阶段筛选Tab | 反馈类型筛选标签栏 |
| 2 | 子阶段标签行 | （无对应，单层筛选足够） |
| 3 | 坑类型标签行 | （无对应） |
| 4 | 排序切换 | （无对应，产品吐槽暂无排序） |
| 5 | 吐槽列表 | 产品吐槽列表 |

两者都是 **筛选器贴顶 → 列表紧随** 的结构，跨Tab切换时用户心智模型一致。

### 4.2 公告曝光补偿措施

由于"近期更新"默认收起，曝光率下降，建议配合以下补偿（**不在本次实施范围内**，作为后续迭代考虑）：

1. **新版本小红点**：当 `VERSION_UPDATES[0].version` 与本地存储 `lastSeenVersion` 不一致时，在筛选栏旁或Tab标题显示红点
2. **首次展开记忆**：用户首次点开新版本后，将 `lastSeenVersion` 写入 storage，红点消失
3. **下期规划保留原位置**：作为列表流后置卡，仍可见，不下滑

### 4.3 对原有功能的侵入性影响

| 模块 | 是否改动 | 影响分析 |
|---|---|---|
| 顶部标题区 | 否 | 完全保留 |
| 双Tab切换逻辑 | 否 | `switchTopTab` 等方法不动 |
| 近期更新卡内容渲染 | 否（仅外层包一层 collapsed/expanded） | 内部 DOM 结构保留 |
| 下期规划卡 | 否（仅位置下移） | 样式和数据都不变 |
| 反馈类型筛选逻辑 | 否 | `switchPTag` 等方法不动 |
| 帖子列表渲染逻辑 | 否 | `pPosts` 数据流不变 |
| FAB 发帖按钮 | 否 | 位置和逻辑都不变 |
| 空状态展示 | 否 | 保留原逻辑 |

**侵入性评估：极低**。所有改动集中在 WXML 的 DOM 顺序调整 + WXSS 新增收起态样式 + JS 补充两个 data 字段，不触及任何业务逻辑、数据流、事件处理。

---

## 5. 测试要点

实施后需验证以下场景：

1. **首屏渲染**：进入产品吐槽TAB，首屏可见筛选器+至少1条帖子
2. **收起态展示**：近期更新卡显示为单行横条，含版本号和条目数
3. **展开/收起交互**：点击横条展开为完整卡，点击"收起 ↑"回到横条
4. **切换筛选不影响公告**：切"Bug反馈"等标签后，公告展开态保持
5. **跨Tab切换**：装修吐槽 ↔ 产品吐槽 来回切换，公告收起态保持
6. **空状态场景**：无帖子时，公告仍正常展示在列表下方
7. **版本更新数据为空**：`versionUpdates.length === 0` 时不显示横条（沿用现有 `wx:if` 逻辑）

---

## 6. 实施范围确认

✅ 本次实施：
- [x] WXML：调整产品吐槽内容区的 DOM 顺序；为近期更新卡包 collapsed/expanded 容器
- [x] WXSS：新增 `.version-update-card.collapsed` 及 `.version-update-collapsed` 系列样式
- [x] JS：data 新增 `latestVersion` / `latestItemCount`，初始化时计算

❌ 本次不实施（后续迭代）：
- [ ] 新版本小红点提示
- [ ] `lastSeenVersion` 本地存储
- [ ] 下期规划卡位置进一步优化（作为列表流置顶帖）
