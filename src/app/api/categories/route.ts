import { NextResponse } from 'next/server';
import { getStoredCategories, addCategory, deleteCategory } from '@/lib/storage';
import { verifyAdminRequest } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const categories = await getStoredCategories();
    return NextResponse.json({ success: true, data: categories });
  } catch (error) {
    console.error('Error fetching categories:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const body = await request.json();
    const { id, name, iconName, description, filters } = body;

    if (!id || !name) {
      return NextResponse.json({ success: false, error: 'Kategoriya ID va Nomi talab qilinadi' }, { status: 400 });
    }

    const newCat = await addCategory({
      id,
      name,
      iconName: iconName || 'SlidersHorizontal',
      description: description || '',
      filters: filters || [],
    });

    return NextResponse.json({ success: true, data: newCat, message: 'Yangi kategoriya qo‘shildi' });
  } catch (error) {
    console.error('Error adding category:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Kategoriya ID kerak' }, { status: 400 });
    }

    const ok = await deleteCategory(id);
    return NextResponse.json({ success: ok, message: ok ? 'Kategoriya o‘chirildi' : 'Topilmadi' });
  } catch (error) {
    console.error('Error deleting category:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
