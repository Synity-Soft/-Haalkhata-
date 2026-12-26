// Inventory management: redesigned Editorial Table & Pill Filters UI wired to authoritative SQLite + Dexie offline
import React, { Fragment, useState, useMemo, useEffect, useCallback } from 'react'
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronRight,
  Package,
  Layers,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Calendar,
  Clock,
} from 'lucide-react'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useProducts, useBatches } from '@/db/hooks'
import { addProduct, updateProduct, deleteProduct, addBatch, deleteBatch } from '@/db/mutations'
import { Button, Badge, Modal, EmptyState, DemoBadge, ProductIcon, DashboardSkeleton } from '@/components/ui'
import { toBengaliDigits } from '@/lib/bn'
import { api, getAuditedOutletId, type OutletInventoryItem } from '@/lib/api'
import { daysUntilExpiry, getExpiryRisk, getRiskBadgeColor, getProductName } from '@/lib/utils'
import { StockBar, showSaveToast } from '@/components/motion'
import type { Product, Batch, ProductCategory } from '@/types'

const CATEGORY_LIST: ProductCategory[] = [
  'grain',
  'oil',
  'dairy',
  'vegetables',
  'spices',
  'beverages',
  'snacks',
  'cleaning',
  'other',
]

export default function Inventory() {
  const { t, lang, formatNum, formatCurrency } = useLang()
  const { user, invalidateSession } = useAuth()
  const { currentShop } = useShopContext()

  const shopId = currentShop?.id || ''
  const rawProducts = useProducts(shopId, user?.id) as Product[] | undefined
  const rawBatches = useBatches(shopId, user?.id) as Batch[] | undefined

  const products = rawProducts || []
  const batches = rawBatches || []

  // Backend Integration State
  const outletId = getAuditedOutletId(shopId)
  const isBackendAuth = Boolean(outletId && api.getAuthToken())
  const [backendItems, setBackendItems] = useState<OutletInventoryItem[] | null>(null)
  const [backendTotal, setBackendTotal] = useState<number>(0)
  const [inventoryLoading, setInventoryLoading] = useState(false)
  const [inventoryError, setInventoryError] = useState<string | null>(null)

  const fetchInventory = useCallback(async () => {
    if (!outletId) {
      setBackendItems(null)
      setBackendTotal(0)
      setInventoryLoading(false)
      setInventoryError(null)
      return
    }
    setInventoryLoading(true)
    setInventoryError(null)
    try {
      const res = await api.outletInventory(outletId, { include_out_of_stock: true, limit: 200 })
      setBackendItems(res.items)
      setBackendTotal(res.total_matching_products)
    } catch (err: any) {
      if (err?.status === 401) {
        invalidateSession('সেশন মেয়াদোত্তীর্ণ হয়েছে, অনুগ্রহ করে পুনরায় লগইন করুন।')
        return
      }
      console.warn('Inventory backend fetch failed, using local fallback:', err)
      setInventoryError(err.message || 'Backend unreachable')
      setBackendItems(null)
      setBackendTotal(0)
    } finally {
      setInventoryLoading(false)
    }
  }, [outletId, invalidateSession])

  useEffect(() => {
    fetchInventory()
  }, [fetchInventory])

  useEffect(() => {
    const onUpdated = () => {
      fetchInventory()
    }
    window.addEventListener('haalkhata:data-updated', onUpdated)
    return () => window.removeEventListener('haalkhata:data-updated', onUpdated)
  }, [fetchInventory])

  const dataSource: 'backend' | 'local' | 'loading' | 'error' = inventoryLoading
    ? 'loading'
    : inventoryError
    ? 'error'
    : backendItems
    ? 'backend'
    : 'local'

  // Filtering states
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null)

  // Modals state
  const [productModalOpen, setProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [editingBackendItem, setEditingBackendItem] = useState<OutletInventoryItem | null>(null)
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [targetProductId, setTargetProductId] = useState<string | null>(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null)
  const [savingAction, setSavingAction] = useState(false)

  // Product Form state
  const [formName, setFormName] = useState('')
  const [formCategory, setFormCategory] = useState<ProductCategory>('grain')
  const [formCostPrice, setFormCostPrice] = useState<number>(50)
  const [formSellingPrice, setFormSellingPrice] = useState<number>(60)
  const [formUnit, setFormUnit] = useState('kg')
  const [formInitialBatchQty, setFormInitialBatchQty] = useState<number>(20)
  const [formInitialExpiry, setFormInitialExpiry] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() + 60)
    return d.toISOString().split('T')[0]
  })

  // Batch Form state
  const [batchQty, setBatchQty] = useState<number>(10)
  const [batchExpiry, setBatchExpiry] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() + 45)
    return d.toISOString().split('T')[0]
  })

  // Stock calculation per product (Dexie offline)
  const productStockMap = useMemo(() => {
    const map = new Map<string, { totalStock: number; hasExpired: boolean; batchCount: number }>()
    for (const p of products) {
      const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
      const totalStock = pBatches.reduce((sum, b) => sum + b.quantity, 0)
      const hasExpired = pBatches.some((b) => daysUntilExpiry(b.expiryDate) < 0)
      map.set(p.id, { totalStock, hasExpired, batchCount: pBatches.length })
    }
    return map
  }, [products, batches])

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p as any).nameEn?.toLowerCase().includes(searchQuery.toLowerCase())
      if (!matchesSearch) return false
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false

      const stockInfo = productStockMap.get(p.id) || { totalStock: 0, hasExpired: false, batchCount: 0 }
      if (selectedStatus === 'inStock' && stockInfo.totalStock <= 0) return false
      if (selectedStatus === 'lowStock' && (stockInfo.totalStock <= 0 || stockInfo.totalStock > 10))
        return false
      if (selectedStatus === 'outOfStock' && stockInfo.totalStock > 0) return false
      if (selectedStatus === 'expired' && !stockInfo.hasExpired) return false
      return true
    })
  }, [products, searchQuery, selectedCategory, selectedStatus, productStockMap])

  const filteredBackendItems = useMemo(() => {
    if (!backendItems) return []
    return backendItems.filter((item) => {
      const matchesSearch =
        item.product_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.product_name_bn && item.product_name_bn.toLowerCase().includes(searchQuery.toLowerCase())) ||
        item.product_id.toLowerCase().includes(searchQuery.toLowerCase())
      if (!matchesSearch) return false

      if (selectedCategory !== 'all') {
        const catLower = item.category.toLowerCase()
        const selectedLower = selectedCategory.toLowerCase()
        if (!catLower.includes(selectedLower) && !selectedLower.includes(catLower)) return false
      }

      if (selectedStatus === 'inStock' && item.available_quantity <= 0) return false
      if (selectedStatus === 'lowStock' && !item.is_low_stock) return false
      if (selectedStatus === 'outOfStock' && item.available_quantity > 0) return false
      return true
    })
  }, [backendItems, searchQuery, selectedCategory, selectedStatus])

  // Handlers
  const handleOpenAddProduct = () => {
    setEditingProduct(null)
    setEditingBackendItem(null)
    setFormName('')
    setFormCategory('grain')
    setFormCostPrice(50)
    setFormSellingPrice(60)
    setFormUnit('kg')
    setFormInitialBatchQty(20)
    const d = new Date()
    d.setDate(d.getDate() + 60)
    setFormInitialExpiry(d.toISOString().split('T')[0])
    setProductModalOpen(true)
  }

  const handleOpenEditProduct = (p: Product) => {
    setEditingBackendItem(null)
    setEditingProduct(p)
    setFormName(p.name)
    setFormCategory(p.category)
    setFormCostPrice(p.costPrice || (p as any).pricePerUnit || 0)
    setFormSellingPrice(p.sellingPrice || (p as any).pricePerUnit || 0)
    setFormUnit(p.unit || 'kg')
    setProductModalOpen(true)
  }

  const handleOpenEditBackendProduct = (item: OutletInventoryItem) => {
    setEditingProduct(null)
    setEditingBackendItem(item)
    setFormName(item.product_name_bn || item.product_name)
    setFormCategory((item.category as ProductCategory) || 'grain')
    setFormCostPrice(item.purchase_cost_bdt ?? 0)
    setFormSellingPrice(item.selling_price_bdt ?? 0)
    setFormUnit(item.unit || 'kg')
    setProductModalOpen(true)
  }

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formName.trim() || savingAction) return

    setSavingAction(true)
    try {
      if (isBackendAuth && outletId) {
        if (editingBackendItem) {
          await api.updateProduct(outletId, editingBackendItem.product_id, {
            product_name: formName.trim(),
            product_name_bn: formName.trim(),
            category: formCategory,
            unit: formUnit,
            purchase_cost_bdt: Number(formCostPrice),
            selling_price_bdt: Number(formSellingPrice),
          })
        } else {
          await api.createProduct(outletId, {
            product_name: formName.trim(),
            product_name_bn: formName.trim(),
            category: formCategory,
            unit: formUnit,
            purchase_cost_bdt: Number(formCostPrice),
            selling_price_bdt: Number(formSellingPrice),
            initial_quantity: Number(formInitialBatchQty) || 0,
            initial_expiry_date: formInitialBatchQty > 0 ? formInitialExpiry : undefined,
          })
        }
        await fetchInventory()
        window.dispatchEvent(new Event('haalkhata:data-updated'))
      } else {
        if (editingProduct) {
          await updateProduct(editingProduct.id, {
            name: formName.trim(),
            category: formCategory,
            costPrice: Number(formCostPrice),
            sellingPrice: Number(formSellingPrice),
            unit: formUnit,
          })
        } else {
          const newProdId = await addProduct({
            shopId,
            userId: user?.id,
            name: formName.trim(),
            category: formCategory,
            costPrice: Number(formCostPrice),
            sellingPrice: Number(formSellingPrice),
            unit: formUnit,
          })

          if (formInitialBatchQty > 0) {
            await addBatch({
              productId: newProdId,
              shopId,
              userId: user?.id,
              quantity: Number(formInitialBatchQty),
              expiryDate: formInitialExpiry,
              addedAt: new Date().toISOString(),
            })
          }
        }
      }

      setProductModalOpen(false)
      setEditingBackendItem(null)
      showSaveToast(lang === 'bn' ? 'পণ্য সফলভাবে সংরক্ষিত হয়েছে' : 'Product saved successfully')
    } catch (err: any) {
      console.error('Failed to save product:', err)
      showSaveToast(err?.detail || err?.message || (lang === 'bn' ? 'পণ্য সংরক্ষণ ব্যর্থ হয়েছে' : 'Failed to save product'))
    } finally {
      setSavingAction(false)
    }
  }

  const handleOpenAddBatch = (productId: string) => {
    setTargetProductId(productId)
    setBatchQty(10)
    const d = new Date()
    d.setDate(d.getDate() + 45)
    setBatchExpiry(d.toISOString().split('T')[0])
    setBatchModalOpen(true)
  }

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetProductId || batchQty <= 0 || savingAction) return

    setSavingAction(true)
    try {
      if (isBackendAuth && outletId) {
        await api.createBatch(outletId, {
          product_id: targetProductId,
          quantity: Number(batchQty),
          expiry_date: batchExpiry,
        })
        await fetchInventory()
        window.dispatchEvent(new Event('haalkhata:data-updated'))
      } else {
        await addBatch({
          productId: targetProductId,
          shopId,
          userId: user?.id,
          quantity: Number(batchQty),
          expiryDate: batchExpiry,
          addedAt: new Date().toISOString(),
        })
      }

      setBatchModalOpen(false)
      showSaveToast(lang === 'bn' ? 'নতুন ব্যাচ যোগ করা হয়েছে' : 'New batch added successfully')
    } catch (err: any) {
      console.error('Failed to save batch:', err)
      showSaveToast(err?.detail || err?.message || (lang === 'bn' ? 'ব্যাচ যোগ ব্যর্থ হয়েছে' : 'Failed to add batch'))
    } finally {
      setSavingAction(false)
    }
  }

  const handleDeleteProduct = async () => {
    if (deletingProductId) {
      await deleteProduct(deletingProductId)
      setDeleteConfirmOpen(false)
      setDeletingProductId(null)
      showSaveToast(lang === 'bn' ? 'পণ্য মুছে ফেলা হয়েছে' : 'Product deleted')
    }
  }

  const statusChips = useMemo(() => {
    const base = [
      { key: 'all', label: lang === 'bn' ? 'সব অবস্থা' : t.inventory.allStatuses, activeClass: 'bg-hk-primary text-hk-primaryText border-hk-primary' },
      { key: 'inStock', label: t.inventory.inStock, activeClass: 'bg-hk-success text-[#FFFDF8] border-hk-success' },
      { key: 'lowStock', label: t.inventory.lowStock, activeClass: 'bg-hk-warning text-[#FFFDF8] border-hk-warning' },
      { key: 'outOfStock', label: t.inventory.outOfStock, activeClass: 'bg-hk-danger text-[#FFFDF8] border-hk-danger' },
    ]
    if (!backendItems) {
      base.push({
        key: 'expired',
        label: t.inventory.expired,
        activeClass: 'bg-[#993B35] text-[#FFFDF8] border-[#993B35]',
      })
    }
    return base
  }, [backendItems, lang, t])

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header Banner */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">
              {lang === 'bn' ? 'পণ্য ও ব্যাচ ইনভেন্টরি' : 'Product & Batch Inventory'}
            </h1>
            <DemoBadge
              source={dataSource}
              outletId={outletId}
              error={inventoryError}
              onRetry={fetchInventory}
            />
          </div>
          <p className="text-sm text-hk-muted">
            {backendItems
              ? lang === 'bn'
                ? `মোট ${formatNum(backendTotal)} টি পণ্য • FEFO (আগে মেয়াদ শেষ হলে আগে বিক্রি) ব্যাচ ট্র্যাকিং (${outletId})`
                : `${formatNum(backendTotal)} SKUs • FEFO batch tracking (${outletId})`
              : lang === 'bn'
              ? `মোট ${formatNum(products.length)} টি পণ্য • FEFO ব্যাচ ট্র্যাকিং`
              : `${formatNum(products.length)} products • FEFO batch tracking`}
          </p>
        </div>

        <Button
          variant="primary"
          size="lg"
          onClick={handleOpenAddProduct}
          className="min-h-[48px] px-6 rounded-full bg-hk-primary text-hk-primaryText font-bold shadow-hk-sm hover:bg-hk-primaryHover"
        >
          <Plus className="w-5 h-5" />
          <span>{t.inventory.addProduct}</span>
        </Button>
      </section>

      {/* Pill-Style Search & Filters */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-4 sm:p-5 shadow-hk-sm space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-hk-muted absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={lang === 'bn' ? 'পণ্যের নাম বা কোড দিয়ে খুঁজুন...' : 'Search by product name or SKU...'}
            className="w-full min-h-[46px] pl-11 pr-4 rounded-full bg-hk-surface2/65 border border-hk-border text-sm text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary"
          />
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-all ${
              selectedCategory === 'all'
                ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary shadow-hk-sm'
                : 'bg-hk-surface2/60 border-hk-border text-hk-muted hover:text-hk-text'
            }`}
          >
            {t.inventory.allCategories}
          </button>
          {CATEGORY_LIST.map((cat) => {
            const active = selectedCategory === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-all ${
                  active
                    ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary shadow-hk-sm'
                    : 'bg-hk-surface2/60 border-hk-border text-hk-muted hover:text-hk-text'
                }`}
              >
                {t.categories[cat]}
              </button>
            )
          })}
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-hk-border/60">
          {statusChips.map((st) => {
            const active = selectedStatus === st.key
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setSelectedStatus(st.key)}
                className={`min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-all ${
                  active
                    ? `${st.activeClass} shadow-hk-sm`
                    : 'bg-hk-surface border-hk-border text-hk-muted hover:text-hk-text'
                }`}
              >
                {st.label}
              </button>
            )
          })}
        </div>
      </section>

      {/* Inventory Content */}
      {inventoryLoading && !backendItems ? (
        <DashboardSkeleton />
      ) : backendItems ? (
        filteredBackendItems.length === 0 ? (
          <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-4 shadow-hk-sm">
            <EmptyState
              icon={Package}
              title={lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি' : 'No products found'}
              description={
                lang === 'bn'
                  ? 'আপনার অনুসন্ধান বা ফিল্টার পরিবর্তন করুন।'
                  : 'Try adjusting your search filters.'
              }
            />
          </div>
        ) : (
          <div className="rounded-hk-xl bg-hk-surface border border-hk-border shadow-hk-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-hk-surface2/65 text-xs text-hk-muted border-b border-hk-border">
                  <tr>
                    <th className="py-3.5 px-4">{lang === 'bn' ? 'পণ্য ও SKU' : 'Product & SKU'}</th>
                    <th className="py-3.5 px-4">{lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}</th>
                    <th className="py-3.5 px-4">{lang === 'bn' ? 'মজুদ পরিমাণ' : 'Stock'}</th>
                    <th className="py-3.5 px-4">{lang === 'bn' ? 'ক্রয় / বিক্রয়' : 'Buy / Sell'}</th>
                    <th className="py-3.5 px-4">{lang === 'bn' ? 'অবস্থা ও মেয়াদ' : 'Status & FEFO'}</th>
                    <th className="py-3.5 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hk-border/60">
                  {filteredBackendItems.map((item) => {
                    const isExpanded = expandedProductId === item.product_id
                    const batchesList = item.batches || []
                    return (
                      <Fragment key={item.product_id}>
                        <tr className="hover:bg-hk-surface2/35 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3 min-w-[200px]">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedProductId(isExpanded ? null : item.product_id)
                                }
                                aria-expanded={isExpanded}
                                aria-label={lang === 'bn' ? 'ব্যাচ দেখুন' : 'Toggle batches'}
                                className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center hover:bg-hk-surface2 text-hk-muted hover:text-hk-text transition-colors shrink-0"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-hk-primary" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </button>
                              <ProductIcon
                                name={item.product_name}
                                category={item.category as any}
                                size={34}
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-hk-text truncate max-w-[220px]">
                                  {lang === 'bn'
                                    ? item.product_name_bn || item.product_name
                                    : item.product_name}
                                </p>
                                <p className="text-xs font-latin text-hk-muted">
                                  {item.product_id} • {toBengaliDigits(item.active_batch_count)}{' '}
                                  {lang === 'bn' ? 'ব্যাচ' : 'batches'}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-xs text-hk-muted whitespace-nowrap">
                            {t.categories[item.category as ProductCategory] || item.category}
                          </td>

                          <td className="py-3.5 px-4 min-w-[140px]">
                            <div className="font-bold text-hk-text">
                              {formatNum(item.available_quantity)}{' '}
                              <span className="text-xs font-normal text-hk-muted">{item.unit}</span>
                            </div>
                            <StockBar
                              current={item.available_quantity}
                              max={Math.max(item.maximum_stock_level || 50, item.available_quantity, 10)}
                              threshold={item.reorder_point || 10}
                              showNumbers={false}
                              className="w-24 mt-1"
                            />
                          </td>

                          <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                            <span className="text-hk-muted">
                              {item.purchase_cost_bdt !== null && item.purchase_cost_bdt !== undefined
                                ? `৳${formatNum(item.purchase_cost_bdt)}`
                                : '—'}
                            </span>
                            {' / '}
                            <strong className="text-hk-text text-sm">
                              {item.selling_price_bdt !== null && item.selling_price_bdt !== undefined
                                ? `৳${formatNum(item.selling_price_bdt)}`
                                : '—'}
                            </strong>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="flex flex-col items-start gap-1">
                              {item.available_quantity <= 0 ? (
                                <Badge variant="danger" className="gap-1">
                                  <XCircle className="w-3 h-3" />
                                  <span>{t.inventory.outOfStock}</span>
                                </Badge>
                              ) : item.is_low_stock ? (
                                <Badge variant="warning" className="gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>{t.inventory.lowStock}</span>
                                </Badge>
                              ) : (
                                <Badge variant="success" className="gap-1">
                                  <CheckCircle className="w-3 h-3" />
                                  <span>{t.inventory.inStock}</span>
                                </Badge>
                              )}
                              {item.nearest_expiry_date && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-hk-warning">
                                  <Clock className="w-3 h-3" />
                                  {item.nearest_expiry_date}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="glass"
                                onClick={() => handleOpenAddBatch(item.product_id)}
                                title={t.inventory.addBatch}
                                className="min-w-[40px] min-h-[40px] px-3 rounded-full"
                              >
                                <Plus className="w-4 h-4" />
                                <span className="hidden xl:inline text-xs">
                                  {lang === 'bn' ? 'ব্যাচ' : 'Batch'}
                                </span>
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenEditBackendProduct(item)}
                                title={t.common.edit || 'Edit'}
                                className="min-w-[40px] min-h-[40px] rounded-full"
                              >
                                <Edit2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-hk-surface2/35">
                            <td colSpan={6} className="px-4 py-3.5 border-t border-hk-border/50">
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between text-xs font-bold text-hk-text">
                                  <span className="flex items-center gap-1.5">
                                    <Layers className="w-3.5 h-3.5 text-hk-primary" />
                                    <span>
                                      {lang === 'bn'
                                        ? 'FEFO ব্যাচ তালিকা (আগে মেয়াদোত্তীর্ণ আগে বিক্রি)'
                                        : 'FEFO Batch List'}
                                    </span>
                                  </span>
                                  <span className="text-hk-muted">
                                    {formatNum(batchesList.length)} {lang === 'bn' ? 'ব্যাচ' : 'batches'}
                                  </span>
                                </div>
                                {batchesList.length === 0 ? (
                                  <p className="text-xs text-hk-muted">
                                    {lang === 'bn' ? 'কোনো সক্রিয় ব্যাচ নেই।' : 'No active batches.'}
                                  </p>
                                ) : (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {batchesList.map((b) => (
                                      <div
                                        key={b.batch_id}
                                        className="p-3 rounded-hk-md bg-hk-surface border border-hk-border text-xs flex items-center justify-between gap-2"
                                      >
                                        <div>
                                          <div className="font-mono font-bold text-[11px] text-hk-text">
                                            {b.batch_id}
                                          </div>
                                          <div className="text-hk-muted flex items-center gap-1 mt-0.5">
                                            <Calendar className="w-3 h-3" />
                                            <span>{b.expiry_date}</span>
                                          </div>
                                        </div>
                                        <div className="text-right font-bold text-hk-text">
                                          {formatNum(b.remaining_quantity)} {item.unit}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-4 shadow-hk-sm">
          <EmptyState
            icon={Package}
            title={lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি' : 'No products found'}
            description={
              lang === 'bn'
                ? 'আপনার অনুসন্ধান বা ফিল্টার পরিবর্তন করুন, অথবা নতুন পণ্য যোগ করুন।'
                : 'Try adjusting your search filters or add a new product.'
            }
            action={{
              label: t.inventory.addProduct,
              onClick: handleOpenAddProduct,
            }}
          />
        </div>
      ) : (
        <div className="rounded-hk-xl bg-hk-surface border border-hk-border shadow-hk-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-hk-surface2/65 text-xs text-hk-muted border-b border-hk-border">
                <tr>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'মজুদ' : 'Stock'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'ক্রয় / বিক্রয়' : 'Buy / Sell'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3.5 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hk-border/60">
                {filteredProducts.map((product) => {
                  const stockInfo = productStockMap.get(product.id) || {
                    totalStock: 0,
                    hasExpired: false,
                    batchCount: 0,
                  }
                  const isExpanded = expandedProductId === product.id
                  const productBatches = batches.filter((b) => b.productId === product.id && !b.deleted)

                  let statusBadge = (
                    <Badge variant="success" className="gap-1">
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>{t.inventory.inStock}</span>
                    </Badge>
                  )
                  if (stockInfo.hasExpired) {
                    statusBadge = (
                      <Badge variant="danger" className="gap-1">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t.inventory.expired}</span>
                      </Badge>
                    )
                  } else if (stockInfo.totalStock === 0) {
                    statusBadge = (
                      <Badge variant="danger" className="gap-1">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t.inventory.outOfStock}</span>
                      </Badge>
                    )
                  } else if (stockInfo.totalStock <= 10) {
                    statusBadge = (
                      <Badge variant="warning" className="gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{t.inventory.lowStock}</span>
                      </Badge>
                    )
                  }

                  return (
                    <Fragment key={product.id}>
                      <tr className="hover:bg-hk-surface2/35 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setExpandedProductId(isExpanded ? null : product.id)}
                              aria-expanded={isExpanded}
                              className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center hover:bg-hk-surface2 text-hk-muted hover:text-hk-text"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-hk-primary" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                            <ProductIcon name={product.name} category={product.category} size={34} />
                            <div>
                              <p className="font-bold text-hk-text">{getProductName(product, lang)}</p>
                              <p className="text-xs text-hk-muted">
                                {formatNum(stockInfo.batchCount)} {lang === 'bn' ? 'ব্যাচ' : 'batches'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-hk-muted">
                          {t.categories[product.category] || product.category}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-hk-text">
                            {formatNum(stockInfo.totalStock)}{' '}
                            <span className="text-xs font-normal text-hk-muted">{product.unit}</span>
                          </div>
                          <StockBar
                            current={stockInfo.totalStock}
                            max={Math.max(stockInfo.totalStock, 40)}
                            threshold={10}
                            showNumbers={false}
                            className="w-24 mt-1"
                          />
                        </td>
                        <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                          <span className="text-hk-muted">
                            {formatCurrency(product.costPrice || (product as any).pricePerUnit || 0)}
                          </span>
                          {' / '}
                          <strong className="text-hk-text text-sm">
                            {formatCurrency(product.sellingPrice || (product as any).pricePerUnit || 0)}
                          </strong>
                        </td>
                        <td className="py-3.5 px-4">{statusBadge}</td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="glass"
                              onClick={() => handleOpenAddBatch(product.id)}
                              title={t.inventory.addBatch}
                              className="min-w-[40px] min-h-[40px] rounded-full"
                            >
                              <Plus className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditProduct(product)}
                              title="Edit product"
                              className="min-w-[40px] min-h-[40px] rounded-full"
                            >
                              <Edit2 className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                setDeletingProductId(product.id)
                                setDeleteConfirmOpen(true)
                              }}
                              title="Delete product"
                              className="min-w-[40px] min-h-[40px] rounded-full"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-hk-surface2/35">
                          <td colSpan={6} className="px-4 py-3.5 border-t border-hk-border/50">
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between">
                                <h4 className="text-xs font-bold text-hk-text uppercase tracking-wider flex items-center gap-1.5">
                                  <Layers className="w-4 h-4 text-hk-primary" />
                                  <span>{t.inventory.batchDetails}</span>
                                </h4>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => handleOpenAddBatch(product.id)}
                                  className="text-xs rounded-full"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>{t.inventory.addBatch}</span>
                                </Button>
                              </div>

                              {productBatches.length === 0 ? (
                                <p className="text-xs text-hk-muted italic py-2">
                                  {lang === 'bn' ? 'কোনো সক্রিয় ব্যাচ নেই' : 'No active batches available'}
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                  {productBatches.map((batch) => {
                                    const daysRem = daysUntilExpiry(batch.expiryDate)
                                    const risk = getExpiryRisk(daysRem)
                                    return (
                                      <div
                                        key={batch.id}
                                        className="p-3 rounded-hk-md bg-hk-surface border border-hk-border flex items-center justify-between"
                                      >
                                        <div>
                                          <span className="text-sm font-bold text-hk-text block">
                                            {formatNum(batch.quantity)} {product.unit}
                                          </span>
                                          <span className="text-xs text-hk-muted flex items-center gap-1 mt-0.5">
                                            <Calendar className="w-3 h-3" />
                                            <span>{batch.expiryDate}</span>
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-2">
                                          <Badge className={getRiskBadgeColor(risk)}>
                                            {daysRem < 0
                                              ? t.expiry.expired
                                              : `${formatNum(daysRem)} ${lang === 'bn' ? 'দিন' : 'd'}`}
                                          </Badge>
                                          <button
                                            type="button"
                                            onClick={() => deleteBatch(batch.id)}
                                            className="text-hk-muted hover:text-hk-danger p-1 transition-colors"
                                            title="Delete batch"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        isOpen={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct || editingBackendItem ? t.inventory.editProduct : t.inventory.addProduct}
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-hk-text mb-1">
              {t.inventory.productName} *
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. চিনি (Sugar)"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-sm text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-hk-text mb-1">
                {t.inventory.category}
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as ProductCategory)}
                className="w-full min-h-[44px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-sm text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
              >
                {CATEGORY_LIST.map((cat) => (
                  <option key={cat} value={cat}>
                    {t.categories[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-hk-text mb-1">
                {t.inventory.unit}
              </label>
              <select
                value={formUnit}
                onChange={(e) => setFormUnit(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-sm text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
              >
                <option value="kg">{t.units.kg}</option>
                <option value="g">{t.units.g}</option>
                <option value="litre">{t.units.liter}</option>
                <option value="packet">{t.units.pack}</option>
                <option value="piece">{t.units.piece}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-hk-text mb-1">
                {t.inventory.costPrice} (৳) *
              </label>
              <input
                type="number"
                required
                min="0"
                value={formCostPrice}
                onChange={(e) => setFormCostPrice(Number(e.target.value))}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-sm text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-hk-text mb-1">
                {t.inventory.sellingPrice} (৳) *
              </label>
              <input
                type="number"
                required
                min="0"
                value={formSellingPrice}
                onChange={(e) => setFormSellingPrice(Number(e.target.value))}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-sm text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
              />
            </div>
          </div>

          {!editingProduct && !editingBackendItem && (
            <div className="p-3.5 rounded-hk-md bg-hk-surface2/55 border border-hk-border space-y-3">
              <span className="text-xs font-bold text-hk-primary block">
                {lang === 'bn' ? 'প্রাথমিক স্টক ও মেয়াদ (ঐচ্ছিক)' : 'Initial Batch & Expiry (Optional)'}
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-hk-muted mb-1">
                    {t.inventory.quantity}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formInitialBatchQty}
                    onChange={(e) => setFormInitialBatchQty(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-sm text-hk-text"
                  />
                </div>
                <div>
                  <label className="block text-xs text-hk-muted mb-1">
                    {t.inventory.expiryDate}
                  </label>
                  <input
                    type="date"
                    value={formInitialExpiry}
                    onChange={(e) => setFormInitialExpiry(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-sm text-hk-text"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setProductModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary" loading={savingAction}>
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Batch Modal */}
      <Modal
        isOpen={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title={t.inventory.addBatch}
      >
        <form onSubmit={handleSaveBatch} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-hk-text mb-1">
              {t.inventory.quantity} *
            </label>
            <input
              type="number"
              required
              min="1"
              value={batchQty}
              onChange={(e) => setBatchQty(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-sm text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-hk-text mb-1">
              {t.inventory.expiryDate} *
            </label>
            <input
              type="date"
              required
              value={batchExpiry}
              onChange={(e) => setBatchExpiry(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-sm text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setBatchModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary" loading={savingAction}>
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title={t.inventory.confirmDelete}
      >
        <div className="space-y-4">
          <p className="text-sm text-hk-muted">{t.inventory.deleteWarning}</p>

          <div className="flex items-center justify-end gap-3">
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button variant="danger" onClick={handleDeleteProduct}>
              {t.common.delete}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
