/**
 * O‘zbekiston bozori: AI web qidiruvi uchun ruxsat etilgan do‘konlar va rasmiy brend saytlari.
 * Xorijiy marketpleyslar (Amazon, AliExpress, Ozon, Kaspi va h.k.) ataylab kiritilmagan.
 */
import { ALLOWED_DOMAINS } from './serpapi';

/** O‘zbekistondagi onlayn do‘konlar va marketpleyslar */
export const UZ_STORE_DOMAINS: string[] = Array.from(
  new Set([
    'uzum.uz', 'texnomart.uz', 'mediapark.uz', 'olcha.uz', 'asaxiy.uz', 'idea.uz', 'elmakon.uz', 'ishonch.uz',
    'goodzone.uz', 'alifshop.uz', 'beemarket.uz', 'market.beeline.uz', 'market.yandex.uz', 'sello.uz', 'radius.uz',
    'macbro.uz', 'creditasia.uz', 'castore.uz', 'glotr.uz', 'allgood.uz', 'openshop.uz', 'maxcom.uz', 'artel.uz', 'shivaki.uz',
    ...ALLOWED_DOMAINS.filter((d) => d.endsWith('.uz')),
  ])
);

/** Ishlab chiqaruvchilarning rasmiy saytlari (texnik xususiyatlarni tekshirish uchun) */
export const BRAND_OFFICIAL_DOMAINS: string[] = [
  'samsung.com', 'lg.com', 'artelelectronics.com', 'mi.com', 'apple.com', 'sony.com', 'philips.com', 'tefal.com',
  'beko.com', 'bosch-home.com', 'haier.com', 'midea.com', 'gree.com', 'hisense.com', 'tcl.com', 'indesit.com',
  'electrolux.com', 'hp.com', 'lenovo.com', 'asus.com', 'acer.com', 'dell.com', 'msi.com', 'honor.com',
  'huawei.com', 'tecno-mobile.com', 'infinixmobility.com', 'vivo.com', 'oppo.com', 'jbl.com', 'canon.com',
  'epson.com', 'playstation.com', 'xbox.com', 'nintendo.com',
];

/** Maslahatchi (chat) qidiruvi uchun: do‘konlar + rasmiy brend saytlari */
export const ADVISOR_SEARCH_DOMAINS: string[] = Array.from(new Set([...UZ_STORE_DOMAINS, ...BRAND_OFFICIAL_DOMAINS]));

/** Barcha AI javoblari uchun umumiy ishonchlilik qoidalari */
export const RELIABILITY_RULES = `ISHONCHLILIK QOIDALARI (buzilmaydi):
- Narx, mavjudlik, havola va texnik xususiyatni faqat web_search natijasida o‘zingiz ko‘rgan sahifadan oling. Xotiradan yoki taxmin bilan yozmang.
- Har bir narx yonida do‘kon nomi va shu mahsulot sahifasining aniq havolasi bo‘lsin. Havolani o‘zgartirmang va o‘ylab topmang.
- Model indeksi aynan mos kelishini tekshiring (masalan 43 va 50 dyuym, 128 va 256 GB, 9000 va 12000 BTU — bular boshqa mahsulot). Mos kelmasa, buni ochiq ayting.
- Bir xususiyat bo‘yicha manbalar turlicha yozsa, ishlab chiqaruvchining rasmiy saytidagi qiymatni asos qilib oling va farqni eslatib o‘ting.
- Topilmagan ma'lumotni "aniqlanmadi" deb yozing. Bo‘sh joyni taxmin bilan to‘ldirmang.
- Narxlar o‘zgaruvchan: javob oxirida narxlar qidiruv vaqtidagi holat ekanini bir jumlada eslating.
- Faqat O‘zbekiston bozori: narxlar so‘mda, do‘konlar O‘zbekistonda. Xorijiy marketpleyslarni tavsiya qilmang.`;
