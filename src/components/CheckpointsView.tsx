import React, { useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import type { AssessmentLevel, CheckpointEntry, HealthLog, WeightUnit } from '../types';
import {
  ASSESSMENT_LABELS,
  evaluateWeightPace,
  formatDateTimeLabel,
  formatWeight,
} from '../utils/healthMath';

interface CheckpointsViewProps {
  checkpoints: CheckpointEntry[];
  healthLogs: HealthLog[];
  targetWeightKg: number;
  weightUnit: WeightUnit;
  onQuickCheckIn: (note: string) => Promise<void>;
  onDeleteCheckpoint: (id: string) => Promise<void>;
}

const STATUS_TEXT_COLOR: Record<AssessmentLevel, string> = {
  optimal: 'text-[#15803D]',
  slow: 'text-[#B45309]',
  fast: 'text-[#DC2626]',
  rebound: 'text-[#DC2626]',
  baseline: 'text-[#6E6E73]',
};

export const CheckpointsView: React.FC<CheckpointsViewProps> = ({
  checkpoints,
  healthLogs,
  targetWeightKg,
  weightUnit,
  onQuickCheckIn,
  onDeleteCheckpoint,
}) => {
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const latestWeight = healthLogs[0]?.weightKg ?? null;
  const currentPace = evaluateWeightPace(healthLogs, targetWeightKg);

  const handleTap = async () => {
    setSubmitting(true);
    try {
      await onQuickCheckIn(note.trim());
      setNote('');
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1600);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#1D1D1F] leading-tight">
          时间节点打卡
        </h1>
        <p className="mt-1 text-sm text-[#6E6E73]">
          一键记录当下状态与备注，自动归档当时的趋势评估与判断理由
        </p>
      </div>

      {/* Tap-to-record Focal Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-5 surface-card p-8 flex flex-col items-center justify-center text-center">
          <button
            type="button"
            onClick={() => void handleTap()}
            disabled={submitting}
            className="w-36 h-36 rounded-full bg-[#0071E3] hover:bg-[#0066CC] active:scale-[0.96] disabled:opacity-70 text-white shadow-[0_12px_32px_rgba(0,113,227,0.3)] flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            {justSaved ? (
              <>
                <Check className="w-8 h-8" />
                <span className="text-sm font-semibold">已记录</span>
              </>
            ) : (
              <>
                <span className="text-lg font-bold tracking-tight">
                  {submitting ? '记录中…' : '一键记录'}
                </span>
                <span className="text-[11px] text-white/80 tabular-nums">
                  {latestWeight !== null ? formatWeight(latestWeight, weightUnit) : '无体重快照'}
                </span>
              </>
            )}
          </button>

          <p className="mt-5 text-xs text-[#6E6E73]">
            当前评估：<span className={`font-semibold ${STATUS_TEXT_COLOR[currentPace.level]}`}>{currentPace.label}</span>
          </p>
        </section>

        <section className="lg:col-span-7 surface-card p-6 flex flex-col justify-between gap-4">
          <div>
            <label
              htmlFor="checkpoint-note"
              className="block text-[15px] font-semibold text-[#1D1D1F] mb-2"
            >
              本次节点备注（可选）
            </label>
            <textarea
              id="checkpoint-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：今天加班晚吃、晨跑 5 公里、或者聚餐后第二天记录…"
              className="w-full rounded-xl bg-[#F5F5F7] px-4 py-3 text-sm text-[#1D1D1F] leading-relaxed outline-none focus:ring-2 focus:ring-[#0071E3]/40 resize-none"
            />
          </div>

          <div className="pt-4 border-t border-black/[0.06] space-y-1">
            <p className="text-xs font-medium text-[#6E6E73]">打卡时将自动保存的判断依据</p>
            <p className="text-sm text-[#1D1D1F] leading-relaxed">{currentPace.reason}</p>
          </div>
        </section>
      </div>

      {/* Historical Checkpoints Timeline */}
      <section className="surface-card overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-black/[0.06]">
          <h2 className="text-[17px] font-semibold text-[#1D1D1F]">历次节点与分析理由</h2>
          <span className="text-xs text-[#6E6E73] tabular-nums">共 {checkpoints.length} 个节点</span>
        </div>

        {checkpoints.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#6E6E73]">
            还没有任何时间节点记录，点击上方按钮即可创建第一个节点。
          </div>
        ) : (
          <ol className="divide-y divide-black/[0.06]">
            {checkpoints.map((cp) => (
              <li key={cp.id} className="px-6 py-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#6E6E73]">
                    <span className="font-semibold text-[#1D1D1F] tabular-nums">
                      {formatDateTimeLabel(cp.recordedAt)}
                    </span>
                    {cp.weightKg !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatWeight(cp.weightKg, weightUnit)}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${STATUS_TEXT_COLOR[cp.analysisStatus]}`}>
                      {ASSESSMENT_LABELS[cp.analysisStatus]}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void onDeleteCheckpoint(cp.id)}
                    aria-label={`删除 ${formatDateTimeLabel(cp.recordedAt)} 的节点`}
                    className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#86868B] hover:text-[#DC2626] hover:bg-[#DC2626]/8 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-[15px] font-semibold text-[#1D1D1F]">
                  {cp.analysisSummary}
                </p>
                <p className="text-sm text-[#6E6E73] leading-relaxed">
                  理由：{cp.analysisReason}
                </p>
                {cp.note && (
                  <p className="text-xs text-[#1D1D1F] bg-[#F5F5F7] rounded-xl px-3.5 py-2 inline-block">
                    备注：{cp.note}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
};
