import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { ShoppingBag, Truck, Clock, ArrowRight, Check, Sparkles } from 'lucide-react'
import { SoftIcon, ProductIcon } from '@/components/ui'
import { cn } from '@/lib/utils'

const TOUR_STORAGE_KEY = 'hb_tour_completed'

export function QuickTour() {
  const { pathname } = useLocation()
  const [isOpen, setIsOpen] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    try {
      const done = localStorage.getItem(TOUR_STORAGE_KEY)
      if (!done) {
        setIsOpen(true)
      }
    } catch {
      // ignore
    }
  }, [])

  const handleFinish = () => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, 'true')
    } catch {
      // ignore
    }
    setIsOpen(false)
  }

  if (!isOpen || pathname.startsWith('/onboarding')) return null

  const slides = [
    {
      title: '১. সহজ বিক্রি ও ক্যাশ হিসাব',
      subtitle: 'পণ্যের ছবিতে ট্যাপ করেই দৈনিক বিক্রি ও আয় রেকর্ড করুন।',
      iconTone: 'yellow' as const,
      icon: ShoppingBag,
      illustration: (
        <div className="flex items-center justify-center gap-4 py-4">
          <ProductIcon name="চাল" size={56} />
          <div className="text-2xl font-black text-amber-500">→</div>
          <div className="w-16 h-16 rounded-2xl bg-amber-400/30 border-2 border-amber-400 flex items-center justify-center font-black text-3xl text-[#4A2E0F] shadow-sm">
            ৳
          </div>
        </div>
      ),
    },
    {
      title: '২. স্মার্ট পণ্য ক্রয় পরামর্শ',
      subtitle: 'এলাকা ও অতীত বিক্রির ভিত্তিতে কোন পণ্য কতটা তুলতে হবে তা জানুন।',
      iconTone: 'blue' as const,
      icon: Truck,
      illustration: (
        <div className="flex items-center justify-center gap-4 py-4">
          <ProductIcon name="তেল" size={56} />
          <ProductIcon name="ডাল" size={56} />
          <ProductIcon name="চা" size={56} />
        </div>
      ),
    },
    {
      title: '৩. বাকি খাতা ও মেয়াদ সতর্কতা',
      subtitle: 'গ্রাহকের বাকি ট্র্যাক করুন এবং মেয়াদ শেষের আগেই ছাড় দিয়ে বিক্রি করুন।',
      iconTone: 'red' as const,
      icon: Clock,
      illustration: (
        <div className="flex items-center justify-center gap-3 py-4">
          <span className="px-3 py-1.5 rounded-xl bg-green-100 text-green-800 text-xs font-bold border border-green-300">
            বাকি আদায় ✓
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-red-100 text-red-800 text-xs font-bold border border-red-300">
            মেয়াদ অ্যালার্ট ⏳
          </span>
        </div>
      ),
    },
  ]

  const currentSlide = slides[step]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-hk-surface text-hk-text rounded-hk-xl shadow-hk-lg border border-hk-border overflow-hidden flex flex-col p-6 space-y-5">
        {/* Step Indicator */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-hk-primary" />
            <span className="text-xs font-bold text-hk-primary uppercase">
              হালখাতা পরিচিতি
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {slides.map((_, idx) => (
              <span
                key={idx}
                className={cn(
                  'h-2 rounded-full transition-all',
                  idx === step ? 'w-6 bg-hk-primary' : 'w-2 bg-hk-border'
                )}
              />
            ))}
          </div>
        </div>

        {/* Visual Presentation */}
        <div className="flex flex-col items-center text-center space-y-3 py-2">
          <SoftIcon icon={currentSlide.icon} tone={currentSlide.iconTone} size={72} />

          <div className="w-full bg-hk-surface2/75 rounded-hk-md border border-hk-border p-3">
            {currentSlide.illustration}
          </div>

          <h3 className="text-lg font-bold text-hk-text">
            {currentSlide.title}
          </h3>
          <p className="text-xs sm:text-sm text-hk-muted leading-relaxed px-2">
            {currentSlide.subtitle}
          </p>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-hk-border">
          <button
            type="button"
            onClick={handleFinish}
            className="text-xs font-bold text-hk-muted hover:text-hk-text py-2.5 px-3 min-h-[44px]"
          >
            বাদ দিন
          </button>

          {step < slides.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="min-h-[44px] py-2.5 px-5 rounded-full font-bold text-sm bg-hk-primary hover:bg-hk-primaryHover text-hk-primaryText shadow-hk-sm flex items-center gap-1.5 active:scale-95 transition-all"
            >
              <span>পরবর্তী</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="min-h-[44px] py-2.5 px-6 rounded-full font-bold text-sm bg-hk-primary hover:bg-hk-primaryHover text-hk-primaryText shadow-hk-md flex items-center gap-1.5 active:scale-95 transition-all"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>শুরু করুন</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
