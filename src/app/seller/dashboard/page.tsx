'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Store, Send, MapPin, LogOut, RefreshCw, X, Loader2, Phone, KeyRound, Settings, Inbox, CheckCircle2, Clock } from 'lucide-react';
import { Seller, PurchaseRequest, Offer } from '@/types';
import { loadSellerSession, telegramSellerLogin, sellerFetch, clearSellerSession, saveSellerSession } from '@/lib/seller-client';
import { specialtyLabel } from '@/lib/specialties';
import { RegionDistrictPicker, SpecialtyPicker } from '@/components/seller/Pickers';

type MatchingRequest = PurchaseRequest & { alreadyOffered?: boolean };
type Accepted = { offer: Offer; request: Pick<PurchaseRequest, 'id' | 'buyerName' | 'buyerPhone' | 'region' | 'district' | 'productTitle' | 'description'> };

const fmt = (n: number) => (Number(n) || 0).toLocaleString('uz-UZ').replace(/,/g, ' ');

function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 'muddati tugagan';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h} soat ${m} daqiqa qoldi` : `${m} daqiqa qoldi`;
}

const OFFER_STATUS: Record<string, { label: string; cls: string }> = {
  sent: { label: 'Yuborildi', cls: 'bg-slate-100 text-slate-700' },
  viewed: { label: 'Ko‘rildi', cls: 'bg-blue-50 text-blue-700' },
  interested: { label: 'Qiziqdi', cls: 'bg-amber-50 text-amber-700' },
  accepted: { label: 'Qabul qilindi', cls: 'bg-emerald-50 text-emerald-700' },
  rejected: { label: 'Rad etildi', cls: 'bg-red-50 text-red-700' },
};

export default function SellerDashboardPage() {
  const router = useRouter();
  const [seller, setSeller] = useState<Seller | null>(null);
  const [tab, setTab] = useState<'requests' | 'offers' | 'profile'>('requests');
  const [loading, setLoading] = useState(true);
  const [matching, setMatching] = useState<MatchingRequest[]>([]);
  const [assigned, setAssigned] = useState<PurchaseRequest[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [accepted, setAccepted] = useState<Accepted[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Taklif oynasi
  const [target, setTarget] = useState<PurchaseRequest | null>(null);
  const [form, setForm] = useState({ productName: '', brand: '', model: '', price: '', condition: 'new', description: '' });
  const [pendingOfferId, setPendingOfferId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Profil
  const [pName, setPName] = useState('');
  const [pRegions, setPRegions] = useState<string[]>([]);
  const [pDistricts, setPDistricts] = useState<string[]>([]);
  const [pSpecs, setPSpecs] = useState<string[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await sellerFetch('/api/seller/requests');
      if (res.status === 401) {
        router.push('/seller/login');
        return;
      }
      const j = await res.json();
      if (j.success) {
        setMatching(j.data.matching || []);
        setAssigned(j.data.assigned || []);
        setOffers(j.data.offers || []);
        setAccepted(j.data.accepted || []);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    (async () => {
      const tg = (window as any).Telegram?.WebApp;
      tg?.ready?.();
      tg?.expand?.();
      const session = loadSellerSession() || (await telegramSellerLogin());
      if (!session) {
        router.push('/seller/login');
        return;
      }
      // Profilni serverdan yangilab olamiz (hudud/yo'nalishlar o'zgargan bo'lishi mumkin)
      const p = await sellerFetch('/api/seller/profile').then((r) => r.json()).catch(() => null);
      const s: Seller = p?.success ? p.data : session.seller;
      if (p?.success) saveSellerSession({ seller: s, token: session.token });
      setSeller(s);
      setPName(s.shopName);
      setPRegions(s.regions || []);
      setPDistricts(s.districts || []);
      setPSpecs(s.specialties || []);
      await load();
      const reqId = new URLSearchParams(window.location.search).get('req');
      if (reqId) setTimeout(() => document.getElementById(`req-${reqId}`)?.scrollIntoView({ behavior: 'smooth' }), 300);
    })();
  }, [router, load]);

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 4000);
  };

  const openOffer = (r: PurchaseRequest) => {
    setTarget(r);
    setForm({ productName: r.productTitle || '', brand: '', model: '', price: '', condition: 'new', description: '' });
    setPendingOfferId(null);
    setCode('');
    setFormError(null);
  };

  const submitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await sellerFetch('/api/offers', {
        method: 'POST',
        body: JSON.stringify({ requestId: target.id, ...form, price: form.price.replace(/\D/g, '') }),
      });
      const j = await res.json();
      if (j.success && j.needsCode) {
        setPendingOfferId(j.data.offerId);
        flash(j.message);
      } else setFormError(j.error || 'Xatolik');
    } catch {
      setFormError('Server bilan ulanishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const confirmOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingOfferId) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await sellerFetch('/api/offers', {
        method: 'POST',
        body: JSON.stringify({ action: 'confirm', offerId: pendingOfferId, code }),
      });
      const j = await res.json();
      if (j.success) {
        setTarget(null);
        flash('✅ Taklif tasdiqlandi va xaridorga yuborildi');
        load();
      } else setFormError(j.error || 'Kod noto‘g‘ri');
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const res = await sellerFetch('/api/seller/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: pName, regions: pRegions, districts: pDistricts, specialties: pSpecs }),
      });
      const j = await res.json();
      if (j.success) {
        setSeller(j.data);
        const s = loadSellerSession();
        if (s) saveSellerSession({ ...s, seller: j.data });
        flash('Saqlandi');
        load();
      } else flash(j.error || 'Xatolik');
    } finally {
      setSavingProfile(false);
    }
  };

  if (!seller) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
      </div>
    );
  }

  const tabBtn = (id: typeof tab, label: string, Icon: any, count?: number) => (
    <button
      onClick={() => setTab(id)}
      className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 ${tab === id ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
    >
      <Icon className="w-4 h-4" /> {label}
      {count ? <span className="ml-0.5 px-1.5 rounded-full bg-brand-500 text-white text-[10px]">{count}</span> : null}
    </button>
  );

  const requestCard = (r: MatchingRequest, isAssigned = false) => (
    <div key={r.id} id={`req-${r.id}`} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] text-slate-400 font-bold">{r.id}</p>
          <p className="font-extrabold text-sm text-slate-900">{r.productTitle || r.description}</p>
        </div>
        <span className="text-[11px] font-bold text-amber-700 bg-amber-50 rounded-lg px-2 py-1 flex items-center gap-1 shrink-0">
          <Clock className="w-3 h-3" /> {timeLeft(r.expiresAt)}
        </span>
      </div>
      {r.currentPrice && (
        <p className="text-xs text-slate-600">
          Do‘kondagi narx: <b>{Number(r.currentPrice) > 0 ? `${Number(r.currentPrice).toLocaleString('ru-RU')} so‘m` : r.currentPrice}</b>
          {r.currentStore ? ` (${r.currentStore})` : ''}
        </p>
      )}
      <p className="text-xs text-slate-600 flex items-center gap-1">
        <MapPin className="w-3.5 h-3.5" /> {r.region}
        {r.district ? `, ${r.district}` : ''}
      </p>
      {isAssigned && r.buyerPhone ? (
        <p className="text-xs font-bold text-emerald-700 flex items-center gap-1">
          <Phone className="w-3.5 h-3.5" /> {r.buyerName}: <a href={`tel:${r.buyerPhone}`}>{r.buyerPhone}</a>
        </p>
      ) : (
        <p className="text-[11px] text-slate-400">Xaridor raqami u taklifingizni qabul qilgach ko‘rinadi.</p>
      )}
      {r.alreadyOffered ? (
        <p className="text-xs font-bold text-slate-500">✓ Taklif yuborgansiz</p>
      ) : (
        <button onClick={() => openOffer(r)} className="w-full py-2.5 rounded-xl bg-brand-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5">
          <Send className="w-4 h-4" /> Taklif yuborish
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen pb-16">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <Store className="w-5 h-5 text-brand-600 shrink-0" />
          <div className="min-w-0">
            <p className="font-black text-sm truncate">{seller.shopName}</p>
            <p className="text-[11px] text-slate-500 truncate">{seller.specialties?.length || 0} ta yo‘nalish · {seller.regions.length} ta viloyat</p>
          </div>
        </div>
        <div className="flex gap-1">
          <button onClick={load} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Yangilash">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => {
              clearSellerSession();
              router.push('/');
            }}
            className="p-2 rounded-lg hover:bg-slate-100"
            aria-label="Chiqish"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
      </header>

      <div className="max-w-3xl mx-auto px-3 pt-3 space-y-3">
        <div className="flex gap-1 bg-white border border-slate-200 rounded-2xl p-1">
          {tabBtn('requests', 'Talablar', Inbox, matching.filter((m) => !m.alreadyOffered).length + assigned.length)}
          {tabBtn('offers', 'Takliflarim', CheckCircle2, accepted.length)}
          {tabBtn('profile', 'Sozlamalar', Settings)}
        </div>

        {tab === 'requests' && (
          <div className="space-y-3">
            {assigned.length > 0 && (
              <>
                <p className="text-xs font-extrabold text-slate-500 uppercase">Admin sizga biriktirgan</p>
                {assigned.map((r) => requestCard(r, true))}
              </>
            )}
            <p className="text-xs font-extrabold text-slate-500 uppercase">Sizga mos talablar</p>
            {!loading && matching.length === 0 && (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                Hozircha mos talab yo‘q. Yangi talab tushishi bilan Telegram botga xabar keladi.
              </div>
            )}
            {matching.map((r) => requestCard(r))}
          </div>
        )}

        {tab === 'offers' && (
          <div className="space-y-3">
            {accepted.length > 0 && (
              <>
                <p className="text-xs font-extrabold text-emerald-700 uppercase">Xaridor qabul qildi — bog‘laning</p>
                {accepted.map(({ offer, request }) => (
                  <div key={offer.id} className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1">
                    <p className="font-extrabold text-sm">{offer.productName} — {fmt(offer.price)} so‘m</p>
                    <p className="text-xs">📍 {request.region}{request.district ? `, ${request.district}` : ''}</p>
                    <a href={`tel:${request.buyerPhone}`} className="inline-flex items-center gap-1 text-sm font-black text-emerald-800">
                      <Phone className="w-4 h-4" /> {request.buyerName}: {request.buyerPhone}
                    </a>
                  </div>
                ))}
              </>
            )}
            <p className="text-xs font-extrabold text-slate-500 uppercase">Barcha takliflarim</p>
            {offers.length === 0 && <p className="text-xs text-slate-500">Hali taklif yubormagansiz.</p>}
            {offers.map((o) => (
              <div key={o.id} className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{o.productName}</p>
                  <p className="text-xs text-slate-500">{fmt(o.price)} so‘m · {o.requestId}</p>
                </div>
                <span className={`text-[11px] font-bold rounded-lg px-2 py-1 shrink-0 ${OFFER_STATUS[o.status]?.cls || ''}`}>{OFFER_STATUS[o.status]?.label || o.status}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'profile' && (
          <div className="space-y-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <p className="text-sm font-extrabold">Korxona nomi yoki ism</p>
              <input value={pName} onChange={(e) => setPName(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
              <p className="text-[11px] text-slate-500">Telefon: {seller.phone} (Telegram akkauntdan)</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <p className="text-sm font-extrabold">Hududlar va tumanlar</p>
              <RegionDistrictPicker regions={pRegions} districts={pDistricts} onChange={(r, d) => { setPRegions(r); setPDistricts(d); }} />
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <p className="text-sm font-extrabold">Qabul qilinadigan talablar</p>
              <SpecialtyPicker value={pSpecs} onChange={setPSpecs} />
            </div>
            <button onClick={saveProfile} disabled={savingProfile} className="w-full py-3 rounded-xl bg-brand-600 text-white font-extrabold text-sm disabled:opacity-60">
              {savingProfile ? 'Saqlanmoqda…' : 'Saqlash'}
            </button>
            <p className="text-[11px] text-slate-400 text-center">Hozirgi yo‘nalishlar: {(seller.specialties || []).map(specialtyLabel).join(', ') || '—'}</p>
          </div>
        )}
      </div>

      {target && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] text-slate-400 font-bold">{target.id}</p>
                <p className="font-extrabold text-sm">{target.productTitle || target.description}</p>
              </div>
              <button onClick={() => setTarget(null)} aria-label="Yopish"><X className="w-5 h-5" /></button>
            </div>
            {formError && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2">{formError}</p>}

            {!pendingOfferId ? (
              <form onSubmit={submitOffer} className="space-y-2.5">
                <input required value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} placeholder="Mahsulot nomi *" className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Brend" className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                  <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Model" className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                </div>
                <input required inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d ]/g, '') })} placeholder="Narx, so‘m *" className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-bold" />
                <div className="grid grid-cols-3 gap-2">
                  {[['new', 'Yangi'], ['ideal', 'Ideal'], ['used', 'B/U']].map(([v, l]) => (
                    <button type="button" key={v} onClick={() => setForm({ ...form, condition: v })} className={`py-2 rounded-xl text-xs font-bold border ${form.condition === v ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200'}`}>{l}</button>
                  ))}
                </div>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} placeholder="Kafolat, yetkazib berish, qo‘shimcha shartlar" className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                <p className="text-[11px] text-slate-500">Yuborishdan oldin Telegram botingizga tasdiqlash kodi keladi.</p>
                <button disabled={busy} className="w-full py-3 rounded-xl bg-brand-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Kod olish va davom etish
                </button>
              </form>
            ) : (
              <form onSubmit={confirmOffer} className="space-y-3">
                <p className="text-sm text-slate-700 flex items-center gap-2"><KeyRound className="w-4 h-4 text-brand-600" /> Telegram botga kelgan 6 xonali kodni kiriting</p>
                <input
                  autoFocus
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full text-center tracking-[0.5em] text-2xl font-black bg-slate-50 border border-slate-300 rounded-xl py-3"
                />
                <button disabled={busy || code.length !== 6} className="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-sm disabled:opacity-60">
                  {busy ? 'Tekshirilmoqda…' : 'Tasdiqlash va yuborish'}
                </button>
                <button type="button" onClick={() => setPendingOfferId(null)} className="w-full text-xs text-slate-500 underline">Ma’lumotlarni o‘zgartirish / kodni qayta olish</button>
              </form>
            )}
          </div>
        </div>
      )}

      {toast && <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg z-50 max-w-[90vw] text-center">{toast}</div>}
    </div>
  );
}
