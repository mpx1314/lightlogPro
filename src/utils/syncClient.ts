import type { AppSettings, AssetItem, CheckpointEntry, HealthLog, SyncPayload } from '../types';

export const SYNC_API_SPEC = `{
  "service": "supermj.cn Sync API Specification",
  "version": "1.0.0",
  "baseUrl": "https://supermj.cn",
  "auth": "Authorization: Bearer <SYNC_TOKEN> (optional during local LAN testing)",
  "endpoints": [
    {
      "method": "GET",
      "path": "/api/v1/health",
      "description": "检查云端服务器连通性与版本",
      "response": { "ok": true, "serverTime": "2026-12-20T12:00:00Z", "schemaVersion": "1.0" }
    },
    {
      "method": "POST",
      "path": "/api/v1/sync/push",
      "description": "一键上传本地 SQLite 全量或增量变更（支持幂等 UPSERT，按 id + updatedAt 最后写入胜出）",
      "requestBody": {
        "schemaVersion": "1.0",
        "deviceId": "android-or-web-client-id",
        "exportedAt": "2026-12-20T12:00:00Z",
        "since": null,
        "healthLogs": [
          {
            "id": "hl_xxx",
            "recordedAt": "2026-12-20T07:45:00",
            "dateKey": "2026-12-20",
            "weightKg": 72.1,
            "mealType": "breakfast",
            "foodNote": "燕麦、鸡蛋",
            "note": "晨起空腹",
            "updatedAt": "2026-12-20T07:45:10Z",
            "deleted": 0
          }
        ],
        "checkpoints": [
          {
            "id": "cp_xxx",
            "recordedAt": "2026-12-20T21:00:00",
            "weightKg": 72.1,
            "note": "晚餐清淡",
            "analysisStatus": "optimal",
            "analysisSummary": "周均降幅 0.5 kg",
            "analysisReason": "落在健康区间",
            "updatedAt": "2026-12-20T21:00:05Z",
            "deleted": 0
          }
        ],
        "assets": [
          {
            "id": "as_xxx",
            "name": "咖啡机",
            "price": 2399,
            "purchasedAt": "2026-04-16",
            "category": "饮食咖啡",
            "imageData": "data:image/jpeg;base64,...",
            "originalSizeKb": 1840,
            "compressedSizeKb": 64.2,
            "note": "",
            "updatedAt": "2026-12-20T12:00:00Z",
            "deleted": 0
          }
        ],
        "settings": { "targetWeightKg": 68.0, "heightCm": 175 }
      },
      "response": {
        "ok": true,
        "syncedAt": "2026-12-20T12:00:02Z",
        "accepted": { "healthLogs": 16, "checkpoints": 3, "assets": 4 }
      }
    },
    {
      "method": "POST",
      "path": "/api/v1/sync/pull",
      "description": "按上次同步时间增量拉取其他设备的新记录",
      "requestBody": { "since": "2026-12-19T12:00:00Z", "deviceId": "client-id" },
      "response": { "ok": true, "serverTime": "...", "healthLogs": [], "checkpoints": [], "assets": [] }
    }
  ]
}`;

export function getOrCreateDeviceId(): string {
  try {
    const key = 'hengji_device_id';
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `dev_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return 'dev_local';
  }
}

export function buildSyncPayload(
  healthLogs: HealthLog[],
  checkpoints: CheckpointEntry[],
  assets: AssetItem[],
  settings: AppSettings
): SyncPayload {
  return {
    schemaVersion: '1.0',
    deviceId: getOrCreateDeviceId(),
    exportedAt: new Date().toISOString(),
    since: settings.lastSyncedAt || null,
    healthLogs,
    checkpoints,
    assets,
    settings: {
      targetWeightKg: settings.targetWeightKg,
      heightCm: settings.heightCm,
      weightUnit: settings.weightUnit,
    },
  };
}

function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://supermj.cn';
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

export async function pushSyncToServer(
  payload: SyncPayload,
  serverUrl: string,
  token: string
): Promise<{ ok: boolean; status: number; message: string; syncedAt?: string }> {
  const endpoint = `${normalizeBaseUrl(serverUrl)}/api/v1/sync/push`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: `服务器返回 ${res.status}（请确认 ${endpoint} 已按接口规范部署并允许跨域）`,
      };
    }

    const json = await res.json().catch(() => ({}));
    return {
      ok: true,
      status: res.status,
      syncedAt: typeof json.syncedAt === 'string' ? json.syncedAt : new Date().toISOString(),
      message: '已成功上传至云端服务器',
    };
  } catch (err) {
    clearTimeout(timer);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      message: isAbort
        ? `连接 ${endpoint} 超时（8秒），服务端尚未上线或网络不可达`
        : `暂时无法连接 ${endpoint}（可能服务端未开发上线或未开启 CORS），本地 SQLite 数据已安全保留。`,
    };
  }
}

export function downloadSyncPayloadJson(payload: SyncPayload): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `supermj_sync_payload_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
