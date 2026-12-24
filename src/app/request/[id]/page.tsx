'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  PhoneCall, 
  Clock, 
  MapPin, 
  AlertCircle, 
  ArrowLeft, 
  Store, 
  Share2,
  XCircle,
  RefreshCw,
  BadgeCheck,
  Star,
  ShieldCheck,
  Truck,
  CalendarClock,
  KeyRound,
  CheckCircle2
} from 'lucide-react';
import { confirmDialog } from '@/lib/tg-client';
import { PurchaseRequest, Offer } from '@/types';
import { getCategoryById } from '@/lib/categories';
import { telegramHeaders } from '@/lib/seller-client';

type SortKey = 'price' | 'delivery' | 'warranty' | 'monthly';
const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: 'price', label: 'Eng arzon' },
  { key: 'delivery', label: 'Eng tez yetkazish' },
  { key: 'warranty', label: 'Eng uzoq kafolat' },
  { key: 'monthly', label: 'Eng kam oylik to‘lov' },
];
const som = (n: number) => `${(Number(n) || 0).toLocaleString('ru-RU')} so‘m`;

function sortOffers(list: Offer[], key: SortKey): Offer[] {
  const big = Number.MAX_SAFE_INTEGER;
  const val = (o: Offer): number =>
    key === 'price' ? o.price + (o.deliveryPrice || 0)
      : key === 'delivery' ? (o.deliveryDays ?? big)
        : key === 'warranty' ? -(o.warrantyMonths ?? -1)
          : (o.installmentMonthly || big);
  // Bir xil bo'lsa arzoni oldinda
  return [...list].sort((a, b) => val(a) - val(b) || a.price - b.price);
}

export default function RequestDetailPage({ params }: { params: { id: string } }) {
  const requestId = params.id;
  const [loading, setLoading] = useState(true);
  const [requestItem, setRequestItem] = useState<PurchaseRequest | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [viewer, setViewer] = useState<string>('public');
  const [offersCount, setOffersCount] = useState(0);
  const [sortKey, setSortKey] = useState<SortKey>('price');
  const [rating, setRating] = useState(0);
  const [priceKept, setPriceKept] = useState<boolean | null>(null);
  const [review, setReview] = useState('');
  const [dealBusy, setDealBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/requests/${requestId}`, { headers: telegramHeaders() });
      const data = await res.json();
      if (data.success && data.data) {
        setRequestItem(data.data.request);
        setOffers(data.data.offers);
        setViewer(data.data.viewer || 'public');
        setOffersCount(data.data.offersCount ?? (data.data.offers || []).length);
      } else {
        setError(data.error || 'Talab topilmadi');
      }
    } catch (err) {
      setError('Ma’lumotlarni yuklashda xatolik');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [requestId]);

  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  /** BITIM: xaridor taklifni qabul qiladi — shu zahoti ikkala tomon raqami ochiladi */
  const handleAcceptOffer = async (offer: Offer) => {
    const ok = await confirmDialog(
      `Taklifni qabul qilasizmi?\n\n${offer.sellerShopName}\n${offer.productName}\nNarx: ${som(offer.price)}\n\n` +
        `Qabul qilsangiz, sotuvchi bilan telefon raqamlaringiz bir-biringizga ochiladi va boshqa sotuvchilar uchun talab yopiladi.`
    );
    if (!ok) return;
    try {
      setAcceptingId(offer.id);
      const res = await fetch('/api/offers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
        body: JSON.stringify({ offerId: offer.id, status: 'accepted' }),
      });
      const data = await res.json();
      if (data.success) await fetchData();
      else setNotice(data.error || 'Xatolik');
    } finally {
      setAcceptingId(null);
    }
  };

  /** Bitim bo'lmadi: talab qayta ochiladi, boshqa taklifni tanlash mumkin */
  const handleCancelDeal = async (offer: Offer) => {
    if (!(await confirmDialog('Bitim bo‘lmadimi?\n\nBitim bekor qilinadi va boshqa takliflardan birini tanlashingiz mumkin bo‘ladi.'))) return;
    try {
      setDealBusy(true);
      const res = await fetch('/api/offers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
        body: JSON.stringify({ offerId: offer.id, status: 'cancelled' }),
      });
      const data = await res.json();
      if (data.success) await fetchData();
      else setNotice(data.error || 'Xatolik');
    } finally {
      setDealBusy(false);
    }
  };

  /** Tovarni oldim + sotuvchiga baho */
  const handleConfirmReceived = async () => {
    if (!rating) return setNotice('Sotuvchiga 1 dan 5 gacha baho qo‘ying');
    try {
      setDealBusy(true);
      const res = await fetch(`/api/requests/${requestId}/deal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
        body: JSON.stringify({ action: 'buyer_confirm', received: true, rating, ...(priceKept === null ? {} : { priceKept }), review }),
      });
      const data = await res.json();
      if (data.success) {
        setNotice('Rahmat! Bahoyingiz saqlandi.');
        await fetchData();
      } else setNotice(data.error || 'Xatolik');
    } finally {
      setDealBusy(false);
    }
  };

  const handleCloseRequest = async () => {
    if (!(await confirmDialog('Talabni muddatidan oldin yopasizmi? Yangi takliflar qabul qilinmaydi.'))) {
      return;
    }
    try {
      setIsClosing(true);
      const res = await fetch(`/api/requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
        body: JSON.stringify({ status: 'closed' }),
      });
      const data = await res.json();
      if (data.success) {
        setRequestItem(prev => prev ? { ...prev, status: 'closed' } : null);
      } else {
        setNotice(data.error || 'Ruxsat yo‘q');
      }
    } catch (err) {
      setNotice('Xatolik yuz berdi');
    } finally {
      setIsClosing(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-10 h-10 border-4 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="text-stone-600 text-sm font-semibold">Yuklanmoqda...</p>
      </div>
    );
  }

  if (error || !requestItem) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-black text-stone-900">Talab topilmadi</h2>
        <p className="text-sm text-stone-600">{error || 'Ushbu havola eskirgan.'}</p>
        <Link 
          href="/" 
          className="inline-flex items-center gap-2 px-5 py-2.5 gradient-copper-header text-white rounded-xl text-sm font-bold shadow-md"
        >
          <ArrowLeft className="w-4 h-4" /> Bosh sahifaga qaytish
        </Link>
      </div>
    );
  }

  const categoryData = getCategoryById(requestItem.category);
  const isOwner = viewer === 'owner';
  const acceptedOffer = offers.find((o) => o.status === 'accepted' && requestItem.acceptedOfferId === o.id) || null;
  const dealOpen = requestItem.status === 'accepted' && Boolean(acceptedOffer);
  const dealDone = requestItem.status === 'fulfilled' && Boolean(requestItem.dealConfirmedAt);
  // Bitimdan keyin qabul qilingan taklif birinchi turadi; qolganlari tanlangan saralash bo'yicha
  const shownOffers = [
    ...(acceptedOffer ? [acceptedOffer] : []),
    ...sortOffers(offers.filter((o) => o.id !== acceptedOffer?.id && o.status !== 'cancelled'), sortKey),
    ...offers.filter((o) => o.status === 'cancelled'),
  ];
  // Eski admin takliflari talabni 'fulfilled' qilib qo'ygan (savdo tasdig'isiz) — bunday talabda ham taklifni tanlash mumkin
  const legacyOpen = requestItem.status === 'fulfilled' && !requestItem.dealConfirmedAt && !requestItem.acceptedOfferId;
  const canChoose = isOwner && !acceptedOffer && (['active', 'expired'].includes(requestItem.status) || legacyOpen);
  const expiresDate = new Date(requestItem.expiresAt);
  const now = new Date();
  const msLeft = expiresDate.getTime() - now.getTime();
  const hoursLeftLabel =
    msLeft <= 0
      ? 'Tugagan'
      : `${Math.floor(msLeft / 3_600_000)} soat ${Math.floor((msLeft % 3_600_000) / 60_000)} daqiqa`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-fade-in">
      {/* Yuqori orqaga qaytish */}
      <div className="flex items-center justify-between">
        <Link 
          href="/" 
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-stone-600 hover:text-brand-600 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Bosh sahifa</span>
        </Link>
        <button
          onClick={() => {
            if (typeof window !== 'undefined') {
              navigator.clipboard.writeText(window.location.href);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }
          }}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 bg-white border border-stone-200 px-3.5 py-1.5 rounded-xl shadow-sm hover:bg-stone-50"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>{copied ? 'Nusxalandi!' : 'Ulashish'}</span>
        </button>
      </div>

      {/* TALAB KARTASI */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-brand-100 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md bg-brand-100 text-brand-800 text-xs font-black">
                {requestItem.id}
              </span>
              {categoryData?.name && requestItem.category !== 'other' && (
                <span className="text-xs font-bold text-stone-400">{categoryData.name}</span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-stone-900">
              {requestItem.productTitle || requestItem.description}
            </h1>
            {requestItem.productTitle && requestItem.description && requestItem.description !== requestItem.productTitle && (
              <p className="text-sm text-stone-600">{requestItem.description}</p>
            )}
          </div>

          <div>
            {requestItem.status === 'active' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs font-bold border border-brand-200">
                <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse"></span>
                Faol talab
              </span>
            ) : requestItem.status === 'accepted' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-yellow-100 text-yellow-800 text-xs font-bold border border-yellow-300">
                <CheckCircle2 className="w-4 h-4" />
                Taklif tanlangan
              </span>
            ) : requestItem.status === 'fulfilled' && !requestItem.dealConfirmedAt && !requestItem.acceptedOfferId ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs font-bold border border-brand-200">
                Taklif kelgan
              </span>
            ) : requestItem.status === 'fulfilled' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                Savdo yakunlangan
              </span>
            ) : requestItem.status === 'closed' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-100 text-stone-700 text-xs font-bold">
                <XCircle className="w-4 h-4 text-stone-500" />
                Yopilgan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-100 text-red-700 text-xs font-bold">
                Muddati tugagan
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm">
          <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200">
            <span className="text-stone-400 block text-xs font-semibold">
              {requestItem.currentStore ? `Do‘kondagi narx (${requestItem.currentStore}):` : 'Mo‘ljal narx:'}
            </span>
            <span className="text-lg font-black text-brand-600">
              {requestItem.budget > 0 ? `${requestItem.budget.toLocaleString('ru-RU')} so‘m` : 'ko‘rsatilmagan'}
            </span>
          </div>

          <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200">
            <span className="text-stone-400 block text-xs font-semibold flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-brand-600" /> Hudud:
            </span>
            <span className="font-bold text-stone-900">
              {requestItem.region} {requestItem.district ? `(${requestItem.district})` : ''}
            </span>
          </div>

          <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200">
            <span className="text-stone-400 block text-xs font-semibold flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-stone-500" /> Qolgan muddat:
            </span>
            <span className="font-bold text-stone-900">
              {requestItem.status === 'active' ? hoursLeftLabel : 'Tugagan'}
            </span>
          </div>

          <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200">
            <span className="text-stone-400 block text-xs font-semibold">Xaridor:</span>
            <span className="font-bold text-stone-900">{requestItem.buyerName}</span>
          </div>
        </div>

        {requestItem.status === 'active' && (viewer === 'owner' || viewer === 'admin') && (
          <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
            <span className="text-xs text-stone-500">
              Endi kerak emasmi?
            </span>
            <button
              onClick={handleCloseRequest}
              disabled={isClosing}
              className="px-3.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 border border-red-200 rounded-xl transition"
            >
              {isClosing ? 'Yopilmoqda...' : 'Talabni yopish'}
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-2xl flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Yopish"><XCircle className="w-4 h-4" /></button>
        </div>
      )}

      {/* BITIM: tanlangan taklif, savdo kodi, tovarni oldim va baho */}
      {isOwner && acceptedOffer && (dealOpen || dealDone) && (
        <div className={`rounded-3xl p-5 sm:p-6 border-2 space-y-4 ${dealDone ? 'bg-emerald-50 border-emerald-300' : 'bg-yellow-50 border-yellow-300'}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-extrabold uppercase text-stone-500">{dealDone ? 'Savdo yakunlangan' : 'Siz tanlagan taklif'}</p>
              <p className="font-black text-stone-900">{acceptedOffer.sellerShopName} · {som(acceptedOffer.price)}</p>
            </div>
            {!dealDone && requestItem.dealCode && (
              <div className="text-right shrink-0">
                <p className="text-[11px] font-bold text-stone-500 flex items-center gap-1 justify-end"><KeyRound className="w-3.5 h-3.5" /> Savdo kodi</p>
                <p className="text-2xl font-black tracking-[0.25em] text-stone-900">{requestItem.dealCode}</p>
              </div>
            )}
          </div>
          {acceptedOffer.sellerPhone && (
            <a href={`tel:${acceptedOffer.sellerPhone}`} className="w-full py-3 gradient-copper-header text-white font-black text-sm rounded-2xl flex items-center justify-center gap-2">
              <PhoneCall className="w-5 h-5" /> Sotuvchiga qo‘ng‘iroq qilish ({acceptedOffer.sellerPhone})
            </a>
          )}
          {!dealDone && (
            <p className="text-xs text-stone-700">
              Savdo kodini sotuvchiga faqat tovarni qo‘lingizga olganingizda ayting. To‘lov va kafolat bo‘yicha sotuvchi javob beradi, Arzon oling sotuvchi emas.
            </p>
          )}
          {(!dealDone || !requestItem.buyerRating) && (
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
              <p className="text-sm font-extrabold text-stone-900">{dealDone ? 'Sotuvchini baholang' : 'Tovarni oldingizmi?'}</p>
              <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Baho">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} baho`} className="p-1">
                    <Star className={`w-8 h-8 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'}`} />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-stone-600 font-bold">Va’da qilingan narxda sotdimi?</span>
                {[[true, 'Ha'], [false, 'Yo‘q']].map(([v, l]) => (
                  <button key={String(l)} type="button" onClick={() => setPriceKept(v as boolean)} className={`px-3 py-1.5 rounded-lg border font-bold ${priceKept === v ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-300 text-stone-600'}`}>{l}</button>
                ))}
              </div>
              <textarea value={review} onChange={(e) => setReview(e.target.value)} rows={2} maxLength={500} placeholder="Izoh (ixtiyoriy)" className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-sm" />
              <button onClick={handleConfirmReceived} disabled={dealBusy} className="w-full py-3 bg-emerald-600 text-white font-black text-sm rounded-2xl disabled:opacity-60">
                {dealDone ? 'Bahoni saqlash' : '✅ Ha, tovarni oldim'}
              </button>
              {!dealDone && (
                <button onClick={() => handleCancelDeal(acceptedOffer)} disabled={dealBusy} className="w-full text-xs text-red-700 underline">
                  Bitim bo‘lmadi, boshqa taklifni tanlayman
                </button>
              )}
            </div>
          )}
          {dealDone && requestItem.buyerRating ? (
            <p className="text-xs font-bold text-emerald-800 flex items-center gap-1"><Star className="w-4 h-4 fill-amber-400 text-amber-400" /> Siz qo‘ygan baho: {requestItem.buyerRating}/5. Rahmat!</p>
          ) : null}
        </div>
      )}

      {/* SOTUVCHILAR TAKLIFLARI */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-black text-stone-900 flex items-center gap-2">
            <Store className="w-5 h-5 text-brand-600" />
            <span>Sotuvchilar takliflari ({isOwner || viewer === 'admin' ? offers.length : offersCount})</span>
          </h2>
          <button 
            onClick={fetchData}
            className="inline-flex items-center gap-1 text-xs font-bold text-brand-600 hover:underline"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Yangilash
          </button>
        </div>

        {(isOwner || viewer === 'admin') && offers.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Saralash">
            {SORTS.map((x) => (
              <button
                key={x.key}
                onClick={() => setSortKey(x.key)}
                className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-extrabold border ${sortKey === x.key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-stone-700 border-stone-300'}`}
              >
                {x.label}
              </button>
            ))}
          </div>
        )}

        {!isOwner && viewer !== 'admin' && offers.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 border border-stone-200 text-center space-y-2 shadow-sm">
            <Store className="w-10 h-10 text-stone-300 mx-auto" />
            <p className="font-bold text-sm text-stone-700">{offersCount > 0 ? `Bu talabga ${offersCount} ta taklif kelgan` : 'Hozircha taklif yo‘q'}</p>
            <p className="text-xs text-stone-500">Takliflarni faqat talab egasi ko‘radi. Talab egasi bo‘lsangiz, sahifani @arzonoling_bot orqali oching.</p>
          </div>
        ) : offers.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 border border-stone-200 text-center space-y-2 shadow-sm">
            <Store className="w-10 h-10 text-stone-300 mx-auto" />
            <p className="font-bold text-sm text-stone-700">{requestItem.status === 'active' ? 'Hozircha sotuvchilar taklif kiritmoqda' : 'Bu talabga taklif kelmadi'}</p>
            <p className="text-xs text-stone-500">{requestItem.status === 'active' ? 'Taklif kelishi bilan Telegram botdan xabar olasiz.' : 'Tovarni onlayn do‘kondagi narxda olishingiz yoki talabni qayta qoldirishingiz mumkin.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {shownOffers.map((offer) => {
              const priceDiff = requestItem.budget - offer.price;
              const isUnderBudget = requestItem.budget > 0 && priceDiff >= 0;
              const isAccepted = acceptedOffer?.id === offer.id;
              const isCancelled = offer.status === 'cancelled';
              const st = offer.sellerStats;

              return (
                <div 
                  key={offer.id}
                  className={`bg-white rounded-3xl border-2 overflow-hidden shadow-md transition flex flex-col justify-between ${isAccepted ? 'border-emerald-400' : isCancelled ? 'border-stone-200 opacity-60' : 'border-brand-100 hover:border-brand-400'}`}
                >
                  <div className="p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl gradient-copper-header text-white flex items-center justify-center font-black text-sm shadow">
                          {offer.sellerShopName.slice(0, 1)}
                        </div>
                        <div>
                          <h4 className="font-bold text-sm text-stone-900 leading-tight flex items-center gap-1">
                            {offer.sellerShopName}
                            {st?.verified && <BadgeCheck className="w-4 h-4 text-emerald-600" aria-label="Tekshirilgan sotuvchi" />}
                          </h4>
                          {st && (
                            <span className="text-[11px] text-stone-500 flex items-center gap-1 flex-wrap">
                              {st.verified ? <span className="font-bold text-emerald-700">Tekshirilgan</span> : <span>Hali tekshirilmagan</span>}
                              {st.rating != null && <span className="inline-flex items-center gap-0.5">· <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {st.rating.toFixed(1)} ({st.ratings})</span>}
                              <span>· {st.deals > 0 ? `${st.deals} ta savdo` : 'yangi sotuvchi'}</span>
                              {st.avgResponseMinutes != null && <span>· javob ~{st.avgResponseMinutes < 60 ? `${st.avgResponseMinutes} daq` : `${Math.round(st.avgResponseMinutes / 60)} soat`}</span>}
                            </span>
                          )}
                          <span className="text-[11px] text-stone-400 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-stone-400" />
                            {offer.sellerRegion}
                          </span>
                        </div>
                      </div>

                      <span className="px-2.5 py-0.5 bg-brand-100 text-brand-800 text-[11px] font-bold rounded-full">
                        {isCancelled ? 'Bekor qilingan' : offer.condition === 'new' ? 'Yangi' : offer.condition === 'ideal' ? 'Ideal' : 'Ishlatilgan'}
                      </span>
                    </div>

                    <div className="flex gap-4">
                      {offer.imageUrl && (
                        <div className="w-24 h-24 rounded-2xl overflow-hidden bg-stone-100 shrink-0 border border-stone-200">
                          <img 
                            src={offer.imageUrl} 
                            alt={offer.productName} 
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="space-y-1 flex-1">
                        <span className="text-[10px] uppercase font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded">
                          {offer.brand}
                        </span>
                        <h3 className="font-extrabold text-sm sm:text-base text-stone-900 line-clamp-2">
                          {offer.productName}
                        </h3>
                        {offer.model && (
                          <span className="text-xs text-stone-400 font-mono block">
                            Model: {offer.model}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] text-stone-400 block font-semibold">Taklif narxi:</span>
                        <span className="text-xl font-black text-brand-600">
                          {som(offer.price)}
                        </span>
                        {offer.installmentMonths && offer.installmentMonthly ? (
                          <span className="text-[11px] text-stone-600 block font-semibold">yoki {offer.installmentMonths} oyga, oyiga {som(offer.installmentMonthly)}</span>
                        ) : null}
                      </div>
                      <div>
                        {isUnderBudget ? (
                          <span className="text-xs font-bold text-emeraldTech-700 bg-emeraldTech-100 px-2.5 py-1 rounded-lg">
                            {priceDiff > 0 ? `${som(priceDiff)} arzonroq` : 'Onlayn narx bilan teng'}
                          </span>
                        ) : requestItem.budget > 0 ? (
                          <span className="text-xs text-stone-400">
                            +{som(Math.abs(priceDiff))}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div className="bg-stone-50 border border-stone-200 rounded-xl p-2">
                        <span className="text-stone-400 font-semibold flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Kafolat</span>
                        <span className="font-extrabold text-stone-900">{offer.warrantyMonths != null ? (offer.warrantyMonths > 0 ? `${offer.warrantyMonths} oy` : 'yo‘q') : 'aytilmagan'}</span>
                      </div>
                      <div className="bg-stone-50 border border-stone-200 rounded-xl p-2">
                        <span className="text-stone-400 font-semibold flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> Yetkazish</span>
                        <span className="font-extrabold text-stone-900">{offer.deliveryDays != null ? (offer.deliveryDays === 0 ? 'bugun' : `${offer.deliveryDays} kun`) : 'aytilmagan'}</span>
                      </div>
                      <div className="bg-stone-50 border border-stone-200 rounded-xl p-2">
                        <span className="text-stone-400 font-semibold flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" /> Yetkazish narxi</span>
                        <span className="font-extrabold text-stone-900">{offer.deliveryPrice != null ? (offer.deliveryPrice === 0 ? 'bepul' : som(offer.deliveryPrice)) : 'aytilmagan'}</span>
                      </div>
                    </div>
                    {offer.exactModel && (
                      <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Sotuvchi aynan shu modelni taklif qilayotganini tasdiqlagan</p>
                    )}

                    {offer.description && (
                      <div className="text-xs text-stone-700 bg-brand-50/50 border border-brand-100 p-3 rounded-2xl leading-relaxed">
                        <strong className="text-brand-900 block font-semibold mb-0.5">Sotuvchi izohi:</strong>
                        {offer.description}
                      </div>
                    )}
                  </div>

                  {/* QABUL QILISH / ALOQA */}
                  {isCancelled ? (
                    <div className="p-4 bg-stone-50 border-t border-stone-100 text-xs text-stone-500 text-center">
                      Bu bitim bekor qilingan{offer.cancelledBy === 'seller' ? ' (sotuvchi tomonidan)' : ''}.
                    </div>
                  ) : isAccepted ? (
                    <div className="p-4 bg-emerald-50 border-t border-emerald-100 text-xs font-bold text-emerald-800 text-center">
                      Siz shu taklifni tanlagansiz. Aloqa va savdo kodi yuqorida.
                    </div>
                  ) : canChoose ? (
                    <div className="p-4 bg-stone-50 border-t border-stone-100 space-y-2">
                      <button
                        onClick={() => handleAcceptOffer(offer)}
                        disabled={acceptingId === offer.id}
                        className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm rounded-2xl flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        {acceptingId === offer.id ? 'Yuborilmoqda…' : '✅ Qabul qilaman'}
                      </button>
                      <p className="text-[11px] text-stone-500 text-center">Qabul qilsangiz, sotuvchi bilan raqamlaringiz bir-biringizga ochiladi.</p>
                    </div>
                  ) : viewer === 'admin' && offer.sellerPhone ? (
                    <div className="p-4 bg-stone-50 border-t border-stone-100 text-xs text-stone-600 text-center">Sotuvchi: {offer.sellerPhone}</div>
                  ) : (
                    <div className="p-4 bg-stone-50 border-t border-stone-100 text-xs text-stone-500 text-center">
                      {isOwner ? 'Boshqa taklif tanlangan.' : 'Sotuvchi kontakti taklif qabul qilingach ko‘rinadi.'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
