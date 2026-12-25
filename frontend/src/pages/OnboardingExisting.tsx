import { useNavigate } from 'react-router-dom'
import { Store, MapPin, PackagePlus, ArrowRight, CheckCircle2, ThermometerSnowflake } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useLang } from '@/i18n'
import { Card, Button, Badge } from '@/components/ui'

export default function OnboardingExisting() {
  const { user, completeOnboarding } = useAuth()
  const { lang } = useLang()
  const navigate = useNavigate()

  const primaryBranch = user?.branches?.find((b) => b.is_primary) || user?.branches?.[0]

  const handleGoToInventory = async () => {
    await completeOnboarding()
    navigate('/inventory')
  }

  const handleGoToDashboard = async () => {
    await completeOnboarding()
    navigate('/')
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <Card className="p-6 border-2 border-brand-yellow/60 bg-gradient-to-br from-amber-50/70 to-white dark:from-amber-950/25 dark:to-card space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-brand-yellow text-brand-brown flex items-center justify-center shadow-sm">
              <Store className="w-6 h-6" />
            </div>
            <div>
              <Badge variant="success">
                {lang === 'bn' ? 'বিদ্যমান দোকানদার যাত্রা (Existing Shopkeeper)' : 'Existing Shopkeeper Onboarding'}
              </Badge>
              <h1 className="text-xl sm:text-2xl font-extrabold text-brand-brown dark:text-brand-cream mt-1">
                {lang === 'bn'
                  ? `স্বাগতম, ${user?.shopName || 'আপনার দোকান'}!`
                  : `Welcome, ${user?.shopName || 'Your Shop'}!`}
              </h1>
            </div>
          </div>
        </div>

        <p className="text-sm text-brand-brown/80 dark:text-brand-cream/80 leading-relaxed">
          {lang === 'bn'
            ? 'আপনার বিদ্যমান দোকানের প্রোফাইল সংরক্ষিত হয়েছে। হালখাতা আপনার দোকানের প্রকৃত পণ্য, বর্তমান স্টক ব্যাচ এবং মেয়াদের তারিখ ব্যবহার করে ইনভেন্টরি, বিক্রি ও চাহিদা পূর্বাভাস চালাবে — কোনো কাল্পনিক ডাটা দিয়ে আপনার আসল হিসাব পরিবর্তন করা হবে না।'
            : 'Your existing grocery shop profile is saved. Haalkhata uses your actual products, current stock batches, and expiry dates for inventory, FEFO sales, and forecasting — without overwriting your business with synthetic starter data.'}
        </p>

        {primaryBranch && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-white/80 dark:bg-black/30 border border-border text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-brand-orange shrink-0 mt-0.5" />
              <div>
                <div className="text-text-secondary">
                  {lang === 'bn' ? 'ঢাকা পাইলট জোন ও এলাকা' : 'Dhaka Pilot Zone & Neighbourhood'}
                </div>
                <div className="font-bold text-text">
                  {primaryBranch.zone_id ? `${primaryBranch.zone_id} (${primaryBranch.zone_name})` : primaryBranch.district}
                  {primaryBranch.neighbourhood ? ` • ${primaryBranch.neighbourhood}` : ''}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'বাজারের ধরন ও দোকানের আকার' : 'Market Environment & Shop Scale'}
              </div>
              <div className="font-bold text-text flex items-center gap-2 flex-wrap">
                <span>{primaryBranch.area_type || 'Mixed-income urban neighbourhoods'}</span>
                {primaryBranch.business_size && (
                  <Badge variant="info">{primaryBranch.business_size}</Badge>
                )}
                {primaryBranch.has_refrigeration && (
                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                    <ThermometerSnowflake className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'ফ্রিজ আছে' : 'Refrigeration'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="pt-2 flex flex-col sm:flex-row gap-3">
          <Button
            onClick={handleGoToInventory}
            variant="primary"
            className="flex items-center justify-center gap-2 font-bold"
          >
            <PackagePlus className="w-4 h-4" />
            <span>
              {lang === 'bn'
                ? 'বর্তমান দোকানের পণ্য ও স্টক যোগ করুন'
                : 'Add Existing Products & Opening Stock'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </Button>

          <Button
            onClick={handleGoToDashboard}
            variant="outline"
            className="flex items-center justify-center gap-2 font-bold"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{lang === 'bn' ? 'ড্যাশবোর্ডে যান' : 'Continue to Dashboard'}</span>
          </Button>
        </div>
      </Card>
    </div>
  )
}
