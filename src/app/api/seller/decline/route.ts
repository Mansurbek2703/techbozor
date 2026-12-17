import { NextResponse } from 'next/server';
import { verifySellerRequest } from '@/lib/seller-auth';
import { declineRequest, getRequestById, sellerMatchesRequest } from '@/lib/storage';

export const dynamic = 'force-dynamic';

/** "Menda yo'q": sotuvchi talabga bir bosishda rad javobi beradi — talab ro'yxatidan ketadi va javob hisobiga yoziladi */
export async function POST(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    const body = await request.json().catch(() => ({}));
    const reqItem = await getRequestById(String(body.requestId || ''));
    if (!reqItem) return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });
    if (!sellerMatchesRequest(auth.seller!, reqItem)) {
      return NextResponse.json({ success: false, error: 'Bu talab sizga yuborilmagan' }, { status: 403 });
    }
    await declineRequest(reqItem.id, auth.seller!.id);
    return NextResponse.json({ success: true, message: 'Belgilandi. Bu talab ro‘yxatingizdan olib tashlandi.' });
  } catch (e) {
    console.error('[seller/decline]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
