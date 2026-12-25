import { NextResponse } from 'next/server';
import { verifySellerRequest } from '@/lib/seller-auth';
import {
  getOpenRequestsForSeller,
  getRequestsAssignedToSeller,
  getOffersBySeller,
  getAcceptedRequestsForSeller,
  getDeclinedRequestIds,
  getRequestStatusMap,
  getSellerStats,
} from '@/lib/storage';
import { PurchaseRequest } from '@/types';

export const dynamic = 'force-dynamic';

/** Xaridor telefoni va manzili dastlab yashiriladi: faqat bitimdan keyin (yoki admin biriktirgan bo'lsa) ko'rinadi */
function hideBuyerContacts(r: PurchaseRequest): PurchaseRequest {
  const { buyerPhone: _p, telegramUserId: _t, telegramUsername: _u, dealCode: _c, deliveryAddress: _a, deliveryLat: _la, deliveryLng: _ln, buyerReview: _rv, ...rest } = r;
  return { ...rest, buyerPhone: '', buyerName: r.buyerName ? `${r.buyerName.split(' ')[0]}` : 'Xaridor' } as PurchaseRequest;
}

export async function GET(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const seller = auth.seller!;
  try {
    const [open, assigned, myOffers, accepted, declined, stats] = await Promise.all([
      getOpenRequestsForSeller(seller),
      getRequestsAssignedToSeller(seller.id),
      getOffersBySeller(seller.id),
      getAcceptedRequestsForSeller(seller.id),
      getDeclinedRequestIds(seller.id),
      getSellerStats([seller.id]),
    ]);
    const assignedIds = new Set(assigned.map((r) => r.id));
    const offeredIds = new Set(myOffers.map((o) => o.requestId));
    const matching = open
      .filter((r) => !assignedIds.has(r.id) && !declined.has(r.id))
      .map((r) => ({ ...hideBuyerContacts(r), alreadyOffered: offeredIds.has(r.id) }));

    // Takliflarim: har biriga talabning hozirgi holati. Xaridor boshqa taklifni tanlagan bo'lsa — "sariq" (takenByOther)
    const statusMap = await getRequestStatusMap(myOffers.map((o) => o.requestId));
    const offers = myOffers.map((o) => {
      const st = statusMap.get(o.requestId);
      const taken = Boolean(st && (st.status === 'accepted' || st.status === 'fulfilled') && st.acceptedOfferId && st.acceptedOfferId !== o.id);
      return { ...o, requestStatus: st?.status || null, takenByOther: taken };
    });

    return NextResponse.json({
      success: true,
      data: {
        serverTime: new Date().toISOString(),
        matching,
        assigned: assigned.map((r) => { const { dealCode: _c, ...rest } = r; return rest; }),
        offers,
        // Bitimlar: bu yerda xaridor raqami va manzili ochiq
        accepted: accepted.map(({ request: r, offer }) => ({
          offer,
          request: {
            id: r.id, buyerName: r.buyerName, buyerPhone: r.buyerPhone, region: r.region, district: r.district,
            productTitle: r.productTitle, description: r.description, status: r.status,
            deliveryAddress: r.deliveryAddress, deliveryLat: r.deliveryLat, deliveryLng: r.deliveryLng,
            dealConfirmedAt: r.dealConfirmedAt, buyerRating: r.buyerRating,
          },
        })),
        stats: stats.get(seller.id) || null,
      },
    });
  } catch (e: any) {
    console.error('[seller/requests]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
