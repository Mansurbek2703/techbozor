import { NextResponse } from 'next/server';
import { verifySellerRequest } from '@/lib/seller-auth';
import { updateSellerProfile } from '@/lib/storage';
import { sanitizeSpecialties } from '@/lib/specialties';
import { sanitizeDistricts } from '@/lib/districts';
import { UZBEKISTAN_REGIONS } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({ success: true, data: auth.seller });
}

/** Sotuvchi nomi, hududlari, tumanlari va yo'nalishlarini o'zgartiradi */
export async function PUT(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    const body = await request.json();
    const name = body.name !== undefined ? String(body.name).replace(/\s+/g, ' ').trim().slice(0, 120) : undefined;
    if (name !== undefined && name.length < 2) {
      return NextResponse.json({ success: false, error: 'Nom juda qisqa' }, { status: 400 });
    }
    const regions: string[] | undefined = Array.isArray(body.regions)
      ? Array.from(new Set<string>(body.regions.map(String))).filter((r) => (UZBEKISTAN_REGIONS as string[]).includes(r))
      : undefined;
    if (regions && regions.length === 0) {
      return NextResponse.json({ success: false, error: 'Kamida bitta viloyatni tanlang' }, { status: 400 });
    }
    const effRegions = regions || (auth.seller!.regions as string[]);
    const districts = body.districts !== undefined ? sanitizeDistricts(body.districts, effRegions) : regions ? sanitizeDistricts(auth.seller!.districts, effRegions) : undefined;
    const specialties = body.specialties !== undefined ? sanitizeSpecialties(body.specialties) : undefined;
    if (specialties && specialties.length === 0) {
      return NextResponse.json({ success: false, error: 'Kamida bitta yo‘nalish tanlang' }, { status: 400 });
    }
    const updated = await updateSellerProfile(auth.seller!.id, { shopName: name, regions, districts, specialties });
    return NextResponse.json({ success: true, data: updated, message: 'Ma’lumotlar saqlandi' });
  } catch (e) {
    console.error('[seller/profile]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
