/**
 * Yagona LLM qatlami: Anthropic Claude (asosiy) -> OpenAI -> Gemini zanjiri.
 * Har bir provayder circuit breaker bilan o'ralgan; kaliti yo'q provayder o'tkazib yuboriladi.
 * Hammasi yiqilsa `null` qaytadi — chaqiruvchi deterministik fallbackni ishlatishi SHART.
 */
import { withBreaker } from './circuit-breaker';
import { claudeText, hasAnthropic } from './anthropic';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmOptions {
  messages: LlmMessage[];
  /** true bo'lsa model faqat JSON obyekt qaytarishi so'raladi */
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  /** Har bir provayder uchun alohida timeout */
  timeoutMs?: number;
  /** false bo'lsa tez (yengil) Claude modeli o'tkazib yuboriladi — sifat tezlikdan muhim bo'lgan joylar uchun */
  fast?: boolean;
}

export interface LlmResult {
  text: string;
  provider: string;
}

function env(name: string): string {
  return (process.env[name] || '').trim().replace(/^["']|["']$/g, '');
}

export function getOpenAIKey(): string {
  return env('OPENAI_API_KEY');
}

export function getAnthropicKey(): string {
  return env('ANTHROPIC_API_KEY');
}

export function getGeminiKeys(): string[] {
  return (env('GEMINI_API_KEYS') || env('GEMINI_API_KEY'))
    .split(',')
    .map((k) => k.trim())
    .filter((k) => k.length > 5);
}

export function getOpenAIModel(): string {
  return env('OPENAI_MODEL') || 'gpt-4o-mini';
}

async function fetchJson(url: string, init: RequestInit, timeoutMs: number): Promise<any> {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${body.slice(0, 160)}`);
    }
    return await res.json();
  } finally {
    clearTimeout(tid);
  }
}

async function callOpenAI(opts: LlmOptions, timeoutMs: number): Promise<string | null> {
  const key = getOpenAIKey();
  if (!key) return null;
  const data = await fetchJson(
    'https://api.openai.com/v1/chat/completions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: getOpenAIModel(),
        messages: opts.messages,
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 800,
        ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
      }),
    },
    timeoutMs
  );
  const text = data?.choices?.[0]?.message?.content;
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}

function anthropicParts(opts: LlmOptions) {
  const system = opts.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const messages = opts.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  return { system, messages };
}

/** Yengil Claude modeli: fikrlashsiz, qisqa timeout — qidiruv yo'lidagi tez chaqiruvlar uchun */
async function callAnthropicFast(opts: LlmOptions, timeoutMs: number): Promise<string | null> {
  if (!hasAnthropic()) return null;
  const { system, messages } = anthropicParts(opts);
  if (messages.length === 0) return null;
  return claudeText({ system, messages, json: opts.json, fast: true, maxTokens: Math.max(600, opts.maxTokens ?? 800), timeoutMs: Math.min(Math.max(timeoutMs, 4000), 12_000) });
}

async function callAnthropic(opts: LlmOptions, timeoutMs: number): Promise<string | null> {
  if (!hasAnthropic()) return null;
  const system = opts.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const messages = opts.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  if (messages.length === 0) return null;
  // Tez yo'ldagi chaqiruvlarda (fast !== false) zaxira sifatida ham uzoq kutilmaydi
  return claudeText({ system, messages, json: opts.json, maxTokens: Math.max(1500, opts.maxTokens ?? 1500), timeoutMs: Math.max(timeoutMs, opts.fast === false ? 25_000 : 10_000) });
}

async function callGemini(opts: LlmOptions, timeoutMs: number): Promise<string | null> {
  const keys = getGeminiKeys();
  if (keys.length === 0) return null;
  const model = env('GEMINI_MODEL') || 'gemini-flash-latest';
  const system = opts.messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const contents = opts.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  if (contents.length === 0) return null;

  let lastErr: unknown = null;
  // Bir nechta kalit bo'lsa navbat bilan sinaymiz (kvota tugagan kalitdan keyingisiga o'tish)
  for (const key of keys.slice(0, 3)) {
    try {
      const data = await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            contents,
            generationConfig: {
              temperature: opts.temperature ?? 0.3,
              maxOutputTokens: opts.maxTokens ?? 800,
              ...(opts.json ? { responseMimeType: 'application/json' } : {}),
            },
          }),
        },
        timeoutMs
      );
      const text = (data?.candidates?.[0]?.content?.parts || [])
        .map((p: any) => p?.text || '')
        .join('')
        .trim();
      if (text) return text;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return null;
}

const PROVIDERS: Array<{
  name: string;
  hasKey: () => boolean;
  call: (opts: LlmOptions, timeoutMs: number) => Promise<string | null>;
}> = [
  // Anthropic Claude — asosiy: avval tez model, u ishlamasa asosiy model; qolganlari zaxira
  { name: 'anthropic-fast', hasKey: () => hasAnthropic(), call: callAnthropicFast },
  { name: 'anthropic', hasKey: () => hasAnthropic(), call: callAnthropic },
  { name: 'openai', hasKey: () => !!getOpenAIKey(), call: callOpenAI },
  { name: 'gemini', hasKey: () => getGeminiKeys().length > 0, call: callGemini },
];

/**
 * Zanjir bo'yicha birinchi muvaffaqiyatli javobni qaytaradi. Hech biri ishlamasa `null`.
 */
export async function llmComplete(opts: LlmOptions): Promise<LlmResult | null> {
  const timeoutMs = opts.timeoutMs ?? 12_000;
  for (const provider of PROVIDERS) {
    if (!provider.hasKey()) continue;
    if (provider.name === 'anthropic-fast' && opts.fast === false) continue;
    const text = await withBreaker(`llm:${provider.name}`, () => provider.call(opts, timeoutMs));
    if (text) return { text, provider: provider.name };
  }
  return null;
}

/** Model javobidan JSON obyektni xavfsiz ajratib oladi (```json to'siqlari va atrofdagi matnga chidamli) */
export function parseJsonLoose<T = any>(text: string): T | null {
  if (!text) return null;
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {}
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    } catch {}
  }
  return null;
}

/** llmComplete + JSON parse. Parse bo'lmasa `null`. */
export async function llmCompleteJson<T = any>(opts: Omit<LlmOptions, 'json'>): Promise<{ data: T; provider: string } | null> {
  const res = await llmComplete({ ...opts, json: true });
  if (!res) return null;
  const data = parseJsonLoose<T>(res.text);
  return data ? { data, provider: res.provider } : null;
}
