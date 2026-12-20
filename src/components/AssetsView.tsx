import React, { useMemo, useRef, useState } from 'react';
import { Camera, Package, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { AssetCategory, AssetItem } from '../types';
import {
  ASSET_CATEGORIES,
  computeDailyCost,
  computeDaysOwned,
  formatCurrency,
  formatDurationLabel,
  summarizeAssets,
} from '../utils/assetMath';
import { compressImageFile } from '../utils/imageCompress';
import { formatDateKey } from '../utils/healthMath';

interface AssetsViewProps {
  items: AssetItem[];
  onSaveAsset: (item: {
    id?: string;
    name: string;
    price: number;
    purchasedAt: string;
    category: AssetCategory;
    imageData: string;
    originalSizeKb: number | null;
    compressedSizeKb: number | null;
    note: string;
  }) => Promise<void>;
  onDeleteAsset: (id: string) => Promise<void>;
}

type SortKey = 'daily' | 'price' | 'newest' | 'oldest';

const AssetThumb: React.FC<{ src: string; name: string }> = ({ src, name }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#F2F2F7] to-[#E5E5EA] flex flex-col items-center justify-center gap-2 text-[#86868B] p-4 text-center">
        <Package className="w-8 h-8 stroke-[1.5]" />
        <span className="text-xs font-medium line-clamp-1">{name}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
};

export const AssetsView: React.FC<AssetsViewProps> = ({
  items,
  onSaveAsset,
  onDeleteAsset,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<AssetCategory | '全部'>('全部');
  const [sortBy, setSortBy] = useState<SortKey>('daily');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [purchasedAt, setPurchasedAt] = useState(() => formatDateKey(new Date()));
  const [category, setCategory] = useState<AssetCategory>('数码家电');
  const [note, setNote] = useState('');
  const [imageData, setImageData] = useState('');
  const [origKb, setOrigKb] = useState<number | null>(null);
  const [compKb, setCompKb] = useState<number | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => summarizeAssets(items), [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (categoryFilter !== '全部' && item.category !== categoryFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.note.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'daily') {
        return computeDailyCost(b.price, b.purchasedAt) - computeDailyCost(a.price, a.purchasedAt);
      }
      if (sortBy === 'price') return b.price - a.price;
      if (sortBy === 'newest') return b.purchasedAt.localeCompare(a.purchasedAt);
      return a.purchasedAt.localeCompare(b.purchasedAt);
    });
  }, [items, searchQuery, categoryFilter, sortBy]);

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setPrice('');
    setPurchasedAt(formatDateKey(new Date()));
    setCategory('数码家电');
    setNote('');
    setImageData('');
    setOrigKb(null);
    setCompKb(null);
    setFormError('');
  };

  const openCreate = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEdit = (item: AssetItem) => {
    setEditingId(item.id);
    setName(item.name);
    setPrice(String(item.price));
    setPurchasedAt(item.purchasedAt);
    setCategory(item.category);
    setNote(item.note);
    setImageData(item.imageData);
    setOrigKb(item.originalSizeKb);
    setCompKb(item.compressedSizeKb);
    setFormError('');
    setFormOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setCompressing(true);
    try {
      const result = await compressImageFile(file, 760, 0.68);
      setImageData(result.dataUrl);
      setOrigKb(result.originalSizeKb);
      setCompKb(result.compressedSizeKb);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '图片压缩失败');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const trimmedName = name.trim();
    const numericPrice = parseFloat(price);
    if (!trimmedName) {
      setFormError('请填写物品名称');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setFormError('请填写正确的购买价格');
      return;
    }
    if (!purchasedAt) {
      setFormError('请选择购买日期');
      return;
    }

    setSaving(true);
    try {
      await onSaveAsset({
        id: editingId,
        name: trimmedName,
        price: Number(numericPrice.toFixed(2)),
        purchasedAt,
        category,
        imageData,
        originalSizeKb: origKb,
        compressedSizeKb: compKb,
        note: note.trim(),
      });
      setFormOpen(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const previewDays = computeDaysOwned(purchasedAt);
  const previewPrice = parseFloat(price);
  const previewDaily = Number.isFinite(previewPrice) && previewPrice > 0
    ? computeDailyCost(previewPrice, purchasedAt)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#1D1D1F] leading-tight">
            好物折旧账本
          </h1>
          <p className="mt-1 text-sm text-[#6E6E73]">
            拍照自动压缩画质存入本地 · 实时折算拥有天数与日均成本
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="min-h-[44px] px-5 rounded-xl bg-[#0071E3] hover:bg-[#0066CC] active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>新增物品</span>
        </button>
      </div>

      {/* Summary Row */}
      <section className="surface-card grid grid-cols-2 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-black/[0.06]">
        <div className="p-4 sm:p-6">
          <p className="text-xs text-[#6E6E73]">累计购置金额</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#1D1D1F] tabular-nums">
            {formatCurrency(summary.totalValue)}
          </p>
        </div>
        <div className="p-4 sm:p-6 border-l border-black/[0.06] sm:border-l-0">
          <p className="text-xs text-[#6E6E73]">合计日均成本</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0071E3] tabular-nums">
            {formatCurrency(summary.totalDailyCost)}
            <span className="text-xs font-medium text-[#6E6E73] ml-1">/ 天</span>
          </p>
        </div>
        <div className="p-4 sm:p-6 col-span-2 sm:col-span-1 flex items-baseline justify-between sm:block">
          <p className="text-xs text-[#6E6E73]">物品数量 · 平均持有</p>
          <p className="mt-0 sm:mt-1 text-lg sm:text-2xl font-bold text-[#1D1D1F] tabular-nums">
            {summary.count} 件
            <span className="text-xs sm:text-sm font-medium text-[#6E6E73] ml-2">
              均 {summary.avgDays} 天
            </span>
          </p>
        </div>
      </section>

      {/* Expandable Add / Edit Drawer Panel */}
      {formOpen && (
        <section className="surface-card p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
            <h2 className="text-[17px] font-semibold text-[#1D1D1F]">
              {editingId ? '编辑物品信息' : '新增购买物品'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              aria-label="关闭新增表单"
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#6E6E73] hover:bg-black/[0.05] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Photo Capture & Compression Preview */}
            <div className="lg:col-span-4 space-y-3">
              <div className="aspect-square rounded-2xl bg-[#F5F5F7] overflow-hidden relative flex items-center justify-center">
                {imageData ? (
                  <img
                    src={imageData}
                    alt="物品预览"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center text-[#86868B] px-4">
                    <Camera className="w-8 h-8 mx-auto mb-2 stroke-[1.5]" />
                    <p className="text-xs">支持手机拍照或相册上传，自动压缩画质节省 SQLite 空间</p>
                  </div>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={compressing}
                className="w-full min-h-[42px] rounded-xl bg-[#F5F5F7] hover:bg-[#EAEAEF] text-xs font-semibold text-[#1D1D1F] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>
                  {compressing ? '正在压缩图片…' : imageData ? '重新拍照 / 更换照片' : '拍照或选择图片'}
                </span>
              </button>

              {compKb !== null && origKb !== null && (
                <p className="text-[11px] text-[#6E6E73] text-center tabular-nums">
                  已压缩：{origKb} KB → {compKb} KB（节省{' '}
                  {Math.max(0, Math.round((1 - compKb / Math.max(1, origKb)) * 100))}%）
                </p>
              )}
            </div>

            {/* Fields */}
            <div className="lg:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="asset-name"
                    className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                  >
                    物品名称
                  </label>
                  <input
                    id="asset-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="如：电饭煲、显示器、羽绒服"
                    className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                  />
                </div>

                <div>
                  <label
                    htmlFor="asset-price"
                    className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                  >
                    购买价格 (元)
                  </label>
                  <input
                    id="asset-price"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="如：1299"
                    className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm font-semibold text-[#1D1D1F] tabular-nums outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="asset-date"
                    className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                  >
                    购买日期
                  </label>
                  <input
                    id="asset-date"
                    type="date"
                    required
                    value={purchasedAt}
                    onChange={(e) => setPurchasedAt(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] tabular-nums outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                  />
                </div>

                <div>
                  <label
                    htmlFor="asset-category"
                    className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                  >
                    物品分类
                  </label>
                  <select
                    id="asset-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AssetCategory)}
                    className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                  >
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="asset-note"
                  className="block text-xs font-medium text-[#6E6E73] mb-1.5"
                >
                  备注（选填）
                </label>
                <input
                  id="asset-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="购买渠道、使用感受或保修信息"
                  className="w-full min-h-[44px] rounded-xl bg-[#F5F5F7] px-3.5 text-sm text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#0071E3]/40"
                />
              </div>

              {/* Live Calculation Preview */}
              <div className="rounded-xl bg-[#F5F5F7] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-[#6E6E73]">
                  截止今日持有 <strong className="text-[#1D1D1F]">{previewDays} 天</strong>
                </span>
                <span className="text-[#6E6E73]">
                  预估折算日均{' '}
                  <strong className="text-[#0071E3] text-sm">
                    {formatCurrency(previewDaily)} / 天
                  </strong>
                </span>
              </div>

              {formError && (
                <p className="text-xs font-medium text-[#DC2626]" role="alert">
                  {formError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    resetForm();
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-[#F5F5F7] hover:bg-[#EAEAEF] text-sm font-medium text-[#1D1D1F] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving || compressing}
                  className="min-h-[44px] px-6 rounded-xl bg-[#0071E3] hover:bg-[#0066CC] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {saving ? '保存中…' : editingId ? '保存修改' : '确认添加'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Search, Filter & Sort Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          {(['全部', ...ASSET_CATEGORIES] as const).map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1D1D1F] text-white'
                    : 'bg-white text-[#6E6E73] border border-black/[0.06] hover:text-[#1D1D1F]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex-1 md:w-52">
            <Search className="w-4 h-4 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索物品名称或备注"
              aria-label="搜索物品"
              className="w-full min-h-[38px] rounded-xl bg-white border border-black/[0.06] pl-9 pr-3 text-xs text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#0071E3]/30"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="排序方式"
            className="min-h-[38px] rounded-xl bg-white border border-black/[0.06] pl-3 pr-7 text-xs font-medium text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#0071E3]/30"
          >
            <option value="daily">按日均成本</option>
            <option value="price">按购买价格</option>
            <option value="newest">按最新购买</option>
            <option value="oldest">按持有最久</option>
          </select>
        </div>
      </div>

      {/* Items Grid */}
      {filteredItems.length === 0 ? (
        <section className="surface-card p-12 text-center space-y-3">
          <p className="text-sm text-[#6E6E73]">
            {items.length === 0 ? '还没有记录任何物品。' : '没有符合筛选条件的物品。'}
          </p>
          {items.length === 0 && (
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[42px] px-5 rounded-xl bg-[#0071E3] text-white text-xs font-semibold cursor-pointer"
            >
              添加第一件物品
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredItems.map((item) => {
            const days = computeDaysOwned(item.purchasedAt);
            const dailyCost = computeDailyCost(item.price, item.purchasedAt);
            return (
              <article
                key={item.id}
                className="group surface-card overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#F5F5F7]">
                  <AssetThumb src={item.imageData} name={item.name} />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6E6E73]">
                      <span>{item.category}</span>
                      <span className="tabular-nums">{item.purchasedAt}</span>
                    </div>
                    <h3 className="mt-1.5 text-[16px] font-semibold text-[#1D1D1F] leading-snug">
                      {item.name}
                    </h3>
                    {item.note && (
                      <p className="mt-1 text-xs text-[#6E6E73] line-clamp-2">
                        {item.note}
                      </p>
                    )}
                  </div>

                  <div className="pt-3.5 border-t border-black/[0.06] space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-[#6E6E73]">日均折算</p>
                        <p className="text-xl font-bold text-[#0071E3] tabular-nums">
                          {formatCurrency(dailyCost)}
                          <span className="text-xs font-medium text-[#6E6E73]"> / 天</span>
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-semibold text-[#1D1D1F] tabular-nums">
                          {formatCurrency(item.price)}
                        </p>
                        <p className="text-[11px] text-[#6E6E73] tabular-nums">
                          {formatDurationLabel(days)}（{days}天）
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#86868B] tabular-nums">
                        {item.compressedSizeKb !== null
                          ? `缩略图 ${item.compressedSizeKb} KB`
                          : '未附图片'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label={`编辑 ${item.name}`}
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteAsset(item.id)}
                          aria-label={`删除 ${item.name}`}
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#6E6E73] hover:text-[#DC2626] hover:bg-[#DC2626]/8 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
