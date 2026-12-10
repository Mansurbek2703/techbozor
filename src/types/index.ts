export type Region = 
  | 'Toshkent shahri'
  | 'Toshkent viloyati'
  | 'Samarqand'
  | 'Farg‘ona'
  | 'Andijon'
  | 'Namangan'
  | 'Buxoro'
  | 'Xorazm'
  | 'Qashqadaryo'
  | 'Surxondaryo'
  | 'Jizzax'
  | 'Sirdaryo'
  | 'Navoiy'
  | 'Qoraqalpog‘iston';

export const UZBEKISTAN_REGIONS: Region[] = [
  'Toshkent shahri',
  'Toshkent viloyati',
  'Samarqand',
  'Farg‘ona',
  'Andijon',
  'Namangan',
  'Buxoro',
  'Xorazm',
  'Qashqadaryo',
  'Surxondaryo',
  'Jizzax',
  'Sirdaryo',
  'Navoiy',
  'Qoraqalpog‘iston',
];

export type CategoryKey = 
  | 'tv'
  | 'fridge'
  | 'washing'
  | 'ac'
  | 'vacuum'
  | 'stove'
  | 'microwave'
  | 'phone'
  | 'laptop'
  | 'auto'
  | 'build'
  | 'furniture'
  | 'clothes'
  | 'tools'
  | 'other'
  | (string & {});

export interface CategoryInfo {
  id: CategoryKey;
  name: string;
  iconName: string;
  description: string;
  filters: FilterDefinition[];
}

export interface FilterDefinition {
  id: string;
  label: string;
  type: 'select' | 'range' | 'radio';
  options?: string[];
}

export interface PurchaseRequest {
  id: string; // e.g. REQ-9281
  buyerName: string;
  buyerPhone: string;
  category: CategoryKey;
  description: string;
  budget: number; // so'm
  region: Region;
  district?: string;
  specifications: Record<string, any>;
  durationDays: number; // eski talablar uchun (kun)
  /** Yangi talablar soatlarda amal qiladi (standart 14 soat) */
  durationHours?: number;
  createdAt: string; // ISO
  expiresAt: string; // ISO
  status: 'active' | 'closed' | 'expired' | 'fulfilled';
  smsConsent: boolean;
  telegramUserId?: string;
  telegramUsername?: string;
  productTitle?: string;
  currentPrice?: string;
  currentStore?: string;
  productUrl?: string;
  adminOfferNote?: string;
  assignedSellerId?: string;
  assignedSellerName?: string;
  aiExtracted?: {
    category: string;
    budget: number;
    specs: Record<string, any>;
  };
}

export interface Offer {
  id: string; // e.g. OFF-3104
  requestId: string;
  sellerId: string;
  sellerName: string;
  sellerShopName: string;
  sellerPhone: string;
  sellerRegion: Region;
  productName: string;
  brand: string;
  model: string;
  price: number; // so'm
  condition: 'new' | 'ideal' | 'used';
  description: string;
  imageUrl?: string;
  /** pending — sotuvchi Telegram kodini hali kiritmagan (xaridorga ko'rinmaydi) */
  status: 'pending' | 'sent' | 'viewed' | 'interested' | 'accepted' | 'rejected' | 'expired';
  createdAt: string;
  acceptedAt?: string;
}

export interface Seller {
  id: string;
  login: string;
  /** Faqat ro'yxatdan o'tishda kiritiladi; bazada scrypt xesh saqlanadi va hech qachon qaytarilmaydi */
  password?: string;
  telegramId?: string;
  telegramUsername?: string;
  deliveryAgreed?: boolean;
  shopName: string;
  ownerName: string;
  phone: string;
  sellerType: 'business' | 'individual';
  regions: Region[];
  /** "Viloyat|Tuman" ko'rinishida; viloyat uchun tuman tanlanmagan bo'lsa — butun viloyat */
  districts: string[];
  categories: CategoryKey[];
  /** Qabul qilinadigan talab yo'nalishlari (src/lib/specialties.ts) */
  specialties: string[];
  termsAcceptedAt?: string;
  isVerified: boolean;
  isBlocked: boolean;
  rating: number;
  createdAt: string;
}

export interface ProductItem {
  id: string;
  sellerId: string;
  category: CategoryKey | string;
  categoryName?: string;
  name: string;
  brand: string;
  model: string;
  price: number;
  condition: 'new' | 'ideal' | 'used';
  specifications: Record<string, string>;
  customAttributes?: Record<string, string>;
  imageUrl: string;
  region: Region;
  inStock: boolean;
  warranty?: string;
  delivery?: string;
  description?: string;
  createdAt: string;
}

export interface SMSLog {
  id: string;
  recipientPhone: string;
  recipientType: 'buyer' | 'seller';
  recipientName: string;
  message: string;
  sentAt: string;
  status: 'delivered' | 'sent' | 'failed';
  costSoM: number;
  relatedRequestId?: string;
  relatedOfferId?: string;
}

export interface TgUser {
  tgId: string;
  phone: string | null;
  region: string | null;
  username: string;
  firstName: string;
  updatedAt: string;
}

export interface PricePoint {
  source: string;
  price: number;
  observedAt: string;
}

export interface AIRecommendation {
  brand: string;
  model: string;
  category: string;
  categoryKey?: CategoryKey | string;
  estimatedPrice: number;
  specs: string[];
  reason: string;
  budgetMatchPercent: number;
  isEstimated: boolean;
  alternativeModels?: string[];
  imageUrl?: string;
  energyClass?: string;
  warrantyYears?: number;
  economicBenefit?: string;
  officialSource?: string;
  marketPriceRange?: string;
  detailedSpecs?: Record<string, string>;
}
