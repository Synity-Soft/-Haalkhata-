import {
  daysUntil,
  formatBDT,
  readStorage,
  writeStorage,
  type AppNotification,
  type Branch,
  type BudgetAllocationSlice,
  type CreditCustomer,
  type DhakaPilotZone,
  type Distributor,
  type JourneyType,
  type Language,
  type MarketEnvironment,
  type OwnerAccount,
  type PaymentMethod,
  type Product,
  type ProductBatch,
  type ProductCategoryKey,
  type PurchaseRecord,
  type SaleItem,
  type SaleTransaction,
  type ShopSize,
  type StarterRecommendationItem,
} from '@/lib/core';

/* ================= SEED MOCK DATA ================= */
export interface DistrictPreset {
  district: string;
  areas: { name: string; lat: number; lng: number }[];
}

export const BANGLADESH_DISTRICTS: DistrictPreset[] = [
  {
    district: 'Dhaka',
    areas: [
      { name: 'Mirpur 10', lat: 23.8069, lng: 90.3687 },
      { name: 'Dhanmondi 27', lat: 23.7511, lng: 90.3772 },
      { name: 'Uttara Sector 7', lat: 23.8691, lng: 90.3992 },
      { name: 'Mohammadpur Town Hall', lat: 23.7654, lng: 90.3612 },
      { name: 'Badda Link Road', lat: 23.7805, lng: 90.4267 },
      { name: 'Jatrabari', lat: 23.7104, lng: 90.4357 },
      { name: 'Motijheel', lat: 23.733, lng: 90.4172 },
    ],
  },
  {
    district: 'Chattogram',
    areas: [
      { name: 'Agrabad', lat: 22.3249, lng: 91.8124 },
      { name: 'GEC Circle', lat: 22.3591, lng: 91.8215 },
      { name: 'Halishahar', lat: 22.3396, lng: 91.7824 },
    ],
  },
  {
    district: 'Sylhet',
    areas: [
      { name: 'Zindabazar', lat: 24.8949, lng: 91.8687 },
      { name: 'Amberkhana', lat: 24.9048, lng: 91.8696 },
    ],
  },
  {
    district: 'Rajshahi',
    areas: [
      { name: 'Shaheb Bazar', lat: 24.3636, lng: 88.6041 },
      { name: 'Uposhohor', lat: 24.3828, lng: 88.6134 },
    ],
  },
  {
    district: 'Khulna',
    areas: [
      { name: 'Shib Bari', lat: 22.8208, lng: 89.5535 },
      { name: 'Sonadanga', lat: 22.8286, lng: 89.5403 },
    ],
  },
];

export const EXISTING_MOCK_ACCOUNTS: OwnerAccount[] = [
  {
    userId: 'rahim1042',
    ownerName: 'Abdur Rahim',
    shopName: 'রহিম জেনারেল স্টোর',
    phone: '01711223344',
    passwordHashSim: 'sim_argon2_Demo1234',
    journey: 'existing_owner',
    onboardingCompleted: true,
    onboardingStep: 5,
    createdAt: '2026-10-15T09:00:00.000Z',
  },
  {
    userId: 'karim8820',
    ownerName: 'Md Karim Mia',
    shopName: 'করিম ভ্যারাইটিজ',
    phone: '01819334455',
    passwordHashSim: 'sim_argon2_Demo1234',
    journey: 'new_owner',
    pilotZone: 'mirpur',
    marketEnvironment: 'neighborhood',
    shopSize: 'medium',
    hasRefrigeration: true,
    startupBudget: 120000,
    onboardingCompleted: true,
    onboardingStep: 5,
    createdAt: '2026-11-02T11:30:00.000Z',
  },
];

const addDaysISO = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const daysAgoISO = (days: number, hour = 11) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 20, 0, 0);
  return d.toISOString();
};

export const INITIAL_BRANCHES: Branch[] = [
  {
    id: 'branch-main-1',
    name: 'প্রধান শাখা',
    isDefault: true,
    district: 'Dhaka',
    area: 'Mirpur 10',
    roadOrMarket: 'সেনপাড়া পর্বতা বাজার রোড',
    address: 'বাড়ি ১৪, রোড ৩, সেনপাড়া পর্বতা, মিরপুর ১০, ঢাকা',
    lat: 23.8069,
    lng: 90.3687,
    locationMethod: 'map',
    phone: '01711223344',
  },
  {
    id: 'branch-2',
    name: 'ধানমন্ডি কর্নার শাখা',
    isDefault: false,
    district: 'Dhaka',
    area: 'Dhanmondi 27',
    roadOrMarket: 'সাতমসজিদ রোড',
    address: 'দোকান ৪, রোড ২৭, ধানমন্ডি, ঢাকা',
    lat: 23.7511,
    lng: 90.3772,
    locationMethod: 'manual',
    phone: '01711223399',
  },
];

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'prod-1', sku: 'HK-RICE-01', nameBn: 'মিনিকেট চাল (রশিদ)', nameEn: 'Miniket Rice (Rashid)',
    category: 'rice_pulses', unitBn: 'কেজি', unitEn: 'kg', purchasePrice: 68, sellingPrice: 76, reorderLevel: 35,
    batches: [
      { id: 'b-101', batchCode: 'MNK-2610', branchId: 'branch-main-1', quantity: 28, purchasePrice: 67, expiryDate: addDaysISO(95), receivedAt: daysAgoISO(14) },
      { id: 'b-102', batchCode: 'MNK-2612', branchId: 'branch-main-1', quantity: 62, purchasePrice: 68, expiryDate: addDaysISO(180), receivedAt: daysAgoISO(3) },
      { id: 'b-103', batchCode: 'MNK-DH01', branchId: 'branch-2', quantity: 45, purchasePrice: 68, expiryDate: addDaysISO(140), receivedAt: daysAgoISO(6) },
    ],
  },
  {
    id: 'prod-2', sku: 'HK-OIL-01', nameBn: 'সয়াবিন তেল ২ লিটার (রূপচাঁদা)', nameEn: 'Rupchanda Soyabean Oil 2L',
    category: 'oil_spices', unitBn: 'বোতল', unitEn: 'bottle', purchasePrice: 318, sellingPrice: 342, reorderLevel: 15,
    batches: [
      { id: 'b-201', batchCode: 'OIL-2604', branchId: 'branch-main-1', quantity: 8, purchasePrice: 315, expiryDate: addDaysISO(11), receivedAt: daysAgoISO(35) },
      { id: 'b-202', batchCode: 'OIL-2611', branchId: 'branch-main-1', quantity: 24, purchasePrice: 318, expiryDate: addDaysISO(150), receivedAt: daysAgoISO(4) },
    ],
  },
  {
    id: 'prod-3', sku: 'HK-DAL-01', nameBn: 'দেশি মসুর ডাল', nameEn: 'Deshi Red Lentils (Masoor)',
    category: 'rice_pulses', unitBn: 'কেজি', unitEn: 'kg', purchasePrice: 122, sellingPrice: 138, reorderLevel: 20,
    batches: [{ id: 'b-301', batchCode: 'DAL-2611', branchId: 'branch-main-1', quantity: 14, purchasePrice: 122, expiryDate: addDaysISO(110), receivedAt: daysAgoISO(12) }],
  },
  {
    id: 'prod-4', sku: 'HK-SUG-01', nameBn: 'চিনি (প্যাকেট ১ কেজি)', nameEn: 'Refined Sugar 1kg',
    category: 'daily_essentials', unitBn: 'প্যাকেট', unitEn: 'pack', purchasePrice: 126, sellingPrice: 138, reorderLevel: 20,
    batches: [{ id: 'b-401', batchCode: 'SUG-2610', branchId: 'branch-main-1', quantity: 38, purchasePrice: 126, expiryDate: addDaysISO(210), receivedAt: daysAgoISO(8) }],
  },
  {
    id: 'prod-5', sku: 'HK-SLT-01', nameBn: 'আয়োডিনযুক্ত লবণ ১ কেজি (ACI)', nameEn: 'ACI Pure Salt 1kg',
    category: 'oil_spices', unitBn: 'প্যাকেট', unitEn: 'pack', purchasePrice: 34, sellingPrice: 40, reorderLevel: 25,
    batches: [{ id: 'b-501', batchCode: 'SLT-2609', branchId: 'branch-main-1', quantity: 52, purchasePrice: 34, expiryDate: addDaysISO(300), receivedAt: daysAgoISO(18) }],
  },
  {
    id: 'prod-6', sku: 'HK-MLK-01', nameBn: 'ফুল ক্রিম গুঁড়া দুধ ৪০০ গ্রাম (মার্কস)', nameEn: 'Marks Full Cream Milk Powder 400g',
    category: 'beverages_dairy', unitBn: 'প্যাকেট', unitEn: 'pack', purchasePrice: 345, sellingPrice: 380, reorderLevel: 12,
    batches: [
      { id: 'b-601', batchCode: 'MLK-2608', branchId: 'branch-main-1', quantity: 6, purchasePrice: 342, expiryDate: addDaysISO(6), receivedAt: daysAgoISO(45) },
      { id: 'b-602', batchCode: 'MLK-2612', branchId: 'branch-main-1', quantity: 12, purchasePrice: 345, expiryDate: addDaysISO(120), receivedAt: daysAgoISO(5) },
    ],
  },
  {
    id: 'prod-7', sku: 'HK-BSC-01', nameBn: 'অলিম্পিক এনার্জি প্লাস বিস্কুট', nameEn: 'Olympic Energy Plus Biscuit',
    category: 'snacks_biscuits', unitBn: 'প্যাকেট', unitEn: 'pack', purchasePrice: 16, sellingPrice: 20, reorderLevel: 40,
    batches: [{ id: 'b-701', batchCode: 'BSC-2611', branchId: 'branch-main-1', quantity: 64, purchasePrice: 16, expiryDate: addDaysISO(75), receivedAt: daysAgoISO(10) }],
  },
  {
    id: 'prod-8', sku: 'HK-SOP-01', nameBn: 'লাক্স সাবান ১০০ গ্রাম', nameEn: 'Lux Soap Bar 100g',
    category: 'soap_cleaning', unitBn: 'পিস', unitEn: 'pc', purchasePrice: 48, sellingPrice: 55, reorderLevel: 24,
    batches: [
      { id: 'b-801', batchCode: 'SOP-2607', branchId: 'branch-main-1', quantity: 10, purchasePrice: 47, expiryDate: addDaysISO(-3), receivedAt: daysAgoISO(90) },
      { id: 'b-802', batchCode: 'SOP-2611', branchId: 'branch-main-1', quantity: 30, purchasePrice: 48, expiryDate: addDaysISO(240), receivedAt: daysAgoISO(7) },
    ],
  },
  {
    id: 'prod-9', sku: 'HK-TEA-01', nameBn: 'ইস্পাহানি মির্জাপুর চা ২০০ গ্রাম', nameEn: 'Ispahani Mirzapore Tea 200g',
    category: 'beverages_dairy', unitBn: 'প্যাকেট', unitEn: 'pack', purchasePrice: 102, sellingPrice: 118, reorderLevel: 15,
    batches: [{ id: 'b-901', batchCode: 'TEA-2610', branchId: 'branch-main-1', quantity: 9, purchasePrice: 102, expiryDate: addDaysISO(130), receivedAt: daysAgoISO(15) }],
  },
  {
    id: 'prod-10', sku: 'HK-DET-01', nameBn: 'হুইল পাওয়ার ডিটারজেন্ট ৫০০ গ্রাম', nameEn: 'Wheel Power Detergent 500g',
    category: 'soap_cleaning', unitBn: 'প্যাকেট', unitEn: 'pack', purchasePrice: 68, sellingPrice: 78, reorderLevel: 18,
    batches: [{ id: 'b-1001', batchCode: 'DET-2611', branchId: 'branch-main-1', quantity: 22, purchasePrice: 68, expiryDate: addDaysISO(280), receivedAt: daysAgoISO(6) }],
  },
];

export const INITIAL_SALES: SaleTransaction[] = [
  {
    id: 'sale-1', invoiceNo: 'INV-2612-001', branchId: 'branch-main-1', createdAt: daysAgoISO(0, 10),
    items: [
      { productId: 'prod-1', productNameBn: 'মিনিকেট চাল (রশিদ)', productNameEn: 'Miniket Rice (Rashid)', quantity: 10, unitPrice: 76, costBasis: 67, deductedBatches: [{ batchCode: 'MNK-2610', qty: 10, expiryDate: addDaysISO(95) }] },
      { productId: 'prod-2', productNameBn: 'সয়াবিন তেল ২ লিটার (রূপচাঁদা)', productNameEn: 'Rupchanda Soyabean Oil 2L', quantity: 4, unitPrice: 342, costBasis: 315, deductedBatches: [{ batchCode: 'OIL-2604', qty: 4, expiryDate: addDaysISO(11) }] },
    ],
    subtotal: 2128, discount: 28, total: 2100, estimatedProfit: 170, paymentMethod: 'cash',
  },
  {
    id: 'sale-2', invoiceNo: 'INV-2612-002', branchId: 'branch-main-1', createdAt: daysAgoISO(0, 13),
    items: [
      { productId: 'prod-6', productNameBn: 'ফুল ক্রিম গুঁড়া দুধ ৪০০ গ্রাম (মার্কস)', productNameEn: 'Marks Full Cream Milk Powder 400g', quantity: 3, unitPrice: 380, costBasis: 342, deductedBatches: [{ batchCode: 'MLK-2608', qty: 3, expiryDate: addDaysISO(6) }] },
      { productId: 'prod-7', productNameBn: 'অলিম্পিক এনার্জি প্লাস বিস্কুট', productNameEn: 'Olympic Energy Plus Biscuit', quantity: 12, unitPrice: 20, costBasis: 16, deductedBatches: [{ batchCode: 'BSC-2611', qty: 12, expiryDate: addDaysISO(75) }] },
    ],
    subtotal: 1380, discount: 0, total: 1380, estimatedProfit: 162, paymentMethod: 'bkash',
  },
  {
    id: 'sale-3', invoiceNo: 'INV-2612-003', branchId: 'branch-main-1', createdAt: daysAgoISO(1, 17),
    items: [
      { productId: 'prod-3', productNameBn: 'দেশি মসুর ডাল', productNameEn: 'Deshi Red Lentils (Masoor)', quantity: 8, unitPrice: 138, costBasis: 122, deductedBatches: [{ batchCode: 'DAL-2611', qty: 8, expiryDate: addDaysISO(110) }] },
      { productId: 'prod-4', productNameBn: 'চিনি (প্যাকেট ১ কেজি)', productNameEn: 'Refined Sugar 1kg', quantity: 6, unitPrice: 138, costBasis: 126, deductedBatches: [{ batchCode: 'SUG-2610', qty: 6, expiryDate: addDaysISO(210) }] },
    ],
    subtotal: 1932, discount: 0, total: 1932, estimatedProfit: 200, paymentMethod: 'cash',
  },
  {
    id: 'sale-4', invoiceNo: 'INV-2612-004', branchId: 'branch-main-1', createdAt: daysAgoISO(2, 19),
    items: [
      { productId: 'prod-8', productNameBn: 'লাক্স সাবান ১০০ গ্রাম', productNameEn: 'Lux Soap Bar 100g', quantity: 10, unitPrice: 55, costBasis: 48, deductedBatches: [{ batchCode: 'SOP-2611', qty: 10, expiryDate: addDaysISO(240) }] },
      { productId: 'prod-10', productNameBn: 'হুইল পাওয়ার ডিটারজেন্ট ৫০০ গ্রাম', productNameEn: 'Wheel Power Detergent 500g', quantity: 8, unitPrice: 78, costBasis: 68, deductedBatches: [{ batchCode: 'DET-2611', qty: 8, expiryDate: addDaysISO(280) }] },
    ],
    subtotal: 1174, discount: 24, total: 1150, estimatedProfit: 126, paymentMethod: 'nagad',
  },
];

export const INITIAL_PURCHASES: PurchaseRecord[] = [
  { id: 'po-1', poNumber: 'PO-2612-011', supplierName: 'মৌলভীবাজার হোলসেল ট্রেডার্স', branchId: 'branch-main-1', date: daysAgoISO(3).slice(0, 10), itemsCount: 4, totalCost: 18450, status: 'received' },
  { id: 'po-2', poNumber: 'PO-2612-012', supplierName: 'ইউনিলিভার ডিস্ট্রিবিউশন মিরপুর', branchId: 'branch-main-1', date: daysAgoISO(1).slice(0, 10), itemsCount: 3, totalCost: 9240, status: 'ordered' },
];

export const INITIAL_KHATA: CreditCustomer[] = [
  { id: 'kh-1', name: 'মোঃ সাইফুল ইসলাম', phone: '01722998811', area: 'সেনপাড়া রোড ৩', itemsSummary: 'মিনিকেট চাল ১০ কেজি, সয়াবিন তেল ২ লিটার', dueAmount: 1450, creditDate: daysAgoISO(16).slice(0, 10), lastUpdated: daysAgoISO(16).slice(0, 10), notes: 'মাসিক বাজারের বাকি' },
  { id: 'kh-2', name: 'নাসরিন আক্তার', phone: '01911445566', area: 'পর্বতা ২ নং গলি', itemsSummary: 'গুঁড়া দুধ ৪০০ গ্রাম, চিনি ২ কেজি', dueAmount: 680, creditDate: daysAgoISO(5).slice(0, 10), lastUpdated: daysAgoISO(5).slice(0, 10), notes: 'তেল ও গুঁড়া দুধ' },
  { id: 'kh-3', name: 'কামাল উদ্দিন', phone: '01675889900', area: 'মিরপুর ১০ গোলচত্বর', itemsSummary: 'চা পাতা ৫ প্যাকেট, বিস্কুট ২ কার্টন, চিনি ৫ কেজি', dueAmount: 2300, creditDate: daysAgoISO(19).slice(0, 10), lastUpdated: daysAgoISO(19).slice(0, 10), notes: 'চায়ের দোকানের সাপ্তাহিক হিসাব' },
];

export const INITIAL_DISTRIBUTORS: Distributor[] = [
  { id: 'dist-1', name: 'মৌলভীবাজার গ্রোসারি সাপ্লাই কোং', categories: ['rice_pulses', 'oil_spices', 'daily_essentials'], area: 'পুরান ঢাকা ও মিরপুর ডেলিভারি', phone: '01711009988', minOrderBDT: 5000, deliveryDays: '২৪ ঘণ্টার মধ্যে' },
  { id: 'dist-2', name: 'বেঙ্গল এফএমসিজি ডিস্ট্রিবিউশন', categories: ['snacks_biscuits', 'beverages_dairy'], area: 'ঢাকা উত্তর ও দক্ষিণ', phone: '01812334477', minOrderBDT: 3000, deliveryDays: 'প্রতি রবি ও বুধবার' },
  { id: 'dist-3', name: 'পদ্মা হাইজিন অ্যান্ড হোম কেয়ার', categories: ['soap_cleaning'], area: 'সারা ঢাকা সিটি', phone: '01915667788', minOrderBDT: 2500, deliveryDays: '৪৮ ঘণ্টার মধ্যে' },
];

export const INITIAL_NOTIFICATIONS: AppNotification[] = [
  { id: 'notif-1', titleBn: 'মেয়াদ সতর্কতা: গুঁড়া দুধ', titleEn: 'Expiry Alert: Milk Powder', bodyBn: 'মার্কস গুঁড়া দুধ (ব্যাচ MLK-2608) ৬ দিনের মধ্যে মেয়াদোত্তীর্ণ হবে।', bodyEn: 'Marks Milk Powder (Batch MLK-2608) expires in 6 days.', tone: 'warning', createdAt: daysAgoISO(0, 9), read: false },
  { id: 'notif-2', titleBn: 'কম স্টক: মসুর ডাল ও চা পাতা', titleEn: 'Low Stock: Masoor Dal & Tea', bodyBn: '২টি পণ্যের স্টক রি-অর্ডার সীমার নিচে নেমে এসেছে।', bodyEn: '2 products have dropped below reorder threshold.', tone: 'info', createdAt: daysAgoISO(0, 8), read: false },
];

export const STARTER_RECOMMENDATION_CATALOG: Omit<StarterRecommendationItem, 'selected'>[] = [
  { id: 'rec-1', nameBn: 'মিনিকেট চাল (৫০ কেজি বস্তা)', nameEn: 'Miniket Rice (50kg Sack)', category: 'rice_pulses', unitBn: 'কেজি', unitEn: 'kg', suggestedQty: 100, unitCost: 68, suggestedSellPrice: 76, priority: 'essential', shelfLifeDays: 180, requiresFridge: false },
  { id: 'rec-2', nameBn: 'সয়াবিন তেল ২ লিটার', nameEn: 'Soyabean Oil 2L', category: 'oil_spices', unitBn: 'বোতল', unitEn: 'bottle', suggestedQty: 24, unitCost: 318, suggestedSellPrice: 342, priority: 'essential', shelfLifeDays: 240, requiresFridge: false },
  { id: 'rec-3', nameBn: 'দেশি মসুর ডাল', nameEn: 'Red Lentils (Masoor)', category: 'rice_pulses', unitBn: 'কেজি', unitEn: 'kg', suggestedQty: 30, unitCost: 122, suggestedSellPrice: 138, priority: 'essential', shelfLifeDays: 150, requiresFridge: false },
  { id: 'rec-4', nameBn: 'চিনি ও লবণ কম্বো প্যাক', nameEn: 'Sugar & Salt Essentials', category: 'daily_essentials', unitBn: 'প্যাকেট', unitEn: 'pack', suggestedQty: 40, unitCost: 82, suggestedSellPrice: 95, priority: 'essential', shelfLifeDays: 365, requiresFridge: false },
  { id: 'rec-5', nameBn: 'বিস্কুট ও চানাচুর (বৈচিত্র্য)', nameEn: 'Biscuits & Snacks Assortment', category: 'snacks_biscuits', unitBn: 'প্যাকেট', unitEn: 'pack', suggestedQty: 80, unitCost: 18, suggestedSellPrice: 24, priority: 'essential', shelfLifeDays: 120, requiresFridge: false },
  { id: 'rec-6', nameBn: 'সাবান ও ডিটারজেন্ট প্যাক', nameEn: 'Bath Soap & Detergent', category: 'soap_cleaning', unitBn: 'পিস', unitEn: 'pc', suggestedQty: 45, unitCost: 54, suggestedSellPrice: 64, priority: 'essential', shelfLifeDays: 365, requiresFridge: false },
  { id: 'rec-7', nameBn: 'প্যাকেটজাত তরল দুধ ও কোল্ড ড্রিংকস', nameEn: 'UHT Milk & Cold Beverages', category: 'beverages_dairy', unitBn: 'প্যাক', unitEn: 'pack', suggestedQty: 36, unitCost: 75, suggestedSellPrice: 90, priority: 'optional', shelfLifeDays: 14, requiresFridge: true },
  { id: 'rec-8', nameBn: 'ইস্পাহানি চা ও কফি মিনি প্যাক', nameEn: 'Tea & Coffee Mini Packs', category: 'beverages_dairy', unitBn: 'প্যাকেট', unitEn: 'pack', suggestedQty: 30, unitCost: 92, suggestedSellPrice: 108, priority: 'optional', shelfLifeDays: 200, requiresFridge: false },
];

export const DEFAULT_BUDGET_WEIGHTS: Record<ProductCategoryKey, number> = {
  rice_pulses: 28, oil_spices: 22, daily_essentials: 16, snacks_biscuits: 14, beverages_dairy: 12, soap_cleaning: 8,
};

/* ================= AUTH & USER ID GENERATION ================= */
const ACCOUNTS_KEY = 'accounts';
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const BANGLA_PHONETIC_MAP: Record<string, string> = {
  'অ': 'o', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou',
  'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh',
  'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n',
  'প': 'p', 'ফ': 'ph', 'ব': 'b', 'ভ': 'bh', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh', 'স': 's', 'হ': 'h',
  'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y', 'ং': 'ng', 'ঃ': 'h', 'ঁ': '',
  'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': '',
};

export function extractNameToken(fullName: string): string {
  const tokens = fullName.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 'owner';
  const lastToken = tokens[tokens.length - 1];
  let ascii = '';
  for (const ch of lastToken) {
    if (/[a-zA-Z]/.test(ch)) ascii += ch.toLowerCase();
    else if (BANGLA_PHONETIC_MAP[ch] !== undefined) ascii += BANGLA_PHONETIC_MAP[ch];
  }
  const cleaned = ascii.replace(/[^a-z]/g, '').slice(0, 12);
  return cleaned.length >= 2 ? cleaned : 'owner';
}

export function getRegisteredAccounts(): OwnerAccount[] {
  return readStorage<OwnerAccount[]>(ACCOUNTS_KEY, EXISTING_MOCK_ACCOUNTS);
}

export async function generateUniqueUserId(fullName: string): Promise<string> {
  await wait(240);
  const base = extractNameToken(fullName);
  const existingIds = new Set(getRegisteredAccounts().map((a) => a.userId.toLowerCase()));
  for (let i = 0; i < 25; i += 1) {
    const candidate = `${base}${Math.floor(1000 + Math.random() * 9000)}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  return `${base}${String(Date.now()).slice(-4)}`;
}

export interface RegisterPayload {
  userId: string;
  ownerName: string;
  shopName: string;
  phone: string;
  password: string;
  journey: JourneyType;
  pilotZone?: DhakaPilotZone;
  marketEnvironment?: MarketEnvironment;
  shopSize?: ShopSize;
  hasRefrigeration?: boolean;
  startupBudget?: number;
  branches: Branch[];
}

export async function registerOwnerAccount(payload: RegisterPayload): Promise<{ account: OwnerAccount; branches: Branch[] }> {
  await wait(550);
  const accounts = getRegisteredAccounts();
  let finalUserId = payload.userId.trim().toLowerCase();
  const taken = new Set(accounts.map((a) => a.userId.toLowerCase()));
  while (taken.has(finalUserId) || !/^[a-z]{2,12}\d{4}$/.test(finalUserId)) {
    finalUserId = `${extractNameToken(payload.ownerName)}${Math.floor(1000 + Math.random() * 9000)}`;
  }

  const newAccount: OwnerAccount = {
    userId: finalUserId,
    ownerName: payload.ownerName.trim(),
    shopName: payload.shopName.trim(),
    phone: payload.phone.trim(),
    passwordHashSim: `sim_argon2_${btoa(unescape(encodeURIComponent(payload.password))).slice(0, 16)}`,
    journey: payload.journey,
    pilotZone: payload.pilotZone,
    marketEnvironment: payload.marketEnvironment,
    shopSize: payload.shopSize,
    hasRefrigeration: payload.hasRefrigeration,
    startupBudget: payload.startupBudget,
    onboardingCompleted: false,
    onboardingStep: 1,
    createdAt: new Date().toISOString(),
  };

  writeStorage(ACCOUNTS_KEY, [...accounts, newAccount]);
  return { account: newAccount, branches: payload.branches };
}

export async function loginOwnerAccount(userId: string, password: string): Promise<OwnerAccount> {
  await wait(450);
  const normalized = userId.trim().toLowerCase();
  const found = getRegisteredAccounts().find((a) => a.userId.toLowerCase() === normalized);
  if (!found || password.length < 8) throw new Error('INVALID_CREDENTIALS');
  return found;
}

/* ================= BRANCH & LOCATION ================= */
function nearestAreaFromCoords(lat: number, lng: number) {
  let best = { district: 'Dhaka', area: 'Mirpur 10', dist: Infinity };
  for (const d of BANGLADESH_DISTRICTS) {
    for (const a of d.areas) {
      const dist = Math.hypot(a.lat - lat, a.lng - lng);
      if (dist < best.dist) best = { district: d.district, area: a.name, dist };
    }
  }
  return best;
}

export async function detectBranchLocation() {
  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 5500, maximumAge: 60000 });
      });
      const { latitude, longitude } = pos.coords;
      const nearest = nearestAreaFromCoords(latitude, longitude);
      return {
        lat: Number(latitude.toFixed(5)),
        lng: Number(longitude.toFixed(5)),
        district: nearest.district,
        area: nearest.area,
        roadOrMarket: `${nearest.area} Main Road`,
        address: `${nearest.area}, ${nearest.district}`,
      };
    } catch {
      throw new Error('GPS_PERMISSION_DENIED');
    }
  }
  await wait(450);
  throw new Error('GPS_PERMISSION_DENIED');
}

export async function reverseGeocodeMock(lat: number, lng: number) {
  await wait(160);
  const nearest = nearestAreaFromCoords(lat, lng);
  return { district: nearest.district, area: nearest.area, address: `${nearest.area} বাজার সংলগ্ন, ${nearest.district}` };
}

export function createDefaultBranch(partial?: Partial<Branch>): Branch {
  return {
    id: `branch-${Date.now()}`,
    name: 'প্রধান শাখা',
    isDefault: true,
    district: 'Dhaka',
    area: 'Mirpur 10',
    roadOrMarket: 'সেনপাড়া পর্বতা বাজার রোড',
    address: 'সেনপাড়া পর্বতা, মিরপুর ১০, ঢাকা',
    lat: 23.8069,
    lng: 90.3687,
    locationMethod: 'manual',
    phone: '',
    ...partial,
  };
}

/* ================= INVENTORY & FEFO ================= */
export type StockHealth = 'in_stock' | 'low_stock' | 'out_of_stock';
export type ExpiryHealth = 'healthy' | 'expiring_soon' | 'expired';

export function getBranchQuantity(product: Product, branchId: string): number {
  return product.batches.filter((b) => b.branchId === branchId).reduce((sum, b) => sum + b.quantity, 0);
}

export function getStockHealth(product: Product, branchId: string): StockHealth {
  const qty = getBranchQuantity(product, branchId);
  if (qty <= 0) return 'out_of_stock';
  return qty <= product.reorderLevel ? 'low_stock' : 'in_stock';
}

export function getEarliestExpiryBatch(product: Product, branchId: string): ProductBatch | null {
  return product.batches.filter((b) => b.branchId === branchId && b.quantity > 0).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0] ?? null;
}

export function getExpiryHealth(product: Product, branchId: string): ExpiryHealth {
  const active = product.batches.filter((b) => b.branchId === branchId && b.quantity > 0);
  if (active.length === 0) return 'healthy';
  let hasExpiring = false;
  for (const b of active) {
    const days = daysUntil(b.expiryDate);
    if (days < 0) return 'expired';
    if (days <= 14) hasExpiring = true;
  }
  return hasExpiring ? 'expiring_soon' : 'healthy';
}

export function deductStockFEFO(product: Product, branchId: string, requestedQty: number) {
  let remaining = requestedQty;
  const deductedBatches: { batchCode: string; qty: number; expiryDate: string }[] = [];
  const branchBatches = product.batches
    .filter((b) => b.branchId === branchId && b.quantity > 0)
    .sort((a, b) => {
      const aExp = daysUntil(a.expiryDate) < 0 ? 1 : 0;
      const bExp = daysUntil(b.expiryDate) < 0 ? 1 : 0;
      return aExp !== bExp ? aExp - bExp : a.expiryDate.localeCompare(b.expiryDate);
    });

  const deductionsById = new Map<string, number>();
  let totalCost = 0;

  for (const batch of branchBatches) {
    if (remaining <= 0) break;
    const take = Math.min(batch.quantity, remaining);
    if (take > 0) {
      deductionsById.set(batch.id, take);
      deductedBatches.push({ batchCode: batch.batchCode, qty: take, expiryDate: batch.expiryDate });
      totalCost += take * batch.purchasePrice;
      remaining -= take;
    }
  }

  const updatedBatches = product.batches.map((b) => {
    const deduct = deductionsById.get(b.id) ?? 0;
    return deduct > 0 ? { ...b, quantity: Math.max(0, b.quantity - deduct) } : b;
  });

  const actualDeducted = requestedQty - remaining;
  return {
    updatedProduct: { ...product, batches: updatedBatches },
    deductedBatches,
    weightedCostBasis: actualDeducted > 0 ? totalCost / actualDeducted : product.purchasePrice,
  };
}

/* ================= SALES / POS ================= */
export interface CartLine {
  product: Product;
  quantity: number;
}

export async function processSimulatedSale(params: {
  cart: CartLine[];
  branchId: string;
  discount: number;
  paymentMethod: PaymentMethod;
  customerName?: string;
  allProducts: Product[];
}): Promise<{ transaction: SaleTransaction; updatedProducts: Product[] }> {
  await wait(280);
  const productMap = new Map(params.allProducts.map((p) => [p.id, p]));
  const saleItems: SaleItem[] = [];
  let subtotal = 0;
  let totalCost = 0;

  for (const line of params.cart) {
    const current = productMap.get(line.product.id) ?? line.product;
    const { updatedProduct, deductedBatches, weightedCostBasis } = deductStockFEFO(current, params.branchId, line.quantity);
    productMap.set(current.id, updatedProduct);
    subtotal += line.quantity * current.sellingPrice;
    totalCost += line.quantity * weightedCostBasis;
    saleItems.push({
      productId: current.id,
      productNameBn: current.nameBn,
      productNameEn: current.nameEn,
      quantity: line.quantity,
      unitPrice: current.sellingPrice,
      costBasis: Number(weightedCostBasis.toFixed(2)),
      deductedBatches,
    });
  }

  const safeDiscount = Math.min(Math.max(0, params.discount), subtotal);
  const total = subtotal - safeDiscount;
  return {
    transaction: {
      id: `sale-${Date.now()}`,
      invoiceNo: `INV-${String(Date.now()).slice(-6)}`,
      branchId: params.branchId,
      createdAt: new Date().toISOString(),
      items: saleItems,
      subtotal,
      discount: safeDiscount,
      total,
      estimatedProfit: Math.round(total - totalCost),
      paymentMethod: params.paymentMethod,
      customerName: params.customerName?.trim() || undefined,
    },
    updatedProducts: Array.from(productMap.values()),
  };
}

/* ================= ANALYTICS, FORECAST & RECOMMENDATIONS ================= */
export function computeDashboardMetrics(products: Product[], sales: SaleTransaction[], branchId: string) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const branchSales = sales.filter((s) => s.branchId === branchId);
  let inventoryValue = 0;
  let lowStockCount = 0;
  let expiringCount = 0;

  for (const p of products) {
    inventoryValue += getBranchQuantity(p, branchId) * p.purchasePrice;
    const stockState = getStockHealth(p, branchId);
    if (stockState === 'low_stock' || stockState === 'out_of_stock') lowStockCount += 1;
    const expState = getExpiryHealth(p, branchId);
    if (expState === 'expiring_soon' || expState === 'expired') expiringCount += 1;
  }

  return {
    todaySales: branchSales.filter((s) => s.createdAt.slice(0, 10) === todayStr).reduce((sum, s) => sum + s.total, 0),
    totalRevenue: branchSales.reduce((sum, s) => sum + s.total, 0),
    estimatedGrossProfit: branchSales.reduce((sum, s) => sum + s.estimatedProfit, 0),
    inventoryValue,
    lowStockCount,
    expiringCount,
  };
}

export function buildCategoryDistribution(products: Product[], branchId: string, lang: Language) {
  const labels: Record<ProductCategoryKey, { bn: string; en: string; color: string }> = {
    rice_pulses: { bn: 'চাল ও ডাল', en: 'Rice & Pulses', color: '#D9AD35' },
    oil_spices: { bn: 'তেল ও মসলা', en: 'Oil & Spices', color: '#39865A' },
    snacks_biscuits: { bn: 'বিস্কুট ও স্ন্যাকস', en: 'Biscuits & Snacks', color: '#C58A28' },
    beverages_dairy: { bn: 'পানীয় ও দুগ্ধজাত', en: 'Beverages & Dairy', color: '#7D5A3C' },
    soap_cleaning: { bn: 'সাবান ও পরিষ্কার', en: 'Soap & Cleaning', color: '#B94A42' },
    daily_essentials: { bn: 'দৈনন্দিন পণ্য', en: 'Daily Essentials', color: '#9C8368' },
  };
  const totals = new Map<ProductCategoryKey, number>();
  for (const p of products) {
    const val = getBranchQuantity(p, branchId) * p.sellingPrice;
    totals.set(p.category, (totals.get(p.category) ?? 0) + val);
  }
  return Array.from(totals.entries())
    .filter(([, v]) => v > 0)
    .map(([key, value]) => ({ key, name: lang === 'bn' ? labels[key].bn : labels[key].en, value, color: labels[key].color }));
}

export function buildRevenueTrendData(lang: Language, branchMultiplier = 1) {
  const days = lang === 'bn' ? ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র'] : ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const base = [
    { staples: 5400, fmcg: 3200, dairy: 2100 },
    { staples: 6100, fmcg: 3600, dairy: 2450 },
    { staples: 5800, fmcg: 3900, dairy: 2300 },
    { staples: 6900, fmcg: 4100, dairy: 2700 },
    { staples: 7200, fmcg: 4500, dairy: 2950 },
    { staples: 8400, fmcg: 4800, dairy: 3300 },
    { staples: 9100, fmcg: 5200, dairy: 3650 },
  ];
  return days.map((day, i) => ({
    day,
    staples: Math.round(base[i].staples * branchMultiplier),
    fmcg: Math.round(base[i].fmcg * branchMultiplier),
    dairy: Math.round(base[i].dairy * branchMultiplier),
  }));
}

export function buildSimulatedForecast(products: Product[], branchId: string, horizonDays: 7 | 30) {
  return products.slice(0, 6).map((p, idx) => {
    const currentStock = getBranchQuantity(p, branchId);
    const projectedDemand = Math.round(Math.max(1.5, ((idx % 4) + 1.8) * (horizonDays === 7 ? 1 : 0.95)) * horizonDays);
    return {
      productId: p.id,
      nameBn: p.nameBn,
      nameEn: p.nameEn,
      currentStock,
      projectedDemand,
      recommendedOrder: Math.max(0, projectedDemand + p.reorderLevel - currentStock),
    };
  });
}

export async function getStarterRecommendations(owner: OwnerAccount | null): Promise<{
  items: StarterRecommendationItem[];
  allocations: BudgetAllocationSlice[];
}> {
  await wait(420);
  const budget = owner?.startupBudget ?? 100000;
  const sizeFactor = owner?.shopSize === 'large' ? 1.45 : owner?.shopSize === 'medium' ? 1.0 : 0.7;
  const hasFridge = owner?.hasRefrigeration ?? true;

  return {
    items: STARTER_RECOMMENDATION_CATALOG.map((item) => ({
      ...item,
      suggestedQty: Math.max(5, Math.round((item.suggestedQty * sizeFactor * (budget / 100000)) / 2) * 2),
      selected: item.priority === 'essential' && (!item.requiresFridge || hasFridge),
    })),
    allocations: (Object.keys(DEFAULT_BUDGET_WEIGHTS) as ProductCategoryKey[]).map((category) => {
      const percent = DEFAULT_BUDGET_WEIGHTS[category];
      return { category, percent, amount: Math.round((budget * percent) / 100) };
    }),
  };
}

/* ================= AI COPILOT ================= */
export async function generateCopilotReply(params: {
  prompt: string;
  products: Product[];
  sales: SaleTransaction[];
  branchId: string;
  lang: Language;
}): Promise<string> {
  await wait(650);
  const { prompt, products, sales, branchId, lang } = params;
  const q = prompt.toLowerCase();
  const metrics = computeDashboardMetrics(products, sales, branchId);
  const lowStockItems = products.filter((p) => {
    const s = getStockHealth(p, branchId);
    return s === 'low_stock' || s === 'out_of_stock';
  });

  const soldMap = new Map<string, number>();
  for (const s of sales.filter((tx) => tx.branchId === branchId)) {
    for (const item of s.items) soldMap.set(item.productId, (soldMap.get(item.productId) ?? 0) + item.quantity);
  }
  const topProduct = [...products].sort((a, b) => (soldMap.get(b.id) ?? 0) - (soldMap.get(a.id) ?? 0))[0];

  if (q.includes('কম') || q.includes('stock') || q.includes('low') || q.includes('স্টক')) {
    if (lowStockItems.length === 0) {
      return lang === 'bn' ? 'এই শাখায় বর্তমানে কোনো পণ্যের স্টক বিপদসীমার নিচে নেই।' : 'All products in this branch are currently above their reorder threshold.';
    }
    const list = lowStockItems
      .map((p) => lang === 'bn' ? `• ${p.nameBn} — বাকি ${getBranchQuantity(p, branchId)} ${p.unitBn} (ন্যূনতম ${p.reorderLevel})` : `• ${p.nameEn} — ${getBranchQuantity(p, branchId)} ${p.unitEn} left`)
      .join('\n');
    return lang === 'bn' ? `বর্তমানে ${lowStockItems.length}টি পণ্যের স্টক কম আছে:\n${list}\n\nপরামর্শ: দ্রুত রিস্টক অর্ডার করুন।` : `${lowStockItems.length} items are running low:\n${list}`;
  }

  if (q.includes('লাভ') || q.includes('profit') || q.includes('আয়')) {
    return lang === 'bn'
      ? `সক্রিয় শাখার হিসাব:\n• আজকের বিক্রি: ${formatBDT(metrics.todaySales, lang)}\n• মোট বিক্রি: ${formatBDT(metrics.totalRevenue, lang)}\n• আনুমানিক লাভ: ${formatBDT(metrics.estimatedGrossProfit, lang)}`
      : `Active branch ledger:\n• Today's Sales: ${formatBDT(metrics.todaySales, lang)}\n• Revenue: ${formatBDT(metrics.totalRevenue, lang)}\n• Est. Profit: ${formatBDT(metrics.estimatedGrossProfit, lang)}`;
  }

  if (q.includes('বেশি বিক্রি') || q.includes('top') || q.includes('selling')) {
    const qty = topProduct ? soldMap.get(topProduct.id) ?? 0 : 0;
    return lang === 'bn'
      ? `সবচেয়ে বেশি চাহিদাসম্পন্ন পণ্য হলো "${topProduct?.nameBn}" (${qty} ${topProduct?.unitBn})।`
      : `Top-performing item right now is "${topProduct?.nameEn}" (${qty} ${topProduct?.unitEn} sold).`;
  }

  return lang === 'bn'
    ? `সক্রিয় শাখার সারসংক্ষেপ:\n• স্টক মূল্য: ${formatBDT(metrics.inventoryValue, lang)}\n• কম স্টকের পণ্য: ${lowStockItems.length}টি\n• শিগগির মেয়াদ শেষ: ${metrics.expiringCount}টি`
    : `Active branch snapshot:\n• Inventory Value: ${formatBDT(metrics.inventoryValue, lang)}\n• Low-stock items: ${lowStockItems.length}\n• Expiring alerts: ${metrics.expiringCount}`;
}
