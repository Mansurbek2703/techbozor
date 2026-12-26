/**
 * Ma'lumotlar qatlami — PostgreSQL (avval JSON fayl edi).
 * Barcha funksiyalar async. Yozuvlar SQL darajasida atomar: parallel so'rovlarda yozuv yo'qolmaydi.
 */
import {
  PurchaseRequest,
  Offer,
  Seller,
  ProductItem,
  SMSLog,
  CategoryInfo,
  TgUser,
  PricePoint,
} from '@/types';
import { CATEGORIES as INITIAL_CATEGORIES } from './categories';
import { query, tx } from './db';
import { newId } from './ids';
import { hashPassword } from './password';
import { sellerMatchesRequestText } from './specialties';

/** Xaridor talabi amal qilish muddati (soat) */
export const REQUEST_TTL_HOURS = 14;

const iso = (v: any): string => (v instanceof Date ? v.toISOString() : v ? new Date(v).toISOString() : '');

// ---------- mapperlar ----------
function toCategory(r: any): CategoryInfo {
  return { id: r.id, name: r.name, iconName: r.icon_name, description: r.description, filters: r.filters || [] };
}

function toRequest(r: any): PurchaseRequest {
  const out: any = {
    ...(r.extra || {}),
    id: r.id,
    buyerName: r.buyer_name,
    buyerPhone: r.buyer_phone,
    category: r.category,
    description: r.description,
    budget: Number(r.budget),
    region: r.region,
    district: r.district,
    specifications: r.specifications || {},
    durationDays: r.duration_days,
    ...(r.duration_hours ? { durationHours: r.duration_hours } : {}),
    createdAt: iso(r.created_at),
    expiresAt: iso(r.expires_at),
    status: r.status,
    smsConsent: r.sms_consent,
  };
  const opt: Record<string, any> = {
    telegramUserId: r.telegram_user_id,
    telegramUsername: r.telegram_username,
    productTitle: r.product_title,
    currentPrice: r.current_price,
    currentStore: r.current_store,
    productUrl: r.product_url,
    adminOfferNote: r.admin_offer_note,
    assignedSellerId: r.assigned_seller_id,
    assignedSellerName: r.assigned_seller_name,
    aiExtracted: r.ai_extracted,
    acceptedOfferId: r.accepted_offer_id,
    acceptedAt: r.accepted_at ? iso(r.accepted_at) : null,
    dealCode: r.deal_code,
    dealConfirmedAt: r.deal_confirmed_at ? iso(r.deal_confirmed_at) : null,
    dealConfirmedBy: r.deal_confirmed_by,
    buyerRating: r.buyer_rating,
    buyerPriceKept: r.buyer_price_kept,
    buyerReview: r.buyer_review,
    deliveryAddress: r.delivery_address,
    deliveryLat: r.delivery_lat,
    deliveryLng: r.delivery_lng,
  };
  for (const [k, v] of Object.entries(opt)) if (v !== null && v !== undefined) out[k] = v;
  return out as PurchaseRequest;
}

function toOffer(r: any): Offer {
  return {
    id: r.id,
    requestId: r.request_id,
    sellerId: r.seller_id,
    sellerName: r.seller_name,
    sellerShopName: r.seller_shop_name,
    sellerPhone: r.seller_phone,
    sellerRegion: r.seller_region,
    productName: r.product_name,
    brand: r.brand,
    model: r.model,
    price: Number(r.price),
    condition: r.condition,
    description: r.description,
    ...(r.image_url ? { imageUrl: r.image_url } : {}),
    status: r.status,
    createdAt: iso(r.created_at),
    ...(r.accepted_at ? { acceptedAt: iso(r.accepted_at) } : {}),
    ...(r.warranty_months != null ? { warrantyMonths: Number(r.warranty_months) } : {}),
    ...(r.delivery_days != null ? { deliveryDays: Number(r.delivery_days) } : {}),
    ...(r.delivery_price != null ? { deliveryPrice: Number(r.delivery_price) } : {}),
    ...(r.installment_months != null ? { installmentMonths: Number(r.installment_months) } : {}),
    ...(r.installment_monthly != null ? { installmentMonthly: Number(r.installment_monthly) } : {}),
    ...(r.exact_model ? { exactModel: true } : {}),
    ...(r.cancelled_by ? { cancelledBy: r.cancelled_by } : {}),
  };
}

/** Parol xeshi hech qachon tashqariga chiqmaydi */
function toSeller(r: any): Seller {
  return {
    id: r.id,
    login: r.login,
    ...(r.telegram_id ? { telegramId: r.telegram_id } : {}),
    telegramUsername: r.telegram_username || '',
    shopName: r.shop_name,
    ownerName: r.owner_name,
    phone: r.phone,
    sellerType: r.seller_type,
    regions: r.regions || [],
    districts: r.districts || [],
    categories: r.categories || [],
    specialties: r.specialties || [],
    ...(r.terms_accepted_at ? { termsAcceptedAt: iso(r.terms_accepted_at) } : {}),
    deliveryAgreed: r.delivery_agreed,
    isVerified: r.is_verified,
    isBlocked: r.is_blocked,
    rating: Number(r.rating),
    createdAt: iso(r.created_at),
  };
}

function toProduct(r: any): ProductItem {
  return {
    id: r.id,
    sellerId: r.seller_id,
    category: r.category,
    categoryName: r.category_name || undefined,
    name: r.name,
    brand: r.brand,
    model: r.model,
    price: Number(r.price),
    condition: r.condition,
    specifications: r.specifications || {},
    customAttributes: r.custom_attributes || {},
    imageUrl: r.image_url,
    region: r.region,
    inStock: r.in_stock,
    warranty: r.warranty,
    delivery: r.delivery,
    description: r.description,
    createdAt: iso(r.created_at),
  };
}

function toSms(r: any): SMSLog {
  return {
    id: r.id,
    recipientPhone: r.recipient_phone,
    recipientType: r.recipient_type,
    recipientName: r.recipient_name,
    message: r.message,
    sentAt: iso(r.sent_at),
    status: r.status,
    costSoM: r.cost_som,
    ...(r.related_request_id ? { relatedRequestId: r.related_request_id } : {}),
    ...(r.related_offer_id ? { relatedOfferId: r.related_offer_id } : {}),
  };
}

function toTgUser(r: any): TgUser {
  return {
    tgId: r.tg_id,
    phone: r.phone,
    region: r.region,
    district: r.district,
    username: r.username,
    firstName: r.first_name,
    updatedAt: iso(r.updated_at),
  };
}

// ---------- CATEGORIES ----------
export async function getStoredCategories(): Promise<CategoryInfo[]> {
  let rows = await query('SELECT * FROM categories ORDER BY sort_order, created_at');
  if (rows.length === 0) {
    await tx(async (c) => {
      let i = 0;
      for (const cat of INITIAL_CATEGORIES) {
        await c.query(
          `INSERT INTO categories (id,name,icon_name,description,filters,sort_order) VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (id) DO NOTHING`,
          [cat.id, cat.name, cat.iconName, cat.description, JSON.stringify(cat.filters || []), i++]
        );
      }
    });
    rows = await query('SELECT * FROM categories ORDER BY sort_order, created_at');
  }
  return rows.map(toCategory);
}

export async function addCategory(category: CategoryInfo): Promise<CategoryInfo> {
  const rows = await query(
    `INSERT INTO categories (id,name,icon_name,description,filters,sort_order)
     VALUES ($1,$2,$3,$4,$5,(SELECT COALESCE(MAX(sort_order),0)+1 FROM categories))
     ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, icon_name=EXCLUDED.icon_name,
       description=EXCLUDED.description, filters=EXCLUDED.filters
     RETURNING *`,
    [String(category.id), category.name, category.iconName || 'Package', category.description || '', JSON.stringify(category.filters || [])]
  );
  return toCategory(rows[0]);
}

export async function deleteCategory(categoryId: string): Promise<boolean> {
  const rows = await query('DELETE FROM categories WHERE id=$1 RETURNING id', [categoryId]);
  return rows.length > 0;
}

// ---------- REQUESTS ----------
async function expireOldRequests(): Promise<void> {
  await query(`UPDATE requests SET status='expired' WHERE status='active' AND expires_at < now()`);
}

export async function getRequests(filter: { category?: string; region?: string; status?: string } = {}): Promise<PurchaseRequest[]> {
  await expireOldRequests();
  const where: string[] = [];
  const params: unknown[] = [];
  for (const [col, val] of [['category', filter.category], ['region', filter.region], ['status', filter.status]] as const) {
    if (val && val !== 'all') {
      params.push(val);
      where.push(`${col} = $${params.length}`);
    }
  }
  const rows = await query(
    `SELECT * FROM requests ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC`,
    params
  );
  return rows.map(toRequest);
}

/** Xaridorning o'z talablari (yangisi yuqorida) va har biriga kelgan takliflar soni / eng arzon narx */
export async function getRequestsOfBuyer(
  telegramUserId: string,
  limit = 50
): Promise<Array<{ request: PurchaseRequest; offersCount: number; bestPrice: number | null }>> {
  await expireOldRequests();
  const rows = await query(
    `SELECT r.*,
            (SELECT count(*)::int FROM offers o WHERE o.request_id = r.id AND o.status NOT IN ('pending','cancelled','rejected')) AS offers_count,
            (SELECT min(o.price) FROM offers o WHERE o.request_id = r.id AND o.status NOT IN ('pending','cancelled','rejected') AND o.price > 0) AS best_price
       FROM requests r
      WHERE r.telegram_user_id = $1
      ORDER BY r.created_at DESC
      LIMIT $2`,
    [String(telegramUserId), limit]
  );
  return rows.map((r: any) => ({
    request: toRequest(r),
    offersCount: Number(r.offers_count) || 0,
    bestPrice: r.best_price == null ? null : Number(r.best_price),
  }));
}

export async function getRequestById(id: string): Promise<PurchaseRequest | null> {
  await query(`UPDATE requests SET status='expired' WHERE id=$1 AND status='active' AND expires_at < now()`, [id]);
  const rows = await query('SELECT * FROM requests WHERE id=$1', [id]);
  return rows[0] ? toRequest(rows[0]) : null;
}

export async function getRequestsAssignedToSeller(sellerId: string): Promise<PurchaseRequest[]> {
  await expireOldRequests();
  const rows = await query('SELECT * FROM requests WHERE assigned_seller_id=$1 ORDER BY created_at DESC', [sellerId]);
  return rows.map(toRequest);
}

/** Talab matni: yo'nalish bo'yicha moslash shu matnga qaraladi */
export function requestMatchText(r: Pick<PurchaseRequest, 'productTitle' | 'description' | 'category'>): string {
  return `${r.productTitle || ''} ${r.description || ''} ${r.category && r.category !== 'other' ? r.category : ''}`;
}

/** Hudud mosligi: viloyat tanlangan bo'lishi kerak; agar sotuvchi shu viloyatdan tuman tanlagan bo'lsa — talab tumani ham mos bo'lishi kerak */
export function sellerCoversLocation(seller: Pick<Seller, 'regions' | 'districts'>, region: string, district?: string): boolean {
  if (!seller.regions.includes(region as any)) return false;
  const inRegion = (seller.districts || []).filter((d) => d.startsWith(`${region}|`));
  if (inRegion.length === 0 || !district) return true;
  return inRegion.includes(`${region}|${district}`);
}

export function sellerMatchesRequest(seller: Seller, r: PurchaseRequest): boolean {
  if (seller.isBlocked) return false;
  if (r.assignedSellerId === seller.id) return true;
  return sellerCoversLocation(seller, r.region, r.district) && sellerMatchesRequestText(seller.specialties, requestMatchText(r));
}

/** Sotuvchi hududi, tumani va yo'nalishiga mos faol talablar */
export async function getOpenRequestsForSeller(seller: Seller): Promise<PurchaseRequest[]> {
  await expireOldRequests();
  const rows = await query(
    `SELECT * FROM requests
      WHERE status='active' AND (assigned_seller_id IS NULL OR assigned_seller_id=$1)
        AND region = ANY($2::text[])
      ORDER BY created_at DESC LIMIT 300`,
    [seller.id, seller.regions || []]
  );
  return rows.map(toRequest).filter((r) => sellerMatchesRequest(seller, r));
}

/** Yangi talab uchun mos sotuvchilar (bloklanmagan, Telegram bog'langan) */
export async function getMatchingSellersForRequest(r: PurchaseRequest): Promise<Seller[]> {
  const rows = await query(`SELECT * FROM sellers WHERE NOT is_blocked AND $1 = ANY(regions)`, [r.region]);
  return rows.map(toSeller).filter((s) => sellerMatchesRequest(s, r));
}

export async function createRequest(
  reqData: Omit<PurchaseRequest, 'id' | 'createdAt' | 'expiresAt' | 'status' | 'durationDays'> & { durationHours: number }
): Promise<PurchaseRequest> {
  const hours = Math.max(1, Math.min(24 * 30, Math.round(Number(reqData.durationHours) || REQUEST_TTL_HOURS)));
  const rows = await query(
    `INSERT INTO requests (id,buyer_name,buyer_phone,category,description,budget,region,district,specifications,duration_days,
       sms_consent,telegram_user_id,telegram_username,product_title,current_price,current_store,product_url,ai_extracted,
       duration_hours,expires_at,delivery_address,delivery_lat,delivery_lng)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19, now() + make_interval(hours => $19::int),$20,$21,$22)
     RETURNING *`,
    [
      newId('REQ'), reqData.buyerName || '', reqData.buyerPhone || '', reqData.category || 'other', reqData.description || '',
      Math.max(0, Math.round(Number(reqData.budget) || 0)), reqData.region || 'Toshkent shahri', reqData.district || '',
      JSON.stringify(reqData.specifications || {}), Math.max(1, Math.ceil(hours / 24)), reqData.smsConsent !== false,
      reqData.telegramUserId || null, reqData.telegramUsername || null, reqData.productTitle || null,
      reqData.currentPrice || null, reqData.currentStore || null, reqData.productUrl || null,
      reqData.aiExtracted ? JSON.stringify(reqData.aiExtracted) : null,
      hours,
      reqData.deliveryAddress || null,
      Number.isFinite(reqData.deliveryLat as number) ? reqData.deliveryLat : null,
      Number.isFinite(reqData.deliveryLng as number) ? reqData.deliveryLng : null,
    ]
  );
  return toRequest(rows[0]);
}

export async function updateRequestStatus(id: string, status: PurchaseRequest['status']): Promise<boolean> {
  const rows = await query('UPDATE requests SET status=$2 WHERE id=$1 RETURNING id', [id, status]);
  return rows.length > 0;
}

export async function deleteRequestById(id: string): Promise<boolean> {
  const rows = await query('DELETE FROM requests WHERE id=$1 RETURNING id', [id]);
  return rows.length > 0;
}

export async function assignRequestToSeller(requestId: string, seller: Seller, note?: string): Promise<PurchaseRequest | null> {
  const rows = await query(
    `UPDATE requests SET assigned_seller_id=$2, assigned_seller_name=$3, admin_offer_note=$4, status='fulfilled'
      WHERE id=$1 RETURNING *`,
    [requestId, seller.id, seller.shopName, `Sotuvchiga biriktirildi: ${seller.shopName}${note ? ` (${note})` : ''}`]
  );
  return rows[0] ? toRequest(rows[0]) : null;
}

// ---------- OFFERS ----------
/** Xaridor va admin uchun: faqat Telegram kodi bilan tasdiqlangan takliflar */
export async function getOffersByRequestId(requestId: string): Promise<Offer[]> {
  const rows = await query(`SELECT * FROM offers WHERE request_id=$1 AND status <> 'pending' ORDER BY price ASC, created_at DESC`, [requestId]);
  return rows.map(toOffer);
}

export async function getOffersBySeller(sellerId: string): Promise<Offer[]> {
  const rows = await query(`SELECT * FROM offers WHERE seller_id=$1 AND status <> 'pending' ORDER BY created_at DESC LIMIT 300`, [sellerId]);
  return rows.map(toOffer);
}

export async function sellerHasConfirmedOffer(requestId: string, sellerId: string): Promise<boolean> {
  const rows = await query(`SELECT 1 FROM offers WHERE request_id=$1 AND seller_id=$2 AND status <> 'pending' LIMIT 1`, [requestId, sellerId]);
  return rows.length > 0;
}

/** Taklif qoralamasi: Telegram'ga yuborilgan kod (xeshi) bilan; tasdiqlanmaguncha xaridorga ko'rinmaydi */
export async function createPendingOffer(
  data: Omit<Offer, 'id' | 'createdAt' | 'status'>,
  codeHash: string,
  ttlMinutes = 10
): Promise<Offer> {
  // Shu talabga avvalgi tasdiqlanmagan qoralamalar o'chiriladi
  await query(`DELETE FROM offers WHERE request_id=$1 AND seller_id=$2 AND status='pending'`, [data.requestId, data.sellerId]);
  const rows = await query(
    `INSERT INTO offers (id,request_id,seller_id,seller_name,seller_shop_name,seller_phone,seller_region,product_name,brand,model,price,condition,description,image_url,
       status,confirm_code_hash,confirm_expires_at,warranty_months,delivery_days,delivery_price,installment_months,installment_monthly,exact_model)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'pending',$15, now() + make_interval(mins => $16::int),$17,$18,$19,$20,$21,$22) RETURNING *`,
    [
      newId('OFF'), data.requestId, data.sellerId, data.sellerName || '', data.sellerShopName || '', data.sellerPhone || '',
      data.sellerRegion || '', data.productName, data.brand || '', data.model || '', Math.round(Number(data.price) || 0),
      data.condition || 'new', data.description || '', data.imageUrl || null, codeHash, ttlMinutes, ...offerTermParams(data),
    ]
  );
  return toOffer(rows[0]);
}

function offerTermParams(data: Partial<Offer>): unknown[] {
  const int = (v: unknown) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v))));
  return [int(data.warrantyMonths), int(data.deliveryDays), int(data.deliveryPrice), int(data.installmentMonths), int(data.installmentMonthly), Boolean(data.exactModel)];
}

/**
 * Taklif darhol yuboriladi (Telegram Mini App ichida sotuvchi shaxsi Telegram imzosi bilan tasdiqlangan — kod shart emas).
 * Bitta sotuvchi bitta talabga bitta faol taklif beradi.
 */
export async function createSentOffer(data: Omit<Offer, 'id' | 'createdAt' | 'status'>): Promise<{ ok: boolean; offer?: Offer; error?: string }> {
  return tx(async (c) => {
    const dup = await c.query(
      `SELECT 1 FROM offers WHERE request_id=$1 AND seller_id=$2 AND status NOT IN ('pending') LIMIT 1`,
      [data.requestId, data.sellerId]
    );
    if (dup.rows[0]) return { ok: false, error: 'Siz bu talabga allaqachon taklif yuborgansiz' };
    await c.query(`DELETE FROM offers WHERE request_id=$1 AND seller_id=$2 AND status='pending'`, [data.requestId, data.sellerId]);
    const r = await c.query(
      `INSERT INTO offers (id,request_id,seller_id,seller_name,seller_shop_name,seller_phone,seller_region,product_name,brand,model,price,condition,description,image_url,
         status,confirmed_at,warranty_months,delivery_days,delivery_price,installment_months,installment_monthly,exact_model)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'sent',now(),$15,$16,$17,$18,$19,$20) RETURNING *`,
      [
        newId('OFF'), data.requestId, data.sellerId, data.sellerName || '', data.sellerShopName || '', data.sellerPhone || '',
        data.sellerRegion || '', data.productName, data.brand || '', data.model || '', Math.round(Number(data.price) || 0),
        data.condition || 'new', data.description || '', data.imageUrl || null, ...offerTermParams(data),
      ]
    );
    return { ok: true, offer: toOffer(r.rows[0]) };
  });
}

export type ConfirmResult = { ok: boolean; offer?: Offer; error?: string };

/** Kodni tekshiradi (5 ta urinish, muddat) va taklifni 'sent' holatiga o'tkazadi */
export async function confirmPendingOffer(offerId: string, sellerId: string, codeHash: string): Promise<ConfirmResult> {
  return tx(async (c) => {
    const r = await c.query(`SELECT * FROM offers WHERE id=$1 AND seller_id=$2 FOR UPDATE`, [offerId, sellerId]);
    const row = r.rows[0];
    if (!row) return { ok: false, error: 'Taklif topilmadi' };
    if (row.status !== 'pending') return { ok: false, error: 'Bu taklif allaqachon tasdiqlangan' };
    if (row.confirm_attempts >= 5) return { ok: false, error: 'Urinishlar soni tugadi. Taklifni qaytadan yuboring.' };
    if (!row.confirm_expires_at || new Date(row.confirm_expires_at).getTime() < Date.now()) {
      return { ok: false, error: 'Kod muddati tugagan. Taklifni qaytadan yuboring.' };
    }
    if (row.confirm_code_hash !== codeHash) {
      await c.query(`UPDATE offers SET confirm_attempts = confirm_attempts + 1 WHERE id=$1`, [offerId]);
      return { ok: false, error: `Kod noto‘g‘ri. Qolgan urinishlar: ${Math.max(0, 4 - row.confirm_attempts)}` };
    }
    const dup = await c.query(
      `SELECT 1 FROM offers WHERE request_id=$1 AND seller_id=$2 AND status <> 'pending' LIMIT 1`,
      [row.request_id, sellerId]
    );
    if (dup.rows[0]) return { ok: false, error: 'Siz bu talabga allaqachon taklif yuborgansiz' };
    const u = await c.query(
      `UPDATE offers SET status='sent', confirmed_at=now(), created_at=now(), confirm_code_hash=NULL WHERE id=$1 RETURNING *`,
      [offerId]
    );
    return { ok: true, offer: toOffer(u.rows[0]) };
  });
}

/**
 * BITIM: xaridor taklifni qabul qildi. Shu paytda ikkala tomon raqami ochiladi, talab 'accepted' holatiga o'tadi
 * (boshqa sotuvchilarga sariq ko'rinadi, yangi taklif qabul qilinmaydi) va xaridorga savdo kodi beriladi.
 * Bitta talabda bir vaqtda faqat bitta qabul qilingan taklif bo'ladi.
 */
export async function acceptOffer(offerId: string, dealCode: string): Promise<{ ok: boolean; offer?: Offer; request?: PurchaseRequest; already?: boolean; error?: string }> {
  return tx(async (c) => {
    const o = await c.query(`SELECT * FROM offers WHERE id=$1 FOR UPDATE`, [offerId]);
    const off = o.rows[0];
    if (!off || off.status === 'pending') return { ok: false, error: 'Taklif topilmadi' };
    const r = await c.query(`SELECT * FROM requests WHERE id=$1 FOR UPDATE`, [off.request_id]);
    const req = r.rows[0];
    if (!req) return { ok: false, error: 'So‘rov topilmadi' };
    if (off.status === 'accepted' && req.accepted_offer_id === off.id) {
      return { ok: true, already: true, offer: toOffer(off), request: toRequest(req) };
    }
    if (off.status === 'cancelled' || off.status === 'rejected') return { ok: false, error: 'Bu taklif bekor qilingan' };
    // 'fulfilled' + tasdiqsiz — eski admin takliflari shunday qolgan; ularni xaridor hali qabul qila oladi
    if (req.status === 'fulfilled' && req.deal_confirmed_at) return { ok: false, error: 'Bu so‘rov bo‘yicha savdo allaqachon tasdiqlangan' };
    if (req.accepted_offer_id && req.accepted_offer_id !== off.id) {
      return { ok: false, error: 'Siz boshqa taklifni qabul qilgansiz. Avval uni bekor qiling.' };
    }
    const uo = await c.query(`UPDATE offers SET status='accepted', accepted_at=now() WHERE id=$1 RETURNING *`, [offerId]);
    const ur = await c.query(
      `UPDATE requests SET status='accepted', accepted_offer_id=$2, accepted_at=now(), deal_code=$3, deal_code_attempts=0,
              followup_sent_at=NULL WHERE id=$1 RETURNING *`,
      [req.id, offerId, dealCode]
    );
    return { ok: true, offer: toOffer(uo.rows[0]), request: toRequest(ur.rows[0]) };
  });
}

/**
 * Bitim buzildi (xaridor, sotuvchi yoki admin bekor qildi): taklif 'cancelled', talab muddati tugamagan bo'lsa yana
 * 'active' bo'ladi va xaridor boshqa taklifni tanlay oladi. Muddati tugagan bo'lsa ham qolgan takliflar tanlanishi mumkin.
 */
export async function cancelAcceptedOffer(offerId: string, by: 'buyer' | 'seller' | 'admin'): Promise<{ ok: boolean; offer?: Offer; request?: PurchaseRequest; error?: string }> {
  return tx(async (c) => {
    const o = await c.query(`SELECT * FROM offers WHERE id=$1 FOR UPDATE`, [offerId]);
    const off = o.rows[0];
    if (!off || off.status !== 'accepted') return { ok: false, error: 'Qabul qilingan taklif topilmadi' };
    const r = await c.query(`SELECT * FROM requests WHERE id=$1 FOR UPDATE`, [off.request_id]);
    const req = r.rows[0];
    if (!req) return { ok: false, error: 'So‘rov topilmadi' };
    if (req.status === 'fulfilled') return { ok: false, error: 'Savdo tasdiqlangan, bekor qilib bo‘lmaydi' };
    const uo = await c.query(`UPDATE offers SET status='cancelled', cancelled_by=$2, cancelled_at=now() WHERE id=$1 RETURNING *`, [offerId, by]);
    const ur = await c.query(
      `UPDATE requests SET status = CASE WHEN expires_at > now() THEN 'active' ELSE 'expired' END,
              accepted_offer_id=NULL, accepted_at=NULL, deal_code=NULL, deal_code_attempts=0 WHERE id=$1 RETURNING *`,
      [req.id]
    );
    return { ok: true, offer: toOffer(uo.rows[0]), request: toRequest(ur.rows[0]) };
  });
}

/** Sotuvchi xaridor aytgan savdo kodini kiritadi (5 ta urinish) — savdo tasdiqlanadi */
export async function confirmDealByCode(requestId: string, sellerId: string, code: string): Promise<{ ok: boolean; request?: PurchaseRequest; error?: string }> {
  return tx(async (c) => {
    const r = await c.query(`SELECT * FROM requests WHERE id=$1 FOR UPDATE`, [requestId]);
    const req = r.rows[0];
    if (!req || !req.accepted_offer_id) return { ok: false, error: 'Bitim topilmadi' };
    const o = await c.query(`SELECT seller_id FROM offers WHERE id=$1 AND status='accepted'`, [req.accepted_offer_id]);
    if (!o.rows[0] || o.rows[0].seller_id !== sellerId) return { ok: false, error: 'Bu bitim sizga tegishli emas' };
    if (req.deal_confirmed_at) return { ok: true, request: toRequest(req) };
    if (req.deal_code_attempts >= 5) return { ok: false, error: 'Urinishlar soni tugadi. Xaridordan savdoni o‘zi tasdiqlashini so‘rang.' };
    if (!req.deal_code || String(req.deal_code) !== String(code)) {
      await c.query(`UPDATE requests SET deal_code_attempts = deal_code_attempts + 1 WHERE id=$1`, [requestId]);
      return { ok: false, error: `Kod noto‘g‘ri. Qolgan urinishlar: ${Math.max(0, 4 - req.deal_code_attempts)}` };
    }
    const u = await c.query(
      `UPDATE requests SET status='fulfilled', deal_confirmed_at=now(), deal_confirmed_by='seller_code' WHERE id=$1 RETURNING *`,
      [requestId]
    );
    return { ok: true, request: toRequest(u.rows[0]) };
  });
}

/** Xaridor tovarni olganini tasdiqlaydi va sotuvchini baholaydi (baho keyinroq ham qo'shilishi mumkin) */
export async function confirmDealByBuyer(
  requestId: string,
  input: { received: boolean; rating?: number; priceKept?: boolean; review?: string }
): Promise<{ ok: boolean; request?: PurchaseRequest; error?: string }> {
  return tx(async (c) => {
    const r = await c.query(`SELECT * FROM requests WHERE id=$1 FOR UPDATE`, [requestId]);
    const req = r.rows[0];
    if (!req || !req.accepted_offer_id) return { ok: false, error: 'Bitim topilmadi' };
    if (!input.received) return { ok: false, error: 'Tovar olinmagan bo‘lsa, bitimni bekor qiling' };
    const rating = Number.isInteger(input.rating) && (input.rating as number) >= 1 && (input.rating as number) <= 5 ? input.rating : null;
    const u = await c.query(
      `UPDATE requests SET status='fulfilled',
              deal_confirmed_at = COALESCE(deal_confirmed_at, now()),
              deal_confirmed_by = COALESCE(deal_confirmed_by, 'buyer'),
              buyer_rating = COALESCE($2, buyer_rating),
              buyer_price_kept = COALESCE($3, buyer_price_kept),
              buyer_review = COALESCE($4, buyer_review)
        WHERE id=$1 RETURNING *`,
      [requestId, rating, typeof input.priceKept === 'boolean' ? input.priceKept : null, input.review ? String(input.review).slice(0, 500) : null]
    );
    return { ok: true, request: toRequest(u.rows[0]) };
  });
}

// ---------- TALAB ↔ SOTUVCHI (yuborilgan talablar, "menda yo'q", ko'rsatkichlar) ----------
export async function markRequestNotified(requestId: string, sellerIds: string[]): Promise<void> {
  if (!sellerIds.length) return;
  await query(
    `INSERT INTO request_sellers (request_id, seller_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
    [requestId, sellerIds]
  );
}

export async function declineRequest(requestId: string, sellerId: string): Promise<void> {
  await query(
    `INSERT INTO request_sellers (request_id, seller_id, declined_at) VALUES ($1,$2,now())
     ON CONFLICT (request_id, seller_id) DO UPDATE SET declined_at = COALESCE(request_sellers.declined_at, now())`,
    [requestId, sellerId]
  );
}

export async function getDeclinedRequestIds(sellerId: string): Promise<Set<string>> {
  const rows = await query(`SELECT request_id FROM request_sellers WHERE seller_id=$1 AND declined_at IS NOT NULL`, [sellerId]);
  return new Set(rows.map((r: any) => r.request_id));
}

/** Bir nechta sotuvchi uchun ko'rsatkichlar (xaridorga taklif yonida va sotuvchi kabinetida ko'rsatiladi) */
export async function getSellerStats(sellerIds: string[]): Promise<Map<string, import('@/types').SellerActivityStats>> {
  const out = new Map<string, import('@/types').SellerActivityStats>();
  const ids = Array.from(new Set(sellerIds)).filter(Boolean);
  if (!ids.length) return out;
  const rows = await query(
    `SELECT s.id, s.is_verified,
            (SELECT count(*) FROM request_sellers rs WHERE rs.seller_id = s.id) AS received,
            (SELECT count(*) FROM request_sellers rs WHERE rs.seller_id = s.id AND rs.declined_at IS NOT NULL) AS declined,
            (SELECT count(*) FROM request_sellers rs JOIN requests r ON r.id = rs.request_id
              WHERE rs.seller_id = s.id AND rs.declined_at IS NULL AND r.status <> 'active'
                AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.request_id = rs.request_id AND o.seller_id = s.id AND o.status <> 'pending')) AS unanswered,
            (SELECT count(*) FROM offers o WHERE o.seller_id = s.id AND o.status <> 'pending') AS offered,
            (SELECT count(*) FROM offers o WHERE o.seller_id = s.id AND o.status = 'accepted') AS accepted,
            (SELECT count(*) FROM offers o WHERE o.seller_id = s.id AND o.status = 'cancelled' AND o.cancelled_by = 'seller') AS cancelled_by_seller,
            (SELECT count(*) FROM requests r JOIN offers o ON o.id = r.accepted_offer_id
              WHERE o.seller_id = s.id AND r.deal_confirmed_at IS NOT NULL) AS deals,
            (SELECT avg(r.buyer_rating)::float FROM requests r JOIN offers o ON o.id = r.accepted_offer_id
              WHERE o.seller_id = s.id AND r.buyer_rating IS NOT NULL) AS rating,
            (SELECT count(*) FROM requests r JOIN offers o ON o.id = r.accepted_offer_id
              WHERE o.seller_id = s.id AND r.buyer_rating IS NOT NULL) AS ratings,
            (SELECT avg(EXTRACT(EPOCH FROM (o.created_at - rs.notified_at)) / 60)::float
               FROM offers o JOIN request_sellers rs ON rs.request_id = o.request_id AND rs.seller_id = o.seller_id
              WHERE o.seller_id = s.id AND o.status <> 'pending' AND o.created_at >= rs.notified_at) AS avg_response
       FROM sellers s WHERE s.id = ANY($1::text[])`,
    [ids]
  );
  for (const r of rows as any[]) {
    out.set(r.id, {
      verified: Boolean(r.is_verified),
      deals: Number(r.deals) || 0,
      rating: r.rating == null ? null : Math.round(Number(r.rating) * 10) / 10,
      ratings: Number(r.ratings) || 0,
      avgResponseMinutes: r.avg_response == null ? null : Math.max(1, Math.round(Number(r.avg_response))),
      received: Number(r.received) || 0,
      offered: Number(r.offered) || 0,
      declined: Number(r.declined) || 0,
      unanswered: Number(r.unanswered) || 0,
      accepted: Number(r.accepted) || 0,
      cancelledBySeller: Number(r.cancelled_by_seller) || 0,
    });
  }
  return out;
}

/** Xaridorning hozir ochiq (faol yoki bitim bosqichidagi) talablari soni */
export async function countOpenRequestsOfBuyer(telegramUserId: string): Promise<number> {
  await expireOldRequests();
  const rows = await query(`SELECT count(*)::int AS n FROM requests WHERE telegram_user_id=$1 AND status IN ('active','accepted')`, [telegramUserId]);
  return rows[0]?.n || 0;
}

/** Sotuvchi taklif bergan, lekin xaridor boshqa taklifni tanlagan talablar (sariq holat) */
export async function getRequestStatusMap(requestIds: string[]): Promise<Map<string, { status: string; acceptedOfferId: string | null; productTitle: string | null }>> {
  const out = new Map<string, { status: string; acceptedOfferId: string | null; productTitle: string | null }>();
  const ids = Array.from(new Set(requestIds));
  if (!ids.length) return out;
  const rows = await query(`SELECT id, status, accepted_offer_id, product_title FROM requests WHERE id = ANY($1::text[])`, [ids]);
  for (const r of rows as any[]) out.set(r.id, { status: r.status, acceptedOfferId: r.accepted_offer_id, productTitle: r.product_title });
  return out;
}

// ---------- Davriy ishlar (bot har 5 daqiqada chaqiradi) ----------
/** 2 soatdan beri bitta ham taklif olmagan faol talablar (adminga bir marta xabar beriladi) */
export async function claimUnansweredRequests(minutes = 120): Promise<PurchaseRequest[]> {
  const rows = await query(
    `UPDATE requests r SET admin_alert_sent_at = now()
      WHERE r.status='active' AND r.admin_alert_sent_at IS NULL AND r.expires_at > now()
        AND r.created_at < now() - make_interval(mins => $1::int)
        AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.request_id = r.id AND o.status <> 'pending')
      RETURNING r.*`,
    [minutes]
  );
  return rows.map(toRequest);
}

/** Bitimdan 2 kun o'tgan, hali tasdiqlanmagan talablar (xaridorga bir marta "Tovarni oldingizmi?" so'rovi) */
export async function claimDealFollowups(hours = 48): Promise<PurchaseRequest[]> {
  const rows = await query(
    `UPDATE requests SET followup_sent_at = now()
      WHERE status='accepted' AND followup_sent_at IS NULL AND accepted_at < now() - make_interval(hours => $1::int)
        AND telegram_user_id IS NOT NULL
      RETURNING *`,
    [hours]
  );
  return rows.map(toRequest);
}

export async function sellerHasAcceptedOffer(requestId: string, sellerId: string): Promise<boolean> {
  const rows = await query(`SELECT 1 FROM offers WHERE request_id=$1 AND seller_id=$2 AND status='accepted' LIMIT 1`, [requestId, sellerId]);
  return rows.length > 0;
}

/** Sotuvchi uchun: xaridor qabul qilgan takliflari bo'yicha talablar (raqam ko'rinadi) */
export async function getAcceptedRequestsForSeller(sellerId: string): Promise<Array<{ request: PurchaseRequest; offer: Offer }>> {
  const rows = await query(
    `SELECT row_to_json(r.*) AS req, row_to_json(o.*) AS off
       FROM offers o JOIN requests r ON r.id = o.request_id AND r.accepted_offer_id = o.id
      WHERE o.seller_id=$1 AND o.status='accepted' ORDER BY o.accepted_at DESC NULLS LAST LIMIT 200`,
    [sellerId]
  );
  return rows.map((x: any) => ({ request: toRequest(x.req), offer: toOffer(x.off) }));
}

export async function getOfferById(id: string): Promise<Offer | null> {
  const rows = await query('SELECT * FROM offers WHERE id=$1', [id]);
  return rows[0] ? toOffer(rows[0]) : null;
}

export async function createOffer(data: Omit<Offer, 'id' | 'createdAt' | 'status'>): Promise<Offer> {
  const rows = await query(
    `INSERT INTO offers (id,request_id,seller_id,seller_name,seller_shop_name,seller_phone,seller_region,product_name,brand,model,price,condition,description,image_url)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [
      newId('OFF'), data.requestId, data.sellerId, data.sellerName || '', data.sellerShopName || '', data.sellerPhone || '',
      data.sellerRegion || '', data.productName, data.brand || '', data.model || '', Math.round(Number(data.price) || 0),
      data.condition || 'new', data.description || '', data.imageUrl || null,
    ]
  );
  return toOffer(rows[0]);
}

/** Admin taklifi sotuvchi identifikatori (sellers jadvalida bunday yozuv yo'q) */
export const ADMIN_SELLER_ID = 'ADMIN';

/**
 * Admin taklifi — oddiy sotuvchi taklifi kabi 'sent' holatida saqlanadi va talab OCHIQ qoladi:
 * xaridor uni boshqa takliflar qatorida ko'radi va «Qabul qilaman» bilan bitim tuzadi.
 * (Avval talab shu zahoti 'fulfilled' qilinardi — xaridor taklifni qabul qila olmasdi.)
 * Muddati tugagan talab qayta ochiladi; adminning shu talabga avvalgi (qabul qilinmagan) taklifi yangisi bilan almashtiriladi.
 */
export async function createAdminOffer(
  requestId: string,
  data: Omit<Offer, 'id' | 'createdAt' | 'status' | 'requestId'>,
  adminNote: string
): Promise<{ ok: boolean; offer?: Offer; request?: PurchaseRequest; error?: string; notFound?: boolean }> {
  return tx(async (c) => {
    const cur = (await c.query(`SELECT * FROM requests WHERE id=$1 FOR UPDATE`, [requestId])).rows[0];
    if (!cur) return { ok: false, notFound: true, error: 'Talab topilmadi' };
    if (cur.status === 'fulfilled' && cur.deal_confirmed_at) return { ok: false, error: 'Bu talab bo‘yicha savdo allaqachon tasdiqlangan' };
    if (cur.status === 'accepted' || cur.accepted_offer_id) {
      return { ok: false, error: 'Xaridor boshqa taklifni qabul qilgan. Bitim bekor qilinmaguncha yangi taklif yuborib bo‘lmaydi.' };
    }
    if (cur.status === 'closed') return { ok: false, error: 'Xaridor bu talabni yopgan' };
    const req = await c.query(
      `UPDATE requests SET status='active', admin_offer_note=$2,
              expires_at = GREATEST(expires_at, now() + make_interval(hours => $3::int))
        WHERE id=$1 RETURNING *`,
      [requestId, adminNote, REQUEST_TTL_HOURS]
    );
    await c.query(
      `UPDATE offers SET status='cancelled', cancelled_by='admin', cancelled_at=now()
        WHERE request_id=$1 AND seller_id=$2 AND status IN ('sent','viewed','interested')`,
      [requestId, data.sellerId]
    );
    const off = await c.query(
      `INSERT INTO offers (id,request_id,seller_id,seller_name,seller_shop_name,seller_phone,seller_region,product_name,brand,model,price,condition,description,image_url,
         status,confirmed_at,warranty_months,delivery_days,delivery_price,installment_months,installment_monthly,exact_model)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'sent',now(),$15,$16,$17,$18,$19,$20) RETURNING *`,
      [
        newId('OFF'), requestId, data.sellerId, data.sellerName, data.sellerShopName, data.sellerPhone, data.sellerRegion,
        data.productName, data.brand || '', data.model || '', Math.round(Number(data.price) || 0), data.condition || 'new',
        data.description || '', data.imageUrl || null, ...offerTermParams(data),
      ]
    );
    return { ok: true, offer: toOffer(off.rows[0]), request: toRequest(req.rows[0]) };
  });
}

export async function updateOfferStatus(id: string, status: Offer['status']): Promise<boolean> {
  const rows = await query('UPDATE offers SET status=$2 WHERE id=$1 RETURNING id', [id, status]);
  return rows.length > 0;
}

// ---------- SELLERS ----------
export async function getSellers(): Promise<Seller[]> {
  const rows = await query('SELECT * FROM sellers ORDER BY created_at DESC');
  return rows.map(toSeller);
}

export async function getSellerById(id: string): Promise<Seller | null> {
  const rows = await query('SELECT * FROM sellers WHERE id=$1', [id]);
  return rows[0] ? toSeller(rows[0]) : null;
}

export async function getSellerByLogin(login: string): Promise<Seller | null> {
  const rows = await query('SELECT * FROM sellers WHERE lower(login)=lower($1)', [login]);
  return rows[0] ? toSeller(rows[0]) : null;
}

/** Faqat parolni tekshirish uchun: xesh bilan birga */
export async function getSellerAuthByLogin(login: string): Promise<{ seller: Seller; passwordHash: string | null } | null> {
  const rows = await query('SELECT * FROM sellers WHERE lower(login)=lower($1)', [login]);
  return rows[0] ? { seller: toSeller(rows[0]), passwordHash: rows[0].password_hash } : null;
}

export async function getSellerByTelegramId(tgId: string | number): Promise<Seller | null> {
  const rows = await query('SELECT * FROM sellers WHERE telegram_id=$1', [String(tgId)]);
  return rows[0] ? toSeller(rows[0]) : null;
}

export class DuplicateError extends Error {}

export async function createSeller(
  data: Omit<Seller, 'id' | 'createdAt' | 'isVerified' | 'isBlocked' | 'rating'>
): Promise<Seller> {
  try {
    const rows = await query(
      `INSERT INTO sellers (id,telegram_id,telegram_username,login,password_hash,shop_name,owner_name,phone,seller_type,regions,categories,
         delivery_agreed,districts,specialties,terms_accepted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [
        newId('SEL'), data.telegramId ? String(data.telegramId) : null, data.telegramUsername || '', data.login,
        data.password ? hashPassword(data.password) : null, data.shopName, data.ownerName || '', data.phone || '',
        data.sellerType || 'business', data.regions || [], data.categories || [], Boolean(data.deliveryAgreed),
        data.districts || [], data.specialties || [], data.termsAcceptedAt || null,
      ]
    );
    return toSeller(rows[0]);
  } catch (e: any) {
    if (e?.code === '23505') throw new DuplicateError('Login yoki Telegram akkaunt allaqachon ro‘yxatdan o‘tgan');
    throw e;
  }
}

/** Sotuvchi o'z hududlari va yo'nalishlarini yangilaydi */
export async function updateSellerProfile(
  sellerId: string,
  data: { shopName?: string; regions?: string[]; districts?: string[]; specialties?: string[] }
): Promise<Seller | null> {
  const rows = await query(
    `UPDATE sellers SET
       shop_name = COALESCE($2, shop_name),
       owner_name = COALESCE($2, owner_name),
       regions = COALESCE($3, regions),
       districts = COALESCE($4, districts),
       specialties = COALESCE($5, specialties)
     WHERE id=$1 RETURNING *`,
    [sellerId, data.shopName ?? null, data.regions ?? null, data.districts ?? null, data.specialties ?? null]
  );
  return rows[0] ? toSeller(rows[0]) : null;
}

export async function toggleSellerBlock(sellerId: string): Promise<boolean> {
  const rows = await query('UPDATE sellers SET is_blocked = NOT is_blocked WHERE id=$1 RETURNING id', [sellerId]);
  return rows.length > 0;
}

export async function setSellerVerified(sellerId: string, verified: boolean): Promise<boolean> {
  const rows = await query(
    'UPDATE sellers SET is_verified=$2, verified_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1 RETURNING id',
    [sellerId, verified]
  );
  return rows.length > 0;
}

// ---------- PRODUCTS ----------
export async function getProductsBySellerId(sellerId: string): Promise<ProductItem[]> {
  const rows = await query('SELECT * FROM seller_products WHERE seller_id=$1 ORDER BY created_at DESC', [sellerId]);
  return rows.map(toProduct);
}

export async function addProduct(product: Omit<ProductItem, 'id' | 'createdAt'>): Promise<ProductItem> {
  const rows = await query(
    `INSERT INTO seller_products (id,seller_id,category,category_name,name,brand,model,price,condition,specifications,custom_attributes,image_url,region,in_stock,warranty,delivery,description)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
    [
      newId('PRD'), product.sellerId, product.category || 'other', product.categoryName || null, product.name,
      product.brand || '', product.model || '', Math.round(Number(product.price)), product.condition || 'new',
      JSON.stringify(product.specifications || {}), JSON.stringify(product.customAttributes || {}), product.imageUrl || '',
      product.region || 'Toshkent shahri', product.inStock !== false, product.warranty || '', product.delivery || '',
      product.description || '',
    ]
  );
  return toProduct(rows[0]);
}

export async function deleteProduct(productId: string, sellerId: string): Promise<boolean> {
  const rows = await query('DELETE FROM seller_products WHERE id=$1 AND seller_id=$2 RETURNING id', [productId, sellerId]);
  return rows.length > 0;
}

/** Qidiruv uchun: bloklanmagan sotuvchilarning mos mahsulotlari (sotuvchi ma'lumoti bilan) */
export async function searchSellerProducts(tokens: string[], limit = 50): Promise<Array<ProductItem & { seller: Seller }>> {
  if (tokens.length === 0) return [];
  const patterns = tokens.map((t) => `%${t.replace(/[%_\\]/g, '\\$&')}%`);
  const rows = await query(
    `SELECT p.*, row_to_json(s.*) AS seller_row
       FROM seller_products p JOIN sellers s ON s.id = p.seller_id
      WHERE NOT s.is_blocked AND p.in_stock
        AND (p.name || ' ' || p.brand || ' ' || p.model || ' ' || p.category || ' ' || COALESCE(p.category_name,'') || ' ' ||
             p.description || ' ' || p.specifications::text || ' ' || p.custom_attributes::text) ILIKE ANY($1::text[])
      ORDER BY p.price ASC LIMIT $2`,
    [patterns, limit]
  );
  return rows.map((r: any) => ({ ...toProduct(r), seller: toSeller(r.seller_row) }));
}

// ---------- TELEGRAM USERS ----------
export async function getTgUser(tgId: string): Promise<TgUser | null> {
  const rows = await query('SELECT * FROM tg_users WHERE tg_id=$1', [String(tgId)]);
  return rows[0] ? toTgUser(rows[0]) : null;
}

export async function upsertTgUser(u: {
  tgId: string; phone?: string | null; region?: string | null; district?: string | null; username?: string; firstName?: string;
}): Promise<TgUser> {
  const rows = await query(
    `INSERT INTO tg_users (tg_id,phone,region,username,first_name,district) VALUES ($1,$2,$3,COALESCE($4,''),COALESCE($5,''),$6)
     ON CONFLICT (tg_id) DO UPDATE SET
       phone = COALESCE(EXCLUDED.phone, tg_users.phone),
       region = COALESCE(EXCLUDED.region, tg_users.region),
       -- Viloyat o'zgarsa eski tuman qolib ketmasin
       district = CASE WHEN EXCLUDED.region IS NULL THEN tg_users.district
                       WHEN EXCLUDED.district IS NOT NULL THEN EXCLUDED.district
                       WHEN EXCLUDED.region = tg_users.region THEN tg_users.district
                       ELSE NULL END,
       username = CASE WHEN $4 IS NULL OR $4 = '' THEN tg_users.username ELSE $4 END,
       first_name = CASE WHEN $5 IS NULL OR $5 = '' THEN tg_users.first_name ELSE $5 END,
       updated_at = now()
     RETURNING *`,
    [String(u.tgId), u.phone || null, u.region || null, u.username ?? null, u.firstName ?? null, u.region ? u.district || null : null]
  );
  return toTgUser(rows[0]);
}

export async function getExtraAdminChatIds(): Promise<string[]> {
  const rows = await query('SELECT chat_id FROM admin_chat_ids');
  return rows.map((r: any) => r.chat_id);
}

// ---------- SMS LOGS ----------
export async function getSMSLogs(): Promise<SMSLog[]> {
  const rows = await query('SELECT * FROM sms_logs ORDER BY sent_at DESC LIMIT 500');
  return rows.map(toSms);
}

export async function addSMSLog(log: Omit<SMSLog, 'id' | 'sentAt' | 'costSoM'> & { costSoM?: number }): Promise<SMSLog> {
  const cost = log.costSoM ?? 65;
  return tx(async (c) => {
    const r = await c.query(
      `INSERT INTO sms_logs (id,recipient_phone,recipient_type,recipient_name,message,status,cost_som,related_request_id,related_offer_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [newId('SMS'), log.recipientPhone, log.recipientType, log.recipientName, log.message, log.status, cost,
       log.relatedRequestId || null, log.relatedOfferId || null]
    );
    await c.query(`UPDATE admin_stats SET value = value + $1 WHERE key='totalSmsSpentSoM'`, [cost]);
    return toSms(r.rows[0]);
  });
}

// ---------- STATS ----------
export async function incrementAiCount(): Promise<void> {
  await query(`UPDATE admin_stats SET value = value + 1 WHERE key='totalAiQueries'`);
}

export async function getAdminStats() {
  const rows = await query(`
    SELECT
      (SELECT count(*) FROM categories)::int AS "totalCategories",
      (SELECT count(*) FROM requests)::int AS "totalRequests",
      (SELECT count(*) FROM requests WHERE status='active' AND expires_at >= now())::int AS "activeRequests",
      (SELECT count(*) FROM offers)::int AS "totalOffers",
      (SELECT count(*) FROM sellers)::int AS "totalSellers",
      (SELECT count(*) FROM sellers WHERE NOT is_blocked)::int AS "activeSellers",
      (SELECT count(*) FROM seller_products)::int AS "totalProducts",
      (SELECT count(*) FROM sms_logs)::int AS "totalSmsCount",
      (SELECT value FROM admin_stats WHERE key='totalSmsSpentSoM')::bigint AS "totalSmsSpentSoM",
      (SELECT value FROM admin_stats WHERE key='totalAiQueries')::bigint AS "totalAiQueries"`);
  const r = rows[0];
  return { ...r, totalSmsSpentSoM: Number(r.totalSmsSpentSoM || 0), totalAiQueries: Number(r.totalAiQueries || 0) };
}

// ---------- PRICE HISTORY ----------
export function productKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9а-яёўқғҳ]+/gi, ' ').trim().split(/\s+/).slice(0, 8).join(' ');
}

/** Kuniga har manba uchun bitta nuqta (eng past narx saqlanadi) */
export async function recordPrices(
  items: Array<{ title: string; source: string; price: number; url?: string; region?: string }>
): Promise<number> {
  const usable = items.filter((i) => i.title && i.source && Number.isFinite(i.price) && i.price >= 1000);
  if (usable.length === 0) return 0;
  // Bitta so'rovda bir xil (mahsulot, do'kon) juftligi ikki marta kelsa PostgreSQL ON CONFLICT xato beradi —
  // har juftlikdan eng arzon narx qoldiriladi
  const byKey = new Map<string, (typeof usable)[number]>();
  for (const i of usable) {
    const k = `${productKey(i.title)}\u0000${i.source}`;
    const prev = byKey.get(k);
    if (!prev || i.price < prev.price) byKey.set(k, i);
  }
  const valid = Array.from(byKey.values());
  const keys = valid.map((i) => productKey(i.title));
  await query(
    `INSERT INTO price_history (product_key,title,source,price,url,region)
     SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::bigint[],$5::text[],$6::text[])
     ON CONFLICT (product_key, source, observed_on)
       DO UPDATE SET price = LEAST(price_history.price, EXCLUDED.price), observed_at = now()`,
    [keys, valid.map((i) => i.title.slice(0, 300)), valid.map((i) => i.source), valid.map((i) => Math.round(i.price)),
     valid.map((i) => i.url || null), valid.map((i) => i.region || null)]
  );
  return valid.length;
}

export async function getPriceHistory(title: string, days = 90): Promise<PricePoint[]> {
  const rows = await query(
    `SELECT source, price, observed_at FROM price_history
      WHERE product_key=$1 AND observed_at > now() - make_interval(days => $2::int) ORDER BY observed_at`,
    [productKey(title), days]
  );
  return rows.map((r: any) => ({ source: r.source, price: Number(r.price), observedAt: iso(r.observed_at) }));
}
