'use client';

import { useCallback, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { goBack, hasStepsBack, installBackStack, markReplace, onBackStackChange, syncHistoryIndex } from '@/lib/back-stack';

/** Ilova to'g'ridan-to'g'ri shu sahifadan ochilganda «Orqaga» qayerga olib borishi */
function parentOf(path: string): string {
  if (path.startsWith('/request/')) return '/my-requests';
  return '/';
}

export function useGoBack(): () => void {
  const router = useRouter();
  const path = usePathname() || '/';
  return useCallback(() => {
    goBack(() => {
      if (path === '/') return;
      markReplace();
      router.replace(parentOf(path));
    });
  }, [router, path]);
}

/** Sahifa tepasidagi «Orqaga» tugmasi */
export function BackButton({ className = '' }: { className?: string }) {
  const back = useGoBack();
  return (
    <button
      type="button"
      onClick={back}
      className={`inline-flex items-center gap-2 min-h-[44px] pl-3 pr-4 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-700 active:bg-slate-100 ${className}`}
    >
      <ArrowLeft className="w-5 h-5" />
      Orqaga
    </button>
  );
}

/** Telegram'ning o'z «Orqaga» tugmasi (Android orqaga tugmasi ham shunga ulanadi) */
export default function BackNavigation() {
  const path = usePathname() || '/';
  const back = useGoBack();

  useEffect(() => {
    installBackStack();
    syncHistoryIndex();
  }, [path]);

  useEffect(() => {
    let tries = 0;
    let button: any = null;
    let off = () => {};
    const update = () => {
      if (!button) return;
      try {
        if (path !== '/' || hasStepsBack()) button.show();
        else button.hide();
      } catch {}
    };
    const connect = () => {
      const wa = (window as any).Telegram?.WebApp;
      if (!wa?.initData || !wa.BackButton) return false;
      try { if (!wa.isVersionAtLeast('6.1')) return true; } catch { return true; }
      button = wa.BackButton;
      button.onClick(back);
      off = onBackStackChange(update);
      update();
      return true;
    };
    // Telegram skripti sahifadan keyin yuklanishi mumkin
    const timer = setInterval(() => { if (connect() || ++tries > 40) clearInterval(timer); }, 150);
    if (connect()) clearInterval(timer);
    return () => {
      clearInterval(timer);
      off();
      try { button?.offClick(back); } catch {}
    };
  }, [path, back]);

  return null;
}
