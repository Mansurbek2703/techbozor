import { NextResponse } from 'next/server';
import { verifySellerRequest } from '@/lib/seller-auth';
import {
  getOpenRequestsForSeller,
  getRequestsAssignedToSeller,
  getOffersBySeller,
  getAcceptedRequestsForSeller,
} from '@/lib/storage';
import { PurchaseRequest } from '@/types';

export const dynamic = 'force-dynamic';

/** Xaridor telefoni dastlab yashiriladi: faqat xaridor taklifni qabul qilgach (yoki admin biriktirgan bo'lsa) ko'rinadi */
function hideBuyerContacts(r: PurchaseRequest): PurchaseRequest {
  const { buyerPhone: _p, telegramUserId: _t, telegramUsername: _u, ...rest } = r;
  return { ...rest, buyerPhone: '', buyerName: r.buyerName ? `${r.buyerName.split(' ')[0]}` : 'Xaridor' } as PurchaseRequest;
}

export async function GET(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const seller = auth.seller!;
  try {
    const [open, assigned, myOffers, accepted] = await Promise.all([
      getOpenRequestsForSeller(seller),
      getRequestsAssignedToSeller(seller.id),
      getOffersBySeller(seller.id),
      getAcceptedRequestsForSeller(seller.id),
    ]);
    const assignedIds = new Set(assigned.map((r) => r.id));
    const offeredIds = new Set(myOffers.map((o) => o.requestId));
    const matching = open
      .filter((r) => !assignedIds.has(r.id))
      .map((r) => ({ ...hideBuyerContacts(r), alreadyOffered: offeredIds.has(r.id) }));
    return NextResponse.json({
      success: true,
      data: {
        matching,
        assigned,
        offers: myOffers,
        // Xaridor qabul qilgan takliflar: bu yerda xaridor raqami ochiq
        accepted: accepted.map(({ request: r, offer }) => ({
          offer,
          request: { id: r.id, buyerName: r.buyerName, buyerPhone: r.buyerPhone, region: r.region, district: r.district, productTitle: r.productTitle, description: r.description },
        })),
      },
    });
  } catch (e: any) {
    console.error('[seller/requests]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
