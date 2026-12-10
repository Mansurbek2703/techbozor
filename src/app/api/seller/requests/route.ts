import { NextResponse } from 'next/server';
import { verifySellerRequest } from '@/lib/seller-auth';
import { getOpenRequestsForSeller, getRequestsAssignedToSeller } from '@/lib/storage';
import { PurchaseRequest } from '@/types';

export const dynamic = 'force-dynamic';

/** Xaridor aloqa ma'lumotlari faqat admin shu sotuvchiga biriktirgan talablarda ko'rinadi */
function hideBuyerContacts(r: PurchaseRequest): PurchaseRequest {
  const { buyerPhone: _p, telegramUserId: _t, telegramUsername: _u, ...rest } = r;
  return { ...rest, buyerPhone: '', buyerName: r.buyerName ? `${r.buyerName.split(' ')[0]}` : 'Xaridor' } as PurchaseRequest;
}

export async function GET(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const seller = auth.seller!;
  try {
    const [open, assigned] = await Promise.all([getOpenRequestsForSeller(seller), getRequestsAssignedToSeller(seller.id)]);
    const assignedIds = new Set(assigned.map((r) => r.id));
    const matching = open
      .filter((r) => !assignedIds.has(r.id))
      .filter((r) => seller.categories.length === 0 || seller.categories.includes(r.category) || r.category === 'other')
      .map(hideBuyerContacts);
    return NextResponse.json({ success: true, data: { matching, assigned } });
  } catch (e: any) {
    console.error('[seller/requests]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
