import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type {
  AiAnalysisReport,
  AppSettings,
  AssetItem,
  CheckpointEntry,
  HealthLog,
} from '../types';
import {
  buildSeedAssets,
  buildSeedCheckpoints,
  buildSeedHealthLogs,
  DEFAULT_SETTINGS,
} from './seedData';

const IDB_NAME = 'hengji_sqlite_store';
const IDB_STORE = 'database';
const IDB_KEY = 'main.sqlite';

let sqlModulePromise: Promise<SqlJsStatic> | null = null;
let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;
let lastPersistedBytes = 0;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('无法打开本地 IndexedDB 存储'));
  });
}

async function readDbBytesFromIdb(): Promise<Uint8Array | null> {
  try {
    const idb = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const res = req.result;
        if (res instanceof Uint8Array) resolve(res);
        else if (res instanceof ArrayBuffer) resolve(new Uint8Array(res));
        else resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeDbBytesToIdb(bytes: Uint8Array): Promise<void> {
  lastPersistedBytes = bytes.byteLength;
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(bytes, IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback silent if IndexedDB blocked in strict private mode; in-memory SQLite keeps running
  }
}

function createSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS health_logs (
      id TEXT PRIMARY KEY,
      recorded_at TEXT NOT NULL,
      date_key TEXT NOT NULL,
      weight_kg REAL NOT NULL,
      meal_type TEXT NOT NULL,
      food_note TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS checkpoints (
      id TEXT PRIMARY KEY,
      recorded_at TEXT NOT NULL,
      weight_kg REAL,
      note TEXT NOT NULL DEFAULT '',
      analysis_status TEXT NOT NULL,
      analysis_summary TEXT NOT NULL,
      analysis_reason TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      purchased_at TEXT NOT NULL,
      category TEXT NOT NULL,
      image_data TEXT NOT NULL DEFAULT '',
      original_size_kb REAL,
      compressed_size_kb REAL,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ai_reports (
      id TEXT PRIMARY KEY,
      generated_at TEXT NOT NULL,
      data_signature TEXT NOT NULL,
      headline TEXT NOT NULL,
      assessment_level TEXT NOT NULL,
      weekly_rate_kg REAL NOT NULL,
      summary TEXT NOT NULL,
      reason TEXT NOT NULL,
      suggestions_json TEXT NOT NULL,
      model_used TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

function seedDatabase(db: Database): void {
  const countRes = db.exec('SELECT COUNT(*) FROM health_logs');
  const existingLogs = Number(countRes[0]?.values[0]?.[0] ?? 0);
  if (existingLogs > 0) return;

  const logs = buildSeedHealthLogs();
  const logStmt = db.prepare(`
    INSERT OR IGNORE INTO health_logs
      (id, recorded_at, date_key, weight_kg, meal_type, food_note, note, updated_at, deleted)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const l of logs) {
    logStmt.run([
      l.id,
      l.recordedAt,
      l.dateKey,
      l.weightKg,
      l.mealType,
      l.foodNote,
      l.note,
      l.updatedAt,
      l.deleted ?? 0,
    ]);
  }
  logStmt.free();

  const checkpoints = buildSeedCheckpoints();
  const cpStmt = db.prepare(`
    INSERT OR IGNORE INTO checkpoints
      (id, recorded_at, weight_kg, note, analysis_status, analysis_summary, analysis_reason, updated_at, deleted)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of checkpoints) {
    cpStmt.run([
      c.id,
      c.recordedAt,
      c.weightKg,
      c.note,
      c.analysisStatus,
      c.analysisSummary,
      c.analysisReason,
      c.updatedAt,
      c.deleted ?? 0,
    ]);
  }
  cpStmt.free();

  const assets = buildSeedAssets();
  const assetStmt = db.prepare(`
    INSERT OR IGNORE INTO assets
      (id, name, price, purchased_at, category, image_data, original_size_kb, compressed_size_kb, note, updated_at, deleted)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const a of assets) {
    assetStmt.run([
      a.id,
      a.name,
      a.price,
      a.purchasedAt,
      a.category,
      a.imageData,
      a.originalSizeKb,
      a.compressedSizeKb,
      a.note,
      a.updatedAt,
      a.deleted ?? 0,
    ]);
  }
  assetStmt.free();

  const setStmt = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    setStmt.run([k, String(v)]);
  }
  setStmt.free();
}

export async function getSqliteDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (!sqlModulePromise) {
      sqlModulePromise = initSqlJs({
        locateFile: () => sqlWasmUrl,
      });
    }
    const SQL = await sqlModulePromise;
    const savedBytes = await readDbBytesFromIdb();
    const db = savedBytes ? new SQL.Database(savedBytes) : new SQL.Database();
    createSchema(db);
    if (!savedBytes) {
      seedDatabase(db);
      await writeDbBytesToIdb(db.export());
    } else {
      lastPersistedBytes = savedBytes.byteLength;
    }
    dbInstance = db;
    return db;
  })();

  return initPromise;
}

export async function persistDb(): Promise<void> {
  if (!dbInstance) return;
  const bytes = dbInstance.export();
  await writeDbBytesToIdb(bytes);
}

export function getDbSizeKb(): number {
  return Number((lastPersistedBytes / 1024).toFixed(1));
}

function queryObjects<T>(db: Database, sql: string, params: (string | number | null)[] = []): T[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

export async function loadAllData(): Promise<{
  healthLogs: HealthLog[];
  checkpoints: CheckpointEntry[];
  assets: AssetItem[];
  latestReport: AiAnalysisReport | null;
  settings: AppSettings;
}> {
  const db = await getSqliteDb();

  const rawLogs = queryObjects<{
    id: string;
    recorded_at: string;
    date_key: string;
    weight_kg: number;
    meal_type: HealthLog['mealType'];
    food_note: string;
    note: string;
    updated_at: string;
    deleted: number;
  }>(db, 'SELECT * FROM health_logs WHERE deleted = 0 ORDER BY recorded_at DESC');

  const healthLogs: HealthLog[] = rawLogs.map((r) => ({
    id: r.id,
    recordedAt: r.recorded_at,
    dateKey: r.date_key,
    weightKg: Number(r.weight_kg),
    mealType: r.meal_type,
    foodNote: r.food_note,
    note: r.note,
    updatedAt: r.updated_at,
    deleted: r.deleted,
  }));

  const rawCps = queryObjects<{
    id: string;
    recorded_at: string;
    weight_kg: number | null;
    note: string;
    analysis_status: CheckpointEntry['analysisStatus'];
    analysis_summary: string;
    analysis_reason: string;
    updated_at: string;
    deleted: number;
  }>(db, 'SELECT * FROM checkpoints WHERE deleted = 0 ORDER BY recorded_at DESC');

  const checkpoints: CheckpointEntry[] = rawCps.map((r) => ({
    id: r.id,
    recordedAt: r.recorded_at,
    weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
    note: r.note,
    analysisStatus: r.analysis_status,
    analysisSummary: r.analysis_summary,
    analysisReason: r.analysis_reason,
    updatedAt: r.updated_at,
    deleted: r.deleted,
  }));

  const rawAssets = queryObjects<{
    id: string;
    name: string;
    price: number;
    purchased_at: string;
    category: AssetItem['category'];
    image_data: string;
    original_size_kb: number | null;
    compressed_size_kb: number | null;
    note: string;
    updated_at: string;
    deleted: number;
  }>(db, 'SELECT * FROM assets WHERE deleted = 0 ORDER BY purchased_at DESC, updated_at DESC');

  const assets: AssetItem[] = rawAssets.map((r) => ({
    id: r.id,
    name: r.name,
    price: Number(r.price),
    purchasedAt: r.purchased_at,
    category: r.category,
    imageData: r.image_data,
    originalSizeKb: r.original_size_kb !== null ? Number(r.original_size_kb) : null,
    compressedSizeKb: r.compressed_size_kb !== null ? Number(r.compressed_size_kb) : null,
    note: r.note,
    updatedAt: r.updated_at,
    deleted: r.deleted,
  }));

  const rawReports = queryObjects<{
    id: string;
    generated_at: string;
    data_signature: string;
    headline: string;
    assessment_level: AiAnalysisReport['assessmentLevel'];
    weekly_rate_kg: number;
    summary: string;
    reason: string;
    suggestions_json: string;
    model_used: string;
  }>(db, 'SELECT * FROM ai_reports ORDER BY generated_at DESC LIMIT 1');

  let latestReport: AiAnalysisReport | null = null;
  if (rawReports[0]) {
    const r = rawReports[0];
    let suggestions: string[] = [];
    try {
      suggestions = JSON.parse(r.suggestions_json);
    } catch {
      suggestions = [];
    }
    latestReport = {
      id: r.id,
      generatedAt: r.generated_at,
      dataSignature: r.data_signature,
      headline: r.headline,
      assessmentLevel: r.assessment_level,
      weeklyRateKg: Number(r.weekly_rate_kg),
      summary: r.summary,
      reason: r.reason,
      suggestions,
      modelUsed: r.model_used,
    };
  }

  const rawSettings = queryObjects<{ key: string; value: string }>(db, 'SELECT key, value FROM app_settings');
  const map = new Map(rawSettings.map((s) => [s.key, s.value]));

  const settings: AppSettings = {
    targetWeightKg: Number(map.get('targetWeightKg') ?? DEFAULT_SETTINGS.targetWeightKg),
    heightCm: Number(map.get('heightCm') ?? DEFAULT_SETTINGS.heightCm),
    weightUnit: map.get('weightUnit') === 'jin' ? 'jin' : 'kg',
    syncServerUrl: map.get('syncServerUrl') ?? DEFAULT_SETTINGS.syncServerUrl,
    syncToken: map.get('syncToken') ?? DEFAULT_SETTINGS.syncToken,
    lastSyncedAt: map.get('lastSyncedAt') ?? '',
  };

  return { healthLogs, checkpoints, assets, latestReport, settings };
}

export async function upsertHealthLog(log: HealthLog): Promise<void> {
  const db = await getSqliteDb();
  db.run(
    `INSERT OR REPLACE INTO health_logs
      (id, recorded_at, date_key, weight_kg, meal_type, food_note, note, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      log.id,
      log.recordedAt,
      log.dateKey,
      log.weightKg,
      log.mealType,
      log.foodNote,
      log.note,
      log.updatedAt,
      log.deleted ?? 0,
    ]
  );
  await persistDb();
}

export async function bulkInsertHealthLogs(logs: HealthLog[]): Promise<void> {
  const db = await getSqliteDb();
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO health_logs
      (id, recorded_at, date_key, weight_kg, meal_type, food_note, note, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const log of logs) {
    stmt.run([
      log.id,
      log.recordedAt,
      log.dateKey,
      log.weightKg,
      log.mealType,
      log.foodNote,
      log.note,
      log.updatedAt,
      log.deleted ?? 0,
    ]);
  }
  stmt.free();
  await persistDb();
}

export async function softDeleteHealthLog(id: string): Promise<void> {
  const db = await getSqliteDb();
  db.run('UPDATE health_logs SET deleted = 1, updated_at = ? WHERE id = ?', [
    new Date().toISOString(),
    id,
  ]);
  await persistDb();
}

export async function upsertCheckpoint(cp: CheckpointEntry): Promise<void> {
  const db = await getSqliteDb();
  db.run(
    `INSERT OR REPLACE INTO checkpoints
      (id, recorded_at, weight_kg, note, analysis_status, analysis_summary, analysis_reason, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      cp.id,
      cp.recordedAt,
      cp.weightKg,
      cp.note,
      cp.analysisStatus,
      cp.analysisSummary,
      cp.analysisReason,
      cp.updatedAt,
      cp.deleted ?? 0,
    ]
  );
  await persistDb();
}

export async function softDeleteCheckpoint(id: string): Promise<void> {
  const db = await getSqliteDb();
  db.run('UPDATE checkpoints SET deleted = 1, updated_at = ? WHERE id = ?', [
    new Date().toISOString(),
    id,
  ]);
  await persistDb();
}

export async function upsertAsset(item: AssetItem): Promise<void> {
  const db = await getSqliteDb();
  db.run(
    `INSERT OR REPLACE INTO assets
      (id, name, price, purchased_at, category, image_data, original_size_kb, compressed_size_kb, note, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.name,
      item.price,
      item.purchasedAt,
      item.category,
      item.imageData,
      item.originalSizeKb,
      item.compressedSizeKb,
      item.note,
      item.updatedAt,
      item.deleted ?? 0,
    ]
  );
  await persistDb();
}

export async function softDeleteAsset(id: string): Promise<void> {
  const db = await getSqliteDb();
  db.run('UPDATE assets SET deleted = 1, updated_at = ? WHERE id = ?', [
    new Date().toISOString(),
    id,
  ]);
  await persistDb();
}

export async function saveAiReport(report: AiAnalysisReport): Promise<void> {
  const db = await getSqliteDb();
  db.run(
    `INSERT OR REPLACE INTO ai_reports
      (id, generated_at, data_signature, headline, assessment_level, weekly_rate_kg, summary, reason, suggestions_json, model_used)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      report.id,
      report.generatedAt,
      report.dataSignature,
      report.headline,
      report.assessmentLevel,
      report.weeklyRateKg,
      report.summary,
      report.reason,
      JSON.stringify(report.suggestions),
      report.modelUsed ?? '',
    ]
  );
  await persistDb();
}

export async function saveSettings(partial: Partial<AppSettings>): Promise<void> {
  const db = await getSqliteDb();
  const stmt = db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(partial)) {
    if (v !== undefined) {
      stmt.run([k, String(v)]);
    }
  }
  stmt.free();
  await persistDb();
}

export async function exportSqliteBinary(): Promise<void> {
  const db = await getSqliteDb();
  const bytes = db.export();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/x-sqlite3' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hengji_backup_${new Date().toISOString().slice(0, 10)}.sqlite`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function resetToSeedData(): Promise<void> {
  const db = await getSqliteDb();
  db.run('DELETE FROM health_logs; DELETE FROM checkpoints; DELETE FROM assets; DELETE FROM ai_reports; DELETE FROM app_settings;');
  seedDatabase(db);
  await persistDb();
}
