import { NextResponse } from 'next/server';
import { verifyAdminCredentials } from '@/lib/admin-auth';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const initData = body.initData || request.headers.get('x-telegram-init-data') || '';
    const tgAuth = body.tgAuth || request.headers.get('x-admin-token') || '';

    if (!initData && !tgAuth) {
      // Sahifa Telegram'dan tashqarida (oddiy havola orqali) ochilgan
      return NextResponse.json({ authorized: false, code: 'NO_TELEGRAM', error: 'Admin panel faqat Telegram bot ichida ochiladi.' }, { status: 403 });
    }
    const check = verifyAdminCredentials(String(initData), String(tgAuth));

    if (!check.ok) {
      return NextResponse.json({
        authorized: false,
        error: check.error,
      }, { status: 403 });
    }

    return NextResponse.json({
      authorized: true,
      admin: {
        id: check.adminId,
        firstName: check.firstName,
        username: check.username,
      },
    });
  } catch {
    return NextResponse.json({ authorized: false, error: 'Tekshiruvda xatolik' }, { status: 500 });
  }
}
