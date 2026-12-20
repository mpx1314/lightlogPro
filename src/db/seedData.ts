import type { AppSettings, AssetItem, CheckpointEntry, HealthLog } from '../types';
import { formatDateKey, formatLocalIso } from '../utils/healthMath';

function daysAgo(n: number, hour = 7, minute = 45): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function dateStrDaysAgo(n: number): string {
  return formatDateKey(daysAgo(n, 12, 0));
}

export const DEFAULT_SETTINGS: AppSettings = {
  targetWeightKg: 68.0,
  heightCm: 175,
  weightUnit: 'kg',
  syncServerUrl: 'https://supermj.cn',
  syncToken: '',
  lastSyncedAt: '',
};

/**
 * Deterministic 28-day realistic health & meal dataset so charts, trends, and pace evaluation
 * work immediately out of the box on first load.
 */
export function buildSeedHealthLogs(): HealthLog[] {
  const nowIso = new Date().toISOString();
  const entries: Array<{
    daysBack: number;
    hour: number;
    min: number;
    weightKg: number;
    mealType: HealthLog['mealType'];
    foodNote: string;
    note: string;
  }> = [
    // Week -4
    { daysBack: 26, hour: 7, min: 35, weightKg: 74.6, mealType: 'breakfast', foodNote: '包子2个、无糖豆浆', note: '开始新一轮记录' },
    { daysBack: 24, hour: 7, min: 40, weightKg: 74.3, mealType: 'breakfast', foodNote: '全麦吐司、煎蛋2个、黑咖啡', note: '睡眠充足' },
    { daysBack: 22, hour: 12, min: 20, weightKg: 74.2, mealType: 'lunch', foodNote: '鸡胸肉糙米碗、西兰花', note: '少油' },
    // Week -3
    { daysBack: 19, hour: 7, min: 50, weightKg: 73.9, mealType: 'breakfast', foodNote: '燕麦牛奶、蓝莓一小把', note: '晨跑 3km' },
    { daysBack: 17, hour: 19, min: 15, weightKg: 74.0, mealType: 'dinner', foodNote: '清炒时蔬、杂粮饭半碗、牛肉', note: '聚餐后次日' },
    { daysBack: 15, hour: 7, min: 30, weightKg: 73.5, mealType: 'breakfast', foodNote: '水煮蛋2个、玉米半根', note: '稳步下降' },
    // Week -2
    { daysBack: 12, hour: 7, min: 40, weightKg: 73.2, mealType: 'breakfast', foodNote: '希腊酸奶、奇亚籽、核桃', note: '晨起空腹' },
    { daysBack: 10, hour: 12, min: 40, weightKg: 73.1, mealType: 'lunch', foodNote: '清蒸鲈鱼、米饭半碗、菌菇汤', note: '外食清淡' },
    { daysBack: 8, hour: 7, min: 45, weightKg: 72.9, mealType: 'breakfast', foodNote: '全麦三明治、美式咖啡', note: '' },
    // Recent 7 days
    { daysBack: 6, hour: 7, min: 35, weightKg: 72.8, mealType: 'breakfast', foodNote: '水煮蛋2个、无糖拿铁', note: '晨起称重' },
    { daysBack: 5, hour: 7, min: 42, weightKg: 72.6, mealType: 'breakfast', foodNote: '燕麦片、香蕉半根', note: '' },
    { daysBack: 4, hour: 12, min: 30, weightKg: 72.7, mealType: 'lunch', foodNote: '牛肉荞麦面、焯青菜', note: '午间稍重' },
    { daysBack: 3, hour: 7, min: 38, weightKg: 72.4, mealType: 'breakfast', foodNote: '全麦吐司2片、牛油果、煎蛋', note: '节奏很好' },
    { daysBack: 2, hour: 18, min: 50, weightKg: 72.5, mealType: 'dinner', foodNote: '番茄豆腐汤、烤鸡腿去皮', note: '晚上控碳水' },
    { daysBack: 1, hour: 7, min: 30, weightKg: 72.2, mealType: 'breakfast', foodNote: '紫薯1个、茶叶蛋2个、豆浆', note: '创阶段新低' },
    { daysBack: 0, hour: 7, min: 45, weightKg: 72.1, mealType: 'breakfast', foodNote: '无糖酸奶、燕麦、苹果半个', note: '晨起空腹' },
  ];

  return entries.map((e, idx) => {
    const dt = daysAgo(e.daysBack, e.hour, e.min);
    return {
      id: `hl_seed_${String(idx + 1).padStart(2, '0')}`,
      recordedAt: formatLocalIso(dt),
      dateKey: formatDateKey(dt),
      weightKg: e.weightKg,
      mealType: e.mealType,
      foodNote: e.foodNote,
      note: e.note,
      updatedAt: nowIso,
      deleted: 0,
    };
  });
}

export function buildSeedCheckpoints(): CheckpointEntry[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'cp_seed_03',
      recordedAt: formatLocalIso(daysAgo(1, 21, 10)),
      weightKg: 72.2,
      note: '连续一周控制晚餐碳水并保持 21:00 后不再进食',
      analysisStatus: 'optimal',
      analysisSummary: '近 4 周均重稳定下行，周均降幅约 0.52 kg',
      analysisReason: '当前周降幅处于体重 0.5%–1.0% 的安全区间，蛋白摄入与睡眠质量保持稳定，未见剧烈反弹迹象。',
      updatedAt: nowIso,
      deleted: 0,
    },
    {
      id: 'cp_seed_02',
      recordedAt: formatLocalIso(daysAgo(8, 20, 40)),
      weightKg: 72.9,
      note: '本周增加了两次 40 分钟快走',
      analysisStatus: 'optimal',
      analysisSummary: '较上周均值下降 0.55 kg，曲线平滑',
      analysisReason: '轻度有氧叠加少油饮食形成温和热量缺口，身体水分波动幅度明显收窄。',
      updatedAt: nowIso,
      deleted: 0,
    },
    {
      id: 'cp_seed_01',
      recordedAt: formatLocalIso(daysAgo(17, 22, 0)),
      weightKg: 74.0,
      note: '周末朋友聚餐吃了火锅，略咸',
      analysisStatus: 'rebound',
      analysisSummary: '单日小幅波动 +0.4 kg，属暂时性储水',
      analysisReason: '晚间高钠饮食导致次日体液滞留可能性高，非真实脂肪增加，建议补水并在随后 2 天清淡饮食观察。',
      updatedAt: nowIso,
      deleted: 0,
    },
  ];
}

export function buildSeedAssets(): AssetItem[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'as_seed_01',
      name: '半自动意式咖啡机',
      price: 2399,
      purchasedAt: dateStrDaysAgo(248),
      category: '饮食咖啡',
      imageData: '/src/assets/images/asset_coffee_machine_1797773773588.jpg',
      originalSizeKb: 1840,
      compressedSizeKb: 64.2,
      note: '每天早上一杯美式，已明显回本',
      updatedAt: nowIso,
      deleted: 0,
    },
    {
      id: 'as_seed_02',
      name: '无线主动降噪头戴耳机',
      price: 1999,
      purchasedAt: dateStrDaysAgo(412),
      category: '数码家电',
      imageData: '/src/assets/images/asset_headphones_1797773770466.jpg',
      originalSizeKb: 2150,
      compressedSizeKb: 58.6,
      note: '通勤和专注办公主力设备',
      updatedAt: nowIso,
      deleted: 0,
    },
    {
      id: 'as_seed_03',
      name: '缓震慢跑训练鞋',
      price: 699,
      purchasedAt: dateStrDaysAgo(135),
      category: '穿搭运动',
      imageData: '/src/assets/images/asset_running_shoes_1797773773796.jpg',
      originalSizeKb: 1620,
      compressedSizeKb: 52.4,
      note: '日常慢跑与散步穿，鞋底状态良好',
      updatedAt: nowIso,
      deleted: 0,
    },
    {
      id: 'as_seed_04',
      name: '铝坨坨三模机械键盘',
      price: 849,
      purchasedAt: dateStrDaysAgo(310),
      category: '办公效率',
      imageData: '/src/assets/images/asset_keyboard_1797773774475.jpg',
      originalSizeKb: 1930,
      compressedSizeKb: 61.8,
      note: '茶轴静音，每天码字 6 小时以上',
      updatedAt: nowIso,
      deleted: 0,
    },
  ];
}
