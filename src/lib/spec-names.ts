/**
 * Do'kon sahifasidagi ruscha parametr nomi va qiymatlarini yagona o'zbekcha ko'rinishga keltirish (AI'siz).
 * Nomlar bir xil bo'lgani uchun turli do'kon va modellarni yonma-yon solishtirish mumkin.
 */
const LABELS: Array<[RegExp, string]> = [
  [/^(бренд|торговая марка|марка|производитель)$/, 'Brend'],
  [/^модель$/, 'Model'],
  [/(страна|место).*(производ|изготов|сборки)|^страна$/, 'Ishlab chiqarilgan mamlakat'],
  [/^гаранти/, 'Kafolat'],
  [/^цвет( корпуса| товара)?$/, 'Rangi'],
  [/материал полок/, 'Tokchalar materiali'],
  [/материал (покрытия|корпуса)|^материал$/, 'Korpus materiali'],
  [/(общий|полный|полезный) об[ъь]?[её]м|^об[ъь]?[её]м( холодильника)?$/, 'Umumiy hajm'],
  [/об[ъь]?[её]м.*морозил/, 'Muzlatish kamerasi hajmi'],
  [/об[ъь]?[её]м.*холодильн/, 'Sovutish kamerasi hajmi'],
  [/^морозильная камера$|расположение морозил/, 'Muzlatish kamerasi joylashuvi'],
  [/(разморо|разморажив|оттаив)/, 'Muzdan tushirish tizimi'],
  [/количество камер/, 'Kameralar soni'],
  [/количество дверей/, 'Eshiklar soni'],
  [/количество компрессор/, 'Kompressorlar soni'],
  [/тип компрессор/, 'Kompressor turi'],
  [/^инвертор|инверторн/, 'Inverter'],
  [/^тип (мотора|двигателя)/, 'Motor turi'],
  [/(класс|уровень).*(энерг)/, 'Energiya sinfi'],
  [/(годовое|расход|потребление).*энерг|энергопотребление/, 'Energiya sarfi'],
  [/шум.*внешн/, 'Tashqi blok shovqini'],
  [/шум.*внутр/, 'Ichki blok shovqini'],
  [/шум/, 'Shovqin darajasi'],
  [/^(тип )?управлени[ея]$|тип управления/, 'Boshqaruv turi'],
  [/^диагональ/, 'Ekran diagonali'],
  [/разрешение/, 'Ekran ruxsati'],
  [/частота (смены|обновлен)|^частота экрана/, 'Yangilanish chastotasi'],
  [/(технология|тип) (экрана|матрицы|дисплея)/, 'Ekran turi'],
  [/формат экрана/, 'Ekran formati'],
  [/smart.?tv/, 'Smart TV'],
  [/операционная система/, 'Operatsion tizim'],
  [/оперативная память/, 'Operativ xotira'],
  [/(встроенная|внутренняя|постоянная) память/, 'Doimiy xotira'],
  [/форматы? hdr/, 'HDR formatlari'],
  [/тв.?тюнер/, 'TV-tyuner'],
  [/беспроводная связь/, 'Simsiz aloqa'],
  [/разъ[её]мы/, 'Ulagichlar'],
  [/функции звука/, 'Ovoz funksiyalari'],
  [/год выпуска/, 'Ishlab chiqarilgan yil'],
  [/изогнутый/, 'Egri ekran'],
  [/технология 3d|^3d$/, '3D'],
  [/мощность звука/, 'Ovoz quvvati'],
  [/(максимальная )?загрузка.*суш/, 'Quritish hajmi'],
  [/загрузк[аи] белья|максимальная загрузка|^загрузка$|об[ъь]?[её]м загрузки/, 'Yuklash hajmi'],
  [/тип загрузки/, 'Yuklash turi'],
  [/(скорость|обороты).*отжим|отжим.*об\/мин|^скорость вращения/, 'Siqish tezligi'],
  [/количество программ/, 'Dasturlar soni'],
  [/мощность всасыв/, 'So‘rish quvvati'],
  [/мощность.*(охлажд)/, 'Sovutish quvvati'],
  [/мощность.*(обогрев|нагрев)/, 'Isitish quvvati'],
  [/мощность.*(btu|бте)/, 'Sovutish quvvati (BTU)'],
  [/^(потребляемая |номинальная |максимальная |общая )?мощность( \(?(w|вт)\)?)?$/, 'Quvvat'],
  [/площадь/, 'Xona maydoni'],
  [/тип кондиционера/, 'Konditsioner turi'],
  [/режимы? работы/, 'Ish rejimlari'],
  [/хладагент|фреон/, 'Sovutish moddasi'],
  [/низко[ме] напряжени/, 'Past kuchlanishda ishlashi'],
  [/^напряжение/, 'Kuchlanish'],
  [/умн(ым|ый) дом/, 'Aqlli uy bilan ishlashi'],
  [/^(функция )?wi.?fi$/, 'Wi-Fi'],
  [/об[ъь]?[её]м.*(пыл|контейнер)|[её]мкость.*(пыл|контейнер)/, 'Chang idishi hajmi'],
  [/тип пылесборник/, 'Chang idishi turi'],
  [/тип уборки/, 'Tozalash turi'],
  [/количество насадок/, 'Nasadkalar soni'],
  [/фильтр/, 'Filtr'],
  [/длина.*(шнура|кабеля|провода)/, 'Sim uzunligi'],
  [/размер.*внешн|габарит.*внешн/, 'Tashqi blok o‘lchamlari'],
  [/размер.*внутр|габарит.*внутр/, 'Ichki blok o‘lchamlari'],
  [/вес.*внешн/, 'Tashqi blok og‘irligi'],
  [/вес.*внутр/, 'Ichki blok og‘irligi'],
  [/^(габарит|размер)/, 'O‘lchamlari'],
  [/^высота/, 'Balandligi'],
  [/^ширина/, 'Eni'],
  [/^глубина/, 'Chuqurligi'],
  [/^(вес|масса)/, 'Og‘irligi'],
  [/таймер/, 'Taymer'],
  [/защита от детей|блокировка от детей/, 'Bolalardan himoya'],
  [/(ключевые|уникальные) (технологии|особенности)|^особенности|функции и возможности|дополнительн\S* функци/, 'Qo‘shimcha funksiyalar'],
  [/^дисплей|led.?дисплей/, 'Displey'],
  [/покрытие экрана/, 'Ekran qoplamasi'],
  [/поддержка мультимедиа/, 'Media formatlari'],
  [/^тип$/, 'Turi'],
  [/управление (со )?смартфон|управление через (приложение|смартфон)/, 'Smartfondan boshqarish'],
  [/максимальн\S* .*температур/, 'Eng yuqori harorat'],
  [/минимальн\S* .*температур/, 'Eng past harorat'],
  [/сохранени\S* холода|отключени\S* (электро)?энергии/, 'Elektr uzilganda sovuqni saqlash'],
  [/перевес\S* двер/, 'Eshikni ikki tomonga o‘rnatish'],
  [/тип установки/, 'O‘rnatish turi'],
  [/^количество конфорок/, 'Konforkalar soni'],
  [/об[ъь]?[её]м духов/, 'Duxovka hajmi'],
  [/об[ъь]?[её]м (бака|воды|чайника|камеры|чаши)/, 'Hajmi'],
];

const VALUES: Record<string, string> = {
  'да': 'Ha', 'есть': 'Bor', 'нет': 'Yo‘q', 'отсутствует': 'Yo‘q',
  'механическое': 'Mexanik', 'механический': 'Mexanik', 'электронное': 'Elektron', 'сенсорное': 'Sensorli', 'кнопочное': 'Tugmali',
  'сверху': 'Yuqorida', 'снизу': 'Pastda', 'сбоку': 'Yonda', 'стекло': 'Shisha', 'пластик': 'Plastik', 'металл': 'Metall', 'сталь': 'Po‘lat', 'металл/сталь': 'Metall/po‘lat', 'нержавеющая сталь': 'Zanglamas po‘lat',
  'низкий': 'Past', 'средний': 'O‘rtacha', 'высокий': 'Yuqori', 'сухая': 'Quruq', 'влажная': 'Nam', 'мешок': 'Qop', 'контейнер': 'Konteyner', 'на корпусе': 'Korpusda',
  'белый': 'Oq', 'черный': 'Qora', 'чёрный': 'Qora', 'серый': 'Kulrang', 'темно-серый': 'To‘q kulrang', 'серебристый': 'Kumushrang', 'стальной': 'Po‘lat rang', 'красный': 'Qizil', 'синий': 'Ko‘k', 'голубой': 'Havorang', 'зеленый': 'Yashil', 'бежевый': 'Bej', 'золотистый': 'Oltinrang', 'коричневый': 'Jigarrang',
  'узбекистан': 'O‘zbekiston', 'китай': 'Xitoy', 'россия': 'Rossiya', 'турция': 'Turkiya', 'вьетнам': 'Vyetnam', 'корея': 'Koreya', 'южная корея': 'Janubiy Koreya', 'польша': 'Polsha', 'германия': 'Germaniya', 'казахстан': 'Qozog‘iston', 'таиланд': 'Tailand', 'малайзия': 'Malayziya', 'индия': 'Hindiston',
  'сплит-система': 'Split-tizim', 'охлаждение': 'Sovutish', 'обогрев': 'Isitish', 'осушение': 'Quritish', 'вентилятор': 'Shamollatish', 'вентиляция': 'Shamollatish',
  'без inverter': 'Invertersiz', 'инверторный': 'Inverter', 'обычный': 'Oddiy', 'стандартный': 'Standart', 'воздушный': 'Havo filtri', 'не работает на низких напряжениях': 'Ishlamaydi',
  'фронтальная': 'Old tomondan', 'вертикальная': 'Yuqoridan', 'глянцевое (антибликовое)': 'Yaltiroq (aks qaytarmaydigan)', 'глянцевое': 'Yaltiroq', 'матовое': 'Mat', 'жк': 'LCD', 'отдельностоящий': 'Alohida turadigan', 'отдельно стоящий': 'Alohida turadigan', 'встраиваемый': 'O‘rnatiladigan', 'капельная': 'Tomchili', 'ручная': 'Qo‘lda', 'автоматическая': 'Avtomatik',
};
const UNITS: Array<[RegExp, string]> = [
  [/(\d)\s*(?:квт[·*⋅ ]?ч(?:ас)?)(\/год)?(?![а-яё])/gi, '$1 kVt·soat$2'], [/(\d)\s*квт(?![а-яё])/gi, '$1 kVt'], [/(\d)\s*вт(?![а-яё])/gi, '$1 Vt'],
  [/(\d)\s*(?:литр(?:ов|а)?|л)(?![а-яё])/gi, '$1 litr'], [/(\d)\s*кг(?![а-яё])/gi, '$1 kg'], [/(\d)\s*мм(?![а-яё])/gi, '$1 mm'], [/(\d)\s*см(?![а-яё])/gi, '$1 sm'],
  [/(\d)\s*дб(?![а-яё])/gi, '$1 dB'], [/(\d)\s*гц(?![а-яё])/gi, '$1 Hz'], [/(\d)\s*об(?:\.|оротов)?\s*\/?\s*мин(?![а-яё])/gi, '$1 ayl/daq'], [/(\d)\s*(?:кв\.?\s*м|м²|м2)(?![а-яё])/gi, '$1 m²'],
  [/(\d)\s*(?:часов|часа|час|ч)(?![а-яё])/gi, '$1 soat'], [/(\d)\s*(?:лет|года|год|г)(?![а-яё])/gi, '$1 yil'], [/(\d)\s*(?:месяцев|месяца|мес\.?)(?![а-яё])/gi, '$1 oy'], [/(\d)\s*гб(?![а-яё])/gi, '$1 GB'], [/(\d)\s*м(?![а-яё²2])/gi, '$1 m'],
  [/\/год/gi, '/yil'], [/(\d)\s*[хx]\s*(?=\d)/gi, '$1 × '],
];
/** Nomda yozilgan birlik: "Мощность (Вт)", "Уровень шума, дБ" — qiymatga ko'chiriladi */
const LABEL_UNIT = /[,(]\s*(вт|w|квт|дб|л|кг|мм|см|м²|м2|кв\.?\s*м|гц|об\/мин|м)\.?\s*\)?\s*$/i;

const lower = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export function normalizeSpec(label: string, value: string): { label: string; value: string } {
  let l = label.replace(/\s*\([^)]*не более[^)]*\)/i, '').trim();
  let v = value.replace(/\s+,/g, ',').trim();
  const unit = l.match(LABEL_UNIT);
  if (unit) {
    l = l.slice(0, unit.index).trim();
    if (/^[\d\s.,–-]+$/.test(v)) v = `${v.replace(/(\d)[.,]0+$/, '$1')} ${unit[1].toLowerCase() === 'w' ? 'Вт' : unit[1]}`;
  }
  const low = lower(l);
  const name = LABELS.find(([re]) => re.test(low))?.[1];
  if (name) l = name;
  v = v.split(/\s*,\s+/).map((part) => VALUES[lower(part)] || part).join(', ');
  for (const [re, to] of UNITS) v = v.replace(re, to);
  // "9" — 9 000 BTU ning do'konlardagi qisqa yozilishi
  if (name === 'Sovutish quvvati (BTU)') { const n = v.match(/^(\d{1,2})$/); if (n) v = `${n[1]} 000`; }
  return { label: l, value: v };
}
