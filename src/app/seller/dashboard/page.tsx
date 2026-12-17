'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Store, Send, MapPin, LogOut, RefreshCw, X, Loader2, Phone, KeyRound, Settings, Inbox, CheckCircle2, Clock, BadgeCheck, PackageX, Star } from 'lucide-react';
import { Seller, PurchaseRequest, Offer, SellerActivityStats } from '@/types';
import { confirmDialog } from '@/lib/tg-client';
import { loadSellerSession, telegramSellerLogin, sellerFetch, clearSellerSession, saveSellerSession } from '@/lib/seller-client';
import { specialtyLabel } from '@/lib/specialties';
import { RegionDistrictPicker, SpecialtyPicker } from '@/components/seller/Pickers';

type MatchingRequest = PurchaseRequest & { alreadyOffered?: boolean };
type Accepted = {
  offer: Offer;
  request: Pick<PurchaseRequest, 'id' | 'buyerName' | 'buyerPhone' | 'region' | 'district' | 'productTitle' | 'description' | 'status' | 'deliveryAddress' | 'deliveryLat' | 'deliveryLng' | 'dealConfirmedAt' | 'buyerRating'>;
};
type MyOffer = Offer & { requestStatus?: string | null; takenByOther?: boolean };

const EMPTY_FORM = {
  productName: '', brand: '', model: '', price: '', condition: 'new', description: '',
  warrantyMonths: '12', deliveryDays: '1', deliveryPrice: '0', installmentMonths: '', installmentMonthly: '', exactModel: false,
};
const digits = (v: string) => v.replace(/\D/g, '');
/** "5 200 000" ko'rinishida yoziladi */
const spaced = (v: string) => digits(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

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
  cancelled: { label: 'Bitim bekor qilindi', cls: 'bg-red-50 text-red-700' },
};

export default function SellerDashboardPage() {
  const router = useRouter();
  const [seller, setSeller] = useState<Seller | null>(null);
  const [tab, setTab] = useState<'requests' | 'offers' | 'profile'>('requests');
  const [loading, setLoading] = useState(true);
  const [matching, setMatching] = useState<MatchingRequest[]>([]);
  const [assigned, setAssigned] = useState<PurchaseRequest[]>([]);
  const [offers, setOffers] = useState<MyOffer[]>([]);
  const [stats, setStats] = useState<SellerActivityStats | null>(null);
  const [dealCodes, setDealCodes] = useState<Record<string, string>>({});
  const [dealBusy, setDealBusy] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<Accepted[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Taklif oynasi
  const [target, setTarget] = useState<PurchaseRequest | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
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
        setStats(j.data.stats || null);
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
    setForm({ ...EMPTY_FORM, productName: r.productTitle || '' });
    setPendingOfferId(null);
    setCode('');
    setFormError(null);
  };

  const submitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setFormError(null);
    const price = Number(digits(form.price));
    if (!price || price < 1000) return setFormError('Narxni kiriting');
    if (form.warrantyMonths === '' || form.deliveryDays === '') return setFormError('Kafolat va yetkazib berish muddatini kiriting');
    if (target.productTitle && !form.exactModel) return setFormError('Aynan shu modelni taklif qilayotganingizni belgilang');
    const hasInst = Boolean(digits(form.installmentMonths) && digits(form.installmentMonthly));
    if ((digits(form.installmentMonths) || digits(form.installmentMonthly)) && !hasInst) {
      return setFormError('Muddatli to‘lov uchun oylar soni va oylik to‘lovni birga kiriting');
    }
    // Kod o'rniga tasdiq oynasi: sotuvchi nima yuborayotganini bir marta ko'rib tasdiqlaydi
    const ok = await confirmDialog(
      `Taklifni yuborasizmi?\n\n${form.productName}\nNarx: ${fmt(price)} so‘m\nKafolat: ${form.warrantyMonths} oy\n` +
        `Yetkazish: ${Number(form.deliveryDays) === 0 ? 'bugun' : `${form.deliveryDays} kunda`}, ${Number(digits(form.deliveryPrice)) > 0 ? `${fmt(Number(digits(form.deliveryPrice)))} so‘m` : 'bepul'}\n\n` +
        `Yuborilgan taklif majburiyat hisoblanadi: xaridor qabul qilsa, shu narx va shartlarda sotasiz.`
    );
    if (!ok) return;
    setBusy(true);
    try {
      const res = await sellerFetch('/api/offers', {
        method: 'POST',
        body: JSON.stringify({
          requestId: target.id,
          productName: form.productName, brand: form.brand, model: form.model, condition: form.condition, description: form.description,
          price: digits(form.price),
          warrantyMonths: digits(form.warrantyMonths), deliveryDays: digits(form.deliveryDays), deliveryPrice: digits(form.deliveryPrice) || '0',
          ...(hasInst ? { installmentMonths: digits(form.installmentMonths), installmentMonthly: digits(form.installmentMonthly) } : {}),
          exactModel: form.exactModel,
        }),
      });
      const j = await res.json();
      if (j.success && j.needsCode) {
        // Mini App'dan tashqarida (brauzer): shaxsni tasdiqlash uchun botga kod yuboriladi
        setPendingOfferId(j.data.offerId);
        flash(j.message);
      } else if (j.success) {
        setTarget(null);
        flash('✅ Taklif xaridorga yuborildi');
        load();
      } else setFormError(j.error || 'Xatolik');
    } catch {
      setFormError('Server bilan ulanishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  /** "Menda yo'q": talab ro'yxatdan ketadi, tizim keyingi talablarni aniqroq yuboradi */
  const declineReq = async (r: PurchaseRequest) => {
    if (!(await confirmDialog(`Bu tovar sizda yo‘qmi?\n\n${r.productTitle || r.description}\n\nTalab ro‘yxatingizdan olib tashlanadi.`))) return;
    const res = await sellerFetch('/api/seller/decline', { method: 'POST', body: JSON.stringify({ requestId: r.id }) });
    const j = await res.json().catch(() => null);
    if (j?.success) {
      setMatching((prev) => prev.filter((m) => m.id !== r.id));
      flash('Belgilandi');
    } else flash(j?.error || 'Xatolik');
  };

  /** Tovar topshirilganda xaridor aytgan 4 xonali kod kiritiladi — savdo tasdiqlanadi */
  const confirmDeal = async (requestId: string) => {
    const code = digits(dealCodes[requestId] || '');
    if (code.length !== 4) return flash('4 xonali savdo kodini kiriting');
    setDealBusy(requestId);
    try {
      const res = await sellerFetch(`/api/requests/${requestId}/deal`, { method: 'POST', body: JSON.stringify({ action: 'seller_code', code }) });
      const j = await res.json();
      flash(j.success ? '✅ Savdo tasdiqlandi' : j.error || 'Xatolik');
      if (j.success) load();
    } finally {
      setDealBusy(null);
    }
  };

  const cancelDeal = async (offer: Offer) => {
    if (!(await confirmDialog('Bitimni bekor qilasizmi?\n\nBu sizning hisobingizga yoziladi va xaridorga xabar boradi. Talab boshqa sotuvchilarga qayta ochiladi.'))) return;
    setDealBusy(offer.requestId);
    try {
      const res = await sellerFetch('/api/offers', { method: 'PATCH', body: JSON.stringify({ offerId: offer.id, status: 'cancelled' }) });
      const j = await res.json();
      flash(j.success ? 'Bitim bekor qilindi' : j.error || 'Xatolik');
      if (j.success) load();
    } finally {
      setDealBusy(null);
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
          Xaridor topgan onlayn narx: <b>{Number(r.currentPrice) > 0 ? `${Number(r.currentPrice).toLocaleString('ru-RU')} so‘m` : r.currentPrice}</b>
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
        <div className="flex gap-2">
          <button onClick={() => openOffer(r)} className="flex-1 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5">
            <Send className="w-4 h-4" /> Taklif yuborish
          </button>
          {!isAssigned && (
            <button onClick={() => declineReq(r)} className="px-3 py-2.5 rounded-xl border border-slate-300 text-slate-600 text-xs font-extrabold flex items-center justify-center gap-1.5">
              <PackageX className="w-4 h-4" /> Menda yo‘q
            </button>
          )}
        </div>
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
            <p className="font-black text-sm truncate flex items-center gap-1">
              <span className="truncate">{seller.shopName}</span>
              {seller.isVerified && <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-label="Tekshirilgan" />}
            </p>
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
            {stats && (
              <div className="bg-white border border-slate-200 rounded-2xl p-3 grid grid-cols-4 gap-2 text-center">
                {[
                  [stats.received, 'Talab keldi'],
                  [stats.offered, 'Taklif berdim'],
                  [stats.deals, 'Savdo'],
                  [stats.rating != null ? stats.rating.toFixed(1) : '—', 'Baho'],
                ].map(([v, l]) => (
                  <div key={String(l)}>
                    <p className="text-base font-black text-slate-900">{v}</p>
                    <p className="text-[10px] text-slate-500 font-bold">{l}</p>
                  </div>
                ))}
                {(stats.unanswered > 0 || stats.cancelledBySeller > 0) && (
                  <p className="col-span-4 text-[11px] text-amber-700 bg-amber-50 rounded-lg px-2 py-1">
                    {stats.unanswered > 0 ? `Javobsiz qolgan talablar: ${stats.unanswered} ta. ` : ''}
                    {stats.cancelledBySeller > 0 ? `Siz bekor qilgan bitimlar: ${stats.cancelledBySeller} ta. ` : ''}
                    Tovar yo‘q bo‘lsa «Menda yo‘q» ni bosing, shunda javob ko‘rsatkichingiz pasaymaydi.
                  </p>
                )}
              </div>
            )}
            {accepted.length > 0 && (
              <>
                <p className="text-xs font-extrabold text-emerald-700 uppercase">Bitimlar — xaridor bilan bog‘laning</p>
                {accepted.map(({ offer, request }) => (
                  <div key={offer.id} className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2">
                    <p className="font-extrabold text-sm">{offer.productName} — {fmt(offer.price)} so‘m</p>
                    <p className="text-xs">
                      📍 {request.region}{request.district ? `, ${request.district}` : ''}{request.deliveryAddress ? `, ${request.deliveryAddress}` : ''}
                      {request.deliveryLat != null && request.deliveryLng != null && (
                        <a className="ml-1 underline font-bold" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${request.deliveryLat},${request.deliveryLng}`}>Xaritada</a>
                      )}
                    </p>
                    <a href={`tel:${request.buyerPhone}`} className="inline-flex items-center gap-1 text-sm font-black text-emerald-800">
                      <Phone className="w-4 h-4" /> {request.buyerName}: {request.buyerPhone}
                    </a>
                    {request.dealConfirmedAt ? (
                      <p className="text-xs font-extrabold text-emerald-800 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Savdo tasdiqlangan
                        {request.buyerRating ? <span className="inline-flex items-center gap-0.5 ml-1"><Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {request.buyerRating}/5</span> : null}
                      </p>
                    ) : (
                      <div className="space-y-2 pt-1 border-t border-emerald-200">
                        <p className="text-[11px] text-emerald-900">Tovarni topshirganda xaridordan 4 xonali savdo kodini so‘rang:</p>
                        <div className="flex gap-2">
                          <input
                            inputMode="numeric"
                            maxLength={4}
                            value={dealCodes[request.id] || ''}
                            onChange={(e) => setDealCodes({ ...dealCodes, [request.id]: digits(e.target.value) })}
                            placeholder="0000"
                            className="w-24 text-center tracking-[0.3em] font-black bg-white border border-emerald-300 rounded-xl py-2 text-sm"
                          />
                          <button onClick={() => confirmDeal(request.id)} disabled={dealBusy === request.id} className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold disabled:opacity-60">
                            Savdoni tasdiqlash
                          </button>
                        </div>
                        <button onClick={() => cancelDeal(offer)} disabled={dealBusy === request.id} className="text-[11px] text-red-700 underline">
                          Bitimni bekor qilish (tovar qolmadi yoki kelisha olmadik)
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
            <p className="text-xs font-extrabold text-slate-500 uppercase">Barcha takliflarim</p>
            {offers.length === 0 && <p className="text-xs text-slate-500">Hali taklif yubormagansiz.</p>}
            {offers.map((o) => (
              <div key={o.id} className={`border rounded-2xl p-3 flex items-center justify-between gap-2 ${o.takenByOther ? 'bg-yellow-50 border-yellow-300' : 'bg-white border-slate-200'}`}>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{o.productName}</p>
                  <p className="text-xs text-slate-500">{fmt(o.price)} so‘m · {o.requestId}</p>
                </div>
                {o.takenByOther ? (
                  <span className="text-[11px] font-bold rounded-lg px-2 py-1 shrink-0 bg-yellow-100 text-yellow-800 border border-yellow-300">Xaridor boshqa taklifni tanladi</span>
                ) : (
                  <span className={`text-[11px] font-bold rounded-lg px-2 py-1 shrink-0 ${OFFER_STATUS[o.status]?.cls || ''}`}>{OFFER_STATUS[o.status]?.label || o.status}</span>
                )}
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
                {target.currentPrice && (
                  <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                    Xaridor topgan onlayn narx: <b>{Number(digits(String(target.currentPrice))) > 0 ? `${fmt(Number(digits(String(target.currentPrice))))} so‘m` : target.currentPrice}</b>
                    {target.currentStore ? ` (${target.currentStore})` : ''}. Xaridor odatda shundan arzon yoki shartlari yaxshiroq taklifni tanlaydi.
                  </p>
                )}
                <label className="block text-[11px] font-bold text-slate-600">Naqd narx, so‘m *
                  <input required inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: spaced(e.target.value) })} placeholder="5 200 000" className="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-900" />
                </label>
                {target.budget > 0 && Number(digits(form.price)) > target.budget && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">Narxingiz xaridor topgan onlayn narxdan qimmat. Kafolat yoki yetkazish shartlaringiz yaxshiroq bo‘lmasa, taklif tanlanmasligi mumkin.</p>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <label className="block text-[11px] font-bold text-slate-600">Kafolat, oy *
                    <input required inputMode="numeric" value={form.warrantyMonths} onChange={(e) => setForm({ ...form, warrantyMonths: digits(e.target.value).slice(0, 3) })} className="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900" />
                  </label>
                  <label className="block text-[11px] font-bold text-slate-600">Yetkazish, kun *
                    <input required inputMode="numeric" value={form.deliveryDays} onChange={(e) => setForm({ ...form, deliveryDays: digits(e.target.value).slice(0, 2) })} className="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900" />
                  </label>
                  <label className="block text-[11px] font-bold text-slate-600">Yetkazish narxi
                    <input inputMode="numeric" value={form.deliveryPrice} onChange={(e) => setForm({ ...form, deliveryPrice: spaced(e.target.value) })} className="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900" />
                  </label>
                </div>
                <p className="text-[10px] text-slate-400 -mt-1">Yetkazish 0 kun — bugun. Narxi 0 — bepul.</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-[11px] font-bold text-slate-600">Muddatli to‘lov, oy
                    <input inputMode="numeric" value={form.installmentMonths} onChange={(e) => setForm({ ...form, installmentMonths: digits(e.target.value).slice(0, 2) })} placeholder="ixtiyoriy" className="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900" />
                  </label>
                  <label className="block text-[11px] font-bold text-slate-600">Oyiga, so‘m
                    <input inputMode="numeric" value={form.installmentMonthly} onChange={(e) => setForm({ ...form, installmentMonthly: spaced(e.target.value) })} placeholder="ixtiyoriy" className="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900" />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[['new', 'Yangi'], ['ideal', 'Ideal'], ['used', 'B/U']].map(([v, l]) => (
                    <button type="button" key={v} onClick={() => setForm({ ...form, condition: v })} className={`py-2 rounded-xl text-xs font-bold border ${form.condition === v ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200'}`}>{l}</button>
                  ))}
                </div>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} placeholder="Qo‘shimcha izoh (rangi, sovg‘a, o‘rnatish va h.k.)" className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                {target.productTitle && (
                  <label className="flex items-start gap-2 text-xs text-slate-800 bg-brand-50 border border-brand-200 rounded-xl px-3 py-2.5">
                    <input type="checkbox" checked={form.exactModel} onChange={(e) => setForm({ ...form, exactModel: e.target.checked })} className="mt-0.5 w-4 h-4" />
                    <span>Aynan shu modelni taklif qilyapman: <b>{target.productTitle}</b>. Xaridor tanlovini qilib bo‘lgan, o‘xshash boshqa model taklif qilinmaydi.</span>
                  </label>
                )}
                <button disabled={busy} className="w-full py-3 rounded-xl bg-brand-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Taklifni yuborish
                </button>
              </form>
            ) : (
              <form onSubmit={confirmOffer} className="space-y-3">
                <p className="text-sm text-slate-700 flex items-center gap-2"><KeyRound className="w-4 h-4 text-brand-600" /> Siz ilovaga brauzer orqali kirgansiz. Shaxsingizni tasdiqlash uchun Telegram botga kelgan 6 xonali kodni kiriting</p>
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
