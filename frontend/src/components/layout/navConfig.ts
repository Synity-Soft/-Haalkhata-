// Canonical navigation and route metadata for Batch B Application Shell
import type { LucideIcon } from 'lucide-react'
import {
  BarChart2,
  Bot,
  Calendar,
  Clock,
  CreditCard,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Tag,
} from 'lucide-react'

export interface NavItemDef {
  to: string
  icon: LucideIcon
  getLabel: (nav: Record<string, string>, lang: 'bn' | 'en') => string
  getShortLabel?: (nav: Record<string, string>, lang: 'bn' | 'en') => string
  bannerClass?: string
  tintClass?: string
}

export interface NavGroupDef {
  id: 'operations' | 'intelligence' | 'system'
  labelBn: string
  labelEn: string
  icon: LucideIcon
  items: NavItemDef[]
}

export const ALL_PRODUCTION_ROUTE_PATHS = [
  '/login',
  '/',
  '/inventory',
  '/purchase',
  '/expiry',
  '/discounts',
  '/assistant',
  '/reports',
  '/festivals',
  '/settings',
  '/credit',
  '/network',
  '/onboarding/existing',
  '/onboarding/starter',
] as const

export const PRIMARY_MODULE_NAV_ITEMS: NavItemDef[] = [
  {
    to: '/',
    icon: LayoutDashboard,
    getLabel: (nav) => nav.dashboard,
    getShortLabel: (_nav, lang) => (lang === 'bn' ? 'হোম' : 'Home'),
  },
  {
    to: '/inventory',
    icon: Package,
    getLabel: (nav) => nav.inventory,
    getShortLabel: (_nav, lang) => (lang === 'bn' ? 'মজুদ' : 'Stock'),
  },
  {
    to: '/purchase',
    icon: ShoppingCart,
    getLabel: (nav) => nav.purchase,
    getShortLabel: (_nav, lang) => (lang === 'bn' ? 'ক্রয়' : 'Buy'),
  },
  {
    to: '/expiry',
    icon: Clock,
    getLabel: (nav) => nav.expiry,
    getShortLabel: (_nav, lang) => (lang === 'bn' ? 'মেয়াদ' : 'Expiry'),
  },
  {
    to: '/discounts',
    icon: Tag,
    getLabel: (nav) => nav.discounts,
    bannerClass: 'bg-[#D9AD35] text-[#1B1B1B] dark:bg-[#E6B84C] dark:text-[#1B1B1B]',
    tintClass: 'bg-[#FFF9EB] dark:bg-[#2A261D]',
  },
  {
    to: '/network',
    icon: Store,
    getLabel: (nav, lang) => nav.network || (lang === 'bn' ? 'দোকান নেটওয়ার্ক' : 'Shop Network'),
    bannerClass: 'bg-[#6F5B97] text-[#FFFDF8] dark:bg-[#9D88C9] dark:text-[#1B1B1B]',
    tintClass: 'bg-[#F5F2FA] dark:bg-[#26212E]',
  },
  {
    to: '/credit',
    icon: CreditCard,
    getLabel: (nav) => nav.credit,
    bannerClass: 'bg-[#C58A28] text-[#FFFDF8] dark:bg-[#F0B24F] dark:text-[#1B1B1B]',
    tintClass: 'bg-[#FCF6EA] dark:bg-[#2B251C]',
  },
  {
    to: '/assistant',
    icon: Bot,
    getLabel: (nav) => nav.assistant,
    bannerClass: 'bg-[#382719] text-[#FAF7EF] dark:bg-[#333333] dark:text-[#E6B84C]',
    tintClass: 'bg-[#F7F1E8] dark:bg-[#252525]',
  },
  {
    to: '/reports',
    icon: BarChart2,
    getLabel: (nav) => nav.reports,
    bannerClass: 'bg-[#39865A] text-[#FFFDF8] dark:bg-[#6AD091] dark:text-[#1B1B1B]',
    tintClass: 'bg-[#F2F8F4] dark:bg-[#1E2B23]',
  },
  {
    to: '/festivals',
    icon: Calendar,
    getLabel: (nav) => nav.festivals,
    bannerClass: 'bg-[#4D7C8A] text-[#FFFDF8] dark:bg-[#69A7BA] dark:text-[#1B1B1B]',
    tintClass: 'bg-[#F1F6F8] dark:bg-[#1F292D]',
  },
  {
    to: '/settings',
    icon: Settings,
    getLabel: (nav) => nav.settings,
    bannerClass: 'bg-[#7D6652] text-[#FFFDF8] dark:bg-[#A69B8F] dark:text-[#1B1B1B]',
    tintClass: 'bg-[#F5F0EA] dark:bg-[#282624]',
  },
]

const byPath = new Map(PRIMARY_MODULE_NAV_ITEMS.map((item) => [item.to, item]))

export const DESKTOP_CORE_ITEMS: NavItemDef[] = [
  byPath.get('/')!,
  byPath.get('/inventory')!,
  byPath.get('/purchase')!,
  byPath.get('/expiry')!,
  byPath.get('/assistant')!,
]

export const DESKTOP_DRILL_GROUPS: NavGroupDef[] = [
  {
    id: 'operations',
    labelBn: 'ব্যবসা ও নেটওয়ার্ক',
    labelEn: 'Operations & Network',
    icon: Package,
    items: [byPath.get('/discounts')!, byPath.get('/network')!, byPath.get('/reports')!],
  },
  {
    id: 'intelligence',
    labelBn: 'বাকি ও উৎসব',
    labelEn: 'Credit & Festivals',
    icon: CreditCard,
    items: [byPath.get('/credit')!, byPath.get('/festivals')!],
  },
  {
    id: 'system',
    labelBn: 'সিস্টেম',
    labelEn: 'System',
    icon: Settings,
    items: [byPath.get('/settings')!],
  },
]

export const MOBILE_DOCK_ITEMS: NavItemDef[] = [
  byPath.get('/')!,
  byPath.get('/inventory')!,
  byPath.get('/purchase')!,
  byPath.get('/expiry')!,
]

export const MOBILE_MORE_TILES: NavItemDef[] = [
  byPath.get('/assistant')!,
  byPath.get('/credit')!,
  byPath.get('/discounts')!,
  byPath.get('/reports')!,
  byPath.get('/festivals')!,
  byPath.get('/network')!,
  byPath.get('/settings')!,
]
