'use client';

import AdviserButton from '@/components/AdviserButton';
import React, { useState, useEffect } from 'react';
import { PhoneCall, MapPin, AlertCircle, Share2, XCircle, RefreshCw, BadgeCheck, Star, KeyRound, CheckCircle2 } from 'lucide-react';
import { BackButton } from '@/components/BackNavigation';
import { OfferCountdown, clockOffset } from '@/components/Countdown';
import { confirmDialog } from '@/lib/tg-client';
import { PurchaseRequest, Offer } from '@/types';
import { getTelegramInitData, telegramHeaders } from '@/lib/seller-client';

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

  const [refreshing, setRefreshing] = useState(false);
  const [clock, setClock] = useState(0);

  /** silent: sahifa o'rnida qoladi, faqat ma'lumot yangilanadi */
  const fetchData = async (silent = false) => {
    try {
      if (silent) setRefreshing(true);
      else setLoading(true);
      // Telegram skripti kech yuklanishi mumkin: imzosiz so'rovda egasi o'z takliflarini ko'rmay qoladi
      for (let i = 0; i < 6 && !getTelegramInitData(); i++) await new Promise((r) => setTimeout(r, 150));
      const res = await fetch(`/api/requests/${requestId}`, { headers: telegramHeaders(), cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.data) {
        setClock(clockOffset(data.data.serverTime));
        setRequestItem(data.data.request);
        setOffers(data.data.offers);
        setViewer(data.data.viewer || 'public');
        setOffersCount(data.data.offersCount ?? (data.data.offers || []).length);
      } else if (silent) {
        setNotice(data.error || 'Yangilab bo‘lmadi');
      } else {
        setError(data.error || 'So‘rov topilmadi');
      }
    } catch (err) {
      if (silent) setNotice('Yangilab bo‘lmadi. Internet aloqasini tekshiring.');
      else setError('Ma’lumotlarni yuklab bo‘lmadi. Internet aloqasini tekshirib, qayta oching.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [requestId]);

  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  /** BITIM: xaridor taklifni qabul qiladi — shu zahoti ikkala tomon nomi va raqami ochiladi */
  const handleAcceptOffer = async (offer: Offer, sellerLabel: string) => {
    const ok = await confirmDialog(
      `Taklifni qabul qilasizmi?\n\n${sellerLabel}\n${offer.productName}\nNarx: ${som(offer.price)}\n\n` +
        `Qabul qilsangiz, sotuvchi nomi va raqami sizga ochiladi, sizning raqamingiz va manzilingiz unga yuboriladi. Boshqa sotuvchilar uchun so‘rov yopiladi.`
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
      if (data.success) await fetchData(true);
      else setNotice(data.error || 'Xatolik');
    } finally {
      setAcceptingId(null);
    }
  };

  /** Bitim bo'lmadi: so'rov qayta ochiladi, boshqa taklifni tanlash mumkin */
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
      if (data.success) await fetchData(true);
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
        setNotice('Rahmat! Bahoingiz saqlandi.');
        await fetchData(true);
      } else setNotice(data.error || 'Xatolik');
    } finally {
      setDealBusy(false);
    }
  };

  const handleCloseRequest = async () => {
    if (!(await confirmDialog('So‘rovni muddatidan oldin yopasizmi? Yangi takliflar qabul qilinmaydi.'))) {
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
        <h2 className="text-2xl font-extrabold text-stone-900">So‘rov ochilmadi</h2>
        <p className="text-base text-stone-600">{error || 'Ushbu havola eskirgan.'}</p>
        <BackButton />
      </div>
    );
  }

  const isOwner = viewer === 'owner';
  const acceptedOffer = offers.find((o) => o.status === 'accepted' && requestItem.acceptedOfferId === o.id) || null;
  const dealOpen = requestItem.status === 'accepted' && Boolean(acceptedOffer);
  const dealDone = requestItem.status === 'fulfilled' && Boolean(requestItem.dealConfirmedAt);
  // Nomi yashirin sotuvchilar kelgan tartibi bo'yicha raqamlanadi (saralash o'zgarsa ham raqam o'zgarmaydi)
  const sellerNumber = new Map(
    [...offers].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((o, i) => [o.id, i + 1])
  );
  // Bitimdan keyin qabul qilingan taklif birinchi turadi; qolganlari tanlangan saralash bo'yicha
  const shownOffers = [
    ...(acceptedOffer ? [acceptedOffer] : []),
    ...sortOffers(offers.filter((o) => o.id !== acceptedOffer?.id && o.status !== 'cancelled'), sortKey),
    ...offers.filter((o) => o.status === 'cancelled'),
  ];
  // Eski admin takliflari so'rovni 'fulfilled' qilib qo'ygan (savdo tasdig'isiz) — bunday so'rovda ham taklifni tanlash mumkin
  const legacyOpen = requestItem.status === 'fulfilled' && !requestItem.dealConfirmedAt && !requestItem.acceptedOfferId;
  const canChoose = isOwner && !acceptedOffer && (['active', 'expired'].includes(requestItem.status) || legacyOpen);
  const budget = requestItem.budget;
  const statusLabel: { text: string; cls: string } =
    requestItem.status === 'active' ? { text: 'Ochiq', cls: 'bg-brand-50 text-brand-800' }
      : requestItem.status === 'accepted' ? { text: 'Taklif tanlangan', cls: 'bg-yellow-100 text-yellow-900' }
        : legacyOpen ? { text: 'Taklif kelgan', cls: 'bg-brand-50 text-brand-800' }
          : requestItem.status === 'fulfilled' ? { text: 'Savdo yakunlangan', cls: 'bg-emerald-100 text-emerald-900' }
            : requestItem.status === 'closed' ? { text: 'Yopilgan', cls: 'bg-stone-100 text-stone-700' }
              : { text: 'Vaqti tugagan', cls: 'bg-red-50 text-red-800' };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 py-5 space-y-5 adviser-space">
      <AdviserButton />
      <div className="flex items-center justify-between gap-3">
        <BackButton />
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(window.location.href).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }).catch(() => setNotice('Havolani nusxalab bo‘lmadi'));
          }}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-700"
        >
          <Share2 className="w-4 h-4" />
          {copied ? 'Nusxalandi' : 'Ulashish'}
        </button>
      </div>

      {/* So'rov: nima so'ralgan */}
      <header className="space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span className={`px-3 py-1 rounded-full text-sm font-bold ${statusLabel.cls}`}>{statusLabel.text}</span>
          <span className="text-sm text-stone-500">{requestItem.id}</span>
        </div>
        <h1 className="text-2xl font-extrabold text-stone-900 leading-tight">{requestItem.productTitle || requestItem.description}</h1>
        {budget > 0 && (
          <p className="text-base text-stone-600">
            {requestItem.currentStore ? `${requestItem.currentStore} do‘konida ` : 'Mo‘ljal narx '}
            <b className="text-stone-900">{som(budget)}</b>
          </p>
        )}
        <p className="text-base text-stone-600 flex items-center gap-1.5">
          <MapPin className="w-4 h-4 shrink-0" />
          {requestItem.region}{requestItem.district ? `, ${requestItem.district}` : ''}
        </p>
      </header>

      {requestItem.status === 'active' && (
        <OfferCountdown createdAt={requestItem.createdAt} expiresAt={requestItem.expiresAt} offset={clock} onEnd={() => fetchData(true)} />
      )}
      {requestItem.status === 'expired' && isOwner && offers.length > 0 && !acceptedOffer && (
        <p className="rounded-2xl bg-orange-50 border border-orange-200 text-orange-900 text-base px-4 py-3">
          Takliflar qabul qilish vaqti tugadi. Kelgan takliflardan birini hali ham tanlashingiz mumkin.
        </p>
      )}

      {notice && (
        <div role="status" className="bg-slate-900 text-white text-base font-semibold pl-4 pr-1 py-1 rounded-2xl flex items-center justify-between gap-3">
          <span className="py-2">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Yopish" className="w-11 h-11 shrink-0 flex items-center justify-center"><XCircle className="w-5 h-5" /></button>
        </div>
      )}

      {/* Bitim: tanlangan taklif, savdo kodi, tovarni oldim va baho */}
      {isOwner && acceptedOffer && (dealOpen || dealDone) && (
        <section className={`rounded-3xl p-5 border-2 space-y-4 ${dealDone ? 'bg-emerald-50 border-emerald-300' : 'bg-yellow-50 border-yellow-300'}`}>
          <div>
            <p className="text-base text-stone-600">{dealDone ? 'Savdo yakunlangan' : 'Siz tanlagan sotuvchi'}</p>
            <p className="text-xl font-extrabold text-stone-900">{acceptedOffer.sellerShopName}</p>
            <p className="text-lg font-bold text-stone-800 tabular-nums">{som(acceptedOffer.price)}</p>
          </div>
          {acceptedOffer.sellerPhone && (
            <a href={`tel:${acceptedOffer.sellerPhone}`} className="w-full min-h-[56px] bg-brand-600 text-white font-bold text-lg rounded-2xl flex items-center justify-center gap-2">
              <PhoneCall className="w-5 h-5" /> {acceptedOffer.sellerPhone}
            </a>
          )}
          {!dealDone && requestItem.dealCode && (
            <div className="bg-white rounded-2xl border border-yellow-300 p-4">
              <p className="text-base font-bold text-stone-800 flex items-center gap-2"><KeyRound className="w-5 h-5" /> Savdo kodi</p>
              <p className="text-4xl font-extrabold tracking-[0.2em] text-stone-900 mt-1">{requestItem.dealCode}</p>
              <p className="text-base text-stone-600 mt-2">Kodni sotuvchiga faqat tovarni qo‘lingizga olganingizda ayting. To‘lov va kafolat uchun sotuvchi javob beradi.</p>
            </div>
          )}
          {(!dealDone || !requestItem.buyerRating) && (
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
              <p className="text-lg font-bold text-stone-900">{dealDone ? 'Sotuvchini baholang' : 'Tovarni oldingizmi?'}</p>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="Baho">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={rating === n} onClick={() => setRating(n)} aria-label={`${n} baho`} className="p-1.5">
                    <Star className={`w-9 h-9 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'}`} />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 flex-wrap text-base">
                <span className="text-stone-700 font-semibold">Va’da qilingan narxda sotdimi?</span>
                {[[true, 'Ha'], [false, 'Yo‘q']].map(([v, l]) => (
                  <button key={String(l)} type="button" aria-pressed={priceKept === v} onClick={() => setPriceKept(v as boolean)} className={`min-h-[44px] px-5 rounded-xl border font-bold ${priceKept === v ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-300 text-stone-700'}`}>{l}</button>
                ))}
              </div>
              <textarea value={review} onChange={(e) => setReview(e.target.value)} rows={2} maxLength={500} placeholder="Izoh (ixtiyoriy)" className="w-full border border-stone-300 rounded-2xl px-4 py-3 text-base" />
              <button type="button" onClick={handleConfirmReceived} disabled={dealBusy} className="w-full h-14 bg-emerald-700 text-white font-bold text-lg rounded-2xl disabled:opacity-60">
                {dealDone ? 'Bahoni saqlash' : 'Ha, tovarni oldim'}
              </button>
              {!dealDone && (
                <button type="button" onClick={() => handleCancelDeal(acceptedOffer)} disabled={dealBusy} className="w-full min-h-[44px] text-base text-red-700 underline">
                  Bitim bo‘lmadi, boshqa taklifni tanlayman
                </button>
              )}
            </div>
          )}
          {dealDone && requestItem.buyerRating ? (
            <p className="text-base font-bold text-emerald-900 flex items-center gap-1.5"><Star className="w-5 h-5 fill-amber-400 text-amber-400" /> Siz qo‘ygan baho: {requestItem.buyerRating}/5. Rahmat!</p>
          ) : null}
        </section>
      )}

      {/* Takliflar */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold text-stone-900">
            {isOwner || viewer === 'admin' ? offers.length : offersCount} ta taklif
          </h2>
          <button type="button" onClick={() => fetchData(true)} className="inline-flex items-center gap-2 min-h-[44px] px-2 text-base font-bold text-brand-700">
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>

        {(isOwner || viewer === 'admin') && offers.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4" role="group" aria-label="Saralash">
            {SORTS.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={sortKey === x.key}
                onClick={() => setSortKey(x.key)}
                className={`shrink-0 min-h-[44px] px-4 rounded-full text-sm font-bold border ${sortKey === x.key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-stone-700 border-stone-300'}`}
              >
                {x.label}
              </button>
            ))}
          </div>
        )}

        {offers.length === 0 ? (
          <div className="bg-white rounded-3xl p-6 border border-stone-200 space-y-1.5">
            {!isOwner && viewer !== 'admin' ? (
              <>
                <p className="font-bold text-lg text-stone-900">{offersCount > 0 ? `Bu so‘rovga ${offersCount} ta taklif kelgan` : 'Hozircha taklif yo‘q'}</p>
                <p className="text-base text-stone-600">Takliflarni faqat so‘rov egasi ko‘radi. Bu sizning so‘rovingiz bo‘lsa, sahifani @arzonoling_bot orqali oching.</p>
              </>
            ) : requestItem.status === 'active' ? (
              <>
                <p className="font-bold text-lg text-stone-900">Hozircha taklif yo‘q</p>
                <p className="text-base text-stone-600">Sotuvchi taklif yuborishi bilan Telegram botdan xabar olasiz.</p>
              </>
            ) : (
              <>
                <p className="font-bold text-lg text-stone-900">Bu so‘rovga taklif kelmadi</p>
                <p className="text-base text-stone-600">Tovarni onlayn do‘kondagi narxda olishingiz yoki so‘rovni qayta yuborishingiz mumkin.</p>
              </>
            )}
          </div>
        ) : (
          <>
            {canChoose && (
              <p className="text-base text-stone-600">Sotuvchi nomi va raqami siz taklifni qabul qilgach ochiladi.</p>
            )}
            {shownOffers.map((offer) => {
              const saved = budget - offer.price;
              const isAccepted = acceptedOffer?.id === offer.id;
              const isCancelled = offer.status === 'cancelled';
              const st = offer.sellerStats;
              const name = offer.sellerShopName || `${sellerNumber.get(offer.id)}-sotuvchi`;
              const terms: Array<[string, string]> = [
                ['Kafolat', offer.warrantyMonths != null ? (offer.warrantyMonths > 0 ? `${offer.warrantyMonths} oy` : 'yo‘q') : 'aytilmagan'],
                ['Yetkazish', offer.deliveryDays != null ? (offer.deliveryDays === 0 ? 'bugun' : `${offer.deliveryDays} kunda`) : 'aytilmagan'],
                ['Yetkazish narxi', offer.deliveryPrice != null ? (offer.deliveryPrice === 0 ? 'bepul' : som(offer.deliveryPrice)) : 'aytilmagan'],
                ['Holati', offer.condition === 'new' ? 'yangi' : offer.condition === 'ideal' ? 'ideal' : 'ishlatilgan'],
              ];
              return (
                <article key={offer.id} className={`bg-white rounded-3xl border p-5 space-y-4 ${isAccepted ? 'border-2 border-emerald-500' : isCancelled ? 'border-stone-200 opacity-60' : 'border-stone-200'}`}>
                  <div>
                    <p className="text-3xl font-extrabold text-stone-900 tabular-nums">{som(offer.price)}</p>
                    {budget > 0 && (
                      saved > 0 ? <p className="text-lg font-bold text-emerald-700">{som(saved)} arzon</p>
                        : <p className="text-base text-stone-600">{saved === 0 ? 'Onlayn narx bilan teng' : `Onlayn narxdan ${som(-saved)} qimmat`}</p>
                    )}
                    {offer.installmentMonths && offer.installmentMonthly ? (
                      <p className="text-base text-stone-700 mt-1">yoki {offer.installmentMonths} oyga, oyiga {som(offer.installmentMonthly)}</p>
                    ) : null}
                  </div>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                    {terms.map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-sm text-stone-500">{k}</dt>
                        <dd className="text-base font-bold text-stone-900">{v}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="border-t border-stone-100 pt-4">
                    <p className="text-lg font-bold text-stone-900 flex items-center gap-1.5">
                      {name}
                      {st?.verified && <BadgeCheck className="w-5 h-5 text-emerald-600" aria-label="Tekshirilgan sotuvchi" />}
                    </p>
                    <p className="text-base text-stone-600 flex flex-wrap gap-x-3">
                      <span>{offer.sellerRegion}</span>
                      {st && <span>{st.verified ? 'tekshirilgan' : 'hali tekshirilmagan'}</span>}
                      {st?.rating != null && <span className="inline-flex items-center gap-1"><Star className="w-4 h-4 fill-amber-400 text-amber-400" />{st.rating.toFixed(1)} ({st.ratings})</span>}
                      {st && <span>{st.deals > 0 ? `${st.deals} ta savdo` : 'yangi sotuvchi'}</span>}
                    </p>
                  </div>

                  <div className="space-y-1.5 text-base text-stone-700">
                    <p className="font-semibold text-stone-900">{offer.productName}</p>
                    {(offer.brand || offer.model) && <p>{[offer.brand, offer.model].filter(Boolean).join(', ')}</p>}
                    {offer.exactModel && <p className="font-semibold text-emerald-700 flex items-start gap-1.5"><CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" /> Sotuvchi aynan shu model ekanini tasdiqlagan</p>}
                    {offer.description && <p className="whitespace-pre-line break-words">{offer.description}</p>}
                  </div>
                  {offer.imageUrl && <img src={offer.imageUrl} alt={offer.productName} className="w-full max-h-64 object-contain rounded-2xl bg-stone-50" />}

                  {isCancelled ? (
                    <p className="text-base text-stone-600">Bu taklif bekor qilingan{offer.cancelledBy === 'seller' ? ' (sotuvchi tomonidan)' : ''}.</p>
                  ) : isAccepted ? (
                    <p className="text-base font-bold text-emerald-800">Siz shu taklifni tanlagansiz. {isOwner ? 'Raqam va savdo kodi yuqorida.' : ''}</p>
                  ) : canChoose ? (
                    <button
                      type="button"
                      onClick={() => handleAcceptOffer(offer, name)}
                      disabled={acceptingId === offer.id}
                      className="w-full h-14 bg-emerald-700 active:bg-emerald-800 text-white font-bold text-lg rounded-2xl disabled:opacity-60"
                    >
                      {acceptingId === offer.id ? 'Yuborilmoqda…' : 'Qabul qilaman'}
                    </button>
                  ) : viewer === 'admin' && offer.sellerPhone ? (
                    <p className="text-base text-stone-600">Sotuvchi raqami: {offer.sellerPhone}</p>
                  ) : isOwner ? (
                    <p className="text-base text-stone-600">{acceptedOffer ? 'Boshqa taklif tanlangan.' : 'So‘rov yopilgan.'}</p>
                  ) : null}
                </article>
              );
            })}
          </>
        )}
      </section>

      {requestItem.status === 'active' && (isOwner || viewer === 'admin') && (
        <button
          type="button"
          onClick={handleCloseRequest}
          disabled={isClosing}
          className="w-full min-h-[52px] text-base font-bold text-red-700 border border-red-200 bg-white rounded-2xl disabled:opacity-60"
        >
          {isClosing ? 'Yopilmoqda…' : 'So‘rovni yopish'}
        </button>
      )}
    </div>
  );
}
