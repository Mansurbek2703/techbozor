/**
 * O‘zbekiston viloyatlari bo‘yicha tumanlar va tuman darajasidagi shaharlar.
 * Manba: uz.wikipedia.org — "O‘zbekiston tumanlari" (2023–2024 ma’muriy o‘zgarishlar bilan).
 * Kalitlar `UZBEKISTAN_REGIONS` dagi viloyat nomlari bilan aynan bir xil bo‘lishi shart.
 */
export const REGION_DISTRICTS: Record<string, string[]> = {
  'Toshkent shahri': [
    'Bektemir tumani', 'Chilonzor tumani', 'Mirobod tumani', 'Mirzo Ulug‘bek tumani', 'Olmazor tumani',
    'Sergeli tumani', 'Shayxontohur tumani', 'Uchtepa tumani', 'Yakkasaroy tumani', 'Yashnobod tumani',
    'Yangihayot tumani', 'Yunusobod tumani',
  ],
  'Toshkent viloyati': [
    'Bekobod tumani', 'Bo‘ka tumani', 'Bo‘stonliq tumani', 'Chinoz tumani', 'Qibray tumani',
    'Ohangaron tumani', 'Oqqo‘rg‘on tumani', 'O‘rtachirchiq tumani', 'Parkent tumani', 'Piskent tumani',
    'Quyichirchiq tumani', 'Toshkent tumani', 'Yangiyo‘l tumani', 'Yuqorichirchiq tumani', 'Zangiota tumani',
    'Angren shahri', 'Bekobod shahri', 'Chirchiq shahri', 'Nurafshon shahri', 'Ohangaron shahri',
    'Olmaliq shahri', 'Yangiyo‘l shahri',
  ],
  'Samarqand': [
    'Bulung‘ur tumani', 'Ishtixon tumani', 'Jomboy tumani', 'Kattaqo‘rg‘on tumani', 'Narpay tumani',
    'Nurobod tumani', 'Oqdaryo tumani', 'Paxtachi tumani', 'Payariq tumani', 'Pastdarg‘om tumani',
    'Qo‘shrabot tumani', 'Samarqand tumani', 'Toyloq tumani', 'Urgut tumani',
    'Samarqand shahri', 'Kattaqo‘rg‘on shahri',
  ],
  'Farg‘ona': [
    'Bag‘dod tumani', 'Beshariq tumani', 'Buvayda tumani', 'Dang‘ara tumani', 'Farg‘ona tumani',
    'Furqat tumani', 'Oltiariq tumani', 'O‘zbekiston tumani', 'Qo‘shtepa tumani', 'Quva tumani',
    'Rishton tumani', 'So‘x tumani', 'Toshloq tumani', 'Uchko‘prik tumani', 'Yozyovon tumani',
    'Farg‘ona shahri', 'Marg‘ilon shahri', 'Qo‘qon shahri', 'Quvasoy shahri',
  ],
  'Andijon': [
    'Andijon tumani', 'Asaka tumani', 'Baliqchi tumani', 'Bo‘ston tumani', 'Buloqboshi tumani',
    'Izboskan tumani', 'Jalaquduq tumani', 'Marhamat tumani', 'Oltinko‘l tumani', 'Paxtaobod tumani',
    'Qo‘rg‘ontepa tumani', 'Shahrixon tumani', 'Ulug‘nor tumani', 'Xo‘jaobod tumani',
    'Andijon shahri', 'Xonobod shahri',
  ],
  'Namangan': [
    'Chortoq tumani', 'Chust tumani', 'Davlatobod tumani', 'Kosonsoy tumani', 'Mingbuloq tumani',
    'Namangan tumani', 'Norin tumani', 'Pop tumani', 'To‘raqo‘rg‘on tumani', 'Uchqo‘rg‘on tumani',
    'Uychi tumani', 'Yangiqo‘rg‘on tumani', 'Yangi Namangan tumani',
    'Namangan shahri',
  ],
  'Buxoro': [
    'Buxoro tumani', 'G‘ijduvon tumani', 'Jondor tumani', 'Kogon tumani', 'Olot tumani',
    'Peshku tumani', 'Qorako‘l tumani', 'Qorovulbozor tumani', 'Romitan tumani', 'Shofirkon tumani',
    'Vobkent tumani',
    'Buxoro shahri', 'Kogon shahri',
  ],
  'Xorazm': [
    'Bog‘ot tumani', 'Gurlan tumani', 'Hazorasp tumani', 'Qo‘shko‘pir tumani', 'Shovot tumani',
    'Tuproqqal’a tumani', 'Urganch tumani', 'Xiva tumani', 'Xonqa tumani', 'Yangiariq tumani',
    'Yangibozor tumani',
    'Urganch shahri', 'Xiva shahri',
  ],
  'Qashqadaryo': [
    'Chiroqchi tumani', 'Dehqonobod tumani', 'G‘uzor tumani', 'Kasbi tumani', 'Kitob tumani',
    'Koson tumani', 'Ko‘kdala tumani', 'Mirishkor tumani', 'Muborak tumani', 'Nishon tumani',
    'Qamashi tumani', 'Qarshi tumani', 'Shahrisabz tumani', 'Yakkabog‘ tumani',
    'Qarshi shahri', 'Shahrisabz shahri',
  ],
  'Surxondaryo': [
    'Angor tumani', 'Bandixon tumani', 'Boysun tumani', 'Denov tumani', 'Jarqo‘rg‘on tumani',
    'Muzrabot tumani', 'Oltinsoy tumani', 'Qiziriq tumani', 'Qumqo‘rg‘on tumani', 'Sariosiyo tumani',
    'Sherobod tumani', 'Sho‘rchi tumani', 'Termiz tumani', 'Uzun tumani',
    'Termiz shahri',
  ],
  'Jizzax': [
    'Arnasoy tumani', 'Baxmal tumani', 'Do‘stlik tumani', 'Forish tumani', 'G‘allaorol tumani',
    'Mirzacho‘l tumani', 'Paxtakor tumani', 'Sharof Rashidov tumani', 'Yangiobod tumani', 'Zafarobod tumani',
    'Zarbdor tumani', 'Zomin tumani',
    'Jizzax shahri',
  ],
  'Sirdaryo': [
    'Boyovut tumani', 'Guliston tumani', 'Mirzaobod tumani', 'Oqoltin tumani', 'Sardoba tumani',
    'Sayxunobod tumani', 'Sirdaryo tumani', 'Xovos tumani',
    'Guliston shahri', 'Shirin shahri', 'Yangiyer shahri',
  ],
  'Navoiy': [
    'Karmana tumani', 'Konimex tumani', 'Navbahor tumani', 'Nurota tumani', 'Qiziltepa tumani',
    'Tomdi tumani', 'Uchquduq tumani', 'Xatirchi tumani',
    'Navoiy shahri', 'Zarafshon shahri', 'G‘ozg‘on shahri',
  ],
  'Qoraqalpog‘iston': [
    'Amudaryo tumani', 'Beruniy tumani', 'Bo‘zatov tumani', 'Chimboy tumani', 'Ellikqal’a tumani',
    'Kegeyli tumani', 'Mo‘ynoq tumani', 'Nukus tumani', 'Qanliko‘l tumani', 'Qo‘ng‘irot tumani',
    'Qorao‘zak tumani', 'Shumanay tumani', 'Taxiatosh tumani', 'Taxtako‘pir tumani', 'To‘rtko‘l tumani',
    'Xo‘jayli tumani',
    'Nukus shahri',
  ],
};

export function getDistricts(region: string): string[] {
  return REGION_DISTRICTS[region] || [];
}

export function isValidDistrict(region: string, district: string): boolean {
  return getDistricts(region).includes(district);
}

/** Sotuvchi tumanlari "Viloyat|Tuman" ko‘rinishida saqlanadi (bir xil nomli tumanlar adashmasligi uchun) */
export function districtKey(region: string, district: string): string {
  return `${region}|${district}`;
}

/** Faqat tanlangan viloyatlarga tegishli, ro'yxatda mavjud tumanlar ("Viloyat|Tuman") */
export function sanitizeDistricts(list: unknown, regions: string[]): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const raw of list.slice(0, 400)) {
    const [region, district] = String(raw || '').split('|');
    if (regions.includes(region) && isValidDistrict(region, district)) out.add(districtKey(region, district));
  }
  return Array.from(out);
}
