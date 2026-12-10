import { NextResponse } from 'next/server';
import { getRequestById, updateRequestStatus, getOffersByRequestId, sellerHasAcceptedOffer } from '@/lib/storage';
import { getTelegramUserFromRequest, isAdmin, verifySellerRequest } from '@/lib/seller-auth';
import { PurchaseRequest, Offer } from '@/types';

export const dynamic = 'force-dynamic';

type Viewer = 'owner' | 'admin' | 'assigned_seller' | 'accepted_seller' | 'public';

async function whoIsViewing(request: Request, req: PurchaseRequest): Promise<Viewer> {
  if (isAdmin(request)) return 'admin';
  const tg = getTelegramUserFromRequest(request);
  if (tg && req.telegramUserId && tg.userId === req.telegramUserId) return 'owner';
  if (request.headers.get('x-seller-token')) {
    const s = await verifySellerRequest(request);
    if (s.ok && req.assignedSellerId === s.seller!.id) return 'assigned_seller';
    // Xaridor shu sotuvchining taklifini qabul qilgan bo'lsa — sotuvchi xaridor raqamini ko'radi
    if (s.ok && (await sellerHasAcceptedOffer(req.id, s.seller!.id))) return 'accepted_seller';
  }
  return 'public';
}

/**
 * Havolani bilgan har kim talabni ko'ra oladi, lekin telefon/Telegram faqat egasi, admin, biriktirilgan
 * va taklifi qabul qilingan sotuvchiga. Sotuvchi raqami esa xaridorga faqat o'sha taklifni qabul qilgach ko'rinadi.
 */
function redactRequest(r: PurchaseRequest): PurchaseRequest {
  const { telegramUserId: _t, telegramUsername: _u, ...rest } = r;
  return { ...rest, buyerPhone: '', buyerName: r.buyerName ? r.buyerName.split(' ')[0] : 'Xaridor' } as PurchaseRequest;
}
function redactOffer(o: Offer): Offer {
  return { ...o, sellerPhone: '' };
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const reqItem = await getRequestById(params.id);
    if (!reqItem) {
      return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });
    }
    const viewer = await whoIsViewing(request, reqItem);
    const offers = await getOffersByRequestId(params.id);
    const full = viewer !== 'public';
    return NextResponse.json({
      success: true,
      data: {
        request: full ? reqItem : redactRequest(reqItem),
        offers:
          viewer === 'admin'
            ? offers
            : viewer === 'owner'
              ? offers.map((o) => (o.status === 'accepted' ? o : redactOffer(o)))
              : offers.map(redactOffer),
        viewer,
      },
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
      return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });
    }
    const viewer = await whoIsViewing(request, reqItem);
    if (viewer !== 'owner' && viewer !== 'admin') {
      return NextResponse.json({ success: false, error: 'Faqat talab egasi yoki admin holatni o‘zgartira oladi' }, { status: 403 });
    }
    await updateRequestStatus(params.id, status);
    const updated = await getRequestById(params.id);
    return NextResponse.json({ success: true, data: updated, message: 'Talab holati yangilandi' });
  } catch (error) {
    console.error('Error updating request:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
