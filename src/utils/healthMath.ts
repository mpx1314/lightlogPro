import type {
  AssessmentLevel,
  DailyPoint,
  HealthLog,
  MealType,
  PaceEvaluation,
  WeeklyTrendPoint,
  WeightUnit,
} from '../types';

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
};

export const MEAL_WINDOWS: Record<MealType, string> = {
  breakfast: '05:00 - 10:29',
  lunch: '10:30 - 14:29',
  dinner: '16:30 - 21:29',
  snack: '其他时段',
};

export const ASSESSMENT_LABELS: Record<AssessmentLevel, string> = {
  optimal: '节奏合理',
  slow: '下降偏缓',
  fast: '下降偏快',
  rebound: '小幅回升',
  baseline: '数据积累中',
};

/**
 * Automatically determines meal slot from local hour/minute.
 */
export function inferMealTypeFromTime(date: Date): MealType {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 5 * 60 && minutes < 10 * 60 + 30) {
    return 'breakfast';
  }
  if (minutes >= 10 * 60 + 30 && minutes < 14 * 60 + 30) {
    return 'lunch';
  }
  if (minutes >= 16 * 60 + 30 && minutes < 21 * 60 + 30) {
    return 'dinner';
  }
  return 'snack';
}

export function formatWeight(weightKg: number, unit: WeightUnit = 'kg'): string {
  const value = unit === 'jin' ? weightKg * 2 : weightKg;
  return `${value.toFixed(1)} ${unit === 'jin' ? '斤' : 'kg'}`;
}

export function toDisplayWeight(weightKg: number, unit: WeightUnit = 'kg'): number {
  return Number((unit === 'jin' ? weightKg * 2 : weightKg).toFixed(1));
}

export function fromDisplayWeight(value: number, unit: WeightUnit = 'kg'): number {
  return Number((unit === 'jin' ? value / 2 : value).toFixed(2));
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

export function formatShortDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function formatDateTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}月${day}日 ${hh}:${mm}`;
}

/**
 * Returns daily average weights for the latest 7 days ending at referenceDate.
 */
export function buildSevenDayTrend(logs: HealthLog[], referenceDate: Date = new Date()): DailyPoint[] {
  const active = logs.filter((l) => !l.deleted && Number.isFinite(l.weightKg) && l.weightKg > 0);
  const byDate = new Map<string, HealthLog[]>();
  for (const log of active) {
    const bucket = byDate.get(log.dateKey) ?? [];
    bucket.push(log);
    byDate.set(log.dateKey, bucket);
  }

  const points: DailyPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(referenceDate);
    day.setHours(12, 0, 0, 0);
    day.setDate(day.getDate() - i);
    const key = formatDateKey(day);
    const entries = byDate.get(key);
    if (entries && entries.length > 0) {
      const avg = entries.reduce((sum, item) => sum + item.weightKg, 0) / entries.length;
      const meals = entries
        .map((e) => e.foodNote.trim())
        .filter(Boolean);
      points.push({
        dateKey: key,
        label: formatShortDate(key),
        weightKg: Number(avg.toFixed(2)),
        entryCount: entries.length,
        meals,
      });
    }
  }
  return points;
}

/**
 * Groups logs into 4 rolling 7-day blocks ending on referenceDate (W-3 ... This week).
 */
export function buildFourWeekTrend(logs: HealthLog[], referenceDate: Date = new Date()): WeeklyTrendPoint[] {
  const active = logs.filter((l) => !l.deleted && Number.isFinite(l.weightKg) && l.weightKg > 0);
  const weeks: WeeklyTrendPoint[] = [];

  for (let w = 3; w >= 0; w--) {
    const end = new Date(referenceDate);
    end.setHours(23, 59, 59, 999);
    end.setDate(end.getDate() - w * 7);

    const start = new Date(end);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 6);

    const startKey = formatDateKey(start);
    const endKey = formatDateKey(end);

    const entries = active.filter((item) => item.dateKey >= startKey && item.dateKey <= endKey);
    if (entries.length === 0) continue;

    const weights = entries.map((e) => e.weightKg);
    const avg = weights.reduce((a, b) => a + b, 0) / weights.length;
    const min = Math.min(...weights);
    const max = Math.max(...weights);

    const prevAvg = weeks.length > 0 ? weeks[weeks.length - 1].avgWeightKg : null;
    const label = w === 0 ? '近7天' : w === 1 ? '前第2周' : w === 2 ? '前第3周' : '前第4周';

    weeks.push({
      weekKey: `${startKey}_${endKey}`,
      label,
      rangeLabel: `${formatShortDate(startKey)}-${formatShortDate(endKey)}`,
      avgWeightKg: Number(avg.toFixed(2)),
      minWeightKg: Number(min.toFixed(2)),
      maxWeightKg: Number(max.toFixed(2)),
      deltaFromPrevKg: prevAvg !== null ? Number((avg - prevAvg).toFixed(2)) : null,
      entryCount: entries.length,
    });
  }

  return weeks;
}

/**
 * Evaluates weight-loss pace rationality based on safe clinical target of 0.5% - 1.0% body weight per week.
 */
export function evaluateWeightPace(
  logs: HealthLog[],
  targetWeightKg: number,
  referenceDate: Date = new Date()
): PaceEvaluation {
  const active = logs
    .filter((l) => !l.deleted && Number.isFinite(l.weightKg) && l.weightKg > 0)
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));

  if (active.length < 2) {
    return {
      level: 'baseline',
      label: ASSESSMENT_LABELS.baseline,
      weeklyDeltaKg: 0,
      weeklyPercent: 0,
      healthyRangeMinKg: 0.3,
      healthyRangeMaxKg: 0.7,
      reason: '有效记录不足 2 条，暂无法形成可靠的变化斜率。',
      recommendedAction: '建议固定在晨起空腹时连续记录 3-7 天，建立个人基线。',
    };
  }

  const latest = active[active.length - 1];
  const fourWeek = buildFourWeekTrend(active, referenceDate);

  let weeklyDeltaKg = 0;
  let baselineWeight = active[0].weightKg;

  if (fourWeek.length >= 2) {
    const first = fourWeek[0];
    const last = fourWeek[fourWeek.length - 1];
    const weeksSpan = Math.max(1, fourWeek.length - 1);
    weeklyDeltaKg = (last.avgWeightKg - first.avgWeightKg) / weeksSpan;
    baselineWeight = first.avgWeightKg;
  } else {
    const earliest = active[0];
    const diffDays = Math.max(
      1,
      (new Date(latest.recordedAt).getTime() - new Date(earliest.recordedAt).getTime()) / 86400000
    );
    weeklyDeltaKg = ((latest.weightKg - earliest.weightKg) / diffDays) * 7;
    baselineWeight = earliest.weightKg;
  }

  weeklyDeltaKg = Number(weeklyDeltaKg.toFixed(2));
  const healthyRangeMinKg = Number((baselineWeight * 0.004).toFixed(2));
  const healthyRangeMaxKg = Number((baselineWeight * 0.01).toFixed(2));
  const weeklyPercent = Number(((weeklyDeltaKg / baselineWeight) * 100).toFixed(2));
  const distanceToTarget = Number((latest.weightKg - targetWeightKg).toFixed(1));

  // If already near or below target
  if (Math.abs(distanceToTarget) <= 0.6 && Math.abs(weeklyDeltaKg) <= 0.25) {
    return {
      level: 'optimal',
      label: '稳态维持',
      weeklyDeltaKg,
      weeklyPercent,
      healthyRangeMinKg,
      healthyRangeMaxKg,
      reason: `当前体重 ${latest.weightKg.toFixed(1)} kg 已贴近目标值 ${targetWeightKg.toFixed(1)} kg，周波动仅 ${Math.abs(weeklyDeltaKg).toFixed(2)} kg，维持稳定。`,
      recommendedAction: '保持现有饮食结构与作息节奏，无需刻意扩大热量缺口。',
    };
  }

  if (weeklyDeltaKg > 0.25) {
    return {
      level: 'rebound',
      label: ASSESSMENT_LABELS.rebound,
      weeklyDeltaKg,
      weeklyPercent,
      healthyRangeMinKg,
      healthyRangeMaxKg,
      reason: `折算周变化为 +${weeklyDeltaKg.toFixed(2)} kg（+${Math.abs(weeklyPercent).toFixed(2)}%），可能受高盐储水、晚餐偏晚或近期热量盈余影响。`,
      recommendedAction: '回顾近 3 天晚餐与加餐记录，适当控钠并保证足量饮水与睡眠。',
    };
  }

  const lossKg = Math.abs(weeklyDeltaKg);
  if (lossKg > healthyRangeMaxKg) {
    return {
      level: 'fast',
      label: ASSESSMENT_LABELS.fast,
      weeklyDeltaKg,
      weeklyPercent,
      healthyRangeMinKg,
      healthyRangeMaxKg,
      reason: `折算每周下降 ${lossKg.toFixed(2)} kg（${Math.abs(weeklyPercent).toFixed(2)}%），超出建议上限 ${healthyRangeMaxKg.toFixed(2)} kg/周，存在肌肉流失或基础代谢下调风险。`,
      recommendedAction: '建议补充优质蛋白与适量复合碳水，避免过度节食导致后期反弹。',
    };
  }

  if (lossKg >= healthyRangeMinKg * 0.6) {
    return {
      level: 'optimal',
      label: ASSESSMENT_LABELS.optimal,
      weeklyDeltaKg,
      weeklyPercent,
      healthyRangeMinKg,
      healthyRangeMaxKg,
      reason: `折算每周下降 ${lossKg.toFixed(2)} kg（${Math.abs(weeklyPercent).toFixed(2)}%），落在安全可持续区间 ${healthyRangeMinKg.toFixed(2)}-${healthyRangeMaxKg.toFixed(2)} kg/周内。`,
      recommendedAction: '当前减重效率与舒适度均衡，继续保持每日固定称重与三餐记录。',
    };
  }

  return {
    level: 'slow',
    label: ASSESSMENT_LABELS.slow,
    weeklyDeltaKg,
    weeklyPercent,
    healthyRangeMinKg,
    healthyRangeMaxKg,
    reason: `折算每周变化 ${weeklyDeltaKg.toFixed(2)} kg，下降幅度较为温和，距离目标 ${targetWeightKg.toFixed(1)} kg 尚有 ${Math.max(0, distanceToTarget).toFixed(1)} kg。`,
    recommendedAction: '可从减少含糖饮料或晚餐精制碳水着手，微调每日 150-250 kcal 缺口。',
  };
}

export function computeBmi(weightKg: number, heightCm: number): { value: number; category: string } {
  if (heightCm <= 0 || weightKg <= 0) {
    return { value: 0, category: '未设置身高' };
  }
  const hM = heightCm / 100;
  const value = Number((weightKg / (hM * hM)).toFixed(1));
  let category = '正常范围';
  if (value < 18.5) category = '偏轻';
  else if (value >= 24 && value < 28) category = '超重';
  else if (value >= 28) category = '肥胖';
  return { value, category };
}

export function buildDataSignature(logs: HealthLog[], targetWeightKg: number): string {
  const active = logs.filter((l) => !l.deleted).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const last = active[active.length - 1];
  return `${active.length}|${targetWeightKg}|${last ? `${last.id}:${last.weightKg}:${last.foodNote}` : 'empty'}`;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
