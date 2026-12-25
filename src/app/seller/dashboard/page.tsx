'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Store, Send, MapPin, LogOut, RefreshCw, X, Loader2, Phone, KeyRound, Settings, Inbox, CheckCircle2, Clock, BadgeCheck, PackageX, Star } from 'lucide-react';
import { Seller, PurchaseRequest, Offer, SellerActivityStats } from '@/types';
import { confirmDialog } from '@/lib/tg-client';
import { markReplace, pushStep, useBackClose, useStepChange } from '@/lib/back-stack';
import { BackButton } from '@/components/BackNavigation';
import { CountdownText, clockOffset } from '@/components/Countdown';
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

type Tab = 'requests' | 'offers' | 'profile';
const tabFromUrl = (): Tab => {
  const t = new URLSearchParams(window.location.search).get('tab');
  return t === 'offers' || t === 'profile' ? t : 'requests';
};

/** Do'kon narxi "1 900 000 so'm" matnidan raqamga; topilmasa 0 */
const priceOf = (r: PurchaseRequest) => Number(digits(String(r.currentPrice || ''))) || r.budget || 0;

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
  const [tab, setTabState] = useState<Tab>('requests');
  const [clock, setClock] = useState(0);
  const [loading, setLoading] = useState(true);
  const [matching, setMatching] = useState<MatchingRequest[]>([]);
  const [assigned, setAssigned] = useState<PurchaseRequest[]>([]);
  const [offers, setOffers] = useState<MyOffer[]>([]);
  const [stats, setStats] = useState<SellerActivityStats | null>(null);
  const [dealCodes, setDealCodes] = useState<Record<string, string>>({});
  const [dealBusy, setDealBusy] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<Accepted[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Har bir bo'lim — alohida qadam: «Orqaga» avvalgi bo'limga qaytaradi
  const setTab = (t: Tab) => {
    if (t === tab) return;
    pushStep(t === 'requests' ? '/seller/dashboard' : `/seller/dashboard?tab=${t}`);
    setTabState(t);
    window.scrollTo({ top: 0 });
  };
  useStepChange(() => setTabState(tabFromUrl()));
  useEffect(() => setTabState(tabFromUrl()), []);

  // Taklif oynasi
  const [target, setTarget] = useState<PurchaseRequest | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [pendingOfferId, setPendingOfferId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useBackClose(target !== null, () => setTarget(null));
  useBackClose(pendingOfferId !== null, () => setPendingOfferId(null));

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
        markReplace();
        router.replace('/seller/login');
        return;
      }
      const j = await res.json();
      if (j.success) {
        setMatching(j.data.matching || []);
        setAssigned(j.data.assigned || []);
        setOffers(j.data.offers || []);
        setAccepted(j.data.accepted || []);
        setStats(j.data.stats || null);
        setClock(clockOffset(j.data.serverTime));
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
        markReplace();
        router.replace('/seller/login');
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
        setPendingOfferId(null);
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
        setPendingOfferId(null);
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
      className={`flex-1 min-h-[48px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 ${tab === id ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
    >
      <Icon className="w-4 h-4 hidden min-[400px]:block" /> {label}
      {count ? <span className="ml-0.5 px-1.5 rounded-full bg-brand-500 text-white text-xs">{count}</span> : null}
    </button>
  );

  const offerPrice = Number(digits(form.price));
  const label = 'block text-sm font-semibold text-slate-700';
  const field = 'mt-1.5 w-full h-[52px] bg-white border border-slate-300 rounded-2xl px-4 text-base font-semibold text-slate-900 outline-none focus:border-brand-600 placeholder:font-normal placeholder:text-slate-400';

  const requestCard = (r: MatchingRequest, isAssigned = false) => (
    <div key={r.id} id={`req-${r.id}`} className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-slate-400 font-bold">{r.id}</p>
          <p className="font-extrabold text-lg leading-snug text-slate-900 mt-0.5">{r.productTitle || r.description}</p>
        </div>
        <span className="text-sm font-bold text-amber-800 bg-amber-50 rounded-xl px-2.5 py-1.5 flex items-center gap-1 shrink-0">
          <Clock className="w-3 h-3" /> <CountdownText expiresAt={r.expiresAt} offset={clock} onEnd={load} />
        </span>
      </div>
      {r.currentPrice && (
        <div>
          <p className="text-sm text-slate-600">Xaridor topgan narx{r.currentStore ? ` (${r.currentStore})` : ''}</p>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{priceOf(r) > 0 ? `${fmt(priceOf(r))} so‘m` : r.currentPrice}</p>
        </div>
      )}
      <p className="text-base text-slate-700 flex items-center gap-1.5">
        <MapPin className="w-4 h-4 text-slate-500" /> {r.region}
        {r.district ? `, ${r.district}` : ''}
      </p>
      {isAssigned && r.buyerPhone ? (
        <p className="text-xs font-bold text-emerald-700 flex items-center gap-1">
          <Phone className="w-3.5 h-3.5" /> {r.buyerName}: <a href={`tel:${r.buyerPhone}`}>{r.buyerPhone}</a>
        </p>
      ) : (
        <p className="text-sm text-slate-500">Xaridor raqami u taklifingizni qabul qilgach ko‘rinadi.</p>
      )}
      {r.alreadyOffered ? (
        <p className="text-xs font-bold text-slate-500">✓ Taklif yuborgansiz</p>
      ) : (
        <div className="flex flex-col min-[420px]:flex-row gap-2">
          <button onClick={() => openOffer(r)} className="min-[420px]:flex-1 shrink-0 h-[52px] rounded-2xl bg-brand-600 text-white text-base font-bold flex items-center justify-center gap-1.5">
            <Send className="w-4 h-4" /> Taklif yuborish
          </button>
          {!isAssigned && (
            <button onClick={() => declineReq(r)} className="px-4 h-[52px] rounded-2xl border border-slate-300 text-slate-700 text-base font-bold flex items-center justify-center gap-1.5">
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
          <BackButton className="shrink-0 !px-3" />
          <div className="min-w-0">
            <p className="font-extrabold text-base truncate flex items-center gap-1">
              <span className="truncate">{seller.shopName}</span>
              {seller.isVerified && <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-label="Tekshirilgan" />}
            </p>
            <p className="text-xs text-slate-500 truncate">{seller.specialties?.length || 0} ta yo‘nalish · {seller.regions.length} ta viloyat</p>
          </div>
        </div>
        <div className="flex gap-1">
          <button onClick={load} className="w-11 h-11 flex items-center justify-center rounded-xl hover:bg-slate-100" aria-label="Yangilash">
            <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => {
              clearSellerSession();
              router.push('/');
            }}
            className="w-11 h-11 flex items-center justify-center rounded-xl hover:bg-slate-100"
            aria-label="Chiqish"
          >
            <LogOut className="w-5 h-5" />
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
                <p className="text-base font-bold text-slate-700">Admin sizga biriktirgan</p>
                {assigned.map((r) => requestCard(r, true))}
              </>
            )}
            <p className="text-base font-bold text-slate-700">Sizga mos talablar</p>
            {!loading && matching.length === 0 && (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-base text-slate-600">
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
                    <p className="text-xl font-extrabold text-slate-900">{v}</p>
                    <p className="text-xs text-slate-500 font-bold">{l}</p>
                  </div>
                ))}
                {(stats.unanswered > 0 || stats.cancelledBySeller > 0) && (
                  <p className="col-span-4 text-xs text-amber-700 bg-amber-50 rounded-lg px-2 py-1">
                    {stats.unanswered > 0 ? `Javobsiz qolgan talablar: ${stats.unanswered} ta. ` : ''}
                    {stats.cancelledBySeller > 0 ? `Siz bekor qilgan bitimlar: ${stats.cancelledBySeller} ta. ` : ''}
                    Tovar yo‘q bo‘lsa «Menda yo‘q» ni bosing, shunda javob ko‘rsatkichingiz pasaymaydi.
                  </p>
                )}
              </div>
            )}
            {accepted.length > 0 && (
              <>
                <p className="text-base font-bold text-emerald-800">Bitimlar — xaridor bilan bog‘laning</p>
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
                        <p className="text-xs text-emerald-900">Tovarni topshirganda xaridordan 4 xonali savdo kodini so‘rang:</p>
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
                        <button onClick={() => cancelDeal(offer)} disabled={dealBusy === request.id} className="text-xs text-red-700 underline">
                          Bitimni bekor qilish (tovar qolmadi yoki kelisha olmadik)
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
            <p className="text-base font-bold text-slate-700">Barcha takliflarim</p>
            {offers.length === 0 && <p className="text-xs text-slate-500">Hali taklif yubormagansiz.</p>}
            {offers.map((o) => (
              <div key={o.id} className={`border rounded-2xl p-3 flex items-center justify-between gap-2 ${o.takenByOther ? 'bg-yellow-50 border-yellow-300' : 'bg-white border-slate-200'}`}>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{o.productName}</p>
                  <p className="text-xs text-slate-500">{fmt(o.price)} so‘m · {o.requestId}</p>
                </div>
                {o.takenByOther ? (
                  <span className="text-xs font-bold rounded-lg px-2 py-1 shrink-0 bg-yellow-100 text-yellow-800 border border-yellow-300">Xaridor boshqa taklifni tanladi</span>
                ) : (
                  <span className={`text-xs font-bold rounded-lg px-2 py-1 shrink-0 ${OFFER_STATUS[o.status]?.cls || ''}`}>{OFFER_STATUS[o.status]?.label || o.status}</span>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'profile' && (
          <div className="space-y-3">
            <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
              <p className="text-lg font-bold">Korxona nomi yoki ism</p>
              <input value={pName} onChange={(e) => setPName(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 h-[52px] text-base" />
              <p className="text-sm text-slate-500">Telefon: {seller.phone} (Telegram akkauntdan)</p>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
              <p className="text-lg font-bold">Hududlar va tumanlar</p>
              <RegionDistrictPicker regions={pRegions} districts={pDistricts} onChange={(r, d) => { setPRegions(r); setPDistricts(d); }} />
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
              <p className="text-lg font-bold">Qabul qilinadigan talablar</p>
              <SpecialtyPicker value={pSpecs} onChange={setPSpecs} />
            </div>
            <button onClick={saveProfile} disabled={savingProfile} className="w-full h-14 rounded-2xl bg-brand-600 text-white font-bold text-lg disabled:opacity-60">
              {savingProfile ? 'Saqlanmoqda…' : 'Saqlash'}
            </button>
            <p className="text-xs text-slate-400 text-center">Hozirgi yo‘nalishlar: {(seller.specialties || []).map(specialtyLabel).join(', ') || '—'}</p>
          </div>
        )}
      </div>

      {target && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 space-y-5 max-h-[94dvh] overflow-y-auto overscroll-contain">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-slate-500">Taklif yuborish, {target.id}</p>
                <p className="font-extrabold text-xl leading-snug text-slate-900 mt-0.5">{target.productTitle || target.description}</p>
              </div>
              <button type="button" onClick={() => setTarget(null)} aria-label="Yopish" className="w-11 h-11 -mr-2 -mt-1 shrink-0 rounded-xl flex items-center justify-center text-slate-600 active:bg-slate-100"><X className="w-6 h-6" /></button>
            </div>
            {formError && pendingOfferId && <p role="alert" className="text-base text-red-800 bg-red-50 border border-red-200 rounded-2xl px-4 py-3">{formError}</p>}

            {!pendingOfferId ? (
              <form onSubmit={submitOffer} className="space-y-5">
                {priceOf(target) > 0 && (
                  <div className="rounded-2xl bg-slate-100 px-4 py-3.5">
                    <p className="text-sm text-slate-600">Xaridor topgan narx{target.currentStore ? ` (${target.currentStore})` : ''}</p>
                    <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{fmt(priceOf(target))} so‘m</p>
                  </div>
                )}

                <div>
                  <label htmlFor="offer-price" className={label}>Sizning narxingiz, so‘m</label>
                  <input
                    id="offer-price"
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: spaced(e.target.value) })}
                    placeholder={priceOf(target) > 0 ? 'Keltirilgan narxdan arzonroq taklif qiling' : 'Narxingizni yozing'}
                    className={`mt-1.5 w-full h-16 bg-white border-2 border-brand-600 rounded-2xl px-4 outline-none focus:ring-4 focus:ring-brand-100 placeholder:text-slate-400 ${form.price ? 'text-2xl font-extrabold tabular-nums text-slate-900' : 'text-[0.9375rem] tracking-tight'}`}
                  />
                  {offerPrice >= 1000 && priceOf(target) > 0 && (
                    offerPrice < priceOf(target) ? (
                      <p className="mt-2 text-base font-semibold text-emerald-700">{fmt(priceOf(target) - offerPrice)} so‘m arzon</p>
                    ) : (
                      <p className="mt-2 text-base text-amber-800">
                        {offerPrice === priceOf(target) ? 'Narxingiz xaridor topgan narx bilan teng.' : `Narxingiz ${fmt(offerPrice - priceOf(target))} so‘m qimmat.`} Kafolat yoki yetkazish shartlaringiz yaxshiroq bo‘lmasa, taklif tanlanmasligi mumkin.
                      </p>
                    )
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className={label}>Kafolat, oy
                    <input required inputMode="numeric" value={form.warrantyMonths} onChange={(e) => setForm({ ...form, warrantyMonths: digits(e.target.value).slice(0, 3) })} className={field} />
                  </label>
                  <label className={label}>Yetkazish, kun
                    <input required inputMode="numeric" value={form.deliveryDays} onChange={(e) => setForm({ ...form, deliveryDays: digits(e.target.value).slice(0, 2) })} className={field} />
                  </label>
                  <label className={`${label} col-span-2`}>Yetkazish narxi, so‘m
                    <input inputMode="numeric" value={form.deliveryPrice} onChange={(e) => setForm({ ...form, deliveryPrice: spaced(e.target.value) })} className={field} />
                  </label>
                  <p className="col-span-2 text-sm text-slate-500 -mt-1">Bugun yetkazsangiz 0 kun, bepul bo‘lsa 0 so‘m yozing.</p>
                </div>

                <fieldset>
                  <legend className={label}>Holati</legend>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {[['new', 'Yangi'], ['ideal', 'Ideal'], ['used', 'B/U']].map(([v, l]) => (
                      <button type="button" key={v} aria-pressed={form.condition === v} onClick={() => setForm({ ...form, condition: v })} className={`h-[52px] rounded-2xl text-base font-bold border ${form.condition === v ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-300 text-slate-700'}`}>{l}</button>
                    ))}
                  </div>
                </fieldset>

                <div className="grid grid-cols-2 gap-3">
                  <label className={label}>Bo‘lib to‘lash, oy
                    <input inputMode="numeric" value={form.installmentMonths} onChange={(e) => setForm({ ...form, installmentMonths: digits(e.target.value).slice(0, 2) })} placeholder="ixtiyoriy" className={field} />
                  </label>
                  <label className={label}>Oyiga, so‘m
                    <input inputMode="numeric" value={form.installmentMonthly} onChange={(e) => setForm({ ...form, installmentMonthly: spaced(e.target.value) })} placeholder="ixtiyoriy" className={field} />
                  </label>
                </div>

                <div className="space-y-3">
                  <label className={label}>Mahsulot nomi
                    <input required value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} className={field} />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className={label}>Brend
                      <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="ixtiyoriy" className={field} />
                    </label>
                    <label className={label}>Model
                      <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="ixtiyoriy" className={field} />
                    </label>
                  </div>
                  <label className={label}>Izoh
                    <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} placeholder="Rangi, sovg‘a, o‘rnatib berish" className={`${field} !h-auto py-3`} />
                  </label>
                  <p className="text-sm text-slate-500">Do‘koningiz nomi va raqamingiz xaridorga u taklifni qabul qilgach ko‘rinadi.</p>
                </div>

                {target.productTitle && (
                  <label className="flex items-start gap-3 text-base text-slate-800 bg-brand-50 border border-brand-200 rounded-2xl p-4">
                    <input type="checkbox" checked={form.exactModel} onChange={(e) => setForm({ ...form, exactModel: e.target.checked })} className="mt-0.5 w-6 h-6 shrink-0 accent-brand-600" />
                    <span>Aynan shu modelni taklif qilyapman: <b>{target.productTitle}</b>. O‘xshash boshqa model taklif qilinmaydi.</span>
                  </label>
                )}
                {formError && <p role="alert" className="text-base text-red-800 bg-red-50 border border-red-200 rounded-2xl px-4 py-3">{formError}</p>}
                <button disabled={busy} className="w-full h-14 rounded-2xl bg-brand-600 text-white font-bold text-lg flex items-center justify-center gap-2 disabled:opacity-60">
                  {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} Taklifni yuborish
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
                <button disabled={busy || code.length !== 6} className="w-full h-14 rounded-2xl bg-emerald-700 text-white font-bold text-lg disabled:opacity-60">
                  {busy ? 'Tekshirilmoqda…' : 'Tasdiqlash va yuborish'}
                </button>
                <button type="button" onClick={() => setPendingOfferId(null)} className="w-full text-xs text-slate-500 underline">Ma’lumotlarni o‘zgartirish / kodni qayta olish</button>
              </form>
            )}
          </div>
        </div>
      )}

      {toast && <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-base font-bold px-4 py-2.5 rounded-xl shadow-lg z-50 max-w-[90vw] text-center">{toast}</div>}
    </div>
  );
}
