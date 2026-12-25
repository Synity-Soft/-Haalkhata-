import { useNavigate } from 'react-router-dom'
import { Sparkles, MapPin, Wallet, ThermometerSnowflake, ArrowRight, Package } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useLang } from '@/i18n'
import { toBengaliDigits, formatBengaliCurrency } from '@/lib/bn'
import { Card, Button, Badge } from '@/components/ui'

export default function OnboardingStarter() {
  const { user, completeOnboarding } = useAuth()
  const { lang } = useLang()
  const navigate = useNavigate()

  const primaryBranch = user?.branches?.find((b) => b.is_primary) || user?.branches?.[0]
  const budgetBdt = primaryBranch?.initial_budget_bdt

  const handleGoToDashboard = async () => {
    await completeOnboarding()
    navigate('/')
  }

  const handleGoToInventory = async () => {
    await completeOnboarding()
    navigate('/inventory')
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <Card className="p-6 border-2 border-emerald-400/60 bg-gradient-to-br from-emerald-50/60 to-white dark:from-emerald-950/25 dark:to-card space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <Badge variant="info">
                {lang === 'bn' ? 'নতুন দোকানদার — স্মার্ট শপ স্টার্টার' : 'New Shopkeeper — Smart Shop Starter'}
              </Badge>
              <h1 className="text-xl sm:text-2xl font-extrabold text-brand-brown dark:text-brand-cream mt-1">
                {lang === 'bn'
                  ? `স্বাগতম, ${user?.shopName || 'নতুন মুদি দোকান'}!`
                  : `Welcome, ${user?.shopName || 'New Grocery Shop'}!`}
              </h1>
            </div>
          </div>
        </div>

        <p className="text-sm text-brand-brown/80 dark:text-brand-cream/80 leading-relaxed">
          {lang === 'bn'
            ? 'আপনার ঢাকা পাইলট এলাকা, বাজারের ধরন, দোকানের আকার এবং প্রাথমিক বাজেট প্রোফাইল সংরক্ষণ করা হয়েছে। পরবর্তী ধাপে (Phase 3 Step 2) এই প্রোফাইলের ভিত্তিতে স্মার্ট স্টার্টার পণ্য তালিকা ও ক্রয় পরিমাণ সুপারিশ ইঞ্জিন সক্রিয় করা হবে।'
            : 'Your Dhaka pilot zone, market environment, shop scale, and startup budget profile have been saved. In the upcoming Phase 3 Step 2 release, the Smart Shop Starter engine will generate your initial assortment and purchase quantities from this profile.'}
        </p>

        {primaryBranch && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-white/85 dark:bg-black/30 border border-border text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-brand-orange shrink-0 mt-0.5" />
              <div>
                <div className="text-text-secondary">
                  {lang === 'bn' ? 'ঢাকা পাইলট জোন' : 'Dhaka Pilot Zone'}
                </div>
                <div className="font-bold text-text">
                  {primaryBranch.zone_id ? `${primaryBranch.zone_id} — ${primaryBranch.zone_name}` : primaryBranch.district}
                </div>
                {primaryBranch.neighbourhood && (
                  <div className="text-text-secondary mt-0.5">{primaryBranch.neighbourhood}</div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'বাজারের পরিবেশ ও আকার' : 'Market Type & Shop Scale'}
              </div>
              <div className="font-bold text-text">
                {primaryBranch.area_type || 'Mixed-income urban neighbourhoods'}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {primaryBranch.business_size && <Badge variant="info">{primaryBranch.business_size}</Badge>}
                <span className="inline-flex items-center gap-1 text-text-secondary">
                  <ThermometerSnowflake className="w-3.5 h-3.5 text-sky-600" />
                  {primaryBranch.has_refrigeration
                    ? (lang === 'bn' ? 'ফ্রিজ আছে' : 'Refrigeration: Yes')
                    : (lang === 'bn' ? 'ফ্রিজ নেই' : 'Refrigeration: No')}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Wallet className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-text-secondary">
                  {lang === 'bn' ? 'প্রাথমিক বিনিয়োগ বাজেট' : 'Initial Startup Budget'}
                </div>
                <div className="font-extrabold text-base text-emerald-700 dark:text-emerald-400">
                  {budgetBdt
                    ? (lang === 'bn' ? formatBengaliCurrency(budgetBdt) : `৳${toBengaliDigits(budgetBdt)} BDT`)
                    : (lang === 'bn' ? 'নির্ধারিত হয়নি' : 'Not specified')}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-brand-brown/80 dark:text-brand-cream/80">
          {lang === 'bn'
            ? 'বিঃদ্রঃ এই ধাপে কোনো ভুয়া বিক্রি বা কৃত্রিম স্টক যোগ করা হয়নি। আপনি চাইলে এখনই ম্যানুয়ালি পণ্য যোগ করতে পারেন অথবা ড্যাশবোর্ডে যেতে পারেন।'
            : 'Note: No fake sales or mock inventory records have been fabricated. You can manually add products now or proceed to your clean dashboard.'}
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-3">
          <Button
            onClick={handleGoToInventory}
            variant="primary"
            className="flex items-center justify-center gap-2 font-bold"
          >
            <Package className="w-4 h-4" />
            <span>{lang === 'bn' ? 'ম্যানুয়ালি পণ্য যোগ করুন' : 'Open Inventory'}</span>
            <ArrowRight className="w-4 h-4" />
          </Button>

          <Button
            onClick={handleGoToDashboard}
            variant="outline"
            className="flex items-center justify-center gap-2 font-bold"
          >
            <span>{lang === 'bn' ? 'ড্যাশবোর্ডে যান' : 'Go to Dashboard'}</span>
          </Button>
        </div>
      </Card>
    </div>
  )
}
