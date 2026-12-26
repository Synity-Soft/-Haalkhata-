import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Layers, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { useTranslation } from '@/locales/i18n';
import { formatBDT, formatDateLocalized, formatLocalizedNumber, type Product, type ProductCategoryKey } from '@/lib/core';
import {
  getBranchQuantity,
  getEarliestExpiryBatch,
  getExpiryHealth,
  getStockHealth,
} from '@/services/mockServices';
import { Button, ModalDialog } from '@/components/ui/UI';

export const InventoryPage: React.FC = () => {
  const { t, language } = useTranslation();
  const {
    products,
    activeBranchId,
    addProduct,
    updateProduct,
    deleteProduct,
    pushToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategoryKey>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [batchModalProduct, setBatchModalProduct] = useState<Product | null>(null);

  // Form fields
  const [nameBn, setNameBn] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<ProductCategoryKey>('rice_pulses');
  const [qty, setQty] = useState('20');
  const [purchasePrice, setPurchasePrice] = useState('70');
  const [sellingPrice, setSellingPrice] = useState('80');
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 90);
    return d.toISOString().slice(0, 10);
  });

  useEffect(() => {
    document.title =
      language === 'bn' ? 'ইনভেন্টরি | হালখাতা' : 'Inventory | Haalkhata';
  }, [language]);

  const openCreate = () => {
    setEditing(null);
    setNameBn('');
    setNameEn('');
    setSku(`HK-${String(Date.now()).slice(-4)}`);
    setCategory('rice_pulses');
    setQty('20');
    setPurchasePrice('70');
    setSellingPrice('80');
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setNameBn(p.nameBn);
    setNameEn(p.nameEn);
    setSku(p.sku);
    setCategory(p.category);
    setQty(String(getBranchQuantity(p, activeBranchId)));
    setPurchasePrice(String(p.purchasePrice));
    setSellingPrice(String(p.sellingPrice));
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const pPrice = Number(purchasePrice) || 50;
    const sPrice = Number(sellingPrice) || 60;
    const targetQty = Math.max(0, Number(qty) || 0);

    if (editing) {
      const otherBranches = editing.batches.filter((b) => b.branchId !== activeBranchId);
      const existingCurrent = editing.batches.filter((b) => b.branchId === activeBranchId);
      const updatedBatches =
        existingCurrent.length > 0
          ? [
              { ...existingCurrent[0], quantity: targetQty, purchasePrice: pPrice },
              ...existingCurrent.slice(1).map((b) => ({ ...b, quantity: 0 })),
              ...otherBranches,
            ]
          : [
              ...otherBranches,
              {
                id: `b-${Date.now()}`,
                batchCode: `ADJ-${String(Date.now()).slice(-4)}`,
                branchId: activeBranchId,
                quantity: targetQty,
                purchasePrice: pPrice,
                expiryDate,
                receivedAt: new Date().toISOString(),
              },
            ];

      updateProduct({
        ...editing,
        nameBn: nameBn.trim() || editing.nameBn,
        nameEn: nameEn.trim() || nameBn.trim() || editing.nameEn,
        sku: sku.trim() || editing.sku,
        category,
        purchasePrice: pPrice,
        sellingPrice: sPrice,
        batches: updatedBatches,
      });
      pushToast({
        tone: 'success',
        title: language === 'bn' ? 'পণ্য হালনাগাদ হয়েছে' : 'Product updated',
      });
    } else {
      addProduct({
        id: `prod-${Date.now()}`,
        sku: sku.trim() || `HK-${String(Date.now()).slice(-4)}`,
        nameBn: nameBn.trim() || 'নতুন পণ্য',
        nameEn: nameEn.trim() || nameBn.trim() || 'New Product',
        category,
        unitBn: 'পিস',
        unitEn: 'unit',
        purchasePrice: pPrice,
        sellingPrice: sPrice,
        reorderLevel: 12,
        batches: [
          {
            id: `b-${Date.now()}`,
            batchCode: `B-${String(Date.now()).slice(-4)}`,
            branchId: activeBranchId,
            quantity: targetQty,
            purchasePrice: pPrice,
            expiryDate,
            receivedAt: new Date().toISOString(),
          },
        ],
      });
      pushToast({
        tone: 'success',
        title: language === 'bn' ? 'নতুন পণ্য যুক্ত হয়েছে' : 'Product added',
      });
    }
    setModalOpen(false);
  };

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const qMatch =
        p.nameBn.toLowerCase().includes(query.toLowerCase()) ||
        p.nameEn.toLowerCase().includes(query.toLowerCase()) ||
        p.sku.toLowerCase().includes(query.toLowerCase());
      if (!qMatch) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      const stock = getStockHealth(p, activeBranchId);
      const exp = getExpiryHealth(p, activeBranchId);
      if (statusFilter === 'low_stock' && stock !== 'low_stock') return false;
      if (statusFilter === 'out_of_stock' && stock !== 'out_of_stock') return false;
      if (statusFilter === 'expiring_soon' && exp !== 'expiring_soon') return false;
      if (statusFilter === 'expired' && exp !== 'expired') return false;
      return true;
    });
  }, [products, query, categoryFilter, statusFilter, activeBranchId]);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">
            {t.inventory.title}
          </h1>
          <p className="text-sm text-hk-muted mt-1">{t.inventory.fefoNote}</p>
        </div>
        <Button variant="primary" onClick={openCreate} icon={<Plus className="w-4 h-4" />}>
          {t.inventory.addProduct}
        </Button>
      </div>

      {/* Pill-Style Search & Filters */}
      <search className="rounded-hk-xl bg-hk-surface border border-hk-border p-4 shadow-hk-sm space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-hk-muted absolute left-3.5 top-3.5" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.inventory.searchPlaceholder}
            className="w-full min-h-[44px] pl-10 pr-4 rounded-full bg-hk-surface2/60 border border-hk-border text-sm text-hk-text"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-all duration-200 ease-out ${
              categoryFilter === 'all'
                ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary shadow-hk-sm'
                : 'bg-hk-surface2/60 border-hk-border text-hk-muted hover:text-hk-text'
            }`}
          >
            {t.common.all}
          </button>
          {(Object.keys(t.categories) as ProductCategoryKey[]).map((k) => {
            const active = categoryFilter === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setCategoryFilter(k)}
                className={`min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-all duration-200 ease-out ${
                  active
                    ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary shadow-hk-sm'
                    : 'bg-hk-surface2/60 border-hk-border text-hk-muted hover:text-hk-text'
                }`}
              >
                {t.categories[k]}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-hk-border/50">
          {(
            [
              { key: 'all', label: t.common.all, activeClass: 'bg-hk-primary text-hk-primaryText border-hk-primary' },
              { key: 'low_stock', label: t.inventory.lowStock, activeClass: 'bg-hk-warning text-[#FFFDF8] border-hk-warning' },
              { key: 'out_of_stock', label: t.inventory.outOfStock, activeClass: 'bg-hk-danger text-[#FFFDF8] border-hk-danger' },
              { key: 'expiring_soon', label: t.inventory.expiringSoon, activeClass: 'bg-[#C58A28] text-[#FFFDF8] border-[#C58A28]' },
              { key: 'expired', label: t.inventory.expired, activeClass: 'bg-[#993B35] text-[#FFFDF8] border-[#993B35]' },
            ] as const
          ).map((st) => {
            const active = statusFilter === st.key;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setStatusFilter(st.key)}
                className={`min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-all duration-200 ease-out ${
                  active
                    ? `${st.activeClass} shadow-hk-sm`
                    : 'bg-hk-surface border-hk-border text-hk-muted hover:text-hk-text'
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </search>

      {/* Product Table */}
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border shadow-hk-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-hk-surface2/60 text-xs text-hk-muted border-b border-hk-border">
              <tr>
                <th className="py-3 px-4">{language === 'bn' ? 'পণ্য ও SKU' : 'Product & SKU'}</th>
                <th className="py-3 px-4">{language === 'bn' ? 'ক্যাটাগরি' : 'Category'}</th>
                <th className="py-3 px-4">{t.common.qty}</th>
                <th className="py-3 px-4">{language === 'bn' ? 'ক্রয় / বিক্রয়' : 'Buy / Sell'}</th>
                <th className="py-3 px-4">{language === 'bn' ? 'অবস্থা ও মেয়াদ' : 'Status & FEFO'}</th>
                <th className="py-3 px-4 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hk-border/60">
              {filtered.map((p) => {
                const qtyVal = getBranchQuantity(p, activeBranchId);
                const stock = getStockHealth(p, activeBranchId);
                const exp = getExpiryHealth(p, activeBranchId);
                const nextBatch = getEarliestExpiryBatch(p, activeBranchId);

                return (
                  <tr key={p.id} className="hover:bg-hk-surface2/30 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-hk-text">
                        {language === 'bn' ? p.nameBn : p.nameEn}
                      </p>
                      <p className="text-xs font-latin text-hk-muted">{p.sku}</p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-hk-muted">
                      {t.categories[p.category]}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-hk-text">
                      {formatLocalizedNumber(qtyVal, language)}{' '}
                      <span className="text-xs font-normal text-hk-muted">
                        {language === 'bn' ? p.unitBn : p.unitEn}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <span className="text-hk-muted">{formatBDT(p.purchasePrice, language, 0)}</span>
                      {' / '}
                      <strong className="text-hk-text">{formatBDT(p.sellingPrice, language, 0)}</strong>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            stock === 'in_stock'
                              ? 'bg-hk-success-soft text-hk-success'
                              : stock === 'low_stock'
                                ? 'bg-hk-warning-soft text-hk-warning'
                                : 'bg-hk-danger-soft text-hk-danger'
                          }`}
                        >
                          {stock === 'in_stock'
                            ? t.inventory.inStock
                            : stock === 'low_stock'
                              ? t.inventory.lowStock
                              : t.inventory.outOfStock}
                        </span>
                        {exp !== 'healthy' && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              exp === 'expired'
                                ? 'bg-hk-danger-soft text-hk-danger'
                                : 'bg-hk-warning-soft text-hk-warning'
                            }`}
                          >
                            {exp === 'expired' ? t.inventory.expired : t.inventory.expiringSoon}
                          </span>
                        )}
                      </div>
                      {nextBatch && (
                        <p className="text-[11px] text-hk-muted mt-1 font-latin">
                          Next FEFO: {nextBatch.batchCode} ({formatDateLocalized(nextBatch.expiryDate, language)})
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setBatchModalProduct(p)}
                          title={t.inventory.batches}
                          aria-label={t.inventory.batches}
                          className="p-2 rounded-full text-hk-text hover:bg-hk-surface2"
                        >
                          <Layers className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title={t.common.edit}
                          aria-label={t.common.edit}
                          className="p-2 rounded-full text-hk-primary hover:bg-hk-primary-soft"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteProduct(p.id);
                            pushToast({
                              tone: 'warning',
                              title: language === 'bn' ? 'পণ্য মুছে ফেলা হয়েছে' : 'Product deleted',
                              undoLabel: t.common.undo,
                              onUndo: () => addProduct(p),
                            });
                          }}
                          title={t.common.delete}
                          aria-label={t.common.delete}
                          className="p-2 rounded-full text-hk-danger hover:bg-hk-danger-soft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.inventory.editProduct : t.inventory.addProduct}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">
                {language === 'bn' ? 'পণ্যের নাম (বাংলা)' : 'Product Name (Bangla)'} *
              </label>
              <input
                required
                value={nameBn}
                onChange={(e) => setNameBn(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {language === 'bn' ? 'পণ্যের নাম (ইংরেজি)' : 'Product Name (English)'}
              </label>
              <input
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">SKU</label>
              <input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {language === 'bn' ? 'ক্যাটাগরি' : 'Category'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategoryKey)}
                className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm"
              >
                {(Object.keys(t.categories) as ProductCategoryKey[]).map((k) => (
                  <option key={k} value={k}>
                    {t.categories[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.qty}</label>
              <input
                type="number"
                min={0}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {language === 'bn' ? 'ক্রয় (৳)' : 'Buy (৳)'}
              </label>
              <input
                type="number"
                min={1}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {language === 'bn' ? 'বিক্রয় (৳)' : 'Sell (৳)'}
              </label>
              <input
                type="number"
                min={1}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin"
              />
            </div>
          </div>

          {!editing && (
            <div>
              <label className="block text-xs font-semibold mb-1">
                {language === 'bn' ? 'প্রাথমিক ব্যাচের মেয়াদ' : 'Initial Batch Expiry'}
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">
              {t.common.save}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Batch Inspection Modal */}
      <ModalDialog
        open={Boolean(batchModalProduct)}
        onClose={() => setBatchModalProduct(null)}
        title={
          batchModalProduct
            ? `${t.inventory.batches} — ${
                language === 'bn' ? batchModalProduct.nameBn : batchModalProduct.nameEn
              }`
            : ''
        }
      >
        {batchModalProduct && (
          <div className="space-y-3">
            <p className="text-xs text-hk-muted">{t.inventory.fefoNote}</p>
            <div className="divide-y divide-hk-border rounded-hk-md border border-hk-border">
              {batchModalProduct.batches
                .filter((b) => b.branchId === activeBranchId)
                .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
                .map((b, idx) => (
                  <div key={b.id} className="p-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-bold font-latin">
                        #{idx + 1} {b.batchCode}
                      </p>
                      <p className="text-xs text-hk-muted">
                        Expiry: {formatDateLocalized(b.expiryDate, language)}
                      </p>
                    </div>
                    <span className="font-bold text-hk-text">
                      {formatLocalizedNumber(b.quantity, language)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
