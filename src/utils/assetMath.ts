import type { AssetCategory, AssetItem } from '../types';

export const ASSET_CATEGORIES: AssetCategory[] = [
  '数码家电',
  '穿搭运动',
  '家居生活',
  '饮食咖啡',
  '办公效率',
  '其他',
];

/**
 * Computes inclusive days owned from purchase date (YYYY-MM-DD) to reference date.
 * Same day returns 1 day to avoid division by zero.
 */
export function computeDaysOwned(purchasedAt: string, referenceDate: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(purchasedAt.trim());
  if (!match) return 1;
  const purchaseUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const todayUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const diffDays = Math.floor((todayUtc - purchaseUtc) / 86400000);
  return Math.max(1, diffDays + 1);
}

export function computeDailyCost(price: number, purchasedAt: string, referenceDate: Date = new Date()): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const days = computeDaysOwned(purchasedAt, referenceDate);
  return Number((price / days).toFixed(2));
}

export function formatCurrency(amount: number): string {
  return `¥${amount.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function summarizeAssets(items: AssetItem[], referenceDate: Date = new Date()) {
  const active = items.filter((item) => !item.deleted);
  const totalValue = active.reduce((sum, item) => sum + (Number.isFinite(item.price) ? item.price : 0), 0);
  const totalDailyCost = active.reduce(
    (sum, item) => sum + computeDailyCost(item.price, item.purchasedAt, referenceDate),
    0
  );
  const avgDays =
    active.length > 0
      ? Math.round(
          active.reduce((sum, item) => sum + computeDaysOwned(item.purchasedAt, referenceDate), 0) /
            active.length
        )
      : 0;

  return {
    count: active.length,
    totalValue: Number(totalValue.toFixed(2)),
    totalDailyCost: Number(totalDailyCost.toFixed(2)),
    avgDays,
  };
}

export function formatDurationLabel(days: number): string {
  if (days < 30) return `${days} 天`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    const rem = days % 30;
    return rem > 0 ? `${months} 个月 ${rem} 天` : `${months} 个月`;
  }
  const years = Math.floor(days / 365);
  const remMonths = Math.floor((days % 365) / 30);
  return remMonths > 0 ? `${years} 年 ${remMonths} 个月` : `${years} 年`;
}
