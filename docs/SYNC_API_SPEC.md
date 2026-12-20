# supermj.cn 同步接口规范（v1.0）

本规范用于 `衡记` 客户端（Android APK / Web）与后端服务器 `https://supermj.cn` 之间的一键上传与增量拉取。

## 鉴权方式

- 请求头：`Authorization: Bearer <SYNC_TOKEN>`（本地调试阶段可在后端按需放开）。
- 跨域：若需同时支持浏览器端调用，请在后端响应头放行 `Access-Control-Allow-Origin`、`Authorization`、`Content-Type`。

## 1. 健康检查

- `GET /api/v1/health`
- 返回示例：

```json
{
  "ok": true,
  "serverTime": "2026-12-20T12:00:00Z",
  "schemaVersion": "1.0"
}
```

## 2. 一键上传（幂等 UPSERT）

- `POST /api/v1/sync/push`
- 合并策略：按记录 `id` 唯一键执行 UPSERT，比较 `updatedAt`（ISO-8601 UTC 字符串），较新者覆盖较旧者；`deleted = 1` 表示软删除。
- 请求体字段：
  - `schemaVersion`: `"1.0"`
  - `deviceId`: string
  - `exportedAt`: ISO timestamp
  - `since`: ISO timestamp | `null`
  - `healthLogs`: `Array<{ id, recordedAt, dateKey, weightKg, mealType, foodNote, note, updatedAt, deleted }>`
  - `checkpoints`: `Array<{ id, recordedAt, weightKg, note, analysisStatus, analysisSummary, analysisReason, updatedAt, deleted }>`
  - `assets`: `Array<{ id, name, price, purchasedAt, category, imageData, originalSizeKb, compressedSizeKb, note, updatedAt, deleted }>`
  - `settings`: `{ targetWeightKg, heightCm, weightUnit }`
- 响应示例：

```json
{
  "ok": true,
  "syncedAt": "2026-12-20T12:00:02Z",
  "accepted": {
    "healthLogs": 16,
    "checkpoints": 3,
    "assets": 4
  }
}
```

## 3. 增量拉取

- `POST /api/v1/sync/pull`
- 请求体：`{ "since": "2026-12-19T12:00:00Z", "deviceId": "dev_xxx" }`
- 响应体返回 `updatedAt > since` 的变更记录集合，结构同 `sync/push`。
