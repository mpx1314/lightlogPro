import React, { useRef, useState } from 'react';
import {
  CloudUpload,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Check,
  Upload,
  Smartphone,
} from 'lucide-react';
import type {
  AppSettings,
  AssetItem,
  CheckpointEntry,
  HealthLog,
  ImportPreviewResult,
} from '../types';
import {
  downloadWeightTemplateExcel,
  exportAllDataToExcel,
  parseExcelFile,
} from '../utils/excel';
import {
  buildSyncPayload,
  downloadSyncPayloadJson,
  pushSyncToServer,
  SYNC_API_SPEC,
} from '../utils/syncClient';
import { exportSqliteBinary, getDbSizeKb } from '../db/sqlite';
import { formatDateTimeLabel } from '../utils/healthMath';

interface DataSyncViewProps {
  healthLogs: HealthLog[];
  checkpoints: CheckpointEntry[];
  assets: AssetItem[];
  settings: AppSettings;
  onImportHealthRows: (rows: ImportPreviewResult['rows']) => Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onResetDemoData: () => Promise<void>;
}

export const DataSyncView: React.FC<DataSyncViewProps> = ({
  healthLogs,
  checkpoints,
  assets,
  settings,
  onImportHealthRows,
  onUpdateSettings,
  onResetDemoData,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewResult | null>(null);
  const [importMsg, setImportMsg] = useState('');
  const [importing, setImporting] = useState(false);

  const [serverUrl, setServerUrl] = useState(settings.syncServerUrl || 'https://supermj.cn');
  const [syncToken, setSyncToken] = useState(settings.syncToken || '');
  const [targetWeight, setTargetWeight] = useState(String(settings.targetWeightKg));
  const [heightCm, setHeightCm] = useState(String(settings.heightCm));
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [specCopied, setSpecCopied] = useState(false);
  const [showSpec, setShowSpec] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const dbSizeKb = getDbSizeKb();

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg('');
    try {
      const preview = await parseExcelFile(file);
      if (preview.rows.length === 0) {
        setImportMsg('未识别到有效体重数据行，请核对表头（如：日期、体重(kg)、餐次、饮食、备注）。');
        setImportPreview(null);
      } else {
        setImportPreview(preview);
      }
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : 'Excel 解析失败');
    } finally {
      e.target.value = '';
    }
  };

  const confirmImport = async () => {
    if (!importPreview) return;
    setImporting(true);
    try {
      await onImportHealthRows(importPreview.rows);
      setImportMsg(`已成功导入 ${importPreview.rows.length} 条记录到本地 SQLite。`);
      setImportPreview(null);
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : '导入失败');
    } finally {
      setImporting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const tw = parseFloat(targetWeight);
    const hc = parseFloat(heightCm);
    await onUpdateSettings({
      targetWeightKg: Number.isFinite(tw) && tw > 25 ? Number(tw.toFixed(1)) : settings.targetWeightKg,
      heightCm: Number.isFinite(hc) && hc > 100 ? Math.round(hc) : settings.heightCm,
      syncServerUrl: serverUrl.trim() || 'https://supermj.cn',
      syncToken: syncToken.trim(),
    });
    setSyncResult({ ok: true, message: '本地配置已保存到 SQLite。' });
  };

  const handleOneClickSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    await onUpdateSettings({ syncServerUrl: serverUrl.trim(), syncToken: syncToken.trim() });
    const payload = buildSyncPayload(healthLogs, checkpoints, assets, settings);
    const res = await pushSyncToServer(payload, serverUrl, syncToken);
    setSyncResult({ ok: res.ok, message: res.message });
    if (res.ok && res.syncedAt) {
      await onUpdateSettings({ lastSyncedAt: res.syncedAt });
    }
    setSyncing(false);
  };

  const handleCopySpec = async () => {
    try {
      await navigator.clipboard.writeText(SYNC_API_SPEC);
      setSpecCopied(true);
      setTimeout(() => setSpecCopied(false), 1800);
    } catch {
      setShowSpec(true);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#1D1D1F] leading-tight">
          数据、同步与打包
        </h1>
        <p className="mt-1 text-sm text-[#6E6E73]">
          本地 SQLite 存储 · Excel 导入导出 · supermj.cn 同步接口与 Android 云端构建配置
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Local SQLite Database Card */}
        <section className="surface-card p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold text-[#1D1D1F] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0071E3]" />
                <span>本地 SQLite 数据库</span>
              </h2>
              <p className="text-xs text-[#6E6E73] mt-1">
                真实 sql.js WASM 数据库文件，实时持久化到本地 IndexedDB
              </p>
            </div>
            <span className="text-xs font-medium text-[#6E6E73] tabular-nums shrink-0">
              {dbSizeKb} KB
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 py-4 border-y border-black/[0.06] tabular-nums">
            <div>
              <p className="text-xs text-[#6E6E73]">体重饮食</p>
              <p className="text-xl font-bold text-[#1D1D1F] mt-0.5">{healthLogs.length}</p>
            </div>
            <div>
              <p className="text-xs text-[#6E6E73]">时间节点</p>
              <p className="text-xl font-bold text-[#1D1D1F] mt-0.5">{checkpoints.length}</p>
            </div>
            <div>
              <p className="text-xs text-[#6E6E73]">好物记录</p>
              <p className="text-xl font-bold text-[#1D1D1F] mt-0.5">{assets.length}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void exportSqliteBinary()}
              className="min-h-[42px] px-4 rounded-xl bg-[#F5F5F7] hover:bg-[#EAEAEF] text-xs font-semibold text-[#1D1D1F] inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>下载 .sqlite 备份</span>
            </button>

            {confirmReset ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onResetDemoData();
                    setConfirmReset(false);
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                >
                  确认重置
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#F5F5F7] text-xs text-[#1D1D1F] cursor-pointer"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[42px] px-4 rounded-xl bg-white border border-black/[0.08] hover:bg-[#F5F5F7] text-xs font-medium text-[#6E6E73] inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>重置示例数据</span>
              </button>
            )}
          </div>
        </section>

        {/* Excel Import / Export Card */}
        <section className="surface-card p-6 space-y-5">
          <div>
            <h2 className="text-[17px] font-semibold text-[#1D1D1F] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#16A34A]" />
              <span>Excel 导入导出（兼容 weight_data.xlsx）</span>
            </h2>
            <p className="text-xs text-[#6E6E73] mt-1">
              自动识别 日期 / 时间 / 体重(kg或斤) / 餐次 / 饮食 / 备注 等常见表头
            </p>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileSelected}
            className="hidden"
          />

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[42px] px-4 rounded-xl bg-[#0071E3] hover:bg-[#0066CC] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>导入 Excel 文件</span>
            </button>

            <button
              type="button"
              onClick={() => exportAllDataToExcel(healthLogs, checkpoints, assets)}
              className="min-h-[42px] px-4 rounded-xl bg-[#F5F5F7] hover:bg-[#EAEAEF] text-xs font-semibold text-[#1D1D1F] inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>导出全部 (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() => downloadWeightTemplateExcel()}
              className="min-h-[42px] px-4 rounded-xl bg-white border border-black/[0.08] hover:bg-[#F5F5F7] text-xs font-medium text-[#6E6E73] cursor-pointer"
            >
              下载模板
            </button>
          </div>

          <div className="rounded-xl bg-[#F5F5F7] px-4 py-3 text-xs text-[#6E6E73] space-y-1.5 leading-relaxed">
            <p className="font-medium text-[#1D1D1F]">支持的表头映射规则：</p>
            <p>日期/Date · 时间/Time · 体重(kg或斤) · 餐次/Meal · 饮食/Food · 备注/Note</p>
            <p className="text-[11px] text-[#86868B]">导出文件自动包含「体重饮食记录」「时间节点分析」「好物折旧记录」3 个工作表。</p>
          </div>

          {importMsg && (
            <p className="text-xs font-medium text-[#1D1D1F] bg-[#F5F5F7] rounded-xl px-3.5 py-2.5">
              {importMsg}
            </p>
          )}

          {importPreview && (
            <div className="rounded-xl bg-[#F5F5F7] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1D1D1F]">
                  预览：{importPreview.sheetName}（共 {importPreview.rows.length} 条有效，跳过 {importPreview.skippedCount} 条）
                </span>
                <button
                  type="button"
                  onClick={() => setImportPreview(null)}
                  className="text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                >
                  取消
                </button>
              </div>

              <p className="text-[11px] text-[#6E6E73]">
                已识别列：
                {Object.entries(importPreview.detectedColumns)
                  .map(([k, v]) => `${k}→${v}`)
                  .join(' · ')}
              </p>

              <div className="max-h-36 overflow-y-auto text-[11px] tabular-nums divide-y divide-black/[0.06]">
                {importPreview.rows.slice(0, 6).map((row, idx) => (
                  <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[#6E6E73]">{row.dateKey}</span>
                    <span className="font-semibold text-[#1D1D1F]">{row.weightKg} kg</span>
                    <span className="truncate flex-1 text-right text-[#6E6E73]">
                      {row.foodNote || row.note || '-'}
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void confirmImport()}
                disabled={importing}
                className="w-full min-h-[40px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold cursor-pointer"
              >
                {importing ? '正在写入 SQLite…' : `确认导入 ${importPreview.rows.length} 条记录`}
              </button>
            </div>
          )}
        </section>

        {/* Server Sync Configuration & API Spec */}
        <section className="surface-card p-6 space-y-5">
          <div>
            <h2 className="text-[17px] font-semibold text-[#1D1D1F] flex items-center gap-2">
              <CloudUpload className="w-4 h-4 text-[#0071E3]" />
              <span>云端同步接口（supermj.cn）</span>
            </h2>
            <p className="text-xs text-[#6E6E73] mt-1">
              预留 REST 同步接口；待后端部署后点击即可一键上传本地 SQLite 数据
              {settings.lastSyncedAt && (
                <span className="ml-1 tabular-nums">
                  · 上次同步 {formatDateTimeLabel(settings.lastSyncedAt)}
                </span>
              )}
            </p>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="target-weight"
                  className="block text-xs font-medium text-[#6E6E73] mb-1"
                >
                  目标体重 (kg)
                </label>
                <input
                  id="target-weight"
                  type="number"
                  step="0.1"
                  value={targetWeight}
                  onChange={(e) => setTargetWeight(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl bg-[#F5F5F7] px-3 text-sm tabular-nums outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>
              <div>
                <label
                  htmlFor="height-cm"
                  className="block text-xs font-medium text-[#6E6E73] mb-1"
                >
                  身高 (cm，用于 BMI)
                </label>
                <input
                  id="height-cm"
                  type="number"
                  step="1"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl bg-[#F5F5F7] px-3 text-sm tabular-nums outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sync-url"
                className="block text-xs font-medium text-[#6E6E73] mb-1"
              >
                服务器地址
              </label>
              <input
                id="sync-url"
                type="url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="https://supermj.cn"
                className="w-full min-h-[40px] rounded-xl bg-[#F5F5F7] px-3 text-sm font-mono outline-none focus:ring-2 focus:ring-[#0071E3]/40"
              />
            </div>

            <div>
              <label
                htmlFor="sync-token"
                className="block text-xs font-medium text-[#6E6E73] mb-1"
              >
                访问令牌（可选，Bearer Token）
              </label>
              <input
                id="sync-token"
                type="password"
                value={syncToken}
                onChange={(e) => setSyncToken(e.target.value)}
                placeholder="后端启用鉴权后填入"
                className="w-full min-h-[40px] rounded-xl bg-[#F5F5F7] px-3 text-sm outline-none focus:ring-2 focus:ring-[#0071E3]/40"
              />
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleOneClickSync()}
                disabled={syncing}
                className="min-h-[42px] px-4 rounded-xl bg-[#0071E3] hover:bg-[#0066CC] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" />
                <span>{syncing ? '正在上传…' : '一键上传到服务器'}</span>
              </button>

              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-[#F5F5F7] hover:bg-[#EAEAEF] text-xs font-semibold text-[#1D1D1F] cursor-pointer"
              >
                保存设置
              </button>

              <button
                type="button"
                onClick={() => {
                  const payload = buildSyncPayload(healthLogs, checkpoints, assets, settings);
                  downloadSyncPayloadJson(payload);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-white border border-black/[0.08] hover:bg-[#F5F5F7] text-xs font-medium text-[#6E6E73] cursor-pointer"
              >
                导出 JSON 载荷
              </button>
            </div>
          </form>

          {syncResult && (
            <p
              className={`text-xs leading-relaxed rounded-xl px-3.5 py-2.5 ${
                syncResult.ok
                  ? 'bg-[#16A34A]/10 text-[#15803D]'
                  : 'bg-[#D97706]/10 text-[#92400E]'
              }`}
            >
              {syncResult.message}
            </p>
          )}

          <div className="pt-3 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSpec((v) => !v)}
              className="text-xs font-semibold text-[#0071E3] hover:underline cursor-pointer"
            >
              {showSpec ? '收起后端接口规范' : '查看 supermj.cn 后端接口规范'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopySpec()}
              className="text-xs text-[#6E6E73] hover:text-[#1D1D1F] inline-flex items-center gap-1 cursor-pointer"
            >
              {specCopied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{specCopied ? '已复制规范' : '复制 JSON 规范'}</span>
            </button>
          </div>

          {showSpec && (
            <pre className="rounded-xl bg-[#1D1D1F] text-[#F5F5F7] p-4 text-[11px] font-mono overflow-x-auto max-h-64 leading-relaxed">
              {SYNC_API_SPEC}
            </pre>
          )}
        </section>

        {/* Android GitHub Actions Packaging Card */}
        <section className="surface-card p-6 space-y-4">
          <div>
            <h2 className="text-[17px] font-semibold text-[#1D1D1F] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#1D1D1F]" />
              <span>Android APK 云端打包（GitHub Actions）</span>
            </h2>
            <p className="text-xs text-[#6E6E73] mt-1 leading-relaxed">
              仓库已预置 <code className="font-mono text-[#1D1D1F]">.github/workflows/android.yml</code> 与 <code className="font-mono text-[#1D1D1F]">capacitor.config.json</code>，无需在 Windows 本机安装 Android Studio，推送至 GitHub 即可自动构建 APK。
            </p>
          </div>

          <div className="space-y-2.5 text-xs text-[#1D1D1F] leading-relaxed bg-[#F5F5F7] rounded-xl p-4">
            <p className="font-semibold">本机 PowerShell 7 推送与拉取步骤：</p>
            <ol className="list-decimal list-inside space-y-1.5 text-[#6E6E73]">
              <li>在新建的公开仓库中推送本工程代码至 <code className="font-mono text-[#1D1D1F]">main</code> 分支</li>
              <li>GitHub Actions 自动使用 <code className="font-mono text-[#1D1D1F]">ubuntu-latest</code> + Java 21 + Capacitor 编译 Debug APK</li>
              <li>完成后运行 <code className="font-mono text-[#1D1D1F]">gh run download &lt;run-id&gt; -n app-debug-apk</code> 直接下载安装包</li>
              <li>完整接口文档与打包细节见仓库 <code className="font-mono text-[#1D1D1F]">docs/SYNC_API_SPEC.md</code> 与 <code className="font-mono text-[#1D1D1F]">docs/ANDROID_BUILD.md</code></li>
            </ol>
          </div>

          <div className="text-xs text-[#6E6E73] space-y-1 pt-1">
            <p>Action 版本已按最新规范配置：</p>
            <p className="font-mono text-[11px] text-[#1D1D1F]">
              checkout@v7 · setup-java@v6 · gradle/actions/setup-gradle@v6 · upload-artifact@v7
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
