import type { Transition, Variants } from 'framer-motion';

/* ================= DOMAIN TYPES ================= */
export type Language = 'bn' | 'en';
export type ThemePreference = 'light' | 'dark' | 'system';
export type JourneyType = 'new_owner' | 'existing_owner';
export type ShopSize = 'small' | 'medium' | 'large';
export type MarketEnvironment = 'neighborhood' | 'bazaar' | 'apartment_hub' | 'highway';
export type DhakaPilotZone =
  | 'mirpur'
  | 'dhanmondi'
  | 'uttara'
  | 'mohammadpur'
  | 'badda'
  | 'jatrabari'
  | 'outside_dhaka';
export type LocationMethod = 'gps' | 'manual' | 'map';
export type ProductCategoryKey =
  | 'rice_pulses'
  | 'oil_spices'
  | 'snacks_biscuits'
  | 'beverages_dairy'
  | 'soap_cleaning'
  | 'daily_essentials';
export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'credit_khata';
export type ToastTone = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface Branch {
  id: string;
  name: string;
  isDefault: boolean;
  district: string;
  area: string;
  roadOrMarket: string;
  address: string;
  lat: number;
  lng: number;
  locationMethod: LocationMethod;
  phone?: string;
}

export interface OwnerAccount {
  userId: string;
  ownerName: string;
  shopName: string;
  phone: string;
  passwordHashSim: string;
  journey: JourneyType;
  pilotZone?: DhakaPilotZone;
  marketEnvironment?: MarketEnvironment;
  shopSize?: ShopSize;
  hasRefrigeration?: boolean;
  startupBudget?: number;
  onboardingCompleted: boolean;
  onboardingStep: number;
  createdAt: string;
}

export interface ProductBatch {
  id: string;
  batchCode: string;
  branchId: string;
  quantity: number;
  purchasePrice: number;
  expiryDate: string;
  receivedAt: string;
}

export interface Product {
  id: string;
  sku: string;
  nameBn: string;
  nameEn: string;
  category: ProductCategoryKey;
  unitBn: string;
  unitEn: string;
  sellingPrice: number;
  purchasePrice: number;
  reorderLevel: number;
  batches: ProductBatch[];
}

export interface SaleItem {
  productId: string;
  productNameBn: string;
  productNameEn: string;
  quantity: number;
  unitPrice: number;
  costBasis: number;
  deductedBatches: { batchCode: string; qty: number; expiryDate: string }[];
}

export interface SaleTransaction {
  id: string;
  invoiceNo: string;
  branchId: string;
  createdAt: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number;
  estimatedProfit: number;
  paymentMethod: PaymentMethod;
  customerName?: string;
}

export interface PurchaseRecord {
  id: string;
  poNumber: string;
  supplierName: string;
  branchId: string;
  date: string;
  itemsCount: number;
  totalCost: number;
  status: 'received' | 'ordered';
}

export interface CreditCustomer {
  id: string;
  name: string;
  phone: string;
  area: string;
  itemsSummary: string;
  dueAmount: number;
  creditDate: string;
  lastRemindedAt?: string;
  lastUpdated: string;
  notes: string;
}

export interface Distributor {
  id: string;
  name: string;
  categories: ProductCategoryKey[];
  area: string;
  phone: string;
  minOrderBDT: number;
  deliveryDays: string;
}

export interface StarterRecommendationItem {
  id: string;
  nameBn: string;
  nameEn: string;
  category: ProductCategoryKey;
  unitBn: string;
  unitEn: string;
  suggestedQty: number;
  unitCost: number;
  suggestedSellPrice: number;
  priority: 'essential' | 'optional';
  shelfLifeDays: number;
  requiresFridge: boolean;
  selected: boolean;
}

export interface BudgetAllocationSlice {
  category: ProductCategoryKey;
  percent: number;
  amount: number;
}

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

export interface AppNotification {
  id: string;
  titleBn: string;
  titleEn: string;
  bodyBn: string;
  bodyEn: string;
  tone: 'warning' | 'info' | 'success';
  createdAt: string;
  read: boolean;
}

export interface NotificationPrefs {
  lowStockAlerts: boolean;
  expiryAlerts: boolean;
  dailySummary: boolean;
}

/* ================= FORMATTING ================= */
const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatLocalizedNumber(value: number, lang: Language, options?: Intl.NumberFormatOptions): string {
  const formatted = new Intl.NumberFormat('en-IN', options).format(value);
  return lang === 'bn' ? toBanglaDigits(formatted) : formatted;
}

export function formatBDT(amount: number, lang: Language, decimals = 2): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
  return `৳ ${lang === 'bn' ? toBanglaDigits(formatted) : formatted}`;
}

export function formatDateLocalized(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  return lang === 'bn' ? toBanglaDigits(formatted) : formatted;
}

export function daysUntil(isoDate: string): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(isoDate);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

/* ================= PHONE NORMALIZATION ================= */
export function stripPhoneFormatting(raw: string): string {
  return raw.replace(/[\s\-()]/g, '').trim();
}

export function isValidBDPhone(raw: string): boolean {
  return /^(\+?88)?01[3-9]\d{8}$/.test(stripPhoneFormatting(raw));
}

export function normalizeBDPhone(raw: string): string {
  const cleaned = stripPhoneFormatting(raw);
  if (cleaned.startsWith('+8801')) return cleaned.slice(3);
  if (cleaned.startsWith('8801')) return cleaned.slice(2);
  return cleaned;
}

/* ================= LOCAL STORAGE ================= */
const PREFIX = 'haalkhata_demo_';

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`${PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

export function clearAllHaalkhataStorage(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(PREFIX) || k === 'haalkhata_theme')) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

/* ================= MOTION PRESETS ================= */
export const MOTION_TIMING = { micro: 0.15, standard: 0.24, panel: 0.32, authSplit: 0.65 } as const;

export const MOTION_EASE = {
  out: [0.22, 1, 0.36, 1] as const,
  inOut: [0.4, 0, 0.2, 1] as const,
  springGentle: { type: 'spring', stiffness: 290, damping: 30, mass: 0.9 } satisfies Transition,
  springSnappy: { type: 'spring', stiffness: 420, damping: 32 } satisfies Transition,
  authSplitSpring: { duration: 0.65, ease: [0.22, 1, 0.36, 1] } satisfies Transition,
};

export const tileStaggerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.035, delayChildren: 0.04 } },
};

export const tileItemVariants: Variants = {
  hidden: { opacity: 0, scale: 0.92, y: 10 },
  visible: { opacity: 1, scale: 1, y: 0, transition: MOTION_EASE.springGentle },
};
