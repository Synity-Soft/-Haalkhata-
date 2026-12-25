import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
  MapPin,
  Package,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Store,
  ThermometerSnowflake,
  Truck,
  Wallet,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useLang } from '@/i18n'
import {
  api,
  type ColdStartRecommendationsResponse,
  type StarterAssortmentApplyResponse,
} from '@/lib/api'
import { getEditableBudgetHint, validateBdtDecimal } from '@/lib/coldStart'
import {
  createRetuneTracker,
  executeManualOnboardingSkip,
  executeStarterApplySubmission,
  formatPoishaAsBdtString,
  getLocalTodayIsoDate,
  isEligibleForStarterFlow,
  isRecommendationStaleForInputs,
  normalizeStarterSubcategory,
  partitionStarterItemsBySubcategory,
  resolveBranchBudgetInput,
  resolveBranchSwitchState,
  selectInitialStarterProductIds,
  toggleStarterSkuSelection,
  validateAndBuildStarterApplyPayload,
  validateRecommendationInputs,
  validateStarterApplyResponse,
  withReceivedQtyOverride,
  type StarterItemEditableOverride,
} from '@/lib/starterUi'
import { toBengaliDigits } from '@/lib/bn'
import { Badge, Button, Card, ProductIcon } from '@/components/ui'

export default function OnboardingStarter() {
  const { user, completeOnboarding, syncOnboardingFromApply } = useAuth()
  const { currentShop, selectShopId } = useShopContext()
  const { lang } = useLang()
  const navigate = useNavigate()

  const authorizedBranches = user?.branches || []
  const initialBranch = useMemo(() => {
    if (authorizedBranches.length === 0) return undefined
    const matchedCurrent = authorizedBranches.find(
      (b) => (b.outlet_id || b.id) === currentShop?.id
    )
    if (matchedCurrent) return matchedCurrent
    return authorizedBranches.find((b) => b.is_primary) || authorizedBranches[0]
  }, [authorizedBranches, currentShop?.id])

  const [selectedOutletId, setSelectedOutletId] = useState<string>(
    () => initialBranch?.outlet_id || initialBranch?.id || ''
  )

  useEffect(() => {
    if (!selectedOutletId && initialBranch) {
      setSelectedOutletId(initialBranch.outlet_id || initialBranch.id)
    }
  }, [selectedOutletId, initialBranch])

  const activeBranch = useMemo(() => {
    return (
      authorizedBranches.find((b) => (b.outlet_id || b.id) === selectedOutletId) ||
      initialBranch
    )
  }, [authorizedBranches, selectedOutletId, initialBranch])

  const effectiveOutletId = activeBranch?.outlet_id || activeBranch?.id || ''
  const budgetHint = useMemo(
    () => getEditableBudgetHint(activeBranch?.business_size),
    [activeBranch?.business_size]
  )

  const [budgetInputBdt, setBudgetInputBdt] = useState<string>(() =>
    resolveBranchBudgetInput(activeBranch)
  )
  const [baseCoverageDays, setBaseCoverageDays] = useState<number>(5)
  const [budgetConfirmed, setBudgetConfirmed] = useState<boolean>(false)
  const hydratedOutletBudgetRef = useRef<string | null>(effectiveOutletId || null)

  useEffect(() => {
    if (effectiveOutletId && hydratedOutletBudgetRef.current !== effectiveOutletId) {
      hydratedOutletBudgetRef.current = effectiveOutletId
      setBudgetInputBdt(resolveBranchBudgetInput(activeBranch))
      setBudgetConfirmed(false)
    }
  }, [effectiveOutletId, activeBranch])

  const retuneTrackerRef = useRef(createRetuneTracker())
  const [recommendation, setRecommendation] =
    useState<ColdStartRecommendationsResponse | null>(null)
  const [applyEligible, setApplyEligible] = useState<boolean>(false)
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(false)
  const [recError, setRecError] = useState<string | null>(null)

  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([])
  const [overridesByProductId, setOverridesByProductId] = useState<
    Record<string, StarterItemEditableOverride>
  >({})
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null)
  const [confirmStockReceived, setConfirmStockReceived] = useState<boolean>(false)
  const [manualReviewOpen, setManualReviewOpen] = useState<boolean>(false)

  const [isApplying, setIsApplying] = useState<boolean>(false)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [profileSyncWarning, setProfileSyncWarning] = useState<string | null>(null)
  const [applyResponse, setApplyResponse] =
    useState<StarterAssortmentApplyResponse | null>(null)

  const [isSkipping, setIsSkipping] = useState<boolean>(false)
  const [skipError, setSkipError] = useState<string | null>(null)

  const todayIso = getLocalTodayIsoDate()

  const { invalidSubcategoryItems } = useMemo(() => {
    if (!recommendation) {
      return { selectableItems: [], invalidSubcategoryItems: [] }
    }
    return partitionStarterItemsBySubcategory(recommendation.items)
  }, [recommendation])

  const selectedAllocatedPoisha = useMemo(() => {
    if (!recommendation) return 0
    const selectedSet = new Set(selectedProductIds)
    return recommendation.items
      .filter((it) => selectedSet.has(it.product_id))
      .reduce((acc, it) => acc + it.estimated_total_cost_poisha, 0)
  }, [recommendation, selectedProductIds])

  const currentPolicyAWarnings = useMemo(() => {
    if (!recommendation) return []
    const selectedSet = new Set(selectedProductIds)
    const warnings: string[] = []
    for (const item of recommendation.items) {
      if (!selectedSet.has(item.product_id)) continue
      const ov = overridesByProductId[item.product_id]
      if (ov?.sellingPriceBdt && ov.sellingPriceBdt.trim() !== '') {
        const sellCheck = validateBdtDecimal(ov.sellingPriceBdt)
        if (
          sellCheck.valid &&
          sellCheck.poisha !== undefined &&
          sellCheck.poisha < item.estimated_unit_cost_poisha
        ) {
          warnings.push(
            `${item.product_name}: selling price (৳${formatPoishaAsBdtString(sellCheck.poisha)}) is below estimated purchase cost (৳${formatPoishaAsBdtString(item.estimated_unit_cost_poisha)}).`
          )
        }
      }
    }
    return warnings
  }, [recommendation, selectedProductIds, overridesByProductId])

  // Hard guard: Existing Shopkeepers must NEVER view or apply synthetic cold-start recommendations
  if (!isEligibleForStarterFlow(user)) {
    return (
      <div className="max-w-2xl mx-auto py-6">
        <Card className="p-6 border-2 border-amber-400/70 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-950/50 text-amber-700 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <Badge variant="warning">
                {lang === 'bn' ? 'বিদ্যমান দোকান সুরক্ষা' : 'Existing Shop Protection'}
              </Badge>
              <h1 className="text-lg font-extrabold mt-1">
                {lang === 'bn'
                  ? 'স্মার্ট শপ স্টার্টার শুধুমাত্র নতুন দোকানের জন্য'
                  : 'Smart Shop Starter is for New Shopkeepers Only'}
              </h1>
            </div>
          </div>
          <p className="text-sm text-text-secondary leading-relaxed">
            {lang === 'bn'
              ? 'আপনার অ্যাকাউন্টটি বিদ্যমান দোকান হিসেবে নিবন্ধিত। প্রকৃত ইনভেন্টরি ও বিক্রি সুরক্ষিত রাখতে সিন্থেটিক স্টার্টার সুপারিশ এখানে চালু করা হয়নি।'
              : 'Your account is registered as an Existing Shopkeeper. To protect your real inventory and sales history, synthetic cold-start starter recommendations are disabled for existing shops.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button onClick={() => navigate('/onboarding/existing')} variant="primary">
              {lang === 'bn' ? 'বিদ্যমান দোকান অনবোর্ডিংয়ে যান' : 'Go to Existing Shop Onboarding'}
            </Button>
            <Button onClick={() => navigate('/inventory')} variant="outline">
              {lang === 'bn' ? 'ইনভেন্টরি দেখুন' : 'Open Inventory'}
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  // Prevent accidental duplicate starter runs once onboarding is authoritatively completed
  if (
    user?.onboarding_completed === true &&
    user?.onboarding_status === 'completed' &&
    !applyResponse
  ) {
    return (
      <div className="max-w-2xl mx-auto py-6">
        <Card className="p-6 border-2 border-emerald-400/60 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <Badge variant="success">
                {lang === 'bn' ? 'অনবোর্ডিং সম্পন্ন হয়েছে' : 'Onboarding Completed'}
              </Badge>
              <h1 className="text-lg font-extrabold mt-1">
                {lang === 'bn'
                  ? 'আপনার দোকানের প্রাথমিক সেটআপ ইতোমধ্যে সম্পন্ন হয়েছে'
                  : 'Your Smart Shop Starter Setup is Already Completed'}
              </h1>
            </div>
          </div>
          <p className="text-sm text-text-secondary leading-relaxed">
            {lang === 'bn'
              ? 'ডুপ্লিকেট স্টার্টার পণ্য বা ব্যাচ তৈরি হওয়া এড়াতে পুনরায় প্রয়োগ বন্ধ রাখা হয়েছে। আপনি ইনভেন্টরি থেকে সরাসরি পণ্য ও স্টক পরিচালনা করতে পারেন।'
              : 'Re-applying starter recommendations is disabled after onboarding completion to prevent duplicate entries. Manage products and opening batches directly in Inventory.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button onClick={() => navigate('/inventory')} variant="primary" className="gap-2">
              <Package className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ইনভেন্টরি খুলুন' : 'Open Inventory'}</span>
            </Button>
            <Button onClick={() => navigate('/')} variant="outline">
              {lang === 'bn' ? 'ড্যাশবোর্ডে যান' : 'Go to Dashboard'}
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  const handleBranchSelect = (nextId: string) => {
    const switched = resolveBranchSwitchState(
      authorizedBranches,
      nextId,
      retuneTrackerRef.current
    )
    hydratedOutletBudgetRef.current = nextId || null
    setSelectedOutletId(switched.selectedOutletId)
    selectShopId(nextId)
    setBudgetInputBdt(switched.budgetInputBdt)
    setBudgetConfirmed(switched.budgetConfirmed)
    setIsLoadingRecs(switched.isLoadingRecs)
    setRecommendation(null)
    setApplyEligible(false)
    setApplyResponse(null)
    setProfileSyncWarning(null)
    setSelectedProductIds([])
    setOverridesByProductId({})
    setConfirmStockReceived(false)
    setRecError(null)
    setApplyError(null)
    setSelectionNotice(null)
  }

  const handleGenerateRecommendations = async () => {
    setRecError(null)
    setApplyError(null)
    setSelectionNotice(null)

    if (!effectiveOutletId.trim()) {
      setRecError(
        lang === 'bn'
          ? 'কোনো অনুমোদিত দোকান শাখা পাওয়া যায়নি।'
          : 'No authorized outlet branch found.'
      )
      return
    }

    const inputValidation = validateRecommendationInputs({
      budgetBdt: budgetInputBdt,
      budgetConfirmed,
      baseCoverageDays,
    })
    if (!inputValidation.valid) {
      setRecError(inputValidation.error || 'Invalid budget or coverage inputs.')
      return
    }

    // Immediately invalidate previous snapshot eligibility and old idempotency state on retune start
    const seq = retuneTrackerRef.current.beginRetune()
    setRecommendation(null)
    setApplyEligible(false)
    setApplyResponse(null)
    setSelectedProductIds([])
    setOverridesByProductId({})
    setConfirmStockReceived(false)
    setIsLoadingRecs(retuneTrackerRef.current.getState().isLoading)

    try {
      const res = await api.coldStartRecommendations(effectiveOutletId, {
        budget_confirmed: true,
        initial_product_budget_bdt: inputValidation.normalizedBudgetBdt,
        base_coverage_days: inputValidation.coverageDays,
        area_type: activeBranch?.area_type ?? null,
        business_size: activeBranch?.business_size ?? null,
        has_refrigeration: activeBranch?.has_refrigeration ?? false,
        zone_id: activeBranch?.zone_id ?? null,
        neighbourhood: activeBranch?.neighbourhood ?? null,
      })

      const completed = retuneTrackerRef.current.completeRetune(seq, res)
      setIsLoadingRecs(completed.state.isLoading)
      if (!completed.accepted) {
        return
      }

      setRecommendation(res)
      setApplyEligible(true)
      setSelectedProductIds(selectInitialStarterProductIds(res.items))
      setOverridesByProductId({})
      setConfirmStockReceived(false)
    } catch (err: any) {
      const failed = retuneTrackerRef.current.failRetune(seq)
      setIsLoadingRecs(failed.state.isLoading)
      if (!failed.accepted) {
        return
      }
      setRecError(
        err?.detail ||
          err?.message ||
          (lang === 'bn'
            ? 'স্টার্টার সুপারিশ লোড করা যায়নি। পুনরায় চেষ্টা করুন।'
            : 'Could not generate starter recommendations.')
      )
    } finally {
      setIsLoadingRecs(retuneTrackerRef.current.getState().isLoading)
    }
  }

  const handleToggleItem = (productId: string) => {
    if (!recommendation) return
    setApplyError(null)
    const next = toggleStarterSkuSelection(
      selectedProductIds,
      productId,
      recommendation.items
    )
    setSelectedProductIds(next.selectedIds)
    if (next.error) {
      setSelectionNotice(next.error)
    } else if (next.replacedProductId) {
      const replacedItem = recommendation.items.find(
        (it) => it.product_id === next.replacedProductId
      )
      const chosenItem = recommendation.items.find((it) => it.product_id === productId)
      setSelectionNotice(
        lang === 'bn'
          ? `একই উপ-ক্যাটাগরিতে ('${normalizeStarterSubcategory(chosenItem?.subcategory).label}') সর্বোচ্চ ১টি পণ্য রাখা যায় — '${replacedItem?.product_name_bn || replacedItem?.product_name}' পরিবর্তন করে '${chosenItem?.product_name_bn || chosenItem?.product_name}' নির্বাচিত হয়েছে।`
          : `Max 1 SKU per subcategory ('${normalizeStarterSubcategory(chosenItem?.subcategory).label}'): replaced '${replacedItem?.product_name}' with '${chosenItem?.product_name}'.`
      )
    } else {
      setSelectionNotice(null)
    }
  }

  const updateItemOverride = (
    productId: string,
    patch: Partial<StarterItemEditableOverride>
  ) => {
    setApplyError(null)
    setOverridesByProductId((prev) => ({
      ...prev,
      [productId]: {
        ...prev[productId],
        ...patch,
      },
    }))
  }

  const handleApplyStarterAssortment = async () => {
    setApplyError(null)
    setProfileSyncWarning(null)
    if (!recommendation) return

    const built = validateAndBuildStarterApplyPayload({
      recommendation,
      applyEligible,
      outletId: effectiveOutletId,
      activeBudgetBdt: budgetInputBdt,
      activeCoverageDays: baseCoverageDays,
      selectedProductIds,
      overridesByProductId,
      confirmStockReceived,
      idempotencyState: retuneTrackerRef.current.getState().idempotencyState,
      todayIso,
    })

    if (!built.valid || !built.request || !built.nextIdempotencyState) {
      setApplyError(built.error || 'Please review your starter assortment selections.')
      return
    }

    // Store frozen payload idempotency state before sending so identical retries reuse the same key
    retuneTrackerRef.current.setIdempotencyState(built.nextIdempotencyState)
    setIsApplying(true)

    try {
      const outcome = await executeStarterApplySubmission({
        applyApiFn: () =>
          api.applyStarterAssortment(effectiveOutletId, built.request!),
        syncOnboardingFn: syncOnboardingFromApply,
      })

      if (!outcome.applySucceeded || !outcome.applyResponse) {
        setApplyError(
          outcome.applyError ||
            (lang === 'bn'
              ? 'স্টার্টার তালিকা সংরক্ষণ করা যায়নি।'
              : 'Failed to apply starter assortment.')
        )
        return
      }

      setApplyResponse(outcome.applyResponse)
      setProfileSyncWarning(outcome.profileSyncWarning)
      window.dispatchEvent(new Event('haalkhata:data-updated'))
    } finally {
      setIsApplying(false)
    }
  }

  const handleManualSkip = async (targetPath: '/inventory' | '/') => {
    setSkipError(null)
    setIsSkipping(true)
    try {
      const res = await executeManualOnboardingSkip({
        completeOnboardingFn: completeOnboarding,
      })
      if (!res.success) {
        setSkipError(
          res.error ||
            (lang === 'bn'
              ? 'অনবোর্ডিং সম্পন্ন করা যায়নি। সার্ভার সংযোগ পরীক্ষা করুন।'
              : 'Could not mark onboarding complete on server.')
        )
        return
      }
      navigate(targetPath)
    } finally {
      setIsSkipping(false)
    }
  }

  const isPreviewStale =
    recommendation !== null &&
    isRecommendationStaleForInputs(recommendation, {
      activeBudgetBdt: budgetInputBdt,
      activeCoverageDays: baseCoverageDays,
      activeOutletId: effectiveOutletId,
    })

  // State 4: Applied Confirmation Summary (only shown after authoritative apply validation)
  if (applyResponse && validateStarterApplyResponse(applyResponse).valid) {
    return (
      <div className="max-w-4xl mx-auto space-y-5 py-4">
        <Card className="p-6 border-2 border-emerald-500/70 bg-gradient-to-br from-emerald-50/70 to-white dark:from-emerald-950/25 dark:to-card space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="success">
                    {lang === 'bn' ? 'স্টার্টার তালিকা সংরক্ষিত' : 'Starter Assortment Applied'}
                  </Badge>
                  {applyResponse.idempotent_replay && (
                    <Badge variant="info">Idempotent Replay</Badge>
                  )}
                </div>
                <h1 className="text-xl font-extrabold mt-1">
                  {lang === 'bn'
                    ? 'আপনার দোকানের প্রাথমিক পণ্য ক্যাটালগ প্রস্তুত!'
                    : 'Your Starter Product Catalog is Ready!'}
                </h1>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-white/80 dark:bg-black/30 border border-border">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'নতুন যুক্ত পণ্য' : 'Products Added'}
              </div>
              <div className="text-lg font-black text-emerald-700 dark:text-emerald-400">
                {applyResponse.created_products_count}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-black/30 border border-border">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'বিদ্যমান স্কিপ' : 'Existing Skipped'}
              </div>
              <div className="text-lg font-black">{applyResponse.existing_products_skipped_count}</div>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-black/30 border border-border">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'তৈরি ব্যাচ' : 'Batches Created'}
              </div>
              <div className="text-lg font-black">{applyResponse.created_batches_count}</div>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-black/30 border border-border">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'নিশ্চিত বাজেট' : 'Confirmed Budget'}
              </div>
              <div className="text-lg font-black">
                ৳{applyResponse.confirmed_initial_budget_bdt.toLocaleString('en-US')}
              </div>
            </div>
          </div>

          {applyResponse.created_batches_count === 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 text-xs text-brand-brown/90 dark:text-brand-cream/90">
              {lang === 'bn'
                ? 'পণ্য ক্যাটালগ ০ স্টক ও ০ ঐতিহাসিক চাহিদা দিয়ে তৈরি হয়েছে। প্রকৃতপক্ষে পণ্য ক্রয় ও গ্রহণ করার পর ইনভেন্টরি পাতা থেকে ব্যাচ ও মেয়াদ যোগ করুন।'
                : 'Catalog items were added with 0 available stock and average_daily_demand = 0.0 (no fake stock or sales fabricated). Add batches in Inventory once stock is physically received.'}
            </div>
          )}

          {applyResponse.warnings.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 space-y-1 text-xs">
              <div className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                <span>{lang === 'bn' ? 'মূল্য ও স্টক সতর্কতা' : 'Warnings'}</span>
              </div>
              {applyResponse.warnings.map((w, idx) => (
                <p key={idx} className="text-text-secondary">
                  • {w}
                </p>
              ))}
            </div>
          )}

          {profileSyncWarning && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{profileSyncWarning}</span>
            </div>
          )}

          <div className="overflow-x-auto border border-border rounded-xl bg-white/70 dark:bg-black/20">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-text-secondary">
                  <th className="py-2 px-3">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'পরামর্শকৃত পরিমাণ' : 'Recommended Qty'}</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'ক্রয় মূল্য' : 'Unit Cost'}</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'বিক্রয় মূল্য' : 'Selling Price'}</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'বর্তমান স্টক' : 'Stock'}</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'ব্যাচ আইডি' : 'Batch'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {applyResponse.items.map((row) => (
                  <tr key={row.product_id}>
                    <td className="py-2 px-3 font-semibold">{row.product_name}</td>
                    <td className="py-2 px-3">{row.recommended_qty}</td>
                    <td className="py-2 px-3">৳{row.unit_cost_bdt.toFixed(2)}</td>
                    <td className="py-2 px-3">৳{row.selling_price_bdt.toFixed(2)}</td>
                    <td className="py-2 px-3 font-bold">{row.available_stock}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{row.batch_id || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button onClick={() => navigate('/inventory')} variant="primary" className="gap-2">
              <Package className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ইনভেন্টরিতে যান' : 'Open Inventory'}</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
            <Button onClick={() => navigate('/')} variant="outline">
              {lang === 'bn' ? 'ড্যাশবোর্ডে যান' : 'Go to Dashboard'}
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 py-4">
      {/* Profile & Budget Confirmation Card */}
      <Card className="p-5 sm:p-6 border-2 border-emerald-400/60 bg-gradient-to-br from-emerald-50/60 to-white dark:from-emerald-950/25 dark:to-card space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <Badge variant="info">
                {lang === 'bn'
                  ? 'নতুন দোকানদার — স্মার্ট শপ স্টার্টার'
                  : 'New Shopkeeper — Smart Shop Starter'}
              </Badge>
              <h1 className="text-xl sm:text-2xl font-extrabold text-brand-brown dark:text-brand-cream mt-1">
                {lang === 'bn'
                  ? `স্বাগতম, ${user?.shopName || 'নতুন মুদি দোকান'}!`
                  : `Welcome, ${user?.shopName || 'New Grocery Shop'}!`}
              </h1>
            </div>
          </div>

          {authorizedBranches.length > 1 && (
            <div className="min-w-[200px]">
              <label className="block text-[11px] font-bold text-text-secondary mb-1">
                {lang === 'bn' ? 'শাখা নির্বাচন করুন' : 'Target Branch'}
              </label>
              <select
                value={effectiveOutletId}
                onChange={(e) => handleBranchSelect(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-border bg-input text-xs font-bold"
              >
                {authorizedBranches.map((b) => (
                  <option key={b.outlet_id || b.id} value={b.outlet_id || b.id}>
                    {b.outlet_name || b.name} ({b.outlet_id || b.id})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Saved Location (Geographic Context Only) & Market Environment Profile */}
        {activeBranch && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-white/85 dark:bg-black/30 border border-border text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-brand-orange shrink-0 mt-0.5" />
              <div>
                <div className="text-text-secondary">
                  {lang === 'bn'
                    ? 'ঢাকা জোন (ভৌগোলিক তথ্য মাত্র)'
                    : 'Dhaka Pilot Zone (Geographic Context Only)'}
                </div>
                <div className="font-bold text-text">
                  {activeBranch.zone_id
                    ? `${activeBranch.zone_id} — ${activeBranch.zone_name}`
                    : activeBranch.district}
                </div>
                {activeBranch.neighbourhood && (
                  <div className="text-text-secondary mt-0.5">{activeBranch.neighbourhood}</div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'বাজারের পরিবেশ ও দোকানের আকার' : 'Market Type & Shop Scale'}
              </div>
              <div className="font-bold text-text">
                {activeBranch.area_type || 'Mixed-income urban neighbourhoods'}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {activeBranch.business_size && (
                  <Badge variant="info">{activeBranch.business_size}</Badge>
                )}
                <span className="inline-flex items-center gap-1 text-text-secondary">
                  <ThermometerSnowflake className="w-3.5 h-3.5 text-sky-600" />
                  {activeBranch.has_refrigeration
                    ? lang === 'bn'
                      ? 'ফ্রিজ আছে'
                      : 'Refrigeration: Yes'
                    : lang === 'bn'
                    ? 'ফ্রিজ নেই'
                    : 'Refrigeration: No'}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Store className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-text-secondary">
                  {lang === 'bn' ? 'বেঞ্চমার্ক উৎস' : 'Benchmark Window'}
                </div>
                <div className="font-bold text-text">DataSets/sales.csv (365d)</div>
                <div className="text-[11px] text-text-secondary">2025-11-16 .. 2026-11-15</div>
              </div>
            </div>
          </div>
        )}

        {/* Step 1 Controls: Explicit Budget & Coverage (3–14 days, default 5) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-white/90 dark:bg-black/35 border border-emerald-200 dark:border-emerald-900/50">
          <div className="space-y-2">
            <label className="block text-xs font-bold text-text flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-emerald-600" />
              <span>
                {lang === 'bn'
                  ? 'প্রাথমিক পণ্য ক্রয় বাজেট (৳ BDT)'
                  : 'Initial Product Purchasing Budget (BDT)'}{' '}
                <span className="text-red-500">*</span>
              </span>
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={budgetInputBdt}
              onChange={(e) => setBudgetInputBdt(e.target.value)}
              placeholder={
                budgetHint.suggestedBudgetBdt
                  ? `${lang === 'bn' ? 'পরামর্শ' : 'Suggested'}: ${budgetHint.suggestedBudgetBdt}`
                  : 'e.g. 30000'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-400/70 bg-white dark:bg-black/40 text-sm font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
            {budgetHint.suggestedBudgetBdt && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-text-secondary">
                <span>
                  {lang === 'bn'
                    ? `${budgetHint.businessSize} দোকানের ৫ দিনের পরামর্শকৃত পুঁজি:`
                    : `Editable 5-day suggestion (${budgetHint.businessSize}):`}
                </span>
                <button
                  type="button"
                  onClick={() => setBudgetInputBdt(String(budgetHint.suggestedBudgetBdt))}
                  className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 font-bold hover:brightness-95"
                >
                  ৳{toBengaliDigits(budgetHint.suggestedBudgetBdt.toLocaleString('en-US'))} ({lang === 'bn' ? 'বসান' : 'Use'})
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-text">
              {lang === 'bn'
                ? 'প্রাথমিক কভারেজ দিন (৩–১৪ দিন, ডিফল্ট ৫ দিন)'
                : 'Base Stock Coverage Horizon (3–14 days, default 5)'}
            </label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={3}
                max={14}
                step={1}
                value={baseCoverageDays}
                onChange={(e) => setBaseCoverageDays(Number(e.target.value))}
                className="w-28 px-3 py-2.5 rounded-xl border border-border bg-white dark:bg-black/40 text-sm font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
              <div className="flex gap-1.5 flex-wrap">
                {[3, 5, 7, 10, 14].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setBaseCoverageDays(d)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      baseCoverageDays === d
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-background border-border text-text-secondary hover:text-text'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-text-secondary">
              {lang === 'bn'
                ? 'পচনশীল পণ্যের ক্ষেত্রে মেয়াদের অর্ধেকের (<50%) কঠোর সীমা স্বয়ংক্রিয়ভাবে প্রয়োগ হবে।'
                : 'Perishable items automatically stay strictly below half of their known shelf life.'}
            </p>
          </div>
        </div>

        {/* Mandatory Purchasing-Budget Scope Confirmation (D4 / L9) */}
        <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-amber-300/80 bg-amber-50/70 dark:bg-amber-950/30 cursor-pointer text-xs">
          <input
            type="checkbox"
            checked={budgetConfirmed}
            onChange={(e) => setBudgetConfirmed(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
          />
          <span className="leading-relaxed text-brand-brown dark:text-brand-cream">
            <strong>
              {lang === 'bn'
                ? 'আমি নিশ্চিত করছি যে উপরের বাজেটটি শুধুমাত্র দোকানের প্রাথমিক মুদি পণ্য ক্রয়ের পুঁজি:'
                : 'I confirm this is my initial grocery product purchasing budget:'}
            </strong>{' '}
            {lang === 'bn'
              ? 'এতে দোকান ভাড়া, অ্যাডভান্স, শেলফ/ফ্রিজ কেনা বা রিজার্ভ খরচ অন্তর্ভুক্ত নয়।'
              : 'Covers opening grocery merchandise cost only and does NOT represent total startup cost (excludes rent, fixtures, refrigeration hardware, and reserve cash).'}
          </span>
        </label>

        {recError && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-red-700 dark:text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{recError}</span>
          </div>
        )}

        {skipError && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-red-700 dark:text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{skipError}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <Button
            onClick={handleGenerateRecommendations}
            loading={isLoadingRecs}
            disabled={isLoadingRecs || isApplying}
            variant="primary"
            className="gap-2 font-bold"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingRecs ? 'animate-spin' : ''}`} />
            <span>
              {recommendation
                ? lang === 'bn'
                  ? 'নতুন বাজেট/দিন দিয়ে পুনরায় সুপারিশ তৈরি করুন'
                  : 'Regenerate Recommendations'
                : lang === 'bn'
                ? 'স্মার্ট স্টার্টার সুপারিশ তৈরি করুন'
                : 'Generate Starter Recommendations'}
            </span>
          </Button>

          <div className="flex items-center gap-3 flex-wrap text-xs">
            <button
              type="button"
              disabled={isSkipping || isApplying}
              onClick={() => handleManualSkip('/inventory')}
              className="font-bold text-text-secondary hover:text-text underline disabled:opacity-50"
            >
              {lang === 'bn'
                ? 'স্টার্টার ছাড়াই ম্যানুয়ালি ইনভেন্টরি শুরু করুন'
                : 'Skip Starter & Open Manual Inventory'}
            </button>
          </div>
        </div>
      </Card>

      {/* State 3: Recommendation Preview & Assortment Application */}
      {recommendation && (
        <div className="space-y-5">
          {isPreviewStale && (
            <div className="p-4 rounded-2xl bg-amber-100/80 dark:bg-amber-950/50 border-2 border-amber-400 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200">
              <AlertTriangle className="w-5 h-5 shrink-0 text-amber-700 mt-0.5" />
              <div className="space-y-1">
                <div className="font-extrabold">
                  {lang === 'bn'
                    ? 'বাজেট বা কভারেজ পরিবর্তিত হয়েছে — নতুন স্ন্যাপশট প্রয়োজন'
                    : 'Inputs Changed — Previous Snapshot Marked Stale'}
                </div>
                <p>
                  {lang === 'bn'
                    ? 'উপরে পরিবর্তিত বাজেট বা কভারেজ অনুযায়ী নতুন সুপারিশ তৈরি না করা পর্যন্ত এই তালিকা সংরক্ষণ (Apply) বন্ধ রাখা হয়েছে।'
                    : 'Budget or coverage days changed relative to this snapshot. Click "Regenerate Recommendations" above to issue a fresh snapshot before applying.'}
                </p>
              </div>
            </div>
          )}

          {/* Synthetic Provenance & Matching Transparency Card */}
          <Card className="p-4 sm:p-5 space-y-3 bg-sky-50/50 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-900/50">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-sky-700" />
                <span className="text-xs font-extrabold text-text">
                  {lang === 'bn'
                    ? 'সিন্থেটিক বেঞ্চমার্ক কোহর্ট ও স্বচ্ছতা তথ্য'
                    : 'Synthetic Benchmark Cohort & Provenance'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge variant="info">{recommendation.matching_profile.cohort_tier}</Badge>
                <Badge variant="warning">
                  {recommendation.matching_profile.cohort_confidence}
                </Badge>
                <Badge variant="cream">
                  N = {recommendation.matching_profile.cohort_outlet_count}
                </Badge>
              </div>
            </div>

            <p className="text-xs text-text-secondary leading-relaxed">
              {recommendation.provenance_notice}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-text-secondary">
              <div>
                <span className="block font-semibold text-text">Snapshot ID</span>
                <span className="font-mono">{recommendation.snapshot_id}</span>
              </div>
              <div>
                <span className="block font-semibold text-text">Scale Ratio</span>
                <span>{recommendation.matching_profile.scale_ratio.toFixed(2)}×</span>
              </div>
              <div>
                <span className="block font-semibold text-text">Seasonal Uplift</span>
                <span>{recommendation.seasonal_uplift_applied ? 'Enabled' : 'Disabled (L11)'}</span>
              </div>
              <div>
                <span className="block font-semibold text-text">Expires At</span>
                <span>{new Date(recommendation.snapshot_expires_at).toLocaleString()}</span>
              </div>
            </div>

            {recommendation.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 space-y-1 text-xs">
                {recommendation.warnings.map((w, idx) => (
                  <p key={idx} className="text-amber-900 dark:text-amber-200">
                    • {w}
                  </p>
                ))}
              </div>
            )}
          </Card>

          {/* Budget Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="p-3.5">
              <div className="text-[11px] text-text-secondary">
                {lang === 'bn' ? 'নিশ্চিত বাজেট' : 'Confirmed Budget'}
              </div>
              <div className="text-lg font-black text-emerald-700 dark:text-emerald-400">
                ৳{recommendation.budget_summary.initial_product_budget_bdt.toLocaleString('en-US')}
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] text-text-secondary">
                {lang === 'bn' ? 'নির্বাচিত ক্রয় ব্যয়' : 'Selected Total Cost'}
              </div>
              <div className="text-lg font-black">
                ৳{formatPoishaAsBdtString(selectedAllocatedPoisha)}
              </div>
              <div className="text-[10px] text-text-secondary">
                {selectedProductIds.length} / {recommendation.items.length} SKUs
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] text-text-secondary">
                {lang === 'bn' ? 'প্রয়োগকৃত কভারেজ' : 'Coverage Applied'}
              </div>
              <div className="text-lg font-black">
                {recommendation.budget_summary.coverage_days_applied}{' '}
                <span className="text-xs font-semibold">
                  / {recommendation.budget_summary.base_coverage_days}d
                </span>
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] text-text-secondary">
                {lang === 'bn' ? 'বাজেট পর্যাপ্ততা' : 'Budget Adequacy'}
              </div>
              <Badge
                variant={
                  recommendation.budget_summary.budget_adequacy === 'ADEQUATE'
                    ? 'success'
                    : 'warning'
                }
                className="mt-1"
              >
                {recommendation.budget_summary.budget_adequacy}
              </Badge>
            </Card>
          </div>

          {invalidSubcategoryItems.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {lang === 'bn'
                  ? `${invalidSubcategoryItems.length}টি পণ্যের সঠিক উপ-ক্যাটাগরি তথ্য না থাকায় নিরাপত্তার কারণে সেগুলোর নির্বাচন বন্ধ রাখা হয়েছে।`
                  : `${invalidSubcategoryItems.length} item(s) lack valid subcategory metadata and are disabled from selection by safety policy.`}
              </span>
            </div>
          )}

          {selectionNotice && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/35 border border-blue-200 text-xs text-blue-900 dark:text-blue-200 flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>{selectionNotice}</span>
            </div>
          )}

          {/* Recommended Assortment Table (Immutable qty/cost; max 1 SKU per subcategory) */}
          <Card className="p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-extrabold">
                  {lang === 'bn'
                    ? 'প্রস্তাবিত স্টার্টার পণ্য তালিকা (প্রতি উপ-ক্যাটাগরিতে সর্বোচ্চ ১টি)'
                    : 'Recommended Starter Assortment (Max 1 SKU per Subcategory)'}
                </h2>
                <p className="text-xs text-text-secondary">
                  {lang === 'bn'
                    ? 'সুপারিশকৃত পরিমাণ ও আনুমানিক ক্রয় মূল্য অপরিবর্তনীয়। একই উপ-ক্যাটাগরির অন্য পণ্য বেছে নিলে আগেরটি বদলে যাবে।'
                    : 'Recommended quantities and approved unit costs are locked by server snapshot. Selecting another SKU in the same subcategory replaces the current one.'}
                </p>
              </div>
              <Badge variant="cream">
                {selectedProductIds.length} {lang === 'bn' ? 'নির্বাচিত' : 'selected'}
              </Badge>
            </div>

            {recommendation.items.length === 0 ? (
              <div className="py-6 text-center text-sm text-text-secondary">
                {lang === 'bn'
                  ? 'এই বাজেটে কোনো স্টার্টার পণ্য বরাদ্দ করা যায়নি।'
                  : 'No starter SKUs could be allocated within this budget.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {recommendation.items.map((item) => {
                  const subcat = normalizeStarterSubcategory(item.subcategory)
                  const isChecked = selectedProductIds.includes(item.product_id)
                  const ov = overridesByProductId[item.product_id] || {}
                  const sellCheck =
                    ov.sellingPriceBdt && ov.sellingPriceBdt.trim() !== ''
                      ? validateBdtDecimal(ov.sellingPriceBdt)
                      : null
                  const isBelowCost =
                    sellCheck !== null &&
                    sellCheck.valid &&
                    sellCheck.poisha !== undefined &&
                    sellCheck.poisha < item.estimated_unit_cost_poisha

                  return (
                    <div
                      key={item.product_id}
                      className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                        !subcat.valid
                          ? 'bg-neutral-100/70 dark:bg-neutral-900/40 border-neutral-300 opacity-75'
                          : isChecked
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-400/70'
                          : 'bg-background border-border opacity-80'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={!subcat.valid}
                            onChange={() => handleToggleItem(item.product_id)}
                            className="mt-1 w-4 h-4 accent-emerald-600 rounded cursor-pointer disabled:cursor-not-allowed"
                            title={
                              !subcat.valid
                                ? 'Missing or invalid subcategory metadata'
                                : 'Toggle or swap SKU within subcategory'
                            }
                          />
                          <ProductIcon
                            name={item.product_name}
                            category={item.category as any}
                            size={34}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm">
                                {lang === 'bn'
                                  ? item.product_name_bn || item.product_name
                                  : item.product_name}
                              </span>
                              <Badge
                                variant={
                                  item.priority_tier === 'ESSENTIAL_CORE'
                                    ? 'success'
                                    : 'info'
                                }
                              >
                                {item.priority_tier}
                              </Badge>
                              {subcat.valid ? (
                                <Badge variant="cream">{subcat.label}</Badge>
                              ) : (
                                <Badge variant="danger">
                                  {lang === 'bn' ? 'অবৈধ উপ-ক্যাটাগরি' : 'Invalid Subcategory'}
                                </Badge>
                              )}
                              {item.demand_confidence !== 'COHORT_ESTIMATE' && (
                                <Badge variant="warning">{item.demand_confidence}</Badge>
                              )}
                            </div>

                            <div className="text-[11px] text-text-secondary flex flex-wrap gap-x-3 gap-y-0.5">
                              <span>
                                Stocked: {item.product_stocking_outlet_count}/{item.cohort_outlet_count} ({item.stocking_penetration_pct}%)
                              </span>
                              <span>
                                Peer Velocity: {item.peer_conditional_daily_velocity.toFixed(2)} {item.unit}/d
                              </span>
                              <span>
                                Expected Demand: {item.expected_new_shop_daily_demand.toFixed(2)} {item.unit}/d
                              </span>
                              <span>Coverage: {item.suggested_coverage_days}d</span>
                            </div>

                            <p className="text-[11px] text-text-secondary">{item.explanation}</p>
                            {item.storage_warning && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                                ⚠ {item.storage_warning}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Immutable Qty/Cost + Editable Selling Price Override */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-center border-t lg:border-t-0 pt-2.5 lg:pt-0 text-xs">
                          <div>
                            <div className="text-[10px] text-text-secondary">
                              {lang === 'bn' ? 'প্রস্তাবিত পরিমাণ (স্থির)' : 'Approved Qty (Locked)'}
                            </div>
                            <div className="font-extrabold">
                              {item.recommended_initial_qty} {item.unit}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-text-secondary">
                              {lang === 'bn' ? 'একক ক্রয়মূল্য (স্থির)' : 'Unit Cost (Locked)'}
                            </div>
                            <div className="font-bold">৳{item.estimated_unit_cost_bdt.toFixed(2)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-text-secondary">
                              {lang === 'bn' ? 'মোট ব্যয় (স্থির)' : 'Line Total (Locked)'}
                            </div>
                            <div className="font-bold">৳{item.estimated_total_cost_bdt.toFixed(2)}</div>
                          </div>
                          <div>
                            <label className="block text-[10px] text-text-secondary mb-0.5">
                              {lang === 'bn' ? 'বিক্রয় মূল্য (ঐচ্ছিক)' : 'Selling Price (Opt.)'}
                            </label>
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              disabled={!isChecked}
                              value={ov.sellingPriceBdt ?? ''}
                              onChange={(e) =>
                                updateItemOverride(item.product_id, {
                                  sellingPriceBdt: e.target.value,
                                })
                              }
                              placeholder="Auto"
                              className="w-24 px-2 py-1 rounded-lg border border-border bg-white dark:bg-black/40 text-xs font-semibold disabled:opacity-40"
                            />
                            {isBelowCost && (
                              <span className="block text-[10px] text-amber-700 dark:text-amber-300 font-semibold mt-0.5">
                                {lang === 'bn' ? 'ক্রয়মূল্যের নিচে' : 'Below cost (warning)'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Physical Receipt Inputs when confirmStockReceived is active */}
                      {confirmStockReceived && isChecked && (
                        <div className="pt-2 border-t border-border/70 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-white/60 dark:bg-black/20 p-2.5 rounded-xl">
                          <div>
                            <label className="block text-[10px] font-semibold text-text-secondary mb-0.5">
                              {lang === 'bn' ? 'গৃহীত পরিমাণ' : 'Received Qty'} ({item.unit})
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={ov.receivedQty ?? 0}
                              onChange={(e) =>
                                setOverridesByProductId((prev) => ({
                                  ...prev,
                                  [item.product_id]: withReceivedQtyOverride(
                                    prev[item.product_id],
                                    e.target.value
                                  ),
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-white dark:bg-black/40 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-text-secondary mb-0.5">
                              {lang === 'bn' ? 'গ্রহণের তারিখ' : 'Receipt Date'} (YYYY-MM-DD)
                              {Number(ov.receivedQty ?? 0) > 0 && (
                                <span className="text-red-500"> *</span>
                              )}
                            </label>
                            <input
                              type="date"
                              max={todayIso}
                              disabled={Number(ov.receivedQty ?? 0) <= 0}
                              value={ov.batchReceivedDate ?? ''}
                              onChange={(e) =>
                                updateItemOverride(item.product_id, {
                                  batchReceivedDate: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-white dark:bg-black/40 text-xs font-semibold disabled:opacity-40"
                            />
                            {Number(ov.receivedQty ?? 0) > 0 && !ov.batchReceivedDate?.trim() && (
                              <span className="block text-[10px] text-amber-700 dark:text-amber-300 font-semibold mt-0.5">
                                {lang === 'bn'
                                  ? 'অনুগ্রহ করে গ্রহণের তারিখ নির্বাচন করুন'
                                  : 'Select explicit receipt date'}
                              </span>
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-text-secondary mb-0.5">
                              {lang === 'bn' ? 'মেয়াদ উত্তীর্ণের তারিখ (ঐচ্ছিক)' : 'Expiry Date (Optional)'}
                            </label>
                            <input
                              type="date"
                              min={ov.batchReceivedDate || undefined}
                              disabled={Number(ov.receivedQty ?? 0) <= 0}
                              value={ov.expiryDate ?? ''}
                              onChange={(e) =>
                                updateItemOverride(item.product_id, {
                                  expiryDate: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-white dark:bg-black/40 text-xs font-semibold disabled:opacity-40"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* Manual-Review Exclusions Accordion */}
          {recommendation.manual_review_items.length > 0 && (
            <Card className="p-4">
              <button
                type="button"
                onClick={() => setManualReviewOpen((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-bold text-text"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>
                    {lang === 'bn'
                      ? `স্বয়ংক্রিয় তালিকা থেকে বাদ দেওয়া পচনশীল পণ্য (${recommendation.manual_review_items.length}টি)`
                      : `Perishable SKUs Withheld for Manual Review (${recommendation.manual_review_items.length})`}
                  </span>
                </span>
                {manualReviewOpen ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
              </button>
              {manualReviewOpen && (
                <div className="mt-3 space-y-2 text-xs">
                  {recommendation.manual_review_items.map((mr) => (
                    <div
                      key={mr.product_id}
                      className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold">
                          {lang === 'bn' ? mr.product_name_bn || mr.product_name : mr.product_name}
                        </span>{' '}
                        <Badge variant="warning">{mr.exclusion_code}</Badge>
                      </div>
                      <span className="text-text-secondary">{mr.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Physical Stock Receipt Confirmation & Apply Action */}
          <Card className="p-4 sm:p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <Truck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-2 flex-1">
                <h3 className="text-sm font-extrabold">
                  {lang === 'bn'
                    ? 'ভৌত স্টক গ্রহণ নিশ্চিতকরণ (Stock Receipt)'
                    : 'Opening Physical Stock Receipt Confirmation'}
                </h3>
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border bg-background-secondary cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={confirmStockReceived}
                    onChange={(e) => {
                      setApplyError(null)
                      setConfirmStockReceived(e.target.checked)
                    }}
                    className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span>
                    <strong>
                      {lang === 'bn'
                        ? 'আমি নিশ্চিত করছি যে নির্বাচিত পণ্যগুলো বাস্তবে কিনে দোকানে তুলেছি'
                        : 'I confirm physical stock for received quantities has already been purchased and received'}
                    </strong>
                    <span className="block text-text-secondary mt-0.5">
                      {lang === 'bn'
                        ? 'টিক না দিলে শুধুমাত্র ০ স্টক ক্যাটালগ তৈরি হবে (কোনো ভুয়া ব্যাচ তৈরি হবে না)। টিক দিলে প্রতিটি গৃহীত পণ্যের জন্য স্পষ্ট গ্রহণের তারিখ (YYYY-MM-DD) দিতে হবে।'
                        : 'Leave unchecked to create product catalog entries with 0 stock (recommended before buying). If checked, any product with received quantity > 0 requires an explicit YYYY-MM-DD receipt date.'}
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {currentPolicyAWarnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 text-xs space-y-1">
                <div className="font-bold text-amber-800 dark:text-amber-300">
                  {lang === 'bn'
                    ? 'সতর্কতা: বিক্রয় মূল্য ক্রয়মূল্যের নিচে'
                    : 'Non-blocking Margin Warning (Policy A)'}
                </div>
                {currentPolicyAWarnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            )}

            {applyError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-red-700 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{applyError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                onClick={handleApplyStarterAssortment}
                loading={isApplying}
                disabled={
                  isApplying ||
                  isLoadingRecs ||
                  isPreviewStale ||
                  !applyEligible ||
                  !effectiveOutletId.trim() ||
                  selectedProductIds.length === 0
                }
                variant="primary"
                className="gap-2 font-bold"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {confirmStockReceived
                    ? lang === 'bn'
                      ? 'ক্যাটালগ ও গৃহীত স্টক সংরক্ষণ করুন'
                      : 'Apply Catalog & Confirmed Batches'
                    : lang === 'bn'
                    ? 'স্টার্টার পণ্য ক্যাটালগ সংরক্ষণ করুন (০ স্টক)'
                    : 'Apply Starter Catalog (0 Stock)'}
                </span>
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
