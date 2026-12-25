export interface DhakaPilotZone {
  zone_id: string
  zone_name: string
  zone_name_bn: string
  included_areas: string[]
  included_areas_bn: string
}

export const DHAKA_PILOT_ZONES: DhakaPilotZone[] = [
  {
    zone_id: 'DHA-01',
    zone_name: 'Central Dhaka',
    zone_name_bn: 'মধ্য ঢাকা',
    included_areas: ['Dhanmondi', 'Kalabagan', 'New Market'],
    included_areas_bn: 'ধানমন্ডি, কলাবাগান, নিউ মার্কেট',
  },
  {
    zone_id: 'DHA-02',
    zone_name: 'North Dhaka',
    zone_name_bn: 'উত্তর ঢাকা',
    included_areas: ['Uttara', 'Airport', 'Khilkhet'],
    included_areas_bn: 'উত্তরা, এয়ারপোর্ট, খিলক্ষেত',
  },
  {
    zone_id: 'DHA-03',
    zone_name: 'Gulshan Zone',
    zone_name_bn: 'গুলশান জোন',
    included_areas: ['Gulshan', 'Banani', 'Baridhara'],
    included_areas_bn: 'গুলশান, বনানী, বারিধারা',
  },
  {
    zone_id: 'DHA-04',
    zone_name: 'Mirpur Zone',
    zone_name_bn: 'মিরপুর জোন',
    included_areas: ['Mirpur 1–14', 'Pallabi'],
    included_areas_bn: 'মিরপুর ১–১৪, পল্লবী',
  },
  {
    zone_id: 'DHA-05',
    zone_name: 'Old Dhaka',
    zone_name_bn: 'পুরান ঢাকা',
    included_areas: ['Chawkbazar', 'Lalbagh', 'Bangshal'],
    included_areas_bn: 'চকবাজার, লালবাগ, বংশাল',
  },
  {
    zone_id: 'DHA-06',
    zone_name: 'Mohammadpur Zone',
    zone_name_bn: 'মোহাম্মদপুর জোন',
    included_areas: ['Mohammadpur', 'Adabor'],
    included_areas_bn: 'মোহাম্মদপুর, আদাবর',
  },
  {
    zone_id: 'DHA-07',
    zone_name: 'East Dhaka',
    zone_name_bn: 'পূর্ব ঢাকা',
    included_areas: ['Badda', 'Rampura', 'Aftabnagar'],
    included_areas_bn: 'বাড্ডা, রামপুরা, আফতাবনগর',
  },
  {
    zone_id: 'DHA-08',
    zone_name: 'South-East Dhaka',
    zone_name_bn: 'দক্ষিণ-পূর্ব ঢাকা',
    included_areas: ['Jatrabari', 'Demra', 'Shyampur'],
    included_areas_bn: 'যাত্রাবাড়ী, ডেমরা, শ্যামপুর',
  },
]

export interface MarketAreaTypeOption {
  value: string
  labelEn: string
  labelBn: string
}

export const BENCHMARK_AREA_TYPES: MarketAreaTypeOption[] = [
  {
    value: 'Middle-income residential',
    labelEn: 'Middle-income residential',
    labelBn: 'মধ্যবিত্ত আবাসিক এলাকা',
  },
  {
    value: 'Lower-income / dense urban residential',
    labelEn: 'Lower-income / dense urban residential',
    labelBn: 'ঘনবসতিপূর্ণ সাধারণ আবাসিক এলাকা',
  },
  {
    value: 'Garment / industrial worker areas',
    labelEn: 'Garment / industrial worker areas',
    labelBn: 'গার্মেন্টস ও শিল্প শ্রমিক এলাকা',
  },
  {
    value: 'Commercial / office areas',
    labelEn: 'Commercial / office areas',
    labelBn: 'বাণিজ্যিক ও অফিস এলাকা',
  },
  {
    value: 'Mixed-income urban neighbourhoods',
    labelEn: 'Mixed-income urban neighbourhoods',
    labelBn: 'মিশ্র নগর এলাকা',
  },
  {
    value: 'Premium / affluent residential',
    labelEn: 'Premium / affluent residential',
    labelBn: 'উচ্চবিত্ত আবাসিক এলাকা',
  },
  {
    value: 'University / student areas',
    labelEn: 'University / student areas',
    labelBn: 'বিশ্ববিদ্যালয় ও শিক্ষার্থী এলাকা',
  },
  {
    value: 'Semi-urban / small-town markets',
    labelEn: 'Semi-urban / small-town markets',
    labelBn: 'উপশহর ও মফস্বল বাজার',
  },
  {
    value: 'Rural-market or peri-urban areas',
    labelEn: 'Rural-market or peri-urban areas',
    labelBn: 'গ্রামীণ বা শহরতলি বাজার',
  },
]

export interface BusinessSizeOption {
  value: string
  labelEn: string
  labelBn: string
}

export const BUSINESS_SIZES: BusinessSizeOption[] = [
  { value: 'Micro', labelEn: 'Micro Kirana Shop', labelBn: 'অতি ক্ষুদ্র মুদি দোকান (Micro)' },
  { value: 'Small', labelEn: 'Small Grocery Shop', labelBn: 'ছোট মুদি দোকান (Small)' },
  { value: 'Medium', labelEn: 'Medium Grocery Store', labelBn: 'মাঝারি গ্রোসারি স্টোর (Medium)' },
  { value: 'Large supermarket', labelEn: 'Large Supermarket', labelBn: 'বড় সুপারমার্কেট (Large)' },
  { value: 'Premium supermarket', labelEn: 'Premium Supermarket', labelBn: 'প্রিমিয়াম সুপারমার্কেট (Premium)' },
]
