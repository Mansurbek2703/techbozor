/** Offer / PurchaseRequest tiplarining shu yerda kerak bo'ladigan qismi */
interface OfferFields {
  id: string; status: string; acceptedAt?: string;
  sellerId: string; sellerName: string; sellerShopName: string; sellerPhone: string;
  productName: string; brand: string; model: string; description: string; imageUrl?: string;
}
interface RequestFields { acceptedOfferId?: string }

/**
 * Taklif yuborgan sotuvchi kimligi xaridorga faqat u taklifni qabul qilgach ochiladi.
 * Qabul qilinib (acceptedAt bor), keyin bekor qilingan taklifda nom ko'rinadi (xaridor uni allaqachon bilgan), raqam esa yana yopiladi.
 */
export function isSellerRevealed(offer: Pick<OfferFields, 'id' | 'status' | 'acceptedAt'>, request: RequestFields): boolean {
  return (offer.status === 'accepted' && request.acceptedOfferId === offer.id) || (offer.status === 'cancelled' && Boolean(offer.acceptedAt));
}

const HIDDEN = '•••';
const USERNAME_RE = new RegExp('(?<![\\p{L}\\p{N}.])@[a-z]\\w{3,}', 'giu');
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Sotuvchi erkin matnga (izoh, mahsulot nomi) o'z nomi, raqami yoki havolasini yozgan bo'lsa — yashiriladi */
export function hideSellerIdentity(text: string, seller: { shopName?: string; ownerName?: string }): string {
  let out = String(text || '');
  for (const name of [seller.shopName, seller.ownerName]) {
    const n = String(name || '').trim();
    if (n.length < 3) continue;
    // Apostrof turlari (' ‘ ’ ʻ ʼ `) va bo'shliqlar farqi hisobga olinmaydi; nom boshqa so'z ichida bo'lsa tegilmaydi
    const pattern = n.split(/\s+/).map((w) => escapeRe(w).replace(/['‘’ʻʼ`]/g, "['‘’ʻʼ`]")).join('\\s+');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'giu'), HIDDEN);
  }
  return out
    .replace(/https?:\/\/\S+|(?:www\.|t\.me\/)\S+/gi, HIDDEN)
    .replace(USERNAME_RE, HIDDEN)
    .replace(/\+?998[\s().-]*\d{2}[\s().-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?!\d)/g, HIDDEN)
    // Kodsiz raqam: "90 123 45 67", "(90) 123-45-67". Narxlar ("5 200 000") bu ko'rinishga tushmaydi
    .replace(/(?<!\d[\s.-]?)\(?(?:9\d|88|77|7\d|6\d|33|20|50|55)\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?![\s.-]?\d)/g, HIDDEN);
}

/** Xaridorga beriladigan taklif: qabul qilinmaguncha sotuvchi nomi, raqami va ID si umuman yuborilmaydi */
export function offerForBuyer<T extends OfferFields>(offer: T, request: RequestFields): T {
  if (offer.status === 'accepted' && request.acceptedOfferId === offer.id) return offer;
  if (isSellerRevealed(offer, request)) return { ...offer, sellerPhone: '' };
  const seller = { shopName: offer.sellerShopName, ownerName: offer.sellerName };
  return {
    ...offer,
    imageUrl: undefined,
    sellerId: '',
    sellerName: '',
    sellerShopName: '',
    sellerPhone: '',
    productName: hideSellerIdentity(offer.productName, seller),
    brand: hideSellerIdentity(offer.brand, seller),
    model: hideSellerIdentity(offer.model, seller),
    description: hideSellerIdentity(offer.description, seller),
  };
}
