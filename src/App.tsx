import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Database,
  Package,
} from 'lucide-react';
import type {
  AiAnalysisReport,
  AppSettings,
  AppTab,
  AssetCategory,
  AssetItem,
  CheckpointEntry,
  HealthLog,
  ImportPreviewResult,
  MealType,
  WeightUnit,
} from './types';
import { DEFAULT_SETTINGS } from './db/seedData';
import {
  bulkInsertHealthLogs,
  loadAllData,
  resetToSeedData,
  saveAiReport,
  saveSettings,
  softDeleteAsset,
  softDeleteCheckpoint,
  softDeleteHealthLog,
  upsertAsset,
  upsertCheckpoint,
  upsertHealthLog,
} from './db/sqlite';
import {
  buildDataSignature,
  createId,
  evaluateWeightPace,
  formatLocalIso,
} from './utils/healthMath';
import { HealthView } from './components/HealthView';
import { TrendsView } from './components/TrendsView';
import { CheckpointsView } from './components/CheckpointsView';
import { AssetsView } from './components/AssetsView';
import { DataSyncView } from './components/DataSyncView';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'health', label: '健康', icon: Activity },
  { id: 'trends', label: '趋势', icon: BarChart3 },
  { id: 'checkpoints', label: '节点', icon: Clock },
  { id: 'assets', label: '好物', icon: Package },
  { id: 'data', label: '数据', icon: Database },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('health');
  const [loadingDb, setLoadingDb] = useState(true);
  const [dbError, setDbError] = useState('');

  const [healthLogs, setHealthLogs] = useState<HealthLog[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointEntry[]>([]);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [latestReport, setLatestReport] = useState<AiAnalysisReport | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAttemptedSigRef = useRef<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2200);
  }, []);

  const refreshFromSqlite = useCallback(async () => {
    const data = await loadAllData();
    setHealthLogs(data.healthLogs);
    setCheckpoints(data.checkpoints);
    setAssets(data.assets);
    setSettings(data.settings);
    if (data.latestReport) {
      setLatestReport(data.latestReport);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await refreshFromSqlite();
      } catch (err) {
        if (active) {
          setDbError(err instanceof Error ? err.message : '初始化本地 SQLite 数据库失败');
        }
      } finally {
        if (active) setLoadingDb(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshFromSqlite]);

  const runAiAnalysis = useCallback(
    async (force = false) => {
      if (healthLogs.length === 0) return;
      const sig = buildDataSignature(healthLogs, settings.targetWeightKg);
      if (!force && latestReport && latestReport.dataSignature === sig) {
        return;
      }
      if (!force && lastAttemptedSigRef.current === sig) {
        return;
      }
      lastAttemptedSigRef.current = sig;
      setAnalyzing(true);
      setAnalyzeError('');

      try {
        const pace = evaluateWeightPace(healthLogs, settings.targetWeightKg);
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            logs: [...healthLogs].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)),
            targetWeightKg: settings.targetWeightKg,
            heightCm: settings.heightCm,
            pace,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `AI 分析接口异常 (${res.status})`);
        }
        const report: AiAnalysisReport = {
          id: createId('ai'),
          generatedAt: data.generatedAt || new Date().toISOString(),
          dataSignature: sig,
          headline: data.headline,
          assessmentLevel: data.assessmentLevel,
          weeklyRateKg: pace.weeklyDeltaKg,
          summary: data.summary,
          reason: data.reason,
          suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
          modelUsed: data.modelUsed || 'gemini-helium',
        };
        await saveAiReport(report);
        setLatestReport(report);
      } catch (err) {
        setAnalyzeError(err instanceof Error ? err.message : 'AI 分析请求失败，请稍后重试');
      } finally {
        setAnalyzing(false);
      }
    },
    [healthLogs, latestReport, settings.heightCm, settings.targetWeightKg]
  );

  // Automatically trigger AI analysis when switching to the trends tab
  useEffect(() => {
    if (!loadingDb && activeTab === 'trends' && healthLogs.length > 0) {
      void runAiAnalysis(false);
    }
  }, [activeTab, loadingDb, healthLogs.length, runAiAnalysis]);

  const handleAddHealthLog = async (entry: {
    recordedAt: string;
    dateKey: string;
    weightKg: number;
    mealType: MealType;
    foodNote: string;
    note: string;
  }) => {
    const newLog: HealthLog = {
      id: createId('hl'),
      ...entry,
      updatedAt: new Date().toISOString(),
      deleted: 0,
    };
    await upsertHealthLog(newLog);
    await refreshFromSqlite();
    showToast('已保存本次体重与饮食记录');
  };

  const handleDeleteHealthLog = async (id: string) => {
    await softDeleteHealthLog(id);
    await refreshFromSqlite();
    showToast('已删除记录');
  };

  const handleUpdateUnit = async (unit: WeightUnit) => {
    await saveSettings({ weightUnit: unit });
    setSettings((prev) => ({ ...prev, weightUnit: unit }));
  };

  const handleQuickCheckIn = async (note: string) => {
    const pace = evaluateWeightPace(healthLogs, settings.targetWeightKg);
    const latestWeight = healthLogs[0]?.weightKg ?? null;
    const summaryText =
      pace.level === 'baseline'
        ? '记录初始节点，等待更多连续称重数据'
        : `近阶段周均变化 ${pace.weeklyDeltaKg > 0 ? '+' : ''}${pace.weeklyDeltaKg.toFixed(2)} kg · ${pace.label}`;
    const cp: CheckpointEntry = {
      id: createId('cp'),
      recordedAt: formatLocalIso(new Date()),
      weightKg: latestWeight,
      note,
      analysisStatus: pace.level,
      analysisSummary: summaryText,
      analysisReason: pace.reason,
      updatedAt: new Date().toISOString(),
      deleted: 0,
    };
    await upsertCheckpoint(cp);
    await refreshFromSqlite();
    showToast('已完成时间节点打卡');
  };

  const handleDeleteCheckpoint = async (id: string) => {
    await softDeleteCheckpoint(id);
    await refreshFromSqlite();
    showToast('已删除节点');
  };

  const handleSaveAsset = async (item: {
    id?: string;
    name: string;
    price: number;
    purchasedAt: string;
    category: AssetCategory;
    imageData: string;
    originalSizeKb: number | null;
    compressedSizeKb: number | null;
    note: string;
  }) => {
    const record: AssetItem = {
      id: item.id || createId('as'),
      name: item.name,
      price: item.price,
      purchasedAt: item.purchasedAt,
      category: item.category,
      imageData: item.imageData,
      originalSizeKb: item.originalSizeKb,
      compressedSizeKb: item.compressedSizeKb,
      note: item.note,
      updatedAt: new Date().toISOString(),
      deleted: 0,
    };
    await upsertAsset(record);
    await refreshFromSqlite();
    showToast(item.id ? '已更新物品信息' : '已添加好物记录');
  };

  const handleDeleteAsset = async (id: string) => {
    await softDeleteAsset(id);
    await refreshFromSqlite();
    showToast('已删除物品');
  };

  const handleImportHealthRows = async (rows: ImportPreviewResult['rows']) => {
    const nowIso = new Date().toISOString();
    const mapped: HealthLog[] = rows.map((r, i) => ({
      id: createId(`xl${i}`),
      dateKey: r.dateKey,
      recordedAt: r.recordedAt,
      weightKg: r.weightKg,
      mealType: r.mealType,
      foodNote: r.foodNote,
      note: r.note,
      updatedAt: nowIso,
      deleted: 0,
    }));
    await bulkInsertHealthLogs(mapped);
    await refreshFromSqlite();
    showToast(`已导入 ${mapped.length} 条 Excel 记录`);
  };

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    await saveSettings(partial);
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  const handleResetDemoData = async () => {
    await resetToSeedData();
    setLatestReport(null);
    lastAttemptedSigRef.current = '';
    await refreshFromSqlite();
    showToast('已恢复默认示例数据');
  };

  if (loadingDb) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F5F7] text-[#6E6E73] text-sm">
        正在加载本地 SQLite 数据库…
      </div>
    );
  }

  if (dbError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F5F7] p-6">
        <div className="surface-card max-w-md w-full p-6 space-y-3 text-center">
          <h1 className="text-lg font-bold text-[#1D1D1F]">本地数据库加载失败</h1>
          <p className="text-sm text-[#6E6E73]">{dbError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[236px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-black/[0.06] bg-white/80 backdrop-blur-xl px-4 py-6 justify-between">
        <div className="space-y-8">
          <div className="px-3">
            <span className="text-[22px] font-bold tracking-tight text-[#1D1D1F]">
              衡记
            </span>
          </div>

          <nav className="space-y-1" aria-label="主导航">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0071E3] text-white font-semibold'
                      : 'text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="px-3 pt-4 border-t border-black/[0.06] text-xs text-[#86868B] space-y-1 tabular-nums">
          <p>SQLite · 本地存储</p>
          <p>
            {healthLogs.length} 体重 · {assets.length} 物品
          </p>
        </div>
      </aside>

      {/* Mobile Compact Sticky Header (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] frosted-bar border-b border-black/[0.06] px-4 flex items-center justify-between pt-safe">
        <span className="text-[18px] font-bold tracking-tight text-[#1D1D1F] whitespace-nowrap">
          衡记
        </span>
        <span className="text-xs font-medium text-[#6E6E73] whitespace-nowrap">
          {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
        </span>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 py-6 lg:py-9 pb-24 lg:pb-12">
        <div className="mx-auto max-w-[1140px]">
          {activeTab === 'health' && (
            <HealthView
              logs={healthLogs}
              targetWeightKg={settings.targetWeightKg}
              heightCm={settings.heightCm}
              weightUnit={settings.weightUnit}
              onAddLog={handleAddHealthLog}
              onDeleteLog={handleDeleteHealthLog}
              onUpdateUnit={handleUpdateUnit}
              onNavigateTrends={() => setActiveTab('trends')}
            />
          )}

          {activeTab === 'trends' && (
            <TrendsView
              logs={healthLogs}
              targetWeightKg={settings.targetWeightKg}
              weightUnit={settings.weightUnit}
              report={latestReport}
              analyzing={analyzing}
              analyzeError={analyzeError}
              onRunAnalysis={runAiAnalysis}
            />
          )}

          {activeTab === 'checkpoints' && (
            <CheckpointsView
              checkpoints={checkpoints}
              healthLogs={healthLogs}
              targetWeightKg={settings.targetWeightKg}
              weightUnit={settings.weightUnit}
              onQuickCheckIn={handleQuickCheckIn}
              onDeleteCheckpoint={handleDeleteCheckpoint}
            />
          )}

          {activeTab === 'assets' && (
            <AssetsView
              items={assets}
              onSaveAsset={handleSaveAsset}
              onDeleteAsset={handleDeleteAsset}
            />
          )}

          {activeTab === 'data' && (
            <DataSyncView
              healthLogs={healthLogs}
              checkpoints={checkpoints}
              assets={assets}
              settings={settings}
              onImportHealthRows={handleImportHealthRows}
              onUpdateSettings={handleUpdateSettings}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Frosted Tab Bar (60px -> total sticky 112px / 844px = 13.2% <= 15%) */}
      <nav
        aria-label="底部导航"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 frosted-bar border-t border-black/[0.08] pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-[#0071E3]' : 'text-[#86868B]'
                }`}
              >
                <Icon className="w-[21px] h-[21px]" />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 lg:left-auto lg:right-8 -translate-x-1/2 lg:translate-x-0 z-50 pointer-events-none rounded-full bg-[#1D1D1F]/92 text-white px-5 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
