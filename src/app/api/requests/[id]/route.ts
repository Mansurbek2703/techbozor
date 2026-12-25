import { NextResponse } from 'next/server';
import { getRequestById, updateRequestStatus, getOffersByRequestId, getSellerStats } from '@/lib/storage';
import { getTelegramUserFromRequest, isAdmin, verifySellerRequest } from '@/lib/seller-auth';
import { offerForBuyer } from '@/lib/offer-privacy';
import { PurchaseRequest, Offer, SellerPublicStats } from '@/types';

export const dynamic = 'force-dynamic';

type Viewer = 'owner' | 'admin' | 'assigned_seller' | 'accepted_seller' | 'seller' | 'public';

async function whoIsViewing(request: Request, req: PurchaseRequest, offers: Offer[]): Promise<{ viewer: Viewer; sellerId?: string }> {
  if (isAdmin(request)) return { viewer: 'admin' };
  const tg = getTelegramUserFromRequest(request);
  if (tg && req.telegramUserId && tg.userId === req.telegramUserId) return { viewer: 'owner' };
  if (request.headers.get('x-seller-token')) {
    const s = await verifySellerRequest(request);
    if (s.ok) {
      const sellerId = s.seller!.id;
      if (req.assignedSellerId === sellerId) return { viewer: 'assigned_seller', sellerId };
      // Xaridor shu sotuvchining taklifini qabul qilgan bo'lsa — sotuvchi xaridor raqamini ko'radi
      if (offers.some((o) => o.sellerId === sellerId && o.status === 'accepted' && req.acceptedOfferId === o.id)) {
        return { viewer: 'accepted_seller', sellerId };
      }
      return { viewer: 'seller', sellerId };
    }
  }
  return { viewer: 'public' };
}

/**
 * Kim nimani ko'radi:
 *  - admin: hammasi;
 *  - talab egasi: barcha takliflar, lekin sotuvchi nomi va raqami faqat qabul qilingan taklifda; savdo kodi;
 *  - sotuvchi: faqat O'Z taklifi (boshqa sotuvchilarning narxi ko'rinmaydi), xaridor raqami va manzili faqat bitimdan keyin;
 *  - begona (havola orqali): takliflar ko'rsatilmaydi, faqat soni.
 */
function redactRequest(r: PurchaseRequest): PurchaseRequest {
  const { telegramUserId: _t, telegramUsername: _u, dealCode: _c, deliveryAddress: _a, deliveryLat: _la, deliveryLng: _ln, buyerReview: _rv, ...rest } = r;
  return { ...rest, buyerPhone: '', buyerName: r.buyerName ? r.buyerName.split(' ')[0] : 'Xaridor' } as PurchaseRequest;
}
function withoutDealCode(r: PurchaseRequest): PurchaseRequest {
  const { dealCode: _c, ...rest } = r;
  return rest as PurchaseRequest;
}
/** Admin biriktirgan sotuvchi nomi ham xaridorga oldindan ko'rsatilmaydi */
function withoutAssignedSeller(r: PurchaseRequest): PurchaseRequest {
  const { assignedSellerId: _i, assignedSellerName: _n, ...rest } = r;
  return rest as PurchaseRequest;
}
function publicStats(s: SellerPublicStats | undefined): SellerPublicStats | undefined {
  return s ? { verified: s.verified, deals: s.deals, rating: s.rating, ratings: s.ratings, avgResponseMinutes: s.avgResponseMinutes } : undefined;
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const reqItem = await getRequestById(params.id);
    if (!reqItem) {
      return NextResponse.json({ success: false, error: 'So‘rov topilmadi' }, { status: 404 });
    }
    const offers = await getOffersByRequestId(params.id);
    const { viewer, sellerId } = await whoIsViewing(request, reqItem, offers);

    let visible: Offer[] = [];
    if (viewer === 'admin' || viewer === 'owner') {
      const stats = await getSellerStats(offers.map((o) => o.sellerId));
      visible = offers.map((o) => {
        const withStats = { ...o, sellerStats: publicStats(stats.get(o.sellerId)) };
        return viewer === 'admin' ? withStats : offerForBuyer(withStats, reqItem);
      });
    } else if (sellerId) {
      visible = offers.filter((o) => o.sellerId === sellerId);
    }

    const requestOut =
      viewer === 'admin'
        ? reqItem
        : viewer === 'owner'
          ? withoutAssignedSeller(reqItem)
        : viewer === 'assigned_seller' || viewer === 'accepted_seller'
          ? withoutDealCode(reqItem)
          : redactRequest(reqItem);

    return NextResponse.json({
      success: true,
      data: { request: requestOut, offers: visible, offersCount: offers.length, viewer, serverTime: new Date().toISOString() },
    });
  } catch (error) {
    console.error('Error fetching request detail:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

/** Holatni faqat talab egasi yoki admin o'zgartiradi */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const { status } = await request.json();
    if (!status || !['active', 'closed', 'expired', 'fulfilled'].includes(status)) {
      return NextResponse.json({ success: false, error: 'Noto‘g‘ri holat (status)' }, { status: 400 });
    }
    const reqItem = await getRequestById(params.id);
    if (!reqItem) {
      return NextResponse.json({ success: false, error: 'So‘rov topilmadi' }, { status: 404 });
    }
    const { viewer } = await whoIsViewing(request, reqItem, []);
    if (viewer !== 'owner' && viewer !== 'admin') {
      return NextResponse.json({ success: false, error: 'Faqat so‘rov egasi yoki admin holatni o‘zgartira oladi' }, { status: 403 });
    }
    // Bitim bosqichidagi talabni xaridor to'g'ridan-to'g'ri yopa olmaydi: avval bitim tasdiqlanadi yoki bekor qilinadi
    if (viewer === 'owner' && reqItem.status === 'accepted') {
      return NextResponse.json({ success: false, error: 'Avval bitimni tasdiqlang yoki bekor qiling' }, { status: 400 });
    }
    if (viewer === 'owner' && status !== 'closed') {
      return NextResponse.json({ success: false, error: 'So‘rovni faqat yopish mumkin' }, { status: 400 });
    }
    await updateRequestStatus(params.id, status);
    const updated = await getRequestById(params.id);
    return NextResponse.json({ success: true, data: updated && viewer === 'owner' ? withoutAssignedSeller(updated) : updated, message: 'So‘rov holati yangilandi' });
  } catch (error) {
    console.error('Error updating request:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
