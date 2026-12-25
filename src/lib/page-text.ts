/**
 * Do'kon mahsulot sahifasini server tomonda o'qib, matnga aylantiradi (parametrlarni ajratish uchun).
 * Xavfsizlik: faqat https va faqat ruxsat etilgan O'zbekiston do'konlari domenlari (SSRF'dan himoya).
 */
import { isKnownSpec, isKnownValue, startsWithSpecName } from './spec-names';
import { UZ_STORE_DOMAINS, BRAND_OFFICIAL_DOMAINS } from './uz-market';

const MAX_HTML = 2_000_000;

export function allowedPageUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(String(raw || ''));
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.port) return null;
  const h = u.hostname.toLowerCase();
  const ok = [...UZ_STORE_DOMAINS, ...BRAND_OFFICIAL_DOMAINS].some((d) => h === d || h.endsWith(`.${d}`));
  return ok ? u : null;
}

const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#039;': '’', '&#39;': '’', '&lsquo;': '‘', '&rsquo;': '’', '&lt;': '<', '&gt;': '>', '&laquo;': '«', '&raquo;': '»', '&sup2;': '²', '&sup3;': '³', '&deg;': '°', '&times;': '×', '&minus;': '-', '&ndash;': '–', '&mdash;': '—' };

export function htmlToText(html: string): string {
  // JSON-LD (Product) bloklari ko'pincha eng toza manba — alohida saqlab qolamiz
  const ld = Array.from(html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi))
    .map((m) => m[1].trim())
    .filter((t) => /"@type"\s*:\s*"?Product/i.test(t))
    .join('\n')
    .slice(0, 4000);
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(svg|noscript|iframe|header|footer|nav)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(tr|li|p|div|h[1-6]|dd|dt|table|section)>/gi, '\n')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? ' ')
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
  return `${ld ? `JSON-LD:\n${ld}\n\n` : ''}${body}`;
}

/** Ayrim do'konlar (glotr.uz) tavsifdagi kirill harflarini "&#1042;" ko'rinishida yozadi. HTML belgilariga (<, &, ") tegilmaydi */
export function decodeLetters(html: string): string {
  return html.replace(/&#(?:x([0-9a-f]{2,5})|(\d{3,6}));/gi, (e, hex, dec) => {
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n >= 160 && n < 0x10000 ? String.fromCharCode(n) : e;
  });
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Artel do'koni (shop.artelelectronics.com) sahifani brauzerda chizadi, HTML'da parametr yo'q: sayt o'zi oladigan ochiq
 * ma'lumotni o'qib, oddiy <dl> ko'rinishiga keltiramiz. Variant havoladagi slug bo'yicha aynan tanlanadi.
 */
export function artelShopApi(u: URL): string | null {
  const m = u.hostname === 'shop.artelelectronics.com' && u.pathname.match(/\/product\/([a-z0-9_-]+)\/?$/i);
  return m && u.searchParams.get('slug') ? `https://shop-api.artelelectronics.com/api/v1/products/${m[1]}/` : null;
}
export function artelShopHtml(data: any, slug: string): string | null {
  const product = data?.data || data; // javob {error_message, data: {title, variants}} ko'rinishida keladi
  const v = Array.isArray(product?.variants) ? product.variants.find((x: any) => x?.slug === slug) : null;
  if (!v) return null;
  const items = (Array.isArray(v.all_characteristics) ? v.all_characteristics : []).flatMap((g: any) => (Array.isArray(g?.all_characteristics_items) ? g.all_characteristics_items : []));
  const rows = items.filter((i: any) => i?.key && i?.value).map((i: any) => `<dt>${esc(i.key)}</dt><dd>${esc(i.value)}</dd>`).join('');
  return rows ? `<h1>${esc(v.title || slug)}</h1><dl>${rows}</dl>` : null;
}

/** Sahifa HTML'i; ochilmasa yoki ruxsat etilmagan bo'lsa null */
export async function fetchPageHtml(rawUrl: string, timeoutMs = 8000): Promise<{ url: string; html: string } | null> {
  const u = allowedPageUrl(rawUrl);
  if (!u) return null;
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const api = artelShopApi(u);
    if (api) {
      const r = await fetch(api, { signal: controller.signal, headers: { Accept: 'application/json', 'Accept-Language': 'ru', 'Content-Language': 'ru' } });
      const html = r.ok && allowedPageUrl(r.url || api) ? artelShopHtml(await r.json(), u.searchParams.get('slug') || '') : null;
      return html ? { url: u.toString(), html } : null;
    }
    const res = await fetch(u.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'uz,ru;q=0.8,en;q=0.5',
      },
    });
    // Yo'naltirishdan keyin ham ruxsat etilgan domenda qolganini tekshiramiz
    if (!res.ok || !allowedPageUrl(res.url || u.toString())) return null;
    if (!(res.headers.get('content-type') || '').toLowerCase().includes('html')) return null;
    return { url: u.toString(), html: decodeLetters(await res.text()).slice(0, MAX_HTML) };
  } catch {
    return null;
  } finally {
    clearTimeout(tid);
  }
}

/** Parametrlar qismi atrofidagi matn (eng ko'pi bilan maxChars) */
export function specsText(html: string, maxChars = 14000): string | null {
  const text = htmlToText(html);
  if (text.length < 200) return null;
  // Parametrlar odatda sahifaning o'rtasida: "xususiyat/характеристик" so'zidan boshlab olamiz
  const idx = text.search(/xususiyat|характеристик|texnik|parametr|specification/i);
  const start = idx > 1500 ? idx - 1500 : 0;
  return text.slice(start, start + maxChars);
}

const plain = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? ' ').replace(/\s+/g, ' ').trim();
const NOT_SPEC = /(narx|цена|price|yetkaz|достав|aksiya|акци|muddatli|рассроч|to.?lov|оплат|savat|корзин|sharh|отзыв|artikul|артикул|sku|telefon raqam|^\d+$)/i;

/** &nbsp; do'kon tavsifida nom bilan qiymat orasidagi ajratkich vazifasini bajaradi — plain() dan oldin belgilab olamiz */
const GAP = '\u0001';
const lineOf = (h: string) => plain(h.replace(/&nbsp;|&#160;|\u00a0/gi, GAP)).replace(new RegExp(`\\s*${GAP}\\s*`, 'g'), GAP);
const spaced = (s: string) => s.replace(new RegExp(`${GAP}+`, 'g'), ' ').replace(/\s+/g, ' ').trim();
const pairOf = (l: string) => l.match(/^([^:]{2,60}):\s*(\S.{0,119})$/) || l.match(/^(.{2,60}?)\s+[-–—]\s+([^-–—]{1,120})$/);
const cleanLabel = (s: string) => spaced(s).replace(/\s*\([^)]*\d[^)]*\)$/, '').replace(/[-–—:\s]+$/, '');

/**
 * Bitta qatordagi ma'lum parametr: "Класс энергопотребления А+", "Полезный объем 175 л", "Мощность&nbsp;860 Вт", "Конвекция +".
 * Nomi ma'lum parametrlar ro'yxatida bo'lmasa yoki qiymati shaklan mos kelmasa olinmaydi.
 */
function knownPair(raw: string, inSpecs = false): { label: string; value: string } | null {
  const gaps = Array.from(raw.matchAll(new RegExp(`${GAP}+`, 'g'))).sort((x, y) => y[0].length - x[0].length);
  if (gaps[0]) {
    const at = gaps[0].index || 0;
    const label = cleanLabel(raw.slice(0, at));
    const value = spaced(raw.slice(at).replace(new RegExp(`^${GAP}+`), '').split(GAP)[0]);
    if (label && value && label.length <= 60 && value.length <= 120 && (gaps[0][0].length >= 3 || isKnownSpec(label))) return { label, value };
  }
  const line = spaced(raw);
  if (line.length > 110) return null;
  const has = line.match(/^(.{3,50}?)(?<!\s[A-GАВС]\+{0,2})\s*\+$/) || line.match(/^([^\d.,]{3,40}) mavjud$/i);
  if (has) return { label: has[1], value: 'есть' };
  const uz = line.match(/^([^\d:-]{3,40})-\s*(\d.{0,40}|yo.?q|elektron|mexanik|sensorli)$/i);
  if (uz && isKnownSpec(uz[1])) return { label: uz[1], value: uz[2] };
  const num = line.match(/^([^\d<>=~≈±+-]{3,60}?)\s+((?:до|от|gacha)?\s*[~≈±+-]?\d.{0,60})$/i);
  if (num && (inSpecs || isKnownSpec(cleanLabel(num[1]))) && num[2].split(' ').length <= 6) return { label: cleanLabel(num[1]), value: num[2] };
  const words = line.split(' ');
  for (let i = 1; i < words.length && i <= 7; i++) {
    const label = words.slice(0, i).join(' ');
    if (isKnownSpec(label) && isKnownValue(words.slice(i).join(' '))) return { label, value: words.slice(i).join(' ') };
  }
  return null;
}

/**
 * Tavsif matnidagi parametrlar: "Характеристики" sarlavhasidan keyingi qatorlar — "Вес: 45 кг", "Объем, л - 212"
 * yoki nomi bir qatorda, qiymati keyingisida. Sarlavhasiz tavsifda faqat nomi ma'lum parametrlar olinadi, aks holda juftlik siljib ketadi.
 */
function descriptionPairs(body: string): Array<{ label: string; value: string }> {
  const out: Array<{ label: string; value: string }> = [];
  for (const m of Array.from(body.matchAll(/<div[^>]*class=["'][^"']*(?:editor-content|description)[^"']*["'][^>]*>((?:(?!<\/?div)[\s\S])*)<\/div>/gi))) {
    // Jadvallar yuqorida <tr> bo'yicha o'qilgan
    const html = m[1].replace(/<table[\s\S]*?<\/table>/gi, '');
    const cut = (part: string) => part.split(/<\/?(?:p|li|h\d|tr|ul|ol)(?:\s[^>]*)?>|<br\s*\/?>/i).map(lineOf).filter((l) => spaced(l));
    const at = html.search(/характеристик|xususiyat|parametr/i);
    const lines: string[] = [];
    const from = at < 0 ? Infinity : cut(html.slice(0, at)).length;
    for (const l of cut(html)) {
      const glued = (x: string) => (x.length > 120 && x.split(GAP).length > 2 ? x.split(/\s+(?=[А-ЯЁ][а-яё]{2,})/) : [x]);
      // "<h2>Используемый кофе</h2><p>&nbsp;молотый</p>": qiymat keyingi blokda
      if (l.startsWith(GAP) && lines.length && !lines[lines.length - 1].includes(GAP)) lines.push(...glued(lines.pop() + l));
      // Hamma parametr bitta abzasga yopishgan: har bosh harfdan yangi parametr boshlanadi
      else lines.push(...glued(l));
    }
    for (let i = 0; i < lines.length; i++) {
      const line = spaced(lines[i]);
      if (!line || line.length > 200) continue;
      const known = knownPair(lines[i], i >= from);
      if (known) { out.push(known); continue; }
      const one = pairOf(line);
      if (one && (i >= from || isKnownSpec(cleanLabel(one[1])))) { if (one[2].length <= 80 || i >= from) out.push({ label: one[1], value: one[2] }); continue; }
      if (i < from) continue;
      const next = spaced(lines[i + 1] || '');
      if (isKnownSpec(line) && next && next.length <= 60 && !startsWithSpecName(next) && !pairOf(next) && !knownPair(lines[i + 1])) { out.push({ label: line, value: next }); i++; }
    }
  }
  return out;
}

/** Ochilish tegiga mos <div> ning to'liq ichi (ichma-ich div'lar bilan) */
function divBlock(html: string, open: RegExp): string {
  const start = html.search(open);
  if (start < 0) return '';
  let depth = 0;
  for (const m of Array.from(html.slice(start).matchAll(/<(\/?)div\b[^>]*>/gi))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, start + (m.index || 0));
  }
  return html.slice(start);
}

/**
 * Sahifadagi "nomi — qiymati" juftliklari (jadval, dl, ro'yxat, JSON-LD) — AI'siz, aynan sahifada yozilganidek.
 */
export function extractSpecPairs(html: string): Array<{ label: string; value: string }> {
  const out: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  const add = (l: string, v: string) => {
    // "Cтрана" — birinchi harfi ba'zan lotincha
    const label = plain(l).replace(/\s*[:：.…]+$/, '').replace(/^C(?=[а-яё])/, 'С');
    const value = plain(v);
    if (label.length < 2 || label.length > 60 || !value || value.length > 160 || label === value) return;
    if (!/[a-zа-яё]/i.test(label) || NOT_SPEC.test(label)) return;
    const k = label.toLowerCase();
    // Bir nom turli qiymat bilan takrorlansa ikkalasi ham qoladi: ziddiyatni cleanRows hal qiladi
    const pair = `${k}|${value.toLowerCase()}`;
    if (seen.has(pair)) return;
    seen.add(pair);
    out.push({ label, value });
  };
  for (const m of Array.from(html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi))) {
    try {
      const walk = (n: any): void => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n.additionalProperty)) for (const p of n.additionalProperty) if (p?.name && p?.value !== undefined) add(String(p.name), `${p.value}${p.unitText ? ` ${p.unitText}` : ''}`);
        if (n['@graph']) walk(n['@graph']);
      };
      walk(JSON.parse(m[1]));
    } catch {}
  }
  const body = html.replace(/<(script|style|noscript|svg|header|footer|nav)[\s\S]*?<\/\1>/gi, ' ');
  for (const m of Array.from(body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi))) {
    const cells = Array.from(m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)).map((c) => c[1]);
    if (cells.length === 2) add(cells[0], cells[1]);
  }
  // <div class="list__item"><div class="list__name"><span>nomi</span></div><div class="list__value">qiymati</div></div> (texnomart.uz)
  for (const m of Array.from(body.matchAll(/<div[^>]*class="[^"]*list__name[^"]*"[^>]*>((?:(?!<\/?div)[\s\S])*)<\/div>\s*<div[^>]*class="[^"]*list__value[^"]*"[^>]*>((?:(?!<\/?div)[\s\S])*)<\/div>/gi))) add(m[1], m[2]);
  for (const m of Array.from(body.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi))) add(m[1], m[2]);
  // <li|div class="…spec|char|param|attr|property…"><span>nomi</span><span>qiymati</span></li>
  for (const m of Array.from(body.matchAll(/<(li|div)[^>]*class=["'][^"']*(?:spec|char|param|attr|propert|xususiyat)[^"']*["'][^>]*>\s*<(span|div|p|b|strong)[^>]*>([^<]{2,80})<\/\2>\s*<(span|div|p|b|a)[^>]*>([^<]{1,160})<\/\4>/gi))) add(m[3], m[5]);
  // <li><div>nomi</div><div>qiymati</div></li> (glotr.uz)
  for (const m of Array.from(body.matchAll(/<li[^>]*>((?:(?!<li)[\s\S])*?)<\/li>/gi))) {
    const c = m[1].match(/^\s*<div[^>]*>((?:(?!<div)[\s\S])*?)<\/div>\s*<div[^>]*>((?:(?!<div)[\s\S])*?)<\/div>\s*$/i);
    if (c) add(c[1], c[2]);
  }
  for (const m of Array.from(body.matchAll(/<li[^>]*>\s*(?:<(?:b|strong|span)[^>]*>)?([^<:]{2,60}):\s*(?:<\/(?:b|strong|span)>)?\s*(?:<span[^>]*>)?([^<]{1,160})/gi))) add(m[1], m[2]);
  // olcha.uz: parametrlar bloki ichidagi params__row > ikkita params__col. Sahifadagi boshqa params__row'lar mahsulotga tegishli emas
  for (const m of Array.from(divBlock(body, /<div[^>]*class="[^"]*product-details__params[^"]*"[^>]*>/i).matchAll(/<div[^>]*params__row[^>]*>\s*<div[^>]*params__col[^>]*>((?:(?!<\/?div)[\s\S])*)<\/div>\s*<div[^>]*params__col[^>]*>((?:(?!<\/?div)[\s\S])*)<\/div>/gi))) add(m[1], m[2]);
  // mediapark.uz: "Характеристики" sarlavhasidan keyingi <li><span>nomi</span><div>…qiymati…</div></li>
  const head = body.search(/<h2[^>]*>\s*(?:Характеристики|Xususiyatlar)/i);
  if (head >= 0) for (const m of Array.from(body.slice(head).matchAll(/<li[^>]*>\s*<span[^>]*>([^<]{2,60})<\/span>\s*(<div[^>]*>(?:(?!<\/?li)[\s\S])*)<\/li>/gi))) add(m[1], m[2]);
  // market.beeline.uz: <span class="text-beelineGray">nomi</span><span …dotted></span><span class="text-beelineDark …">qiymati</span>
  for (const m of Array.from(body.matchAll(/<span[^>]*text-beelineGray[^>]*>([^<]{2,60})<\/span>\s*<span[^>]*dotted[^>]*>\s*<\/span>\s*<span[^>]*text-beelineDark[^>]*>([^<]{1,160})<\/span>/gi))) add(m[1], m[2]);
  // creditasia.uz → castore.uz: <span class="title">nomi</span> <span class="info">qiymati</span>
  for (const m of Array.from(body.matchAll(/<span class="title">([^<]{2,60})<\/span>\s*<span class="info">([^<]{1,160})<\/span>/gi))) add(m[1], m[2]);
  for (const p of descriptionPairs(body)) add(p.label, p.value);
  return out.slice(0, 80);
}
