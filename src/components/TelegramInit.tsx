'use client';

import { useEffect } from 'react';

const DESKTOP_PLATFORMS = new Set(['tdesktop', 'macos', 'weba', 'webk', 'web', 'unigram', 'unknown']);

/**
 * Telegram Mini App oynasini sozlaydi:
 *  - telefonda: to‘liq balandlikka yoyiladi (expand), tasodifiy pastga surib yopilish o‘chiriladi;
 *  - noutbuk/kompyuterda: katta (to‘liq ekran) rejimda ochiladi.
 */
export default function TelegramInit() {
  useEffect(() => {
    let tries = 0;
    let done = false;
    const init = () => {
      const wa = (window as any).Telegram?.WebApp;
      if (!wa || !wa.initData) return false; // Telegram ichida emas
      done = true;
      try { wa.ready(); } catch {}
      try { wa.expand(); } catch {}
      const atLeast = (v: string) => { try { return wa.isVersionAtLeast(v); } catch { return false; } };
      const isDesktop = DESKTOP_PLATFORMS.has(String(wa.platform || '').toLowerCase()) && window.screen.width >= 900;
      document.documentElement.dataset.tg = isDesktop ? 'desktop' : 'mobile';
      if (isDesktop) {
        if (atLeast('8.0') && !wa.isFullscreen) { try { wa.requestFullscreen(); } catch {} }
      } else if (atLeast('7.7')) {
        try { wa.disableVerticalSwipes(); } catch {}
      }
      return true;
    };
    if (init()) return;
    const timer = setInterval(() => {
      tries++;
      if (init() || done || tries > 40) clearInterval(timer);
    }, 150);
    return () => clearInterval(timer);
  }, []);
  return null;
}
