'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { markReplace } from '@/lib/back-stack';
import { Store, Phone, MapPin, ListChecks, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { saveSellerSession, getTelegramInitData, telegramSellerLogin } from '@/lib/seller-client';
import { fetchMyTelegramPhone, requestTelegramPhone } from '@/lib/tg-client';
import { RegionDistrictPicker, SpecialtyPicker, SELLER_TERMS } from '@/components/seller/Pickers';

/**
 * Soddalashtirilgan sotuvchi ro'yxati (faqat @arzonoling_bot Mini App ichida):
 * 1) korxona nomi yoki ism  2) Telegram raqami (avtomatik)  3) viloyat/tuman  4) yo'nalishlar  5) shartlarga rozilik
 */
export default function SellerRegisterPage() {
  const router = useRouter();
  const [inTelegram, setInTelegram] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState<string | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [regions, setRegions] = useState<string[]>([]);
  const [districts, setDistricts] = useState<string[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let tries = 0;
    const init = async () => {
      // Telegram skripti kech yuklanishi mumkin
      if (!getTelegramInitData() && tries++ < 10) {
        setTimeout(init, 200);
        return;
      }
      const ok = Boolean(getTelegramInitData());
      setInTelegram(ok);
      if (!ok) return;
      const existing = await telegramSellerLogin();
      if (existing) {
        markReplace();
        router.replace('/seller/dashboard');
        return;
      }
      const wa = (window as any).Telegram?.WebApp;
      const u = wa?.initDataUnsafe?.user;
      if (u) setName([u.first_name, u.last_name].filter(Boolean).join(' '));
      setPhone(await fetchMyTelegramPhone());
    };
    init();
  }, [router]);

  const askPhone = async () => {
    setPhoneBusy(true);
    setError(null);
    const p = await requestTelegramPhone();
    setPhoneBusy(false);
    if (p) setPhone(p);
    else setError('Raqam olinmadi. «Raqamni ulashish» oynasida «Share/Ulashish» tugmasini bosing.');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Korxona nomi yoki ismingizni kiriting');
    if (!phone) return setError('Telegram raqamingizni ulashing');
    if (regions.length === 0) return setError('Kamida bitta viloyatni tanlang');
    if (specialties.length === 0) return setError('Qaysi turdagi talablarni qabul qilishingizni tanlang');
    if (!terms) return setError('Shartlarga rozilik bildiring');
    setLoading(true);
    try {
      const res = await fetch('/api/seller/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          initData: getTelegramInitData(),
          name: name.trim(),
          regions,
          districts,
          specialties,
          termsAccepted: true,
        }),
      });
      const data = await res.json();
      if (data.success && data.token) {
        saveSellerSession({ seller: data.data, token: data.token });
        markReplace();
        router.replace('/seller/dashboard');
      } else {
        if (data.code === 'PHONE_REQUIRED') setPhone(null);
        setError(data.error || 'Xatolik yuz berdi');
      }
    } catch {
      setError('Server bilan ulanishda xatolik');
    } finally {
      setLoading(false);
    }
  };

  if (inTelegram === false) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-3">
          <Store className="w-10 h-10 mx-auto text-brand-600" />
          <h1 className="text-xl font-black">Sotuvchi bo‘lish faqat Telegram orqali</h1>
          <p className="text-sm text-slate-600">
            Xavfsizlik uchun ro‘yxatdan o‘tish va takliflarni tasdiqlash Telegram akkauntingiz orqali amalga oshiriladi.
            @arzonoling_bot ni ochib «Sotuvchi sifatida ro‘yxatdan o‘tish» tugmasini bosing.
          </p>
          <a href="https://t.me/arzonoling_bot" className="inline-block mt-2 px-5 py-3 rounded-xl bg-brand-600 text-white font-bold text-sm">
            @arzonoling_bot ni ochish
          </a>
        </div>
      </div>
    );
  }
  if (inTelegram === null) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
      </div>
    );
  }

  const section = 'bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3';
  const title = 'flex items-center gap-2 text-sm font-extrabold text-slate-900';

  return (
    <div className="min-h-screen py-6 px-3 sm:px-6">
      <form onSubmit={submit} className="max-w-2xl mx-auto space-y-4">
        <div className="text-center space-y-1 pb-1">
          <h1 className="text-2xl font-black text-slate-900">Sotuvchi bo‘lish</h1>
          <p className="text-xs text-slate-500">Tovar qo‘shish shart emas — sizga mos xaridor talablari Telegram botga keladi, siz faqat taklif yuborasiz.</p>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className={section}>
          <div className={title}><Store className="w-4 h-4 text-brand-600" /> 1. Korxona nomi yoki ismingiz</div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder="Masalan: «Texno Plus» yoki Alisher Valiyev"
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-3 text-sm outline-none focus:border-brand-500 focus:bg-white"
          />
        </div>

        <div className={section}>
          <div className={title}><Phone className="w-4 h-4 text-brand-600" /> 2. Telefon raqam (Telegram akkauntingizdan)</div>
          {phone ? (
            <p className="text-sm font-bold text-emeraldTech-700">✅ {phone}</p>
          ) : (
            <button type="button" onClick={askPhone} disabled={phoneBusy} className="w-full py-3 rounded-xl bg-[#2AABEE] text-white font-bold text-sm flex items-center justify-center gap-2">
              {phoneBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Phone className="w-4 h-4" />} Telegram raqamimni ulashish
            </button>
          )}
          <p className="text-xs text-slate-500">Raqam qo‘lda yozilmaydi — faqat siz ishlayotgan Telegram akkaunt raqami olinadi.</p>
        </div>

        <div className={section}>
          <div className={title}><MapPin className="w-4 h-4 text-brand-600" /> 3. Qaysi hududlarda ishlaysiz?</div>
          <RegionDistrictPicker
            regions={regions}
            districts={districts}
            onChange={(r, d) => {
              setRegions(r);
              setDistricts(d);
            }}
          />
        </div>

        <div className={section}>
          <div className={title}><ListChecks className="w-4 h-4 text-brand-600" /> 4. Qanday talablarni qabul qilasiz?</div>
          <p className="text-xs text-slate-500">
            Faqat shu yo‘nalishlarga mos talablar sizga keladi. Masalan faqat «Gaz plitalar»ni tanlasangiz, televizor talablari kelmaydi.
          </p>
          <SpecialtyPicker value={specialties} onChange={setSpecialties} />
        </div>

        <div className={section}>
          <div className={title}><ShieldCheck className="w-4 h-4 text-brand-600" /> 5. Platforma shartlari</div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
            {SELLER_TERMS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <label className="flex items-start gap-2 text-xs font-bold text-slate-800 pt-1">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 w-4 h-4 accent-brand-600" />
            Yuqoridagi shartlarni o‘qidim va to‘liq roziman. Javobgarlik menda.
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />} Ro‘yxatdan o‘tish
        </button>
      </form>
    </div>
  );
}
