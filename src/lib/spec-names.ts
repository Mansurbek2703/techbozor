import { LABEL_WORDS, VALUE_WORDS } from './spec-dictionary';

/**
 * Do'kon sahifasidagi ruscha parametr nomi va qiymatlarini yagona o'zbekcha ko'rinishga keltirish (AI'siz).
 * Nomlar bir xil bo'lgani uchun turli do'kon va modellarni yonma-yon solishtirish mumkin.
 */
const LABELS: Array<[RegExp, string]> = [
  // texnomart.uz va boshqa o'zbekcha sahifalar (apostroflar solishtirishdan oldin olib tashlanadi)
  [/^qadoq ogirligi/, 'Qadoq bilan og‘irligi'],
  [/^qadoq uzunligi/, 'Qadoq uzunligi'],
  [/^qadoq kengligi/, 'Qadoq eni'],
  [/^qadoq balandligi/, 'Qadoq balandligi'],
  [/^rangi?$/, 'Rangi'],
  [/^umumiy hajmi?$/, 'Umumiy hajm'],
  [/^(sovutgich|sovutish) kamerasi hajmi/, 'Sovutish kamerasi hajmi'],
  [/^muzlatish kamerasi hajmi/, 'Muzlatish kamerasi hajmi'],
  [/^sovutish kamerasini eritish/, 'Muzdan tushirish tizimi'],
  [/^muzlatish kamerasini eritish/, 'Muzlatish kamerasini muzdan tushirish'],
  [/^muz xonasi$/, 'Muzlatish kamerasi joylashuvi'],
  [/^boshqaruv$/, 'Boshqaruv turi'],
  [/^invertorli kompressor/, 'Inverter'],
  [/^(ogirligi|ogirlik|vazni)$/, 'Og‘irligi'],
  [/^xladagent/, 'Sovutish moddasi'],
  [/^energetik unumdorlik sinfi/, 'Energiya sinfi'],
  [/^energiya sarfi( yilda)?$/, 'Energiya sarfi'],
  [/^ishlab chiqaruvchi (davlat|mamlakat)/, 'Ishlab chiqarilgan mamlakat'],
  [/^olcham(lari)?$/, 'O‘lchamlari'],
  [/^(muzlatgichni )?shovqin darajasi/, 'Shovqin darajasi'],
  [/^smart tv(-ni qabul qilishi)?$/, 'Smart TV'],
  [/^ekran dioganali|^ekran diagonali|^diagonali?$/, 'Ekran diagonali'],
  [/^ekran aniqligi$/, 'Ekran ruxsati'],
  [/^(televizor|ekran) formati$/, 'Ekran formati'],
  [/^ekranning yangilanish tezligi/, 'Yangilanish chastotasi'],
  [/^tokchalarni? materiali/, 'Tokchalar materiali'],
  [/^qobiq materiali/, 'Korpus materiali'],
  [/^istemol quvvati|^mosh?ch?nost$/, 'Quvvat'],
  [/^(bte|бте) ?\/ ?btu$|^btu ?\/ ?(bte|бте)$/, 'Sovutish quvvati (BTU)'],
  [/^ovoz balandligi/, 'Ovoz quvvati'],
  [/^wi-?fini qabul qilish/, 'Wi-Fi'],
  [/^bluetooth qabul qilish/, 'Bluetooth'],
  [/^hdr qollab/, 'HDR'],
  [/^hdr texnolog/, 'HDR formatlari'],
  [/^vesa|vesa$/, 'VESA o‘lchami'],
  [/^ekran matritsasi/, 'Ekran turi'],
  [/^sovutish kamerasi javonlar soni/, 'Tokchalar soni'],
  [/^muzlatish kamerasi javonlar soni/, 'Muzlatish kamerasi tokchalari soni'],
  [/^muzlatgich eshigi ogirligi ortishi/, 'Eshikni ikki tomonga o‘rnatish'],
  [/^telematn/, 'Teletekst'],
  [/^ichki sigim/, 'Hajmi'],
  [/^kafolat muddati/, 'Kafolat'],
  [/^muzlatish kamerasi(ning joylashuvi)?$/, 'Muzlatish kamerasi joylashuvi'],
  [/^sovutgich kamerasini muzdan tushirish|^sovutish kamerasining muzlatilishi/, 'Muzdan tushirish tizimi'],
  [/^muzlatish kamerasining muzlatilishi/, 'Muzlatish kamerasini muzdan tushirish'],
  [/^ornatish usuli/, 'O‘rnatish turi'],
  [/^sovutgichning foydali hajmi/, 'Foydali hajm'],
  [/^energiya samaradorli(gi|k sinfi)/, 'Energiya sinfi'],
  [/^yilli[kg] energiya (istemoli|sarfi)/, 'Energiya sarfi'],
  [/^javonlar soni/, 'Tokchalar soni'],
  [/^javon(lar)? materiali/, 'Tokchalar materiali'],
  [/^ishlab chiqaruvchi$/, 'Brend'],
  [/^(бренд|торговая марка|марка|производитель)$/, 'Brend'],
  // Elektr sarfi sovutish/isitish quvvatidan oldin tekshiriladi: "Потребляемая мощность (охлаждение)" — sovutish quvvati emas
  [/(потребл|расход).*(охлажд|холод).*(обогрев|нагрев|тепл)/, 'Elektr sarfi (sovutish/isitish)'],
  [/(потребл|расход).*(охлажд|холод)/, 'Elektr sarfi (sovutish)'],
  [/(потребл|расход).*(обогрев|нагрев|тепл)/, 'Elektr sarfi (isitish)'],
  [/^sarflash quvvati \(isitish\/sovitish\)/, 'Elektr sarfi (isitish/sovutish)'],
  [/^(maksimal )?sarflash quvvati$|^tok quvvati$/, 'Quvvat'],
  [/^(холодо|хладо)производительность|^охлаждающая способность|^sov[ui]tish (quvvati|qobiliyati)$/, 'Sovutish quvvati'],
  [/^теплопроизводительность|^(issiqlik quvvati|isitish qobiliyati)$/, 'Isitish quvvati'],
  [/^(воздухо)?производительность.*воздух|^воздухопроизводительность|^(расход|поток) воздуха/, 'Havo oqimi'],
  [/^вентиляция$/, 'Shamollatish'],
  [/^режим.*(лето|зима)/, 'Yoz/qish rejimi'],
  [/самодиагностик/, 'O‘zini tekshirish'],
  [/^электропитание/, 'Elektr ta’minoti'],
  [/^режимы$|^основные режимы$/, 'Ish rejimlari'],
  [/^дополнительные режимы/, 'Qo‘shimcha rejimlar'],
  [/^режим осушения/, 'Quritish rejimi'],
  [/^количество режимов( работы)?$/, 'Rejimlar soni'],
  [/шум.*внутр.*внешн/, 'Shovqin darajasi (ichki/tashqi blok)'],
  [/шум.*внешн.*внутр/, 'Shovqin darajasi (tashqi/ichki blok)'],
  [/^energiya sarfla\S* sinfi/, 'Energiya sinfi'],
  [/^maksimal yuklash$/, 'Yuklash hajmi'],
  [/^invertor motori$/, 'Inverter'],
  [/^chang yig\S* idish\S* hajmi/, 'Chang idishi hajmi'],
  [/^chang sorish quvvati/, 'So‘rish quvvati'],
  [/^diagonal$/, 'Ekran diagonali'],
  [/^razreshenie$/, 'Ekran ruxsati'],
  [/^(akustik tizim|акустическая система)$/, 'Akustik tizim'],
  [/^(turi|тип) \(tv\)$/, 'Televizor turi'],
  [/^maksimal (aylanish|burilish) tezligi/, 'Maksimal aylanish tezligi'],
  [/^(номинальная |максимальная )?(входная|потребляемая) мощность$|^мощность (номинальная|максимальная|потребления|потребляемая|фена|прибора|устройства|мясорубки|блендера|утюга)$/, 'Quvvat'],
  [/^(maksimal|nominal) quvvati?$/, 'Quvvat'],
  [/^внутренн(его|ий) блока?/, 'Ichki blok o‘lchamlari'],
  [/^(наружн|внешн)(ого|ий) блока?/, 'Tashqi blok o‘lchamlari'],
  [/^ichki blokning ol?cham/, 'Ichki blok o‘lchamlari'],
  [/^tashqi blokning ol?cham/, 'Tashqi blok o‘lchamlari'],
  [/^ichki blokning (vazni|ogirligi)/, 'Ichki blok og‘irligi'],
  [/^tashqi blokning (vazni|ogirligi)/, 'Tashqi blok og‘irligi'],
  [/^ichki blokning shovqin/, 'Ichki blok shovqini'],
  [/^tashqi blokning shovqin/, 'Tashqi blok shovqini'],
  [/^isitish rejimida(gi)? quvvati?/, 'Elektr sarfi (isitish)'],
  [/^sov[ui]tish rejimida(gi)? quvvati?/, 'Elektr sarfi (sovutish)'],
  [/^(tavsiya etilgan hudud|xona hajmi, m2)/, 'Xona maydoni'],
  [/^asosiy rejimlar/, 'Ish rejimlari'],
  [/^maksimal havo oqimi/, 'Havo oqimi'],
  [/операци(?!онн)/, 'Tikuv operatsiyalari soni'],
  [/^(тип )?челнока?$/, 'Chelnok turi'],
  [/^выполнение петли|^петля$/, 'Ilmoq (petlya) turi'],
  [/^максимальн\S* длин\S* стежка/, 'Maksimal tikuv uzunligi'],
  [/^максимальн\S* ширин\S* стежка|^maksimal (tikish eni|chok kengligi)/, 'Maksimal tikuv eni'],
  [/^нитевдеватель/, 'Ip o‘tkazgich'],
  [/^рукавная платформа/, 'Yeng platformasi'],
  [/^(samaradorligi|производительность мясорубки)/, 'Unumdorligi'],
  [/^(система )?реверс|^teskari tizim/, 'Revers'],
  [/^количество перфорированных дисков/, 'Panjara disklari soni'],
  [/^защита двигателя|^dvigatelni ortiqcha/, 'Motor himoyasi'],
  [/^холодный обдув|^подача холодного воздуха/, 'Sovuq havo'],
  [/^ионизация/, 'Ionizatsiya'],
  [/^температурные режимы/, 'Harorat rejimlari soni'],
  [/^(tortish kuchi|сила всасывания|вакуум)/, 'So‘rish quvvati'],
  [/^(chang yiggichning sigimi|bak sigimi)/, 'Chang idishi hajmi'],
  [/^(shnur|kabel) uzunligi/, 'Sim uzunligi'],
  [/^quv?vatla(sh|n)\S* vaqti|^quvatlanish vaqti/, 'Zaryadlash vaqti'],
  [/^ishchi stolidagi konforkalar soni|^plitalar soni/, 'Konforkalar soni'],
  [/^boshqari?sh turi|^boshqaruv usuli/, 'Boshqaruv turi'],
  [/^xajmi$/, 'Hajmi'],
  [/^gaz-?\s?nazorat/, 'Gaz nazorati'],
  [/^elektr ot oldirgich/, 'Elektr yondirish'],
  [/^ekran olchamlari/, 'Ekran ruxsati'],
  [/^поддержка (dvb|bluetooth|dlna)/, 'Qo‘llab-quvvatlaydi'],
  [/^год создания модели|^ishlab chiqarilgan yil/, 'Ishlab chiqarilgan yil'],
  [/^время отклика/, 'Javob vaqti'],
  [/^прогрессивная развертка|^progressiv razv/, 'Progressiv tasvir'],
  [/^автовыключение|^автоматическое выключение/, 'Avtomatik o‘chish'],
  [/^паровой удар/, 'Bug‘ zarbi'],
  [/пар(а|овая)? .*г\/мин|^постоянн\S* (подача )?пар/, 'Bug‘ berish'],
  [/^подошва|^материал подошвы/, 'Taglik materiali'],
  [/^поддержание тепла/, 'Issiq saqlash'],
  [/^отложенный старт/, 'Kechiktirilgan start'],
  [/^максимальное давление/, 'Eng yuqori bosim'],
  [/^используемый кофе/, 'Qahva turi'],
  [/^кпд/, 'Foydali ish koeffitsiyenti'],
  [/^источник питания/, 'Quvvat manbai'],
  [/^функции стиральной машины/, 'Qo‘shimcha funksiyalar'],
  [/^программы и режимы|^программы$/, 'Dasturlar'],
  [/^технология hdr/, 'HDR'],
  [/^порты$|^входы$/, 'Ulagichlar'],
  [/сабвуфер/, 'Ichki sabvufer'],
  [/^поддержка 3d/, '3D'],
  [/^беспроводные технологии/, 'Simsiz aloqa'],
  [/^тип телевизора/, 'Televizor turi'],
  [/^система умного дома/, 'Aqlli uy tizimi'],
  [/^(открывание|открытие) двер/, 'Eshik ochilish tomoni'],
  [/^компрессоров$/, 'Kompressorlar soni'],
  [/^(тип )?зон[аы] свежести/, 'Yangilik zonasi'],
  [/^(пылесборник|тип контейнера)$/, 'Chang idishi'],
  [/^серия$/, 'Seriya'],
  [/^отделений морозильной камеры/, 'Muzlatish kamerasi bo‘limlari'],
  [/^отсеки для хранения/, 'Saqlash bo‘limlari'],
  [/^ледогенератор/, 'Muz generatori'],
  [/^переключатели/, 'Murvatlar'],
  [/^способ загрузки/, 'Yuklash turi'],
  [/^гриль$/, 'Gril'],
  [/^вид стиральной машины/, 'Mashina turi'],
  [/^тип варочной панели/, 'Plita turi'],
  [/^система охлаждения/, 'Sovutish tizimi'],
  [/^сушка$/, 'Quritish'],
  [/^обработка паром/, 'Bug‘ bilan ishlov'],
  [/^привод$/, 'Yuritma turi'],
  [/^конвекция$/, 'Konveksiya'],
  [/^быстрая заморозка/, 'Tez muzlatish'],
  [/^функции$/, 'Qo‘shimcha funksiyalar'],
  [/^система навигации/, 'Navigatsiya tizimi'],
  [/^подставка для бутылок/, 'Shisha tokchasi'],
  [/^конфорки$/, 'Konforkalar soni'],
  [/^(количество )?ящик\S* в холодильн/, 'Sovutish kamerasi tortmalari'],
  [/^полки на двер/, 'Eshik tokchalari soni'],
  [/^тип слива/, 'Suv chiqarish turi'],
  [/двойной загрузк/, 'Ikki qavatli yuklash'],
  [/^(количество полок|полки) в холодильн/, 'Tokchalar soni'],
  [/^поддержка hdr/, 'HDR formatlari'],
  [/^основные режимы работы|^рабочий режим/, 'Ish rejimlari'],
  [/^расход воды/, 'Suv sarfi'],
  [/^стандартные программы/, 'Dasturlar'],
  [/^вместимость/, 'Sig‘imi'],
  [/^телетекст/, 'Teletekst'],
  [/^объемное звучание/, 'Hajmli ovoz'],
  [/^дверца/, 'Eshik turi'],
  [/^раз[ъь]ем для наушников/, 'Quloqchin ulagichi'],
  [/^поддержка wi-?fi/, 'Wi-Fi'],
  [/^картинка в картинке/, 'Tasvir ichida tasvir'],
  [/time ?shift/, 'TimeShift'],
  [/^подставка для яиц/, 'Tuxum tokchasi'],
  [/^форма для льда/, 'Muz qolipi'],
  [/^перенавешиваемые двери/, 'Eshikni ikki tomonga o‘rnatish'],
  [/^материал внешнего покрытия/, 'Korpus materiali'],
  [/^комплектация/, 'Komplekt'],
  [/^насадки в комплекте/, 'Komplektdagi nasadkalar'],
  [/^голосовое управление/, 'Ovozli boshqaruv'],
  [/^сушка посуды/, 'Idish quritish'],
  [/^регулятор мощности/, 'Quvvat sozlagichi'],
  [/^функция выдува/, 'Puflash funksiyasi'],
  [/^защита от протечек/, 'Suv sizishidan himoya'],
  [/^дополнительная информация/, 'Qo‘shimcha ma’lumot'],
  [/^версия (ос|операционн)/, 'Operatsion tizim versiyasi'],
  [/^тип пылесоса/, 'Changyutgich turi'],
  [/^установка$/, 'O‘rnatish turi'],
  [/^тип духов/, 'Duxovka turi'],
  [/(подсветка|освещение) духов/, 'Duxovka yoritgichi'],
  [/^угол обзора/, 'Ko‘rish burchagi'],
  [/^количество динамиков/, 'Dinamiklar soni'],
  [/^яркость/, 'Yorqinlik'],
  [/^контраст/, 'Kontrast'],
  [/^технология звука/, 'Ovoz texnologiyasi'],
  [/^(вес|масса) упаковк/, 'Qadoq bilan og‘irligi'],
  [/^длина упаковк/, 'Qadoq uzunligi'],
  [/^ширина упаковк/, 'Qadoq eni'],
  [/^высота упаковк/, 'Qadoq balandligi'],
  [/^модель$/, 'Model'],
  [/(страна|место).*(производ|изготов|сборки|происхожд)|^страна$/, 'Ishlab chiqarilgan mamlakat'],
  [/^гаранти/, 'Kafolat'],
  [/^цвет( корпуса| товара)?$/, 'Rangi'],
  [/материал полок/, 'Tokchalar materiali'],
  [/материал (покрытия|корпуса)|^материал$/, 'Korpus materiali'],
  [/(габарит|размер).*с упаковк/, 'Qadoq o‘lchamlari'],
  [/(вес|масса).*с упаковк/, 'Qadoq bilan og‘irligi'],
  [/no.?frost/, 'No Frost'],
  [/климатическ/, 'Iqlim sinfi'],
  [/^количество полок (на )?двер/, 'Eshik tokchalari soni'],
  [/освещение/, 'Ichki yoritish'],
  [/^ящик для (хранения )?(фрукт|овощ)/, 'Sabzavot tortmalari soni'],
  [/^количество отделений/, 'Bo‘limlar soni'],
  [/^решеточная полка/, 'Panjarali tokcha'],
  [/^управление работой/, 'Boshqaruv turi'],
  [/^вид$/, 'Mahsulot turi'],
  [/^(количество полок|полки)$/, 'Tokchalar soni'],
  [/генератор льда/, 'Muz generatori'],
  [/^тип холодильника$/, 'Turi'],
  [/^система холодильника$/, 'Muzdan tushirish tizimi'],
  [/мощность замор/, 'Muzlatish quvvati'],
  [/^цвет/, 'Rangi'],
  // Kamera hajmi butun muzlatgich hajmidan oldin tekshiriladi; umumiy va foydali hajm — ikki xil son
  [/об[ъь]?[её]м.*морозил/, 'Muzlatish kamerasi hajmi'],
  [/об[ъь]?[её]м.*холодильн(ой|ого|ое|ая|\.)/, 'Sovutish kamerasi hajmi'],
  [/^полезный( общий)? об[ъь]?[её]м|^общий полезный об[ъь]?[её]м/, 'Foydali hajm'],
  [/(общий|полный) об[ъь]?[её]м|^об[ъь]?[её]м( холодильника)?$/, 'Umumiy hajm'],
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
  [/шум.*(внешн|наружн)/, 'Tashqi blok shovqini'],
  [/шум.*внутр/, 'Ichki blok shovqini'],
  [/шум.*стирк/, 'Shovqin (yuvish)'],
  [/шум.*(отжим|вращени)/, 'Shovqin (siqish)'],
  [/шумоподавл/, 'Shovqinni kamaytirish'],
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
  [/(мощность|^производительность|^unumdorligi).*(btu|бте)/, 'Sovutish quvvati (BTU)'],
  [/^(потребляемая |номинальная |максимальная |общая )?мощность( \(?(w|вт)\)?)?$/, 'Quvvat'],
  [/площадь/, 'Xona maydoni'],
  [/тип кондиционера/, 'Konditsioner turi'],
  [/режимы? работы/, 'Ish rejimlari'],
  [/хладагент|фреон/, 'Sovutish moddasi'],
  [/низко[ме] напряжени/, 'Past kuchlanishda ishlashi'],
  [/^напряжение/, 'Kuchlanish'],
  [/умн(ым|ый) дом/, 'Aqlli uy bilan ishlashi'],
  [/^(функция )?wi.?fi$/, 'Wi-Fi'],
  [/(об[ъь]?[её]м|[её]мкость).*(контейнер|резервуар|бак)\S*( для)? вод/, 'Suv idishi hajmi'],
  [/(об[ъь]?[её]м|[её]мкость|вместимость).*(з[её]р[её]?н|кофейн\S* з)/, 'Don idishi sig‘imi'],
  [/(об[ъь]?[её]м|[её]мкость|вместимость).*(жмых|гущ|отработ|кофейн\S* отход)/, 'Kofe quyqasi idishi sig‘imi'],
  [/об[ъь]?[её]м.*(пыл|контейнер)|[её]мкость.*(пыл|контейнер)/, 'Chang idishi hajmi'],
  [/тип пылесборник/, 'Chang idishi turi'],
  [/тип уборки/, 'Tozalash turi'],
  [/количество насадок/, 'Nasadkalar soni'],
  [/фильтр/, 'Filtr'],
  [/длина.*(шнура|кабеля|провода)/, 'Sim uzunligi'],
  [/размер.*(внешн|наружн)|габарит.*(внешн|наружн)/, 'Tashqi blok o‘lchamlari'],
  [/размер.*внутр|габарит.*внутр/, 'Ichki blok o‘lchamlari'],
  [/вес.*(внешн|наружн)/, 'Tashqi blok og‘irligi'],
  [/вес.*внутр/, 'Ichki blok og‘irligi'],
  [/^(габарит|размер)/, 'O‘lchamlari'],
  [/^высота/, 'Balandligi'],
  [/ширина (?:зигзага|стежка|строчки)/, 'Zigzag eni'],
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
  'mavjud': 'Bor', 'mavjud emas': 'Yo‘q', 'tomchilab': 'Tomchili', 'qolda boshqariladi': 'Qo‘lda', 'yuqori qismda': 'Yuqorida', 'pastki qismda': 'Pastda', 'tepada': 'Yuqorida', 'капельные': 'Tomchili',
  'отдельно стоящая': 'Alohida turadigan', 'отдельностоящая': 'Alohida turadigan', 'встраиваемая': 'O‘rnatiladigan', 'электрическая': 'Elektr', 'газовая': 'Gazli',
  'газовый': 'Gazli', 'электрический': 'Elektr', 'внутри': 'Ichkarida', 'вправо': 'O‘ngga', 'направо': 'O‘ngga', 'влево': 'Chapga', 'налево': 'Chapga', 'прямой': 'To‘g‘ridan-to‘g‘ri', 'ременной': 'Tasmali',
  'фронтальная загрузка': 'Old tomondan', 'вертикальная загрузка': 'Yuqoridan', 'r600a (изобутан)': 'R600a (izobutan)', 'безопасное стекло': 'Xavfsiz shisha', 'led лампа': 'LED chiroq', 'автоматический': 'Avtomatik', 'влажная уборка': 'Nam tozalash', 'сухая уборка': 'Quruq tozalash', 'а': 'A', 'в': 'B', 'сенсорный': 'Sensorli', 'электромеханический': 'Elektromexanik', 'электронный': 'Elektron',
  'розовое золото': 'Pushti oltin', 'графит': 'Grafit', 'черный матовый': 'Mat qora', 'слоновая кость': 'Fil suyagi rangi', 'нержавейка': 'Zanglamas po‘lat', 'линейный': 'Chiziqli', 'роторный': 'Rotorli', 'сеть': 'Tarmoq', 'мешок для сбора пыли': 'Chang qopi',
  'нижнее': 'Pastda', 'верхнее': 'Yuqorida', 'боковое': 'Yonda', 'сенсорная': 'Sensorli', 'газовая плита': 'Gaz plita', 'электрическая плита': 'Elektr plita', 'пылесос': 'Changyutgich', 'горизонтальная': 'Gorizontal', 'без системы': 'Operatsion tizimsiz', 'а+': 'A+', 'а++': 'A++', 'а+++': 'A+++', 'откидная': 'Pastga ochiladi', 'частичная (корпус)': 'Qisman (korpus)', 'конденсационное': 'Kondensatsion', 'телескопическая': 'Teleskopik', 'обычная подсветка': 'Oddiy',
  'вверху': 'Yuqorida', 'внизу': 'Pastda', 'верхняя': 'Yuqorida', 'нижняя': 'Pastda', 'мавжуд': 'Bor', 'инвертор': 'Inverter', 'invertor': 'Inverter', 'стандарт': 'Standart', 'телевизор': 'Televizor', 'настенный': 'Devoriy', 'сухой': 'Quruq', 'quruq / nam': 'Quruq va nam', 'мешковой': 'Qop', 'циклонный': 'Siklonli', 'кондиционер': 'Konditsioner', 'стиральная машина': 'Kir yuvish mashinasi', 'посудомоечная машина': 'Idish yuvish mashinasi', 'микроволновая печь': 'Mikroto‘lqinli pech', 'духовой шкаф': 'Duxovka', 'светло-серый': 'Och kulrang', 'лампа накаливания': 'Cho‘g‘lanma chiroq',
  'закаленное': 'Toblangan', 'калёное стекло': 'Toblangan shisha', 'каленое стекло': 'Toblangan shisha', 'kalyo (zakalennoye) shisha': 'Toblangan shisha', 'zakalennoye steklo': 'Toblangan shisha',
  'да': 'Ha', 'есть': 'Bor', 'нет': 'Yo‘q', 'отсутствует': 'Yo‘q',
  'двухкамерный': 'Ikki kamerali', 'однокамерный': 'Bir kamerali', 'холодильник': 'Muzlatgich', 'электромеханическое': 'Elektromexanik', 'электронная': 'Elektron', 'механическая': 'Mexanik', 'ручное': 'Qo‘lda', 'капельное': 'Tomchili', 'капельная система': 'Tomchili', 'закалённое стекло': 'Toblangan shisha', 'закаленное стекло': 'Toblangan shisha',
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
  [/(\d)\s*м[аa][·*⋅ ]?[чh](?:ас)?(?![а-яёa-z])/gi, '$1 mAh'], [/(\d)\s*мл(?![а-яё])/gi, '$1 ml'],
  [/(\d)\s*полк[иа]?(?![а-яё])/gi, '$1 tokcha'], [/(\d)\s*ящик(?:а|ов)?(?![а-яё])/gi, '$1 tortma'],
  [/(\d)\s*мин(?![а-яё])/gi, '$1 daqiqa'], [/(\d)\s*комплект\S*/gi, '$1 komplekt'], [/(\d)\s*шт\.?(?![а-яё])/gi, '$1 dona'], [/(\d)\s*программ\S*/gi, '$1 dastur'], [/(\d)\s*°\s*с(?![а-яёa-z])/gi, '$1 °C'],
  [/(\d)\s*kvts?\s*\/\s*(?:yiliga|yil)/gi, '$1 kVt·soat/yil'], [/\/\s*kuniga/gi, '/sutka'], [/(\d)\s*gts(?![a-z])/gi, '$1 Hz'], [/(\d)\s*l(?![a-z])/gi, '$1 litr'],
  [/(\d)\s*(?:квт[·*⋅ ]?ч(?:ас)?)(\/год)?(?![а-яё])/gi, '$1 kVt·soat$2'], [/(\d)\s*квт(?![а-яё])/gi, '$1 kVt'], [/(\d)\.?\s*вт(?![а-яё])/gi, '$1 Vt'], [/(\d)\s*м[ᵌ3³]\s*\/\s*ч(?:ас)?(?![а-яё])/gi, '$1 m³/soat'], [/(\d)\s*(?:в|v)(?![а-яёa-z])/g, '$1 V'], [/(\d)\s*В(?![а-яёa-z])/g, '$1 V'], [/(\d)\s*мач/gi, '$1 mAh'], [/(\d)\s*мгц/gi, '$1 MHz'], [/(\d)\s*[рpп][аa](?![а-яёa-z])/gi, '$1 Pa'], [/(\d)\s*мпа/gi, '$1 MPa'], [/(\d)\s*кпа/gi, '$1 kPa'], [/(\d)\s*динамик\S*/gi, '$1 dinamik'], [/(\d)\s*кд\/м[²2]/gi, '$1 kd/m²'], [/(\d)\s*комлект\S*/gi, '$1 komplekt'],
  [/(\d)\s*(?:литр(?:ов|а)?|л)(?![а-яё])/gi, '$1 litr'], [/(\d)\s*кг(?![а-яё])/gi, '$1 kg'], [/(\d)\s*мм(?![а-яё])/gi, '$1 mm'], [/(\d)\s*см(?![а-яё])/gi, '$1 sm'],
  [/(\d)\s*(?:ст|стежк[а-я]*)\.?\s*\/\s*мин(?![а-яё])\.?/gi, '$1 chok/daq'], [/(\d)\s*(?:кг|kg)\s*\/\s*ч(?:ас)?(?![а-яё])/gi, '$1 kg/soat'],
  [/(\d)\s*(?:дб|db)(?:\s*\([аa]\))?(?![а-яёa-z])/gi, '$1 dB'], [/(\d)\s*гц(?![а-яё])/gi, '$1 Hz'], [/(\d)\s*об(?:\.|оротов)?\s*\/?\s*мин(?![а-яё])/gi, '$1 ayl/daq'], [/(\d)\s*(?:кв\.?\s*\/?\s*м|м²|м2)(?![а-яё])/gi, '$1 m²'],
  [/(\d)\s*(?:часов|часа|час|ч)(?![а-яё])/gi, '$1 soat'], [/(\d)\s*(?:лет|года|год)(?![а-яё])/gi, '$1 yil'], [/((?:19|20)\d\d)\s*г\.?(?![а-яё])/gi, '$1 yil'], [/(\d)\s*гр?(?![а-яё])/gi, '$1 g'], [/(\d)\s*сек(?![а-яё])/gi, '$1 soniya'], [/(\d g|\d kg|\d ml|\d litr)\s*\/\s*мин(?![а-яё])/gi, '$1/daq'], [/(\d)\s*бар(?![а-яё])/gi, '$1 bar'], [/(\d)\s*(?:месяцев|месяца|мес\.?)(?![а-яё])/gi, '$1 oy'], [/(\d)\s*гб(?![а-яё])/gi, '$1 GB'], [/(\d)\s*м(?![а-яё²2])/gi, '$1 m'],
  [/\/\s*[сc]ут(?:ки)?(?![а-яё])/gi, '/sutka'], [/^до\s+(.*\d.*)$/i, '$1 gacha'], [/\/год/gi, '/yil'], [/(\d)\s*[хx]\s*(?=\d)/gi, '$1 × '],
];
/** Nomda yozilgan birlik: "Мощность (Вт)", "Уровень шума, дБ" — qiymatga ko'chiriladi */
const LABEL_UNIT = /(?:[,(]|\)\s)\s*(kg|sm|mm|l|vt|вт|w|квт·ч|квт|дб|л|кг|мм|см|м²|м2|кв\.?\s*м|гц|об\/мин|м)\.?\s*\)?\s*$/i;

// "Мavjud" ba'zi sahifalarda kirillcha "М" bilan yozilgan; apostroflar har xil bo'lgani uchun olib tashlanadi
const lower = (s: string) => s.toLowerCase().replace(/^м(?=avjud)/, 'm').replace(/['’‘`ʻʼ]/g, '').replace(/\s+/g, ' ').trim();
const COUNTRY = /^(uzbekistan|vyetnam.*|узбекистан|китай|россия|турция|вьетнам|(южная )?корея|польша|германия|казахстан|таиланд|малайзия|индия|италия|беларусь|япония|сша|франция|o[‘’']?zbekiston|xitoy|rossiya|turkiya)$/i;

/** Shu qator parametr nomimi (qiymat emas) */
export const isKnownSpec = (line: string): boolean => line.length <= 60 && !/\d/.test(line.replace(/3d/i, '')) && (Boolean(LABEL_WORDS[lower(line)]) || LABELS.some(([re]) => re.test(lower(line))));

/** Lug'atda bor qiymat yoki energiya sinfi: "электромеханическое", "есть", "А+" */
export const isKnownValue = (v: string): boolean => Boolean(VALUES[lower(v)] || VALUE_WORDS[lower(v)]) || /^[A-GАВС]\+{0,3}$/.test(v);

/** Qator parametr nomi bilan boshlanadi, davomida qiymati ham bo'lishi mumkin ("Вес без упаковки 46 кг") */
export const startsWithSpecName = (line: string): boolean => Boolean(LABEL_WORDS[lower(line)]) || LABELS.some(([re]) => re.test(lower(line.replace(/\s*\d.*$/, '')) || '-'));

/** O'lcham tartibi: "ExBxCh", "ШхВхГ" */
const AXIS: Record<string, string> = { ш: 'eni', в: 'balandligi', г: 'chuqurligi', д: 'uzunligi', e: 'eni', b: 'balandligi', c: 'chuqurligi', с: 'chuqurligi', ch: 'chuqurligi', u: 'uzunligi' };
const AXES = /\(?\s*(ch|[a-zа-я])\s*[xх×*]\s*(ch|[a-zа-я])\s*[xх×*]\s*(ch|[a-zа-я])(?![a-zа-я])\s*\)?/i;
function takeAxes(s: string): { rest: string; axes: string } | null {
  const m = s.match(AXES);
  const names = m ? m.slice(1, 4).map((x) => AXIS[x.toLowerCase()]) : [];
  if (!m || names.some((n) => !n) || new Set(names).size !== 3) return null;
  return { rest: s.replace(AXES, ' ').replace(/\s+/g, ' ').trim(), axes: names.join(' × ') };
}

const COMPRESSOR_BRAND = /^(?!.*(inv|инв)).*(embraco|toshiba|gmcc|jiaxipera|donper|secop|huayi|rechi|highly|panasonic|mitsubishi|wanbao|danfoss|cubigel|samsung|midea|(^|\W)lg(\W|$))/i;

export function normalizeSpec(label: string, value: string): { label: string; value: string } {
  // "3 года гарантии: есть" — qiymat nomning o'zida
  const years = label.match(/^(\d{1,2})\s*(год|года|лет|yil|мес\S*|oy)\S*\s+(гаранти|kafolat)/i);
  if (years && /^(да|есть|bor|ha|\+)$/i.test(value.trim())) return { label: 'Kafolat', value: `${years[1]} ${/^(мес|oy)/i.test(years[2]) ? 'oy' : 'yil'}` };
  // "Televizor formati 16:9" ikki nuqtadan bo'linib qolgan: "… formati 16" = "9"
  const ratio = label.match(/^(.*(?:format|формат|nisbat|соотношен|proporsiya|пропорц).*?)[\s:]+(\d{1,2})$/i);
  if (ratio && /^\d{1,2}$/.test(value.trim())) return normalizeSpec(ratio[1], `${ratio[2]}:${value.trim()}`);
  const joinUnits = (s: string) => s.replace(/квт\s*[/·*]?\s*ч(?:ас)?(?![а-яё])/gi, 'кВт·ч').replace(/^расположение\s+(?=сверху|снизу|сбоку)/i, '');
  let l = joinUnits(label).replace(/\s*\([^)]*не (?:более|менее)[^)]*\)/i, '').replace(/[ВB]\s*[ТT]\s*[UУ](?![a-zа-я])/gi, 'BTU').trim();
  let v = joinUnits(value.replace(/[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF\uFE0F]/g, '').trim()).replace(/\s+,/g, ',').replace(/(\d\s*)(?:БТЕ|[ВB][ТT][UУ])(?![a-zа-яё])(\s*\/\s*(?:ч|час)(?![а-яё]))?/gi, (_, n, h) => `${n}BTU${h ? '/soat' : ''}`).trim();
  // "-760 Vt", "– 1,5 л": quvvat, hajm, og'irlik va o'lcham manfiy bo'lmaydi, bu — sahifadagi tire. Harorat, dB va oraliqqa tegilmaydi
  if (!/температур|harorat|temperatura/i.test(l)) v = v.replace(/^[-–—−]\s*(?=\d[\d .,]*\s*(?:к?вт|k?vt|k?w|л|l|литр\S*|litr|мл|ml|кг|kg|гр?|gr?|мм|см|м|mm|sm|cm|m|м²|m²)\.?$)/i, '');
  // "Вт - 1410" — birlik oldin yozilgan; "От 27 до 38" — oraliq
  v = v.replace(/^(к?вт|дб|кг|мм|см|л|м²)\s*[-–—:]\s*(\d+(?:[.,]\d+)?)$/i, '$2 $1').replace(/^от\s+(\d+(?:[.,]\d+)?)\s+до\s+(\d+(?:[.,]\d+)?)/i, '$1-$2');
  // "60.0" → "60", lekin versiya (Bluetooth 5.0) o'zgarmaydi
  if (!/bluetooth|usb|hdmi|верси|versiya/i.test(l)) v = v.replace(/^(\d+)[.,]0+$/, '$1');
  const inLabel = takeAxes(l);
  const inValue = inLabel ? null : takeAxes(v);
  if (inLabel) l = inLabel.rest;
  if (inValue) v = inValue.rest;
  const axes = (inLabel || inValue)?.axes;
  if (inLabel) l = l.replace(/\s+(sm|mm|см|мм)\.?$/i, (_, un) => { if (!/[a-zа-я]/i.test(v.replace(/[xх×]/gi, ''))) v = `${v} ${un}`; return ''; }).trim();
  // Bitta sahifada quvvat ham BTU, ham kVt da yoziladi: birligi nomda bo'lsa alohida parametr
  const btu = /btu|бте/i.test(l);
  if (btu) l = l.replace(/^(sov[ui]tish|isitish) quvvati[\s,(]*(?:btu|бте)(?:\s*\/\s*(?:soat|ч|час|h))?\)?$/i, (_, m) => `${/^i/i.test(m) ? 'Isitish' : 'Sovutish'} quvvati`);
  const unit = l.match(LABEL_UNIT);
  if (unit) {
    l = l.slice(0, unit.index).trim();
    if (/^[\d\s.,–-]+$/.test(v)) v = `${v.replace(/(\d)[.,]0+$/, '$1')} ${unit[1].toLowerCase() === 'w' ? 'Вт' : unit[1]}`;
  }
  const low = lower(l);
  const name = LABEL_WORDS[low] || LABEL_WORDS[lower(l.replace(/\s*\([^)]*\)$/, ''))] || LABELS.find(([re]) => re.test(low))?.[1];
  if (name) l = name;
  // Muzlatgichlarda "Расположение: снизу" — muzlatish kamerasi qayerda
  if (/^(расположение|joylashuvi)$/.test(low) && /^(снизу|сверху|сбоку|pastda|yuqorida|yonda)$/i.test(v)) l = 'Muzlatish kamerasi joylashuvi';
  if (/^(расположение|joylashuvi)$/.test(low) && /отдельно|встраив|alohida|o.rnatiladigan/i.test(v)) l = 'O‘rnatish turi';
  // "Производитель: Узбекистан" — brend emas, mamlakat
  if (l === 'Brend' && COUNTRY.test(v)) l = 'Ishlab chiqarilgan mamlakat';
  // "Энергопотребление: класс A+" — sarf emas, sinf
  if (name === 'Energiya sarfi') { const c = v.match(/^класс\s*([a-gа]\+*)/i); if (c) { l = 'Energiya sinfi'; v = c[1].toUpperCase().replace('А', 'A'); } }
  // Ro'yxat va "охлаждение / обогрев" ko'rinishidagi qiymatlar bo'laklab tarjima qilinadi
  v = v.replace(/[.;]\s*$/, '').split(/(\s*[,;]\s+|\s+\/\s+)/).map((part, i) => (i % 2 ? part.replace(';', ',') : VALUES[lower(part)] || VALUE_WORDS[lower(part)] || part)).join('');
  for (const [re, to] of UNITS) v = v.replace(re, to);
  // "Потребляемая мощность: 4.17 кВт·ч / 24 часа" — quvvat emas, sutkalik sarf
  if (l === 'Quvvat' && /\d\s*kVt·soat\s*(\/|в|har|per)?\s*(24|sut|сут|kun|день|yil|год|sikl|цикл)/i.test(v)) l = 'Energiya sarfi';
  if (l === 'Kuchlanish' && /^\d{3}(\s*[-–—~]\s*\d{3})?$/.test(v)) v += ' V';
  // Kafolat va xizmat muddatida "1 г" — gramm emas, yil
  if (/^(kafolat|xizmat muddati)/i.test(l)) v = v.replace(/(\d) g(?![a-z])/g, '$1 yil');
  // "Sovutish rejimidagi quvvati: 3520 W" — berilayotgan sovuq (1,8 kVt dan boshlab), "1040 W" — elektr sarfi
  const mode = low.match(/^(sov[ui]tish|isitish) rejimida(?:gi)? quvvati?/);
  const w = mode && v.replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1').match(/^(\d+(?:[.,]\d+)?)\s*(kvt|kw|квт|vt|w|вт)?$/i);
  if (mode && w && Number(w[1].replace(',', '.')) * (/^k|^к/i.test(w[2] || '') ? 1000 : 1) >= 1800) l = mode[1] !== 'isitish' ? 'Sovutish quvvati' : 'Isitish quvvati';
  if (l === 'Kompressor turi' && COMPRESSOR_BRAND.test(v)) l = 'Kompressor brendi';
  if (l === 'Aylanish tezligi' && /^\d[\d ]*$/.test(v)) v = `${v} ayl/daq`;
  if (l === 'Kompressor turi' && /^\d+( dona)?$/.test(v)) l = 'Kompressorlar soni';
  // Kir mashinasi 2 000 dan tez siqmaydi: "Скорость вращения 28000" — blender yoki changyutgich motori
  if (l === 'Siqish tezligi' && Number((v.replace(/(\d)\s(?=\d{3})/g, '$1').match(/\d+/) || [0])[0]) > 2000) { l = 'Aylanish tezligi'; if (/^\d[\d ]*$/.test(v)) v = `${v} ayl/daq`; }
  if (l === 'Iqlim sinfi') v = v.replace(/^класс\s+/i, '');
  if (l === 'Energiya sinfi') v = v.replace(/^(klass|класс)\s+/i, '');
  // "Quvvat: 1400 V" — vatt: maishiy texnikada bunday kuchlanish yo'q
  if (/quvvat|мощност/i.test(l)) v = v.replace(/^(\d[\d ]*?)\s*[VВ]$/, (all, n) => (Number(n.replace(/ /g, '')) >= 300 ? `${n} Vt` : all));
  // O'lchov tartibi faqat uch tomonli o'lchamga yoziladi: "Вес (ВхШхГ): 9.72 кг" — og'irlik
  const sides = (v.replace(/\([^)]*\)/g, '').match(/\d+(?:[.,]\d+)?/g) || []).length;
  if (axes && sides >= 3) v = `${v} (${axes})`;
  else if (sides < 3) v = v.replace(/\s*\([a-z]+ × [a-z]+ × [a-z]+\)$/, '');
  // Uy texnikasi sekundiga o'nlab kub havo haydamaydi: "800 м³/с" — soatiga
  if (/^(havo oqimi|unumdorligi|so‘rish quvvati)$/i.test(l)) v = v.replace(/^(\d{2,}(?:[.,]\d+)?)\s*(?:m|м)[³3ᵌ]\s*\/\s*(?:s|с)(?:ek|ек)?\.?$/i, '$1 m³/soat');
  if (btu && (/^(sovutish|isitish) quvvati$/i.test(l) || /^btu$/i.test(l))) l = `${/^btu$/i.test(l) ? 'Sovutish quvvati' : l} (BTU)`;
  // "Мощность: 110-240 В" — tarmoq kuchlanishi, quvvat emas
  if (l === 'Quvvat' && /^~?\s*\d{3}(\s*[-–—~/]\s*\d{3})?\s*[VВ](?![a-zа-яё])/i.test(v) && !/\d\s*(vt|w|вт)(?![a-zа-яё])/i.test(v)) l = 'Kuchlanish';
  if (/BTU/.test(l + v)) v = v.replace(/^0(?=\d(?:[ .]?\d{3}|\s*BTU|$))/, '');
  if (l === 'Havo oqimi' && /^\d+$/.test(v)) v = /м\s*[3³ᵌ]/i.test(label) ? `${v} m³/soat` : v;
  // "Quvvati: 12 BTU" — konditsionerning sovutish quvvati
  if (/^quvvat(i|)$/i.test(l) && /btu/i.test(v)) { l = 'Sovutish quvvati (BTU)'; const n = v.match(/\d[\d ]*/)?.[0].replace(/ /g, '') || ''; v = n.length <= 2 ? `${n} 000` : n.replace(/(\d)(?=(\d{3})+$)/g, '$1 '); }
  // "12 BTU" — 12 000 BTU (konditsionerlar 7 000–60 000 oralig'ida)
  const small = v.match(/^(\d{1,2})\s*(btu|bte|бте)$/i);
  if (small && Number(small[1]) >= 7 && Number(small[1]) <= 60) { l = 'Sovutish quvvati (BTU)'; v = `${small[1]} 000`; }
  // Vatt nomi yoki sarf ostida BTU yozilgan: "Sovutish qobiliyati: 22 200 BTU", "Elektr sarfi: 18000 BTU". BTU hech qachon sarf emas
  const cold = l.match(/^(?:(Sovutish|Isitish) quvvati|Elektr sarfi \((sovutish|isitish)\))$/);
  const units = cold && v.match(/^(\d[\d .,–—-]*?)\s*(?:btu|bte|бте)(?:\s*\/\s*(?:soat|h|ч))?$/i);
  if (cold && units) { l = `${/^i/i.test(cold[1] || cold[2]) ? 'Isitish' : 'Sovutish'} quvvati (BTU)`; v = units[1]; }
  // BTU nomi ostida vatt yozilgan: "BTU/soat = 3510", "90 Vt". Eng kichik konditsioner 5 000 BTU
  if (/ \(BTU\)$/.test(l)) {
    const n = v.replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1').match(/^(\d{4,5}|\d+(?= ?(?:vt|w)))\s*(vt|w)?$/i);
    if (n && (n[2] || (Number(n[1]) >= 1800 && Number(n[1]) < 5000))) { l = l.replace(/ \(BTU\)$/, ''); v = `${n[1]} Vt`; }
  }
  // "9" — 9 000 BTU ning do'konlardagi qisqa yozilishi
  if (/ \(BTU\)$/.test(l)) { const n = v.match(/^(\d{1,2})$/); if (n) v = `${n[1]} 000`; else v = v.replace(/(^|\D)(\d{1,2})(\d{3})(?!\d)/g, '$1$2 $3'); }
  // "18 428(4 430-19 790)/19 110(4 780-20 480)" — sovutish va isitish bitta katakda: sovutish qatorida birinchisi qoladi
  if (l === 'Sovutish quvvati (BTU)') v = v.replace(/^(\d[\d ]*\d)\s*\(([\d ~–-]+)\)\s*\/\s*\d[\d ]*(?:\([\d ~–-]+\))?$/, '$1 ($2)');
  return { label: l, value: v };
}
