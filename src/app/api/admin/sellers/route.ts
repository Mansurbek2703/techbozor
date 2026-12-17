import { NextResponse } from 'next/server';
import { getSellers, toggleSellerBlock, setSellerVerified } from '@/lib/storage';
import { verifyAdminRequest } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const sellers = await getSellers();
    return NextResponse.json({ success: true, data: sellers });
  } catch (error) {
    console.error('Error fetching admin sellers:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const body = await request.json();
    const { sellerId, verified } = body;

    if (!sellerId) {
      return NextResponse.json({ success: false, error: 'sellerId kiritilishi shart' }, { status: 400 });
    }

    if (typeof verified === 'boolean') {
      const done = await setSellerVerified(String(sellerId), verified);
      return NextResponse.json({
        success: done,
        message: done ? (verified ? 'Sotuvchi tekshirilgan deb belgilandi' : 'Tekshirilgan belgisi olib tashlandi') : 'Sotuvchi topilmadi',
      });
    }

    const ok = await toggleSellerBlock(sellerId);
    return NextResponse.json({ success: ok, message: ok ? 'Sotuvchi holati o‘zgartirildi' : 'Sotuvchi topilmadi' });
  } catch (error) {
    console.error('Error updating seller status:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
