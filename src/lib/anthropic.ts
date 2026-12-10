/**
 * Anthropic Claude — loyihaning asosiy AI provayderi (ANTHROPIC_API_KEY).
 * Rasmiy @anthropic-ai/sdk orqali chaqiriladi. Model: ANTHROPIC_MODEL (standart claude-opus-5-5).
 * Rad etish (refusal) holatida server tomonidagi fallback yoqilgan.
 */
import Anthropic from '@anthropic-ai/sdk';

let client: Anthropic | null = null;

function key(): string {
  return (process.env.ANTHROPIC_API_KEY || '').trim().replace(/^["']|["']$/g, '');
}

export function hasAnthropic(): boolean {
  return key().length > 0;
}

export function getAnthropicModel(): string {
  return (process.env.ANTHROPIC_MODEL || '').trim() || 'claude-opus-5-5';
}

function getClient(): Anthropic {
  // Zaxira provayderlar zanjiri bor, shuning uchun SDK qayta urinmaydi; fetch har chaqiruvda global'dan olinadi
  if (!client) client = new Anthropic({ apiKey: key(), maxRetries: 0, fetch: (...a: Parameters<typeof fetch>) => globalThis.fetch(...a) });
  return client;
}

export interface ClaudeOptions {
  system?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high';
  timeoutMs?: number;
  /** Jonli web qidiruv (faqat ruxsat etilgan domenlarda) */
  webSearch?: { allowedDomains?: string[]; maxUses?: number };
  /** Murakkab tahlil uchun moslashuvchan fikrlash (adaptive thinking) */
  thinking?: boolean;
  /** JSON qaytarish so'raladi */
  json?: boolean;
}

/** Matn javobini qaytaradi; rad etilsa yoki bo'sh bo'lsa null */
export async function claudeText(opts: ClaudeOptions): Promise<string | null> {
  if (!hasAnthropic()) return null;
  const system = opts.json
    ? `${opts.system || ''}\n\nReturn ONLY a valid JSON object, no prose, no markdown fences.`.trim()
    : opts.system;
  const tools: Anthropic.Beta.Messages.BetaToolUnion[] = opts.webSearch
    ? [
        {
          type: 'web_search_20260318',
          name: 'web_search',
          max_uses: opts.webSearch.maxUses ?? 3,
          ...(opts.webSearch.allowedDomains?.length ? { allowed_domains: opts.webSearch.allowedDomains } : {}),
          user_location: { type: 'approximate', country: 'UZ', city: 'Tashkent', timezone: 'Asia/Tashkent' },
        },
      ]
    : [];

  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = opts.messages.map((m) => ({ role: m.role, content: m.content }));
  // Server vositasi uzoq ishlasa (pause_turn) — davom ettiramiz
  for (let round = 0; round < 4; round++) {
    const response = await getClient().beta.messages.create(
      {
        model: getAnthropicModel(),
        max_tokens: opts.maxTokens ?? 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: opts.effort ?? 'low' },
        ...(opts.thinking ? { thinking: { type: 'adaptive' } } : {}),
        ...(system ? { system } : {}),
        ...(tools.length ? { tools } : {}),
        messages,
      } as any,
      { timeout: opts.timeoutMs ?? 30_000 }
    );
    if (response.stop_reason === 'refusal') return null;
    if (response.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: response.content as any });
      continue;
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    return text || null;
  }
  return null;
}
