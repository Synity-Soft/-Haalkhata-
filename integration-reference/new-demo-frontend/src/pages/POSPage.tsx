import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Minus, Plus, ReceiptText, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { useTranslation } from '@/locales/i18n';
import {
  formatBDT,
  formatDateLocalized,
  formatLocalizedNumber,
  type PaymentMethod,
  type Product,
  type ProductCategoryKey,
  type SaleTransaction,
} from '@/lib/core';
import { getBranchQuantity, processSimulatedSale, type CartLine } from '@/services/mockServices';
import { Button, ModalDialog } from '@/components/ui/UI';

const POS_CATEGORY_BANNER: Record<ProductCategoryKey, string> = {
  rice_pulses: 'bg-[#D9AD35] text-[#2C1D11]',
  oil_spices: 'bg-[#39865A] text-[#FFFDF8]',
  snacks_biscuits: 'bg-[#C58A28] text-[#FFFDF8]',
  beverages_dairy: 'bg-[#4D7C8A] text-[#FFFDF8]',
  soap_cleaning: 'bg-[#B94A42] text-[#FFFDF8]',
  daily_essentials: 'bg-[#7D6652] text-[#FFFDF8]',
};

export const POSPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { products, activeBranchId, activeBranch, owner, recordSale, pushToast } = useApp();

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ProductCategoryKey>('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [customerName, setCustomerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SaleTransaction | null>(null);

  useEffect(() => {
    document.title =
      language === 'bn' ? 'পিওএস ও বিক্রি | হালখাতা' : 'POS & Sales | Haalkhata';
  }, [language]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const qOk =
        p.nameBn.toLowerCase().includes(query.toLowerCase()) ||
        p.nameEn.toLowerCase().includes(query.toLowerCase());
      const cOk = catFilter === 'all' || p.category === catFilter;
      return qOk && cOk;
    });
  }, [products, query, catFilter]);

  const addToCart = (product: Product) => {
    const avail = getBranchQuantity(product, activeBranchId);
    if (avail <= 0) {
      pushToast({
        tone: 'warning',
        title: language === 'bn' ? 'স্টক শেষ' : 'Out of stock in this branch',
      });
      return;
    }

    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        if (existing.quantity >= avail) {
          pushToast({
            tone: 'warning',
            title: language === 'bn' ? 'সর্বোচ্চ স্টক সীমা পূর্ণ' : 'Max available stock reached',
          });
          return prev;
        }
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((l) => {
        if (l.product.id !== productId) return l;
        const max = getBranchQuantity(l.product, activeBranchId);
        return { ...l, quantity: Math.min(max, nextQty) };
      })
    );
  };

  const subtotal = cart.reduce((s, l) => s + l.quantity * l.product.sellingPrice, 0);
  const total = Math.max(0, subtotal - discount);

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      const { transaction, updatedProducts } = await processSimulatedSale({
        cart,
        branchId: activeBranchId,
        discount,
        paymentMethod,
        customerName:
          paymentMethod === 'credit_khata'
            ? customerName || 'নগদ/বাকি ক্রেতা'
            : undefined,
        allProducts: products,
      });
      // Atomic state commit ONLY upon checkout success
      recordSale(transaction, updatedProducts);
      setCart([]);
      setDiscount(0);
      setCustomerName('');
      setReceipt(transaction);
      pushToast({
        tone: 'success',
        title:
          language === 'bn'
            ? `বিক্রি সম্পন্ন (${transaction.invoiceNo})`
            : `Sale recorded (${transaction.invoiceNo})`,
        description: formatBDT(transaction.total, language),
      });
    } catch {
      pushToast({
        tone: 'error',
        title:
          language === 'bn'
            ? 'বিক্রি সম্পন্ন করা যায়নি — স্টক অপরিবর্তিত রয়েছে'
            : 'Checkout failed — catalog stock rolled back',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm">
        <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">{t.pos.title}</h1>
        <p className="text-sm text-hk-muted mt-1">{t.pos.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Searchable Product Grid with Styled Pill Category Filters */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-hk-muted absolute left-3.5 top-3.5" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.common.search}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-full bg-hk-surface border border-hk-border text-sm text-hk-text"
            />
          </div>

          <div
            role="tablist"
            aria-label="Product categories"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={catFilter === 'all'}
              onClick={() => setCatFilter('all')}
              className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold border transition-all duration-200 ease-out ${
                catFilter === 'all'
                  ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary shadow-hk-sm'
                  : 'bg-hk-surface border-hk-border text-hk-muted hover:text-hk-text hover:border-hk-primary/50'
              }`}
            >
              {t.common.all}
            </button>
            {(Object.keys(t.categories) as ProductCategoryKey[]).map((k) => {
              const active = catFilter === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCatFilter(k)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold border transition-all duration-200 ease-out ${
                    active
                      ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary shadow-hk-sm'
                      : 'bg-hk-surface border-hk-border text-hk-muted hover:text-hk-text hover:border-hk-primary/50'
                  }`}
                >
                  {t.categories[k]}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 transition-all duration-200 ease-out">
            {filteredProducts.map((p) => {
              // Derived read-only catalog stock — carting never mutates underlying inventory
              const avail = getBranchQuantity(p, activeBranchId);
              const inCartQty =
                cart.find((l) => l.product.id === p.id)?.quantity ?? 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={avail <= 0}
                  onClick={() => addToCart(p)}
                  className={`text-left rounded-hk-lg bg-hk-surface border overflow-hidden shadow-hk-sm transition-all duration-200 ease-out disabled:opacity-50 flex flex-col justify-between ${
                    inCartQty > 0
                      ? 'border-hk-primary ring-2 ring-hk-primary/30'
                      : 'border-hk-border hover:border-hk-primary/70'
                  }`}
                >
                  <div
                    className={`w-full px-3.5 py-1.5 text-[11px] font-bold flex items-center justify-between gap-2 ${
                      POS_CATEGORY_BANNER[p.category]
                    }`}
                  >
                    <span className="truncate">{t.categories[p.category]}</span>
                    {inCartQty > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#241A13] dark:bg-[#1B1B1B] text-[#FAF7EF] text-[10px] font-bold shrink-0">
                        {language === 'bn'
                          ? `কার্টে: ${formatLocalizedNumber(inCartQty, language)}`
                          : `In cart: ${inCartQty}`}
                      </span>
                    )}
                  </div>
                  <div className="p-4 pt-3 flex-1 flex flex-col justify-between gap-2 w-full">
                    <p className="font-bold text-sm text-hk-text">
                      {language === 'bn' ? p.nameBn : p.nameEn}
                    </p>
                    <div className="flex items-center justify-between pt-2 border-t border-hk-border/50">
                      <span className="font-bold text-hk-primary text-base">
                        {formatBDT(p.sellingPrice, language, 0)}
                      </span>
                      <span className="text-xs text-hk-muted">
                        {language === 'bn' ? 'স্টক:' : 'Stock:'}{' '}
                        <strong className="text-hk-text">
                          {formatLocalizedNumber(avail, language)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Cart & Checkout */}
        <div className="lg:col-span-5 rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-md space-y-4 sticky top-20">
          <div className="flex items-center justify-between pb-3 border-b border-hk-border">
            <h2 className="text-lg font-bold text-hk-text flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-hk-primary" />
              <span>{t.pos.cart}</span>
            </h2>
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-hk-primary-soft text-hk-text">
              {formatLocalizedNumber(cart.reduce((s, l) => s + l.quantity, 0), language)} {t.common.items}
            </span>
          </div>

          {cart.length === 0 ? (
            <p className="text-sm text-hk-muted py-8 text-center">{t.pos.emptyCart}</p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {cart.map((line) => (
                <div
                  key={line.product.id}
                  className="p-3 rounded-hk-md bg-hk-surface2/50 border border-hk-border flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-hk-text truncate">
                      {language === 'bn' ? line.product.nameBn : line.product.nameEn}
                    </p>
                    <p className="text-xs text-hk-muted">
                      {formatBDT(line.product.sellingPrice, language, 0)} × {line.quantity}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.product.id, line.quantity - 1)}
                      aria-label="Decrease quantity"
                      className="w-8 h-8 rounded-full bg-hk-surface border border-hk-border inline-flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-bold font-latin">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.product.id, line.quantity + 1)}
                      aria-label="Increase quantity"
                      className="w-8 h-8 rounded-full bg-hk-surface border border-hk-border inline-flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.product.id, 0)}
                      aria-label="Remove item"
                      className="w-8 h-8 rounded-full text-hk-danger hover:bg-hk-danger-soft inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Discount & Payment */}
          <div className="space-y-3 pt-3 border-t border-hk-border">
            <div className="flex items-center justify-between gap-3">
              <label className="text-xs font-semibold text-hk-text">{t.pos.discount}</label>
              <input
                type="number"
                min={0}
                max={subtotal}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="w-28 min-h-[40px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-right font-latin"
              />
            </div>

            <div>
              <p className="text-xs font-semibold text-hk-text mb-1.5">{t.pos.paymentMethod}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { key: 'cash', label: t.pos.cash },
                    { key: 'bkash', label: t.pos.bkash },
                    { key: 'nagad', label: t.pos.nagad },
                    { key: 'credit_khata', label: t.pos.creditKhata },
                  ] as const
                ).map((pm) => (
                  <button
                    key={pm.key}
                    type="button"
                    onClick={() => setPaymentMethod(pm.key)}
                    className={`min-h-[40px] px-2 rounded-full text-xs font-semibold border transition-colors ${
                      paymentMethod === pm.key
                        ? 'bg-hk-primary text-hk-primaryText border-transparent'
                        : 'bg-hk-surface2/60 border-hk-border text-hk-text'
                    }`}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod === 'credit_khata' && (
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t.pos.customerName}
                className="w-full min-h-[42px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm"
              />
            )}

            <div className="space-y-1 text-sm pt-2">
              <div className="flex justify-between text-hk-muted">
                <span>{t.pos.subtotal}</span>
                <span>{formatBDT(subtotal, language)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold text-hk-text">
                <span>{t.pos.total}</span>
                <span>{formatBDT(total, language)}</span>
              </div>
            </div>

            <Button
              variant="primary"
              size="lg"
              disabled={cart.length === 0}
              loading={submitting}
              onClick={handleCheckout}
              icon={<ReceiptText className="w-4 h-4" />}
              className="w-full"
            >
              {t.pos.completeSale}
            </Button>
          </div>
        </div>
      </div>

      {/* Simulated Receipt Modal with FEFO Batch Deduction Log */}
      <ModalDialog
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title={t.pos.receiptTitle}
      >
        {receipt && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-hk-success font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              <span>{receipt.invoiceNo}</span>
              <span className="text-hk-muted font-normal">
                • {owner?.shopName} ({activeBranch?.name})
              </span>
            </div>

            <div className="divide-y divide-hk-border rounded-hk-md border border-hk-border bg-hk-surface2/35">
              {receipt.items.map((item) => (
                <div key={item.productId} className="p-3 text-sm space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>
                      {language === 'bn' ? item.productNameBn : item.productNameEn} × {item.quantity}
                    </span>
                    <span>{formatBDT(item.quantity * item.unitPrice, language)}</span>
                  </div>
                  <p className="text-[11px] text-hk-muted">
                    {t.pos.fefoDeductionLog}:{' '}
                    {item.deductedBatches
                      .map(
                        (b) =>
                          `${b.batchCode} (-${b.qty}, exp ${formatDateLocalized(
                            b.expiryDate,
                            language
                          )})`
                      )
                      .join(', ')}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center text-base font-bold pt-2 border-t border-hk-border">
              <span>{t.pos.total}</span>
              <span>{formatBDT(receipt.total, language)}</span>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
