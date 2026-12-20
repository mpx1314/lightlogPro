export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type AssessmentLevel = 'optimal' | 'slow' | 'fast' | 'rebound' | 'baseline';

export type AppTab = 'health' | 'trends' | 'checkpoints' | 'assets' | 'data';

export type WeightUnit = 'kg' | 'jin';

export interface HealthLog {
  id: string;
  recordedAt: string; // ISO string or YYYY-MM-DDTHH:mm:ss
  dateKey: string; // YYYY-MM-DD
  weightKg: number;
  mealType: MealType;
  foodNote: string;
  note: string;
  updatedAt: string;
  deleted?: number;
}

export interface CheckpointEntry {
  id: string;
  recordedAt: string;
  weightKg: number | null;
  note: string;
  analysisStatus: AssessmentLevel;
  analysisSummary: string;
  analysisReason: string;
  updatedAt: string;
  deleted?: number;
}

export type AssetCategory =
  | '数码家电'
  | '穿搭运动'
  | '家居生活'
  | '饮食咖啡'
  | '办公效率'
  | '其他';

export interface AssetItem {
  id: string;
  name: string;
  price: number;
  purchasedAt: string; // YYYY-MM-DD
  category: AssetCategory;
  imageData: string; // compressed JPEG dataURL or static /src/assets path
  originalSizeKb: number | null;
  compressedSizeKb: number | null;
  note: string;
  updatedAt: string;
  deleted?: number;
}

export interface AiAnalysisReport {
  id: string;
  generatedAt: string;
  dataSignature: string;
  headline: string;
  assessmentLevel: AssessmentLevel;
  weeklyRateKg: number;
  summary: string;
  reason: string;
  suggestions: string[];
  modelUsed?: string;
}

export interface AppSettings {
  targetWeightKg: number;
  heightCm: number;
  weightUnit: WeightUnit;
  syncServerUrl: string;
  syncToken: string;
  lastSyncedAt: string;
}

export interface DailyPoint {
  dateKey: string;
  label: string;
  weightKg: number;
  entryCount: number;
  meals: string[];
}

export interface WeeklyTrendPoint {
  weekKey: string;
  label: string;
  rangeLabel: string;
  avgWeightKg: number;
  minWeightKg: number;
  maxWeightKg: number;
  deltaFromPrevKg: number | null;
  entryCount: number;
}

export interface PaceEvaluation {
  level: AssessmentLevel;
  label: string;
  weeklyDeltaKg: number;
  weeklyPercent: number;
  healthyRangeMinKg: number;
  healthyRangeMaxKg: number;
  reason: string;
  recommendedAction: string;
}

export interface ImportPreviewResult {
  rows: Array<{
    dateKey: string;
    recordedAt: string;
    weightKg: number;
    mealType: MealType;
    foodNote: string;
    note: string;
  }>;
  detectedColumns: Record<string, string>;
  skippedCount: number;
  sheetName: string;
}

export interface SyncPayload {
  schemaVersion: '1.0';
  deviceId: string;
  exportedAt: string;
  since: string | null;
  healthLogs: HealthLog[];
  checkpoints: CheckpointEntry[];
  assets: AssetItem[];
  settings: Partial<AppSettings>;
}
