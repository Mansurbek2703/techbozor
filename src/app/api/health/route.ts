import path from 'path';
import { NextResponse } from 'next/server';
import { hasBotToken, getAdminTelegramIds } from '@/lib/config';
import { getOpenAIKey, getAnthropicKey, getGeminiKeys } from '@/lib/llm';
import { pingDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Deploy va monitoring uchun holat tekshiruvi. Sir qiymatlar qaytarilmaydi — faqat bor/yo'qligi.
 * Majburiy sozlama (bot tokeni) yo'q bo'lsa 503 qaytadi, shunda deploy skripti buzuq relizni to'xtatadi.
 */
export async function GET() {
  const db = await pingDb();
  const checks = {
    database: db.ok,
    telegramBotToken: hasBotToken(),
    adminIds: getAdminTelegramIds().length > 0,
    llmProvider: Boolean(getOpenAIKey() || getAnthropicKey() || getGeminiKeys().length > 0),
  };
  const ok = checks.database && checks.telegramBotToken && checks.adminIds;
  return NextResponse.json(
    { status: ok ? 'ok' : 'degraded', checks, release: path.basename(process.cwd()), pid: process.pid,  uptimeSec: Math.round(process.uptime()), time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } }
  );
}
