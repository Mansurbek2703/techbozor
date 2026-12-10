import { NextResponse } from 'next/server';
import { getProductsBySellerId, addProduct, deleteProduct, getStoredCategories } from '@/lib/storage';
import { verifySellerRequest } from '@/lib/seller-auth';
import { UZBEKISTAN_REGIONS } from '@/types';

export const dynamic = 'force-dynamic';

/** Barcha amallar faqat imzolangan sotuvchi sessiyasi bilan; sellerId so'rov tanasidan emas, tokendan olinadi */
export async function GET(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    return NextResponse.json({ success: true, data: await getProductsBySellerId(auth.seller!.id) });
  } catch (error) {
    console.error('Error fetching seller products:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    const body = await request.json();
    const { category, categoryName, name, brand, model, price, condition, specifications, customAttributes, imageUrl, region, warranty, delivery, description } = body;
    const priceNum = Math.round(Number(String(price ?? '').replace(/[^\d.]/g, '')));
    if (!name || !priceNum || priceNum < 1000) {
      return NextResponse.json({ success: false, error: 'Mahsulot nomi va to‘g‘ri narx (≥ 1 000 so‘m) kiritilishi shart' }, { status: 400 });
    }
    const categories = await getStoredCategories();
    const cat = categories.find((c) => c.id === category);
    const img = String(imageUrl || '');
    const newProduct = await addProduct({
      sellerId: auth.seller!.id,
      category: cat ? cat.id : 'other',
      categoryName: cat ? cat.name : String(categoryName || 'Boshqa tovarlar').slice(0, 80),
      name: String(name).slice(0, 200),
      brand: String(brand || '').slice(0, 80),
      model: String(model || '').slice(0, 120),
      price: priceNum,
      condition: ['new', 'ideal', 'used'].includes(condition) ? condition : 'new',
      specifications: specifications && typeof specifications === 'object' ? specifications : {},
      customAttributes: customAttributes && typeof customAttributes === 'object' ? customAttributes : {},
      imageUrl: /^https:\/\//.test(img) ? img.slice(0, 1000) : '',
      region: (UZBEKISTAN_REGIONS as string[]).includes(region) ? region : (auth.seller!.regions[0] || 'Toshkent shahri'),
      inStock: true,
      warranty: String(warranty || '').slice(0, 120),
      delivery: String(delivery || 'Uygacha yetkazib berish').slice(0, 120),
      description: String(description || '').slice(0, 2000),
    });
    return NextResponse.json({ success: true, data: newProduct, message: 'Mahsulot muvaffaqiyatli qo‘shildi' });
  } catch (error) {
    console.error('Error adding product:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    const productId = new URL(request.url).searchParams.get('productId');
    if (!productId) return NextResponse.json({ success: false, error: 'productId kerak' }, { status: 400 });
    const ok = await deleteProduct(productId, auth.seller!.id);
    return NextResponse.json({ success: ok, message: ok ? 'Mahsulot o‘chirildi' : 'Mahsulot topilmadi' }, { status: ok ? 200 : 404 });
  } catch (error) {
    console.error('Error deleting product:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
