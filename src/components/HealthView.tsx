import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import type { HealthLog, MealType, WeightUnit } from '../types';
import {
  computeBmi,
  formatDateKey,
  formatDateTimeLabel,
  formatLocalIso,
  formatWeight,
  fromDisplayWeight,
  inferMealTypeFromTime,
  MEAL_LABELS,
  MEAL_WINDOWS,
  toDisplayWeight,
} from '../utils/healthMath';

interface HealthViewProps {
  logs: HealthLog[];
  targetWeightKg: number;
  heightCm: number;
  weightUnit: WeightUnit;
  onAddLog: (entry: {
    recordedAt: string;
    dateKey: string;
    weightKg: number;
    mealType: MealType;
    foodNote: string;
    note: string;
  }) => Promise<void>;
  onDeleteLog: (id: string) => Promise<void>;
  onUpdateUnit: (unit: WeightUnit) => Promise<void>;
  onNavigateTrends: () => void;
}

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const HealthView: React.FC<HealthViewProps> = ({
  logs,
  targetWeightKg,
  heightCm,
  weightUnit,
  onAddLog,
  onDeleteLog,
  onUpdateUnit,
  onNavigateTrends,
}) => {
  const now = new Date();
  const [weightInput, setWeightInput] = useState<string>(() => {
    const latest = logs[0]?.weightKg ?? 72.0;
    return String(toDisplayWeight(latest, weightUnit));
  });
  const [timeInput, setTimeInput] = useState<string>(() => {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  });
  const [dateInput, setDateInput] = useState<string>(() => formatDateKey(now));
  const [mealOverride, setMealOverride] = useState<MealType | null>(null);
  const [foodNote, setFoodNote] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const autoMealType = useMemo<MealType>(() => {
    const [hh, mm] = timeInput.split(':').map((n) => Number(n));
    const d = new Date();
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      d.setHours(hh, mm, 0, 0);
    }
    return inferMealTypeFromTime(d);
  }, [timeInput]);

  const effectiveMealType = mealOverride ?? autoMealType;

  const latestLog = logs[0] ?? null;
  const earliestLog = logs.length > 0 ? logs[logs.length - 1] : null;
  const latestWeightKg = latestLog?.weightKg ?? 0;
  const startWeightKg = earliestLog?.weightKg ?? latestWeightKg;
  const totalChangeKg = latestLog && earliestLog ? Number((latestWeightKg - startWeightKg).toFixed(1)) : 0;
  const remainingKg = latestLog ? Number((latestWeightKg - targetWeightKg).toFixed(1)) : 0;

  const progressRatio = useMemo(() => {
    const span = startWeightKg - targetWeightKg;
    if (!latestLog || span <= 0.1) return remainingKg <= 0 ? 1 : 0;
    const done = startWeightKg - latestWeightKg;
    return Math.max(0, Math.min(1, done / span));
  }, [latestLog, latestWeightKg, remainingKg, startWeightKg, targetWeightKg]);

  const bmi = useMemo(() => computeBmi(latestWeightKg, heightCm), [latestWeightKg, heightCm]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const parsed = parseFloat(weightInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFormError('请输入有效的体重数值');
      return;
    }
    const kg = fromDisplayWeight(parsed, weightUnit);
    if (kg < 25 || kg > 250) {
      setFormError('体重范围需在 25 kg 至 250 kg（50 斤至 500 斤）之间');
      return;
    }

    const [y, m, d] = dateInput.split('-').map(Number);
    const [hh, mm] = timeInput.split(':').map(Number);
    const recorded = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);

    setSaving(true);
    try {
      await onAddLog({
        recordedAt: formatLocalIso(recorded),
        dateKey: formatDateKey(recorded),
        weightKg: kg,
        mealType: effectiveMealType,
        foodNote: foodNote.trim(),
        note: note.trim(),
      });
      setFoodNote('');
      setNote('');
      setMealOverride(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  const recentLogs = logs.slice(0, 12);

  return (
    <div className="space-y-6">
      {/* Page Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#1D1D1F] leading-tight">
            今日健康
          </h1>
          <p className="mt-1 text-sm text-[#6E6E73]">
            自动识别早中晚餐时段 · 本地 SQLite 实时持久化
          </p>
        </div>

        <div
          className="inline-flex items-center rounded-xl bg-black/[0.05] p-1"
          role="group"
          aria-label="体重显示单位"
        >
          {(['kg', 'jin'] as WeightUnit[]).map((u) => {
            const active = weightUnit === u;
            return (
              <button
                key={u}
                type="button"
                onClick={() => {
                  const currentKg = fromDisplayWeight(parseFloat(weightInput) || latestWeightKg || 72, weightUnit);
                  setWeightInput(String(toDisplayWeight(currentKg, u)));
                  void onUpdateUnit(u);
                }}
                className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-white text-[#1D1D1F] shadow-sm' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {u === 'kg' ? '千克 kg' : '市斤'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hero Split: Summary Anchor + Quick Log Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Current Weight Focal Card */}
        <section className="lg:col-span-5 surface-card p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-[#6E6E73]">
              <span>最新记录</span>
              {latestLog && (
                <span className="tabular-nums">{formatDateTimeLabel(latestLog.recordedAt)}</span>
              )}
            </div>

            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-[52px] font-bold tracking-tight leading-none text-[#1D1D1F] tabular-nums">
                {latestLog ? toDisplayWeight(latestWeightKg, weightUnit).toFixed(1) : '--'}
              </span>
              <span className="text-lg font-medium text-[#6E6E73]">
                {weightUnit === 'jin' ? '斤' : 'kg'}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6E6E73] tabular-nums">
              <span>
                累计变化 {totalChangeKg > 0 ? `+${totalChangeKg}` : totalChangeKg} kg
              </span>
              <span aria-hidden="true">·</span>
              <span>
                BMI {bmi.value > 0 ? `${bmi.value}（${bmi.category}）` : '--'}
              </span>
              <span aria-hidden="true">·</span>
              <span>共 {logs.length} 条</span>
            </div>
          </div>

          <div className="mt-8">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-[#6E6E73]">
                目标 {formatWeight(targetWeightKg, weightUnit)}
              </span>
              <span className="font-semibold text-[#1D1D1F] tabular-nums">
                {remainingKg <= 0
                  ? '已达成目标'
                  : `还差 ${formatWeight(remainingKg, weightUnit)}`}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-black/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0071E3] transition-all duration-300"
                style={{ width: `${Math.max(4, Math.round(progressRatio * 100))}%` }}
              />
            </div>

            <button
              type="button"
              onClick={onNavigateTrends}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-[#F5F5F7] hover:bg-[#EAEAEF] px-4 text-sm font-semibold text-[#0071E3] flex items-center justify-between transition-colors cursor-pointer"
            >
              <span>查看周趋势与 AI 分析</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </section>

        {/* Right: Quick Weight & Meal Log Form */}
        <section className="lg:col-span-7 surface-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <h2 className="text-[17px] font-semibold text-[#1D1D1F]">记一笔体重与饮食</h2>
            <span className="text-xs text-[#6E6E73] tabular-nums">
              当前自动识别：{MEAL_LABELS[autoMealType]}（{MEAL_WINDOWS[autoMealType]}）
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="weight-input"
                  className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                >
                  体重 ({weightUnit === 'jin' ? '斤' : 'kg'})
                </label>
                <input
                  id="weight-input"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  required
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  placeholder="例如 72.1"
                  className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-base font-semibold text-[#1D1D1F] tabular-nums outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>

              <div>
                <label
                  htmlFor="log-date"
                  className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                >
                  日期
                </label>
                <input
                  id="log-date"
                  type="date"
                  required
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] tabular-nums outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>

              <div>
                <label
                  htmlFor="log-time"
                  className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                >
                  记录时间
                </label>
                <input
                  id="log-time"
                  type="time"
                  required
                  value={timeInput}
                  onChange={(e) => {
                    setTimeInput(e.target.value);
                    setMealOverride(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] tabular-nums outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>
            </div>

            {/* Meal Type Segmented Control */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[#6E6E73]">餐次时段</span>
                {mealOverride && (
                  <button
                    type="button"
                    onClick={() => setMealOverride(null)}
                    className="text-[#0071E3] hover:underline cursor-pointer"
                  >
                    恢复自动识别
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#F5F5F7] p-1">
                {MEAL_ORDER.map((m) => {
                  const active = effectiveMealType === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMealOverride(m)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-[#1D1D1F] shadow-sm'
                          : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                      }`}
                    >
                      {MEAL_LABELS[m]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="food-note"
                  className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                >
                  这一餐吃了什么
                </label>
                <input
                  id="food-note"
                  type="text"
                  value={foodNote}
                  onChange={(e) => setFoodNote(e.target.value)}
                  placeholder="如：全麦吐司、水煮蛋2个、黑咖啡"
                  className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>

              <div>
                <label
                  htmlFor="health-note"
                  className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                >
                  备注（选填）
                </label>
                <input
                  id="health-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="如：晨起空腹、睡了7小时"
                  className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-medium text-[#DC2626]" role="alert">
                {formError}
              </p>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[46px] px-7 rounded-xl bg-[#0071E3] hover:bg-[#0066CC] active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{saving ? '保存中…' : '保存本次记录'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Recent Records List */}
      <section className="surface-card overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-black/[0.06]">
          <h2 className="text-[17px] font-semibold text-[#1D1D1F]">近期记录</h2>
          <span className="text-xs text-[#6E6E73] tabular-nums">
            显示最近 {recentLogs.length} / {logs.length} 条
          </span>
        </div>

        {recentLogs.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#6E6E73]">
            暂无记录，请在上方填写体重与饮食开始记录。
          </div>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {recentLogs.map((item) => (
              <li
                key={item.id}
                className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-black/[0.015] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E6E73]">
                    <span className="font-semibold text-[#1D1D1F]">
                      {MEAL_LABELS[item.mealType]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDateTimeLabel(item.recordedAt)}</span>
                    {item.note && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[200px]">{item.note}</span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-[#1D1D1F] truncate">
                    {item.foodNote || '未填写饮食内容'}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-base font-semibold text-[#1D1D1F] tabular-nums">
                    {formatWeight(item.weightKg, weightUnit)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void onDeleteLog(item.id)}
                    aria-label={`删除 ${formatDateTimeLabel(item.recordedAt)} 的记录`}
                    className="min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center text-[#86868B] hover:text-[#DC2626] hover:bg-[#DC2626]/8 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
