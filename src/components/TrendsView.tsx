import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, RefreshCw, CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  AiAnalysisReport,
  AssessmentLevel,
  HealthLog,
  WeightUnit,
} from '../types';
import {
  ASSESSMENT_LABELS,
  buildFourWeekTrend,
  buildSevenDayTrend,
  evaluateWeightPace,
  formatDateTimeLabel,
  formatWeight,
  toDisplayWeight,
} from '../utils/healthMath';

interface TrendsViewProps {
  logs: HealthLog[];
  targetWeightKg: number;
  weightUnit: WeightUnit;
  report: AiAnalysisReport | null;
  analyzing: boolean;
  analyzeError: string;
  onRunAnalysis: (force?: boolean) => Promise<void>;
}

const LEVEL_STYLES: Record<AssessmentLevel, { text: string; bar: string; label: string }> = {
  optimal: { text: 'text-[#15803D]', bar: 'bg-[#16A34A]', label: '合理区间' },
  slow: { text: 'text-[#B45309]', bar: 'bg-[#D97706]', label: '下降偏缓' },
  fast: { text: 'text-[#DC2626]', bar: 'bg-[#DC2626]', label: '下降偏快' },
  rebound: { text: 'text-[#DC2626]', bar: 'bg-[#DC2626]', label: '小幅回升' },
  baseline: { text: 'text-[#6E6E73]', bar: 'bg-[#86868B]', label: '建立基线' },
};

export const TrendsView: React.FC<TrendsViewProps> = ({
  logs,
  targetWeightKg,
  weightUnit,
  report,
  analyzing,
  analyzeError,
  onRunAnalysis,
}) => {
  const sevenDay = useMemo(() => buildSevenDayTrend(logs), [logs]);
  const fourWeek = useMemo(() => buildFourWeekTrend(logs), [logs]);
  const pace = useMemo(() => evaluateWeightPace(logs, targetWeightKg), [logs, targetWeightKg]);

  const sevenChartData = useMemo(
    () =>
      sevenDay.map((p) => ({
        ...p,
        displayWeight: toDisplayWeight(p.weightKg, weightUnit),
        mealsText: p.meals.join(' / '),
      })),
    [sevenDay, weightUnit]
  );

  const fourWeekChartData = useMemo(
    () =>
      fourWeek.map((w) => ({
        ...w,
        displayAvg: toDisplayWeight(w.avgWeightKg, weightUnit),
      })),
    [fourWeek, weightUnit]
  );

  const targetDisplay = toDisplayWeight(targetWeightKg, weightUnit);

  const yDomain7 = useMemo(() => {
    if (sevenChartData.length === 0) return [60, 80];
    const vals = sevenChartData.map((d) => d.displayWeight);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(0.6, (max - min) * 0.35);
    return [Number((min - pad).toFixed(1)), Number((max + pad).toFixed(1))];
  }, [sevenChartData]);

  const yDomain4 = useMemo(() => {
    if (fourWeekChartData.length === 0) return [60, 80];
    const vals = fourWeekChartData.map((d) => d.displayAvg);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(0.8, (max - min) * 0.35);
    return [Number((min - pad).toFixed(1)), Number((max + pad).toFixed(1))];
  }, [fourWeekChartData]);

  const paceStyle = LEVEL_STYLES[pace.level];
  const unitLabel = weightUnit === 'jin' ? '斤' : 'kg';

  // Position marker on 0..100 scale: rebound -> 8%, slow -> 30%, optimal -> 56%, fast -> 88%
  const markerPercent = useMemo(() => {
    if (pace.level === 'baseline') return 50;
    if (pace.weeklyDeltaKg > 0.25) return 8;
    const loss = Math.max(0, -pace.weeklyDeltaKg);
    const ratio = loss / Math.max(0.1, pace.healthyRangeMaxKg * 1.4);
    return Math.max(12, Math.min(94, Math.round(18 + ratio * 76)));
  }, [pace]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#1D1D1F] leading-tight">
            趋势与分析
          </h1>
          <p className="mt-1 text-sm text-[#6E6E73]">
            切换至本页时自动触发最新 AI 分析 · 对比 1 周与 4 周均重变化
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onRunAnalysis(true)}
          disabled={analyzing || logs.length === 0}
          className="min-h-[42px] px-4 rounded-xl bg-white border border-black/[0.08] hover:bg-[#F5F5F7] disabled:opacity-50 text-xs font-semibold text-[#1D1D1F] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
          <span>{analyzing ? '正在分析…' : '重新运行 AI 分析'}</span>
        </button>
      </div>

      {/* AI Insight Card */}
      <section className="surface-card p-6" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-black/[0.06]">
          <div className="flex items-center gap-2 text-xs text-[#6E6E73]">
            <span className="font-semibold text-[#1D1D1F]">AI 智能分析</span>
            {report?.generatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">更新于 {formatDateTimeLabel(report.generatedAt)}</span>
              </>
            )}
          </div>
          <span className={`text-xs font-semibold ${LEVEL_STYLES[report?.assessmentLevel ?? pace.level].text}`}>
            {ASSESSMENT_LABELS[report?.assessmentLevel ?? pace.level]}
          </span>
        </div>

        {analyzing ? (
          <div className="py-6 space-y-3 animate-pulse">
            <div className="h-5 w-2/5 rounded-lg bg-black/[0.06]" />
            <div className="h-4 w-full rounded-lg bg-black/[0.05]" />
            <div className="h-4 w-4/5 rounded-lg bg-black/[0.05]" />
          </div>
        ) : analyzeError ? (
          <div className="py-4 flex flex-col sm:flex-row sm:items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#1D1D1F]">AI 分析暂未完成</p>
              <p className="text-xs text-[#6E6E73] leading-relaxed">{analyzeError}</p>
            </div>
          </div>
        ) : report ? (
          <div className="pt-5 space-y-4">
            <h2 className="text-xl font-bold text-[#1D1D1F] tracking-tight">
              {report.headline}
            </h2>
            <p className="text-sm text-[#1D1D1F] leading-relaxed">
              {report.summary}
            </p>
            <p className="text-xs text-[#6E6E73] leading-relaxed">
              判断依据：{report.reason}
            </p>
            {report.suggestions.length > 0 && (
              <ul className="pt-2 grid grid-cols-1 md:grid-cols-3 gap-3">
                {report.suggestions.map((tip, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl bg-[#F5F5F7] px-4 py-3 text-xs text-[#1D1D1F] leading-relaxed flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0071E3] shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="py-6 text-sm text-[#6E6E73]">
            切换到本页面时将自动发起分析，或点击右上角“重新运行 AI 分析”。
          </div>
        )}
      </section>

      {/* Dual Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 7-Day Trend */}
        <section className="surface-card p-6">
          <div className="flex items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="text-[17px] font-semibold text-[#1D1D1F]">一周内趋势</h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">近 7 天日均体重曲线</p>
            </div>
            {sevenDay.length >= 2 && (
              <span className="text-xs font-semibold tabular-nums text-[#1D1D1F]">
                {(sevenDay[sevenDay.length - 1].weightKg - sevenDay[0].weightKg) > 0 ? '+' : ''}
                {toDisplayWeight(
                  sevenDay[sevenDay.length - 1].weightKg - sevenDay[0].weightKg,
                  weightUnit
                ).toFixed(1)}{' '}
                {unitLabel}
              </span>
            )}
          </div>

          <div className="h-[240px] w-full">
            {sevenChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#6E6E73]">
                近 7 天暂无数据
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={sevenChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="weightAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0071E3" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#0071E3" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(29,29,31,0.06)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#6E6E73' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    width={42}
                    domain={yDomain7}
                    tickFormatter={(v) => Number(v).toFixed(1)}
                    tick={{ fontSize: 11, fill: '#6E6E73' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '14px',
                      border: '1px solid rgba(29,29,31,0.08)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [`${value} ${unitLabel}`, '日均体重']}
                    labelFormatter={(label, payload) => {
                      const mealText = payload?.[0]?.payload?.mealsText;
                      return mealText ? `${label} · ${mealText}` : String(label);
                    }}
                  />
                  <ReferenceLine
                    y={targetDisplay}
                    stroke="#16A34A"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                  <Area
                    type="monotone"
                    dataKey="displayWeight"
                    stroke="#0071E3"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#weightAreaFill)"
                    activeDot={{ r: 5, fill: '#0071E3', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* 4-Week Trend */}
        <section className="surface-card p-6">
          <div className="flex items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="text-[17px] font-semibold text-[#1D1D1F]">四周每周趋势</h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">每 7 天滚动均值对比</p>
            </div>
            {fourWeek.length >= 2 && (
              <span className="text-xs font-semibold tabular-nums text-[#1D1D1F]">
                周均变化{' '}
                {fourWeek[fourWeek.length - 1].avgWeightKg - fourWeek[0].avgWeightKg > 0 ? '+' : ''}
                {toDisplayWeight(
                  fourWeek[fourWeek.length - 1].avgWeightKg - fourWeek[0].avgWeightKg,
                  weightUnit
                ).toFixed(1)}{' '}
                {unitLabel}
              </span>
            )}
          </div>

          <div className="h-[240px] w-full">
            {fourWeekChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#6E6E73]">
                近 4 周暂无数据
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fourWeekChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(29,29,31,0.06)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#6E6E73' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    width={42}
                    domain={yDomain4}
                    tickFormatter={(v) => Number(v).toFixed(1)}
                    tick={{ fontSize: 11, fill: '#6E6E73' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '14px',
                      border: '1px solid rgba(29,29,31,0.08)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, _name, item) => {
                      const delta = item?.payload?.deltaFromPrevKg;
                      const deltaLabel =
                        delta === null || delta === undefined
                          ? ''
                          : `（较上周 ${delta > 0 ? '+' : ''}${toDisplayWeight(delta, weightUnit).toFixed(1)} ${unitLabel}）`;
                      return [`${value} ${unitLabel}${deltaLabel}`, '周均体重'];
                    }}
                    labelFormatter={(label, payload) => {
                      const range = payload?.[0]?.payload?.rangeLabel;
                      return range ? `${label} · ${range}` : String(label);
                    }}
                  />
                  <Bar dataKey="displayAvg" radius={[10, 10, 4, 4]} maxBarSize={52}>
                    {fourWeekChartData.map((entry, idx) => (
                      <Cell
                        key={entry.weekKey}
                        fill={idx === fourWeekChartData.length - 1 ? '#0071E3' : '#CBD5E1'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Pace Rationality Assessment */}
      <section className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[17px] font-semibold text-[#1D1D1F]">
              体重下降指数合理性评估
            </h2>
            <p className="text-xs text-[#6E6E73] mt-1">
              参考安全可持续减重速率：每周下降当前体重的 0.4% – 1.0%（约 {pace.healthyRangeMinKg.toFixed(2)} – {pace.healthyRangeMaxKg.toFixed(2)} kg/周）
            </p>
          </div>
          <div className="flex items-center gap-2">
            {pace.weeklyDeltaKg <= 0 ? (
              <TrendingDown className={`w-4 h-4 ${paceStyle.text}`} />
            ) : (
              <TrendingUp className={`w-4 h-4 ${paceStyle.text}`} />
            )}
            <span className={`text-sm font-bold ${paceStyle.text}`}>
              {pace.label}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-black/[0.06]">
          <div>
            <p className="text-xs text-[#6E6E73]">折算周变化量</p>
            <p className="mt-1 text-2xl font-bold text-[#1D1D1F] tabular-nums">
              {pace.weeklyDeltaKg > 0 ? '+' : ''}
              {toDisplayWeight(pace.weeklyDeltaKg, weightUnit).toFixed(2)} {unitLabel}/周
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E6E73]">占体重比例</p>
            <p className="mt-1 text-2xl font-bold text-[#1D1D1F] tabular-nums">
              {pace.weeklyPercent > 0 ? '+' : ''}
              {pace.weeklyPercent.toFixed(2)}%
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E6E73]">建议健康区间</p>
            <p className="mt-1 text-2xl font-bold text-[#1D1D1F] tabular-nums">
              {formatWeight(pace.healthyRangeMinKg, weightUnit).replace(` ${unitLabel}`, '')} –{' '}
              {formatWeight(pace.healthyRangeMaxKg, weightUnit)}
            </p>
          </div>
        </div>

        {/* Spectrum Gauge */}
        <div>
          <div className="relative h-3 rounded-full overflow-hidden flex">
            <div className="w-[18%] bg-[#DC2626]/25" />
            <div className="w-[24%] bg-[#D97706]/25" />
            <div className="w-[34%] bg-[#16A34A]/35" />
            <div className="w-[24%] bg-[#DC2626]/25" />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-[#1D1D1F] border-2 border-white shadow"
              style={{ left: `${markerPercent}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-[#6E6E73]">
            <span>回升</span>
            <span>偏慢</span>
            <span>合理区间</span>
            <span>下降偏快</span>
          </div>
        </div>

        <div className="space-y-1.5 text-sm text-[#1D1D1F] leading-relaxed">
          <p>{pace.reason}</p>
          <p className="text-xs text-[#6E6E73]">建议：{pace.recommendedAction}</p>
        </div>
      </section>
    </div>
  );
};
