import * as XLSX from 'xlsx';
import type { AssetItem, CheckpointEntry, HealthLog, ImportPreviewResult, MealType } from '../types';
import { computeDailyCost, computeDaysOwned } from './assetMath';
import { ASSESSMENT_LABELS, formatDateKey, formatLocalIso, inferMealTypeFromTime, MEAL_LABELS } from './healthMath';

function normalizeHeader(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '');
}

const DATE_KEYS = ['日期', 'date', '记录日期', '记录时间', 'datetime', 'timestamp', 'day'];
const TIME_KEYS = ['时间', '时间点', '时刻', 'time', '具体时间'];
const WEIGHT_KEYS = ['体重', 'weight', '体重(kg)', '体重kg', '重量', '体重(斤)', '体重斤', 'kg', 'value'];
const MEAL_KEYS = ['餐次', '时段', 'meal', 'mealtype', '餐别', '饭点'];
const FOOD_KEYS = ['饮食', '吃了什么', '食物', '餐食', 'food', 'diet', '内容'];
const NOTE_KEYS = ['备注', '说明', 'note', 'notes', 'remark', '心得'];

function matchColumn(headers: string[], candidates: string[]): string | undefined {
  // Exact normalized match first
  for (const h of headers) {
    const norm = normalizeHeader(h);
    if (candidates.some((c) => norm === normalizeHeader(c))) return h;
  }
  // Substring match fallback
  for (const h of headers) {
    const norm = normalizeHeader(h);
    if (candidates.some((c) => norm.includes(normalizeHeader(c)))) return h;
  }
  return undefined;
}

export function parseExcelDate(raw: unknown): Date | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Excel serial date
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    // Adjust back to local wall clock date components
    return new Date(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds()
    );
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    // Support YYYY/MM/DD, YYYY-MM-DD, YYYY.MM.DD
    const normalized = trimmed.replace(/[./年]/g, '-').replace(/月/g, '-').replace(/日/g, '').trim();
    const d = new Date(normalized);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

export function parseMealType(raw: unknown, fallbackDate: Date): MealType {
  if (typeof raw === 'string') {
    const t = raw.trim().toLowerCase();
    if (t.includes('早') || t.includes('break')) return 'breakfast';
    if (t.includes('午') || t.includes('中') || t.includes('lunch')) return 'lunch';
    if (t.includes('晚') || t.includes('dinner')) return 'dinner';
    if (t.includes('加') || t.includes('零') || t.includes('宵') || t.includes('snack')) return 'snack';
  }
  return inferMealTypeFromTime(fallbackDate);
}

/**
 * Pure parser converting sheet JSON rows into normalized HealthLog previews.
 * Decoupled so unit tests can verify weight_data.xlsx column heuristics directly.
 */
export function parseHealthSheetRows(
  jsonRows: Record<string, unknown>[],
  sheetName = 'Sheet1'
): ImportPreviewResult {
  if (jsonRows.length === 0) {
    return { rows: [], detectedColumns: {}, skippedCount: 0, sheetName };
  }

  const headerSet = new Set<string>();
  for (const row of jsonRows) {
    for (const k of Object.keys(row)) headerSet.add(k);
  }
  const headers = Array.from(headerSet);
  const dateCol = matchColumn(headers, DATE_KEYS) ?? matchColumn(headers, TIME_KEYS);
  const timeCol = matchColumn(headers, TIME_KEYS);
  const weightCols = headers.filter((h) => {
    const norm = normalizeHeader(h);
    return WEIGHT_KEYS.some((c) => norm === normalizeHeader(c) || norm.includes(normalizeHeader(c)));
  });
  const weightCol = matchColumn(headers, WEIGHT_KEYS);
  const mealCol = matchColumn(headers, MEAL_KEYS);
  const foodCol = matchColumn(headers, FOOD_KEYS);
  const noteCol = matchColumn(headers, NOTE_KEYS);

  const detectedColumns: Record<string, string> = {};
  if (dateCol) detectedColumns.date = dateCol;
  if (timeCol && timeCol !== dateCol) detectedColumns.time = timeCol;
  if (weightCol) detectedColumns.weight = weightCol;
  if (mealCol) detectedColumns.meal = mealCol;
  if (foodCol) detectedColumns.food = foodCol;
  if (noteCol) detectedColumns.note = noteCol;

  const rows: ImportPreviewResult['rows'] = [];
  let skippedCount = 0;

  for (const row of jsonRows) {
    let matchedWeightCol: string | undefined;
    let rawWeight: unknown;
    for (const col of weightCols) {
      if (row[col] !== undefined && row[col] !== null && String(row[col]).trim() !== '') {
        matchedWeightCol = col;
        rawWeight = row[col];
        break;
      }
    }

    const parsedNum =
      typeof rawWeight === 'number'
        ? rawWeight
        : typeof rawWeight === 'string'
          ? parseFloat(rawWeight.replace(/[^\d.-]/g, ''))
          : NaN;

    if (!Number.isFinite(parsedNum) || parsedNum <= 0 || parsedNum > 400) {
      skippedCount++;
      continue;
    }

    const isJinColumn = Boolean(matchedWeightCol && matchedWeightCol.includes('斤'));
    const weightKg = Number((isJinColumn || parsedNum > 140 ? parsedNum / 2 : parsedNum).toFixed(2));
    const parsedDate = dateCol ? parseExcelDate(row[dateCol]) : null;
    const baseDate = parsedDate ?? new Date();

    if (timeCol && timeCol !== dateCol && typeof row[timeCol] === 'string') {
      const m = /(\d{1,2}):(\d{2})/.exec(row[timeCol] as string);
      if (m) {
        baseDate.setHours(Number(m[1]), Number(m[2]), 0, 0);
      }
    }

    const mealType = mealCol ? parseMealType(row[mealCol], baseDate) : inferMealTypeFromTime(baseDate);
    const foodNote = foodCol && row[foodCol] != null ? String(row[foodCol]).trim() : '';
    const note = noteCol && row[noteCol] != null ? String(row[noteCol]).trim() : '';

    rows.push({
      dateKey: formatDateKey(baseDate),
      recordedAt: formatLocalIso(baseDate),
      weightKg,
      mealType,
      foodNote,
      note,
    });
  }

  return { rows, detectedColumns, skippedCount, sheetName };
}

export async function parseExcelFile(file: File): Promise<ImportPreviewResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Excel 文件中没有可读取的工作表');
  }
  const sheet = workbook.Sheets[sheetName];
  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return parseHealthSheetRows(jsonRows, sheetName);
}

export function exportAllDataToExcel(
  healthLogs: HealthLog[],
  checkpoints: CheckpointEntry[],
  assets: AssetItem[]
) {
  const wb = XLSX.utils.book_new();

  const healthSheetRows = healthLogs
    .filter((l) => !l.deleted)
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .map((l) => ({
      日期: l.dateKey,
      记录时间: l.recordedAt.replace('T', ' ').slice(0, 16),
      '体重(kg)': l.weightKg,
      '体重(斤)': Number((l.weightKg * 2).toFixed(1)),
      餐次: MEAL_LABELS[l.mealType],
      吃了什么: l.foodNote,
      备注: l.note,
    }));

  const cpRows = checkpoints
    .filter((c) => !c.deleted)
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .map((c) => ({
      记录时间: c.recordedAt.replace('T', ' ').slice(0, 16),
      '快照体重(kg)': c.weightKg ?? '',
      评估状态: ASSESSMENT_LABELS[c.analysisStatus],
      分析摘要: c.analysisSummary,
      判断理由: c.analysisReason,
      备注: c.note,
    }));

  const assetRows = assets
    .filter((a) => !a.deleted)
    .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt))
    .map((a) => {
      const days = computeDaysOwned(a.purchasedAt);
      const daily = computeDailyCost(a.price, a.purchasedAt);
      return {
        物品名称: a.name,
        分类: a.category,
        '购买价格(元)': a.price,
        购买日期: a.purchasedAt,
        持有天数: days,
        '折算日均(元/天)': daily,
        备注: a.note,
      };
    });

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(healthSheetRows), '体重饮食记录');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cpRows), '时间节点分析');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(assetRows), '好物折旧记录');

  const today = formatDateKey(new Date());
  XLSX.writeFile(wb, `衡记_健康与好物导出_${today}.xlsx`);
}

export function downloadWeightTemplateExcel() {
  const wb = XLSX.utils.book_new();
  const sampleRows = [
    {
      日期: '2026-12-18',
      时间: '07:40',
      '体重(kg)': 72.4,
      餐次: '早餐',
      饮食: '全麦吐司2片、水煮蛋2个、黑咖啡',
      备注: '晨起空腹',
    },
    {
      日期: '2026-12-18',
      时间: '12:30',
      '体重(kg)': 72.6,
      餐次: '午餐',
      饮食: '杂粮饭、清蒸鲈鱼、西兰花',
      备注: '少油少盐',
    },
    {
      日期: '2026-12-19',
      时间: '07:35',
      '体重(kg)': 72.1,
      餐次: '早餐',
      饮食: '无糖酸奶、燕麦、蓝莓',
      备注: '状态不错',
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleRows), 'weight_data');
  XLSX.writeFile(wb, 'weight_data_模板.xlsx');
}
