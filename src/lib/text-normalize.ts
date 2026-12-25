/** Matnni solishtirishga tayyorlash: kirill → lotin, apostroflarsiz, kichik harfda. */
const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/** Lotincha, apostrofsiz matn; tinish belgilari va kasr nuqtasi saqlanadi (o'lchamlarni o'qish uchun) */
export function latin(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&[lr]squo;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/[а-яёўқғҳ]/g, (ch) => CYR[ch] ?? ch)
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[‘’ʻʼ`´']{2}|[“”″«»]/g, '"')
    .replace(/[‘’ʻʼ`´']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** So'zlar ro'yxati; vergul, qavs va shunga o'xshash bo'luvchilar '|' belgisi bo'lib qoladi */
export function tokens(s: string): string[] {
  return latin(s)
    .replace(/(\d)\.(\d)/g, '$1_$2')
    .replace(/[,;:()[\]|.!?]+/g, ' | ')
    .replace(/[^a-z0-9_| ]+/g, ' ')
    .replace(/_/g, '.')
    .split(/\s+/)
    .filter(Boolean);
}

/** Imlo xatolariga chidamli kalit: x/h, k/q, w/v farqi va qo'sh harflar hisobga olinmaydi */
export function phonetic(word: string): string {
  return latin(word)
    .replace(/[^a-z0-9]/g, '')
    .replace(/ts/g, 's')
    .replace(/h(?!$)/g, (m, i, all) => (/[cs]/.test(all[i - 1] || '') ? m : 'x'))
    .replace(/q/g, 'k')
    .replace(/w/g, 'v')
    .replace(/([a-z])\1+/g, '$1');
}

/** Damerau–Levenshtein masofasi (qo'shni harflar almashinuvi ham 1 xato) */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
