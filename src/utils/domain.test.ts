import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFourWeekTrend,
  buildSevenDayTrend,
  evaluateWeightPace,
  inferMealTypeFromTime,
} from './healthMath';
import { computeDailyCost, computeDaysOwned, summarizeAssets } from './assetMath';
import { parseHealthSheetRows } from './excel';
import type { HealthLog } from '../types';

test('infers breakfast, lunch, dinner, and snack correctly by local time', () => {
  assert.equal(inferMealTypeFromTime(new Date(2026, 11, 20, 7, 30)), 'breakfast');
  assert.equal(inferMealTypeFromTime(new Date(2026, 11, 20, 12, 15)), 'lunch');
  assert.equal(inferMealTypeFromTime(new Date(2026, 11, 20, 18, 45)), 'dinner');
  assert.equal(inferMealTypeFromTime(new Date(2026, 11, 20, 15, 20)), 'snack');
  assert.equal(inferMealTypeFromTime(new Date(2026, 11, 20, 22, 10)), 'snack');
});

test('computes 7-day trend, 4-week rolling averages, and evaluates healthy weight pace', () => {
  const ref = new Date(2026, 11, 20, 12, 0, 0);
  const logs: HealthLog[] = [
    { id: '1', dateKey: '2026-11-26', recordedAt: '2026-11-26T08:00:00', weightKg: 74.0, mealType: 'breakfast', foodNote: '鸡蛋', note: '', updatedAt: '' },
    { id: '2', dateKey: '2026-12-03', recordedAt: '2026-12-03T08:00:00', weightKg: 73.5, mealType: 'breakfast', foodNote: '麦片', note: '', updatedAt: '' },
    { id: '3', dateKey: '2026-12-10', recordedAt: '2026-12-10T08:00:00', weightKg: 73.0, mealType: 'breakfast', foodNote: '酸奶', note: '', updatedAt: '' },
    { id: '4', dateKey: '2026-12-18', recordedAt: '2026-12-18T08:00:00', weightKg: 72.6, mealType: 'breakfast', foodNote: '吐司', note: '', updatedAt: '' },
    { id: '5', dateKey: '2026-12-20', recordedAt: '2026-12-20T08:00:00', weightKg: 72.4, mealType: 'breakfast', foodNote: '玉米', note: '', updatedAt: '' },
  ];

  const seven = buildSevenDayTrend(logs, ref);
  assert.equal(seven.length, 2);
  assert.equal(seven[0].weightKg, 72.6);
  assert.equal(seven[1].weightKg, 72.4);

  const four = buildFourWeekTrend(logs, ref);
  assert.equal(four.length, 4);
  assert.equal(four[0].avgWeightKg, 74.0);
  assert.equal(four[3].avgWeightKg, 72.5);

  const pace = evaluateWeightPace(logs, 68, ref);
  assert.equal(pace.level, 'optimal');
  assert.ok(pace.weeklyDeltaKg < -0.3 && pace.weeklyDeltaKg > -0.8);
});

test('evaluates fast weight loss and rebound accurately', () => {
  const ref = new Date(2026, 11, 20, 12, 0, 0);
  const fastLogs: HealthLog[] = [
    { id: 'a', dateKey: '2026-11-26', recordedAt: '2026-11-26T08:00:00', weightKg: 75.0, mealType: 'breakfast', foodNote: '', note: '', updatedAt: '' },
    { id: 'b', dateKey: '2026-12-19', recordedAt: '2026-12-19T08:00:00', weightKg: 70.0, mealType: 'breakfast', foodNote: '', note: '', updatedAt: '' },
  ];
  assert.equal(evaluateWeightPace(fastLogs, 65, ref).level, 'fast');

  const reboundLogs: HealthLog[] = [
    { id: 'c', dateKey: '2026-12-01', recordedAt: '2026-12-01T08:00:00', weightKg: 70.0, mealType: 'breakfast', foodNote: '', note: '', updatedAt: '' },
    { id: 'd', dateKey: '2026-12-19', recordedAt: '2026-12-19T08:00:00', weightKg: 72.0, mealType: 'breakfast', foodNote: '', note: '', updatedAt: '' },
  ];
  assert.equal(evaluateWeightPace(reboundLogs, 65, ref).level, 'rebound');
});

test('computes inclusive days owned and daily amortized asset cost', () => {
  const ref = new Date(2026, 11, 20);
  assert.equal(computeDaysOwned('2026-12-20', ref), 1);
  assert.equal(computeDaysOwned('2026-12-11', ref), 10);
  assert.equal(computeDailyCost(1000, '2026-12-11', ref), 100);

  const summary = summarizeAssets(
    [
      { id: '1', name: 'A', price: 1000, purchasedAt: '2026-12-11', category: '数码家电', imageData: '', originalSizeKb: null, compressedSizeKb: null, note: '', updatedAt: '' },
      { id: '2', name: 'B', price: 200, purchasedAt: '2026-12-20', category: '饮食咖啡', imageData: '', originalSizeKb: null, compressedSizeKb: null, note: '', updatedAt: '' },
    ],
    ref
  );
  assert.equal(summary.count, 2);
  assert.equal(summary.totalValue, 1200);
  assert.equal(summary.totalDailyCost, 300);
});

test('parses Chinese Excel weight_data sheet columns cleanly', () => {
  const parsed = parseHealthSheetRows([
    { 日期: '2026-12-18', 时间: '07:40', '体重(kg)': 72.4, 餐次: '早餐', 饮食: '鸡蛋', 备注: '空腹' },
    { 日期: '2026-12-19', 时间: '19:10', '体重(斤)': 144.0, 饮食: '牛排沙拉', 备注: '' },
    { 日期: '2026-12-20', 时间: '', '体重(kg)': '', 饮食: '无效行' },
  ]);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.skippedCount, 1);
  assert.equal(parsed.rows[0].weightKg, 72.4);
  assert.equal(parsed.rows[0].mealType, 'breakfast');
  assert.equal(parsed.rows[1].weightKg, 72.0);
  assert.equal(parsed.rows[1].mealType, 'dinner');
});
