# cleanupOrphanUserData 云函数

清理 `user_data` 集合中无 `_openid` 的历史孤儿数据（备用脚本，手动触发）。

## 背景

历史版本云函数 `add` 时未手动写 `_openid`（admin 身份不自动注入），导致 `user_data` 集合积累了约 10w 条无 `_openid` 的孤儿文档。

方案N 后 `user_data` 不再被正常读写（数据已拆分到 `progress_data`/`budget_data`/`misc_data` 三个新集合），这些孤儿文档变成"冷数据"，**不影响功能，不触发超限**，但占用存储。本脚本用于批量清理。

## 安全机制

1. **只删除无 `_openid` 的文档**：`_openid` 字段不存在 / 为空字符串 / 为 null
2. **绝不删除有 `_openid` 的文档**：所有活跃用户数据安全
3. **分批删除**：每批 100 条，避免单次操作超时
4. **先 scan 后 clean**：先统计数量，确认合理后再执行清理

## 部署

1. 上传部署 `cloudfunctions/cleanupOrphanUserData` 文件夹
2. 云开发控制台 → 云函数 → cleanupOrphanUserData → 配置 → 超时时间设置为 **60 秒**

## 使用方式

在云开发控制台 → 云函数 → cleanupOrphanUserData → 测试调用。

### 步骤1：扫描统计

```json
{ "action": "scan" }
```

返回示例：
```json
{
  "code": 0,
  "msg": "扫描完成",
  "total": 102345,
  "tip": "确认数量合理后，调用 action: 'clean' 执行清理"
}
```

### 步骤2：分批清理

```json
{ "action": "clean" }
```

返回示例：
```json
{
  "code": 0,
  "msg": "清理完成",
  "deleted": 1000,
  "remaining": 101345,
  "tip": "仍有剩余，可再次调用 action: 'clean' 继续"
}
```

可传参数控制批次：
```json
{ "action": "clean", "batchSize": 100, "maxBatches": 10 }
```
- `batchSize`：每批查询数量（默认 100）
- `maxBatches`：单次最多批数（默认 10，即单次最多删 1000 条）

### 步骤3：循环清理（可选）

```json
{ "action": "cleanAll" }
```

循环清理直到全部删除或达到 50 轮限制（5000 条）。注意可能超时，建议优先使用 `clean` 分批执行。

返回示例：
```json
{
  "code": 0,
  "msg": "全部清理完成",
  "totalDeleted": 102345,
  "remaining": 0,
  "tip": "全部清理完成"
}
```

## 何时清理

**不急于清理**。方案N 后孤儿数据不影响功能，可按需处理：

- **立即**：不推荐。方案N 刚部署，优先观察迁移是否正常
- **1-2 周后**：推荐。确认方案N 稳定运行后清理
- **不清理**：也可接受。孤儿数据不触发超限，仅占用存储

## 清理后

全部用户迁移完成 + 孤儿数据清理完成后，`user_data` 集合可整体归档或删除（需确认无任何业务依赖）。
