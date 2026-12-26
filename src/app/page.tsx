'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { 
  Loader2,
  Search, 
  Camera, 
  BookOpen, 
  Layers, 
  ExternalLink, 
  Heart, 
  Bell, 
  Check, 
  ChevronRight, 
  ChevronLeft,
  X, 
  TrendingUp, 
  TrendingDown, 
  Zap, 
  ShieldCheck, 
  Truck, 
  ShoppingBag, 
  Bot, 
  Sparkles, 
  Send, 
  Filter, 
  ArrowUpDown, 
  Info,
  SlidersHorizontal,
  Store,
  CheckCheck,
  ChevronDown,
  RefreshCw,
  MapPin,
  Scale,
  ClipboardList
} from 'lucide-react';
import { 
  SerpProductItem, 
  PriceInsightData, 
  isDishwareQuery,
  detectCategoryKey
} from '@/lib/serpapi';
import { getStoreBrandConfig } from '@/lib/store-logos';
import CatalogTree from '@/components/catalog/CatalogTree';
import ProductImage from '@/components/product/ProductImage';
import MarketSummary from '@/components/product/MarketSummary';
import { detectBrand } from '@/components/product/brand';
import { SpecsModal, CompareModal, SameModelModal, CheaperRequestModal, StoreLink } from '@/components/product/ProductModals';
import SmartFilters from '@/components/product/SmartFilters';
import { useSmartFilters } from '@/components/product/useSmartFilters';
import CheaperButton from '@/components/product/CheaperButton';
import { factsFromTitle } from '@/lib/title-facts';
import { canAskCheaper } from '@/lib/appliances';
import { groupSameModel, modelKey } from '@/components/product/model-key';
import { getTelegramInitData, telegramHeaders } from '@/lib/seller-client';
import { pushStep, useBackClose, useStepChange } from '@/lib/back-stack';
import { useGoBack } from '@/components/BackNavigation';
import RegionModal from '@/components/RegionModal';
import { isValidDistrict } from '@/lib/districts';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: string;
}

// =========================================================================
// 1:1 MAXPROFIT AUTHENTIC KATALOG KATEGORIYALARI (15 TA ASOSIY GURUHLAR)
// =========================================================================

// OMMABOP MAHSULOTLAR SARALANMASI (KATALOG VIEW UCHUN)

/** Qidiruv natijalari xotirasi: boshqa sahifadan orqaga qaytilganda natijalar qayta qidirilmasdan darhol chiqadi */
const searchCache: Record<string, any> = {};

const ROWS_STEP = 40;

export default function ArzonOlingSearchPage() {
  // 1. Search Query State (Boshlang'ich holatda televizor qidirmaydi, foydalanuvchi yozganini qidiradi)
  const [searchQuery, setSearchQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // 2. Results Data
  const [products, setProducts] = useState<SerpProductItem[]>([]);
  const [priceInsight, setPriceInsight] = useState<PriceInsightData | null>(null);
  const [aiAdvice, setAiAdvice] = useState<string>('');
  const [dynamicChips, setDynamicChips] = useState<string[]>([]);
  // Keng so'rov uchun aniqlashtirish variantlari (brend / o'lcham / byudjet) va so'rovdagi byudjet
  const [clarify, setClarify] = useState<{ question: string; market: string | null; groups: Array<{ id: string; label: string; options: Array<{ label: string; query: string }> }> } | null>(null);
  const [budgetNote, setBudgetNote] = useState<{ max: number; over: boolean } | null>(null);

  // 3. Filters & Sorting
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [sortBy, setSortBy] = useState<'cheap' | 'exp' | 'disc' | 'brand' | 'store'>('cheap');
  const priceOf = (v: string) => parseInt(v.replace(/\D/g, ''), 10) || 0;
  const [correctedQuery, setCorrectedQuery] = useState<string | null>(null);
  const smart = useSmartFilters(products, priceOf(minPrice), priceOf(maxPrice), correctedQuery || activeQuery, budgetNote && !budgetNote.over ? budgetNote.max : 0);
  const [searchFailed, setSearchFailed] = useState(false);
  const [refining, setRefining] = useState(false);
  const [refinedFor, setRefinedFor] = useState('');
  // Qo'shimcha do'konlar (Texnomart, Mediapark, Uzum, Idea...) AI qidiruvi orqali fon rejimida qo'shiladi
  const [extraStatus, setExtraStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [extraFound, setExtraFound] = useState(0);
  const latestQueryRef = useRef('');

  // 4. Modals & Drawers
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [isAlertModalOpen, setIsAlertModalOpen] = useState(false);
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<SerpProductItem | null>(null);

  // 5. Hududiy kontekst & AI yetkazib berish
  const [selectedRegion, setSelectedRegion] = useState<string>('Toshkent shahri');
  // Qidiruv so'rovlari doim eng so'nggi hudud bilan ketadi (sahifa endi ochilganda state hali yangilanmagan bo'ladi)
  const regionRef = useRef('Toshkent shahri');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('');
  const [isRegionModalOpen, setIsRegionModalOpen] = useState(false);
  const [hasSavedRegion, setHasSavedRegion] = useState(false);

  // 6. Modellarni solishtirish (Compare Tray)
  const [compareItems, setCompareItems] = useState<SerpProductItem[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  // 7. Alternativlar Modali (Smart Alternatives)
  const [alternativesProduct, setAlternativesProduct] = useState<SerpProductItem | null>(null);
  const [isAlternativesModalOpen, setIsAlternativesModalOpen] = useState(false);

  // 8. Texnik tasnifi Modali
  const [specsProduct, setSpecsProduct] = useState<SerpProductItem | null>(null);
  const [isSpecsModalOpen, setIsSpecsModalOpen] = useState(false);

  // 8b. Yanada arzonroq olish (Admin / Tadbirkorga so'rov yuborish + Telegram Auto Phone)
  const [cheaperModalProduct, setCheaperModalProduct] = useState<SerpProductItem | null>(null);
  const [sameModelItems, setSameModelItems] = useState<SerpProductItem[] | null>(null);
  const [tgUser, setTgUser] = useState<{ id?: string; firstName?: string; username?: string }>({});
  const [userPhone, setUserPhone] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [isSendingRequest, setIsSendingRequest] = useState(false);
  const [requestSuccessToast, setRequestSuccessToast] = useState('');

  // 9. Interactive States
  const [favorites, setFavorites] = useState<Record<string, SerpProductItem>>({});
  const [isAlertSubscribed, setIsAlertSubscribed] = useState(false);
  const [telegramContact, setTelegramContact] = useState('');
  const [alertSuccessToast, setAlertSuccessToast] = useState(false);

  // 10. AI Chat inside Drawer
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome_arzon_oling',
      role: 'model',
      content: 'Assalomu alaykum! Men "Arzon oling" aqlli xarid maslahatchisiman (Claude AI). Sizga har qanday mahsulot narxlari, texnik taqqoslovlar, yetkazib berish yoki erkin savollaringiz bo‘yicha yordam berishga tayyorman. Qanday savolingiz bor?',
      timestamp: 'Hozir'
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isChatThinking, setIsChatThinking] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const clientCache = useRef<Record<string, any>>(searchCache);

  // Solishtirishga qo'shish / olib tashlash
  const toggleCompare = (item: SerpProductItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setCompareItems(prev => {
      const exists = prev.find(p => p.id === item.id);
      if (exists) {
        return prev.filter(p => p.id !== item.id);
      }
      if (prev.length >= 4) {
        alert("Maksimal 4 ta modelni yonma-yon solishtirish mumkin.");
        return prev;
      }
      return [...prev, item];
    });
  };

  // Texnik tasnif parametrlarini hisoblash
  /**
   * Zaxira parametrlar: FAQAT do'kon bergan haqiqiy ma'lumotlar (o'ylab topilgan qiymatlar yo'q).
   * To'liq parametrlar /api/specs orqali rasmiy brend saytidan olinadi.
   */
  const getProductSpecs = (item: SerpProductItem): Array<{ label: string; value: string }> => {
    const rows = factsFromTitle(item.title, item.category);
    const loose: string[] = [];
    for (const spec of item.keySpecs || []) {
      const [k, ...rest] = String(spec).split(':');
      if (rest.length) { if (!rows.some((r) => r.label === k.trim())) rows.push({ label: k.trim(), value: rest.join(':').trim() }); }
      else if (String(spec).trim()) loose.push(String(spec).trim());
    }
    if (loose.length) rows.push({ label: 'Asosiy xususiyatlar', value: loose.join(', ') });
    if (item.brand && !rows.some((r) => r.label === 'Brend')) rows.push({ label: 'Brend', value: item.brand });
    if (item.warranty) rows.push({ label: 'Kafolat', value: item.warranty });
    if (item.installment) rows.push({ label: 'Muddatli to‘lov', value: item.installment });
    if (item.deliveryInfo) rows.push({ label: 'Yetkazib berish', value: item.deliveryInfo });
    return rows;
  };

  const getProductAlternatives = (targetItem: SerpProductItem) => {
    // Faqat haqiqiy qidiruv natijalari — o'ylab topilgan mahsulot/narx ko'rsatilmaydi
    // Aynan shu model boshqa do'konlarda emas, balki boshqa modellar (har modeldan eng arzoni)
    const targetKey = modelKey(targetItem.title);
    const seen = new Set<string>();
    return products.filter((p) => {
      if (p.id === targetItem.id) return false;
      const k = modelKey(p.title) || p.title.toLowerCase();
      if ((targetKey && k === targetKey) || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 4);
  };

  // Load favorites from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('mp_favorites');
      if (saved) {
        setFavorites(JSON.parse(saved));
      }
    } catch {}
  }, []);

  const saveFavorites = (updated: Record<string, SerpProductItem>) => {
    setFavorites(updated);
    try {
      localStorage.setItem('mp_favorites', JSON.stringify(updated));
    } catch {}
  };

  const toggleFavorite = (item: SerpProductItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const updated = { ...favorites };
    if (updated[item.id]) {
      delete updated[item.id];
    } else {
      updated[item.id] = item;
    }
    saveFavorites(updated);
  };

  // Perform Search
  const loadExtraStores = async (q: string, cacheKey: string, appliance?: string | null) => {
    const cached = clientCache.current[cacheKey];
    if (cached?.extra_done) {
      setExtraStatus('done');
      return;
    }
    setExtraStatus('loading');
    setExtraFound(0);
    try {
      const res = await fetch('/api/search/more', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, region: regionRef.current || undefined, appliance: appliance || undefined }),
      });
      const data = await res.json().catch(() => null);
      const extra: SerpProductItem[] = Array.isArray(data?.items) ? data.items : [];
      const merge = (base: SerpProductItem[]) => {
        const seen = new Set(base.map((p) => `${p.source.toLowerCase()}|${p.title.toLowerCase()}`));
        return [...base, ...extra.filter((p) => !seen.has(`${p.source.toLowerCase()}|${p.title.toLowerCase()}`))];
      };
      if (clientCache.current[cacheKey]) {
        clientCache.current[cacheKey].products = merge(clientCache.current[cacheKey].products);
        clientCache.current[cacheKey].extra_done = true;
      }
      if (latestQueryRef.current === cacheKey) {
        setProducts((prev) => {
          const merged = merge(prev);
          setExtraFound(merged.length - prev.length);
          return merged;
        });
      }
      // Byudjetga mos taklif endi topildi: "topilmadi" yozuvi olib tashlanadi
      if (extra.length > 0) {
        if (clientCache.current[cacheKey]?.budget_note?.over) clientCache.current[cacheKey].budget_note = null;
        if (latestQueryRef.current === cacheKey) setBudgetNote((n) => (n?.over ? null : n));
      }
      if (latestQueryRef.current === cacheKey) setExtraStatus(res.ok ? 'done' : 'idle');
    } catch {
      // Qo'shimcha manbalar ixtiyoriy: xato asosiy natijalarga ta'sir qilmaydi, holat qatori yashiriladi
      if (latestQueryRef.current === cacheKey) setExtraStatus('idle');
    }
  };

  const executeSearch = async (queryToSearch: string, opts: { fromHistory?: boolean } = {}) => {
    const q = queryToSearch.trim();
    if (!q) return;

    // Har bir qidiruv — alohida qadam: «Orqaga» avvalgi qidiruvga qaytaradi
    if (!opts.fromHistory && q !== activeQuery) {
      pushStep(`/?q=${encodeURIComponent(q)}`);
      window.scrollTo({ top: 0 });
    }

    setActiveQuery(q);
    // Yangi qidiruv — oldingi filtr va natijalar tozalanadi (eski tovarlar yangi so'z ostida ko'rinib qolmasin)
    smart.reset();
    setMinPrice('');
    setMaxPrice('');
    setProducts([]);
    setAiAdvice('');
    setPriceInsight(null);
    setDynamicChips([]);
    setCorrectedQuery(null);
    setSearchFailed(false);

    // Ultra-fast client-side cache hit (0ms instant response)
    const cacheKey = `${q.toLowerCase()}__${regionRef.current || ''}`;
    latestQueryRef.current = cacheKey;
    setExtraStatus('idle');
    setExtraFound(0);
    if (clientCache.current[cacheKey]) {
      const cached = clientCache.current[cacheKey];
      setProducts(cached.products);
      if (cached.price_insight) setPriceInsight(cached.price_insight);
      setAiAdvice(cached.ai_advice);
      if (cached.dynamic_chips) setDynamicChips(cached.dynamic_chips);
      setCorrectedQuery(cached.corrected_query || null);
      setClarify(cached.clarify || null);
      setBudgetNote(cached.budget_note || null);
      setIsLoading(false);
      void loadExtraStores(cached.corrected_query || q, cacheKey, cached.appliance_key);
      return;
    }

    setIsLoading(true);
    setClarify(null);
    setBudgetNote(null);

    try {
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: q, turn_count: 2, region: regionRef.current || undefined, defer_analysis: true })
      });

      if (res.ok) {
        const data = await res.json();
        // Shu orada boshqa narsa qidirilgan bo'lsa, kechikkan javob ekranga chiqmaydi
        if (latestQueryRef.current !== cacheKey) return;
        setCorrectedQuery(data.corrected_query || null);
        const prods: SerpProductItem[] = data.products || data.data?.products || [];
        setProducts(prods);

        // Price Insight
        let computedPi = data.price_insight || data.data?.price_insight;
        if (!computedPi && prods.length > 0) {
          const priced = prods.map(p => p.priceNumber || 0).filter(n => n > 0);
          if (priced.length > 0) {
            const minP = Math.min(...priced);
            const maxP = Math.max(...priced);
            const storeCount = new Set(prods.map(p => p.source)).size;
            computedPi = {
              level: '📈 Narxlar solishtirildi',
              sub: '· bugungi takliflar',
              chart_points: [],
              facts: [
                { label: 'Bugungi eng arzon narx', value: `${minP.toLocaleString('uz-UZ')} so'm` },
                { label: 'Narx oralig‘i', value: `${(minP / 1e6).toFixed(1)} mln – ${(maxP / 1e6).toFixed(1)} mln` },
                { label: 'Takliflar', value: `${prods.length} ta (${storeCount} ta do‘kon)` }
              ],
              note: 'Narxlar do‘konlar saytlaridan olindi. Kafolat va yetkazib berish shartlarini do‘kondan aniqlang.'
            };
          }
        }
        if (computedPi) setPriceInsight(computedPi);

        // AI Advice
        const advice = data.ai_reply || data.message || '';
        setAiAdvice(advice);
        const chips = Array.isArray(data.dynamic_chips) ? data.dynamic_chips : [];
        setDynamicChips(chips);
        const clarifyData = data.clarify && Array.isArray(data.clarify.groups) && data.clarify.groups.length > 0 ? data.clarify : null;
        setClarify(clarifyData);
        const budgetInfo = data.budget_max ? { max: Number(data.budget_max), over: data.over_budget === true } : null;
        setBudgetNote(budgetInfo);

        // Save in client cache for sub-millisecond reuse
        clientCache.current[cacheKey] = {
          products: prods,
          price_insight: computedPi,
          ai_advice: advice,
          dynamic_chips: chips,
          corrected_query: data.corrected_query || null,
          appliance_key: data.appliance_key || null,
          clarify: clarifyData,
          budget_note: budgetInfo
        };
        void loadExtraStores(data.corrected_query || q, cacheKey, data.appliance_key);

        // AI xulosasi alohida so'raladi: takliflar darhol ko'rinadi, xulosa 1-3 soniyadan keyin yangilanadi
        if (data.analysis_pending && prods.length > 0) {
          void (async () => {
            try {
              const sres = await fetch('/api/ai/summary', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  query: data.corrected_query || q,
                  understood: data.understood || null,
                  alternatives: data.alternatives === true,
                  products: prods.slice(0, 30).map(p => ({ title: p.title, source: p.source, priceNumber: p.priceNumber, warranty: p.warranty })),
                }),
              });
              if (!sres.ok) return;
              const sdata = await sres.json();
              const text = typeof sdata?.text === 'string' ? sdata.text.trim() : '';
              if (!text) return;
              if (clientCache.current[cacheKey]) clientCache.current[cacheKey].ai_advice = text;
              if (latestQueryRef.current !== cacheKey) return;
              setAiAdvice(text);
              setChatMessages(prev => prev.map(m => (m.id === 'init_advisor' ? { ...m, content: text } : m)));
            } catch {
              /* xulosa kelmasa, faktik qisqa xulosa ko'rinib turaveradi */
            }
          })();
        }

        // Initialize Chat Message
        setChatMessages([
          {
            id: 'init_advisor',
            role: 'model',
            content: advice || `"${q}" bo‘yicha O‘zbekiston rasmiy do‘konlaridan narxlar taqqoslandi. Eng arzon variant va muddatli to‘lov shartlari ko‘rsatilgan. Sizga tanlashda yana nima bo‘yicha yordam beray?`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);
      } else if (latestQueryRef.current === cacheKey) setSearchFailed(true);
    } catch (err) {
      console.error('Search error:', err);
      if (latestQueryRef.current === cacheKey) setSearchFailed(true);
    } finally {
      if (latestQueryRef.current === cacheKey) setIsLoading(false);
    }
  };

  /** Tanlangan filtrlarni joriy so'rovga QO'SHIB do'konlardan yana qidiradi; topilganlar shu ro'yxatga qo'shiladi */
  const searchMoreWithFilters = async () => {
    const cacheKey = latestQueryRef.current;
    const base = correctedQuery || activeQuery;
    setRefining(true);
    try {
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `${base} ${smart.terms}`.trim(), turn_count: 2, region: regionRef.current || undefined, defer_analysis: true }),
      });
      const data = res.ok ? await res.json() : null;
      const extra: SerpProductItem[] = data?.products || [];
      if (latestQueryRef.current !== cacheKey) return;
      const key = (p: SerpProductItem) => `${p.source.toLowerCase()}|${p.title.toLowerCase()}`;
      setProducts((prev) => {
        const seen = new Set(prev.map(key));
        const merged = [...prev, ...extra.filter((p) => !seen.has(key(p)))];
        if (cacheKey && clientCache.current[cacheKey]) clientCache.current[cacheKey].products = merged;
        return merged;
      });
      setRefinedFor(JSON.stringify(smart.selected));
    } catch {
      /* mavjud natijalar o'z joyida qoladi */
    } finally {
      setRefining(false);
    }
  };

  /** Katalogga (bosh ko'rinishga) o'tish — bu ham alohida qadam */
  const openCatalog = () => {
    if (activeQuery) pushStep('/');
    latestQueryRef.current = '';
    setActiveQuery('');
    setSearchQuery('');
    window.scrollTo({ top: 0 });
  };

  // «Orqaga» bosilganda qidiruv holati manzildan tiklanadi
  useStepChange(() => {
    const q = (new URLSearchParams(window.location.search).get('q') || '').trim();
    if (window.location.pathname !== '/' || q === activeQuery) return;
    setSearchQuery(q);
    if (q) {
      executeSearch(q, { fromHistory: true });
    } else {
      latestQueryRef.current = '';
      setActiveQuery('');
    }
  });
  const goBackStep = useGoBack();

  // Ochiq oynalar: «Orqaga» avval eng ustidagi oynani yopadi
  useBackClose(isAiDrawerOpen, () => setIsAiDrawerOpen(false));
  useBackClose(isFavoritesOpen, () => setIsFavoritesOpen(false));
  useBackClose(isPhotoModalOpen, () => setIsPhotoModalOpen(false));
  useBackClose(isAlertModalOpen, () => setIsAlertModalOpen(false));
  useBackClose(selectedProduct !== null, () => setSelectedProduct(null));
  useBackClose(isCompareModalOpen && compareItems.length > 0, () => setIsCompareModalOpen(false));
  useBackClose(sameModelItems !== null, () => setSameModelItems(null));
  useBackClose(isAlternativesModalOpen, () => setIsAlternativesModalOpen(false));
  useBackClose(isSpecsModalOpen, () => setIsSpecsModalOpen(false));
  useBackClose(cheaperModalProduct !== null, () => setCheaperModalProduct(null));

  // Boshlang'ich yuklash: manzildagi qidiruv, saqlangan hudud, Telegram profili
  useEffect(() => {
    try { regionRef.current = localStorage.getItem('iqtisodchi_user_region') || regionRef.current; } catch {}
    const urlQ = (new URLSearchParams(window.location.search).get('q') || '').trim();
    if (urlQ) {
      setSearchQuery(urlQ);
      executeSearch(urlQ, { fromHistory: true });
    }

    let cancelled = false;
    (async () => {
      const read = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
      const savedPhone = read('iqtisodchi_user_phone');
      if (savedPhone) setUserPhone(savedPhone);
      let region = read('iqtisodchi_user_region');
      let district = read('iqtisodchi_user_district');
      const apply = () => {
        if (!region) return;
        if (!isValidDistrict(region, district)) district = '';
        regionRef.current = region;
        setSelectedRegion(region);
        setSelectedDistrict(district);
        setHasSavedRegion(true);
      };
      apply();

      // Telegram skripti sahifadan keyin yuklanishi mumkin: qisqa muddat kutamiz
      for (let i = 0; i < 8 && !getTelegramInitData(); i++) await new Promise((r) => setTimeout(r, 150));
      if (cancelled) return;
      const u = getTelegramInitData() ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : null;
      if (u?.id) {
        setTgUser({
          id: String(u.id),
          firstName: [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Mijoz',
          username: u.username || '',
        });
        const d = await fetch('/api/user/contact', { headers: telegramHeaders() }).then((r) => r.json()).catch(() => null);
        if (cancelled) return;
        if (d?.phone) {
          setUserPhone(d.phone);
          try { localStorage.setItem('iqtisodchi_user_phone', d.phone); } catch {}
        }
        if (d?.region && (d.district || d.region !== region)) {
          region = d.region;
          district = d.district || '';
          try {
            localStorage.setItem('iqtisodchi_user_region', region);
            localStorage.setItem('iqtisodchi_user_district', district);
          } catch {}
          apply();
        }
      }
      // Hudud yoki tuman hali tanlanmagan bo'lsa so'raymiz (avval faqat viloyat tanlaganlardan ham)
      if (!region || !district) setIsRegionModalOpen(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectRegion = (region: string, district: string) => {
    regionRef.current = region;
    setSelectedRegion(region);
    setSelectedDistrict(district);
    setHasSavedRegion(true);
    setIsRegionModalOpen(false);
    try {
      localStorage.setItem('iqtisodchi_user_region', region);
      localStorage.setItem('iqtisodchi_user_district', district);
    } catch {}
    if (getTelegramInitData()) {
      fetch('/api/user/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
        body: JSON.stringify({ region, district }),
      }).catch(() => {});
    }
  };

  // Form submit handler (foydalanuvchi yozgan narsani qidiradi)
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchQuery.trim();
    if (clean) {
      executeSearch(clean);
    } else {
      openCatalog();
    }
  };

  // Chat message send inside AI drawer (Erkin kuchli GPT-4o-mini Maslahatchi)
  const handleSendChatMessage = async (presetText?: string | React.MouseEvent) => {
    const textToSend = (typeof presetText === 'string' ? presetText : chatInput).trim();
    if (!textToSend || isChatThinking) return;

    if (typeof presetText !== 'string') setChatInput('');
    const newMsg: ChatMessage = {
      id: 'user_' + Date.now(),
      role: 'user',
      content: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatMessages(prev => [...prev, newMsg]);
    setIsChatThinking(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: textToSend,
          history: chatMessages,
          region: selectedRegion,
          activeQuery: activeQuery,
          // Ekrandagi takliflar: maslahatchi aynan foydalanuvchi ko'rib turgan narxlar bilan ishlaydi
          found: displayedProducts.slice(0, 20).map((p) => ({ title: p.title, price: p.priceNumber, store: p.source, url: p.directUrl || p.link }))
        })
      });

      if (res.ok) {
        const data = await res.json();
        const reply = data.reply || data.ai_reply || data.message || 'Sizga eng mos do‘kon narxlarini tanlashda yordam berishdan mamnunman!';
        setChatMessages(prev => [
          ...prev,
          {
            id: 'bot_' + Date.now(),
            role: 'model',
            content: reply,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);
      } else {
        throw new Error('Chat API returned error');
      }
    } catch {
      setChatMessages(prev => [
        ...prev,
        {
          id: 'bot_err_' + Date.now(),
          role: 'model',
          content: 'Kechirasiz, javob olishda vaqtinchalik uzilish yuz berdi. Iltimos yana bir bor yozib ko‘ring.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setIsChatThinking(false);
    }
  };

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, isChatThinking]);

  // Filtered & Sorted Products
  const displayedProducts = useMemo(() => {
    const list = [...smart.filtered];

    // Sort
    if (sortBy === 'cheap') {
      list.sort((a, b) => (a.priceNumber || 0) - (b.priceNumber || 0));
    } else if (sortBy === 'exp') {
      list.sort((a, b) => (b.priceNumber || 0) - (a.priceNumber || 0));
    } else if (sortBy === 'disc') {
      list.sort((a, b) => (b.discount || 0) - (a.discount || 0));
    } else if (sortBy === 'brand') {
      list.sort((a, b) => detectBrand(a.title).localeCompare(detectBrand(b.title)) || (a.priceNumber || 0) - (b.priceNumber || 0));
    } else if (sortBy === 'store') {
      list.sort((a, b) => a.source.localeCompare(b.source) || (a.priceNumber || 0) - (b.priceNumber || 0));
    }

    return list;
  }, [smart.filtered, sortBy]);

  // Filtr butun bazadan yuzlab taklif topishi mumkin: ro'yxat bo'lib-bo'lib ko'rsatiladi
  const [rowLimit, setRowLimit] = useState(ROWS_STEP);
  useEffect(() => { setRowLimit(ROWS_STEP); }, [activeQuery, smart.selected, sortBy, minPrice, maxPrice]);

  // Eng arzon taklif joriy filtrlar ichidan olinadi
  const cheapest = useMemo(
    () => {
      const min = (list: SerpProductItem[]) => list.reduce<SerpProductItem | null>((best, p) => (p.priceNumber && (!best || p.priceNumber < (best.priceNumber || Infinity)) ? p : best), null);
      // Texnikada nomida model ko'rsatilmagan e'lon «eng arzon» deb e'lon qilinmaydi: aynan nima sotilayotgani noma'lum
      return min(smart.filtered.filter((p) => !canAskCheaper(p) || /\d/.test(p.title))) || min(smart.filtered);
    },
    [smart.filtered]
  );

  // Subscribe to Telegram alert
  // Bir xil model turli do'konlarda bo'lsa — yonma-yon ko'rish uchun guruhlar
  const sameModelGroups = useMemo(() => groupSameModel(products), [products]);

  const pickSingle = (id: 'brand' | 'store', value: string) =>
    smart.setSelected((cur) => {
      const next = { ...cur };
      if (value === 'all') delete next[id]; else next[id] = [value];
      return next;
    });

  const handleAlertSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!telegramContact.trim()) return;
    setIsAlertSubscribed(true);
    setIsAlertModalOpen(false);
    setAlertSuccessToast(true);
    setTimeout(() => setAlertSuccessToast(false), 4000);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FC] text-[#0F172A]">
      
      {/* =========================================================================
          1. ARZON OLING HEADER (RESPONSIVE & PROMINENT SEARCH)
          ========================================================================= */}
      <header className="mp-header">
        <div className="container">
          {/* DESKTOP VIEW (lg:flex) */}
          <div className="hidden lg:flex items-center justify-between gap-3 w-full">
            {/* Logo */}
            <button 
              type="button"
              onClick={openCatalog}
              className="mp-logo bg-transparent border-0 p-0 text-left cursor-pointer shrink-0" 
              aria-label="Arzon oling"
            >
              <img src="/logo-mark.png" alt="" width={40} height={40} className="w-10 h-10 object-contain shrink-0" />
              <div className="flex flex-col">
                <span className="font-extrabold text-[19px] tracking-tight text-[#0F172A] leading-none">
                  Arzon <span className="text-[#0EA5E9]">oling</span>
                </span>
                <span className="hidden 2xl:block text-xs uppercase tracking-wider font-bold text-[#64748B]">
                  arzon narxda xarid qiling
                </span>
              </div>
            </button>

            {/* Hudud Tanlash Button */}
            <button 
              type="button" 
              onClick={() => setIsRegionModalOpen(true)}
              className="mp-navlink text-[#475569] hover:text-[#6366F1] font-bold cursor-pointer shrink-0"
              title="Yetkazib berish hududini o‘zgartirish"
            >
              <MapPin className="w-4 h-4 text-[#6366F1]" />
              <span className="text-left leading-tight">
                {hasSavedRegion ? selectedRegion : 'Hududni tanlang'}
                {selectedDistrict && <span className="block text-xs font-semibold text-[#64748B]">{selectedDistrict}</span>}
              </span>
              <ChevronDown className="w-3 h-3 text-[#94A3B8]" />
            </button>

            {/* Desktop Search Form (ASOSIY KATTA KOMPONENT) */}
            <form className="mp-header-search flex-1 min-w-0 max-w-[560px] flex items-center gap-2" onSubmit={handleSearchSubmit}>
              <div className="search-box flex-1 min-w-0 shadow-sm hover:shadow-md transition">
                <span className="text-[#64748B]">
                  <Search className="w-4 h-4 text-[#6366F1]" />
                </span>
                <input 
                  type="text" 
                  name="q" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mahsulot qidirish... (masalan: iPhone 15, televizor, muzlatgich)" 
                  autoComplete="off"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-[#94A3B8] hover:text-[#0F172A] p-1 text-xs"
                    title="Tozalash"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button 
                  type="button" 
                  onClick={() => setIsPhotoModalOpen(true)}
                  className="btn-photo" 
                  aria-label="Foto orqali qidirish" 
                  title="Foto orqali qidirish"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center px-4 h-[42px] rounded-full bg-[#6366F1] hover:bg-[#4F46E5] text-white font-bold text-sm shadow-sm transition active:scale-95 cursor-pointer shrink-0"
              >
                Qidirish
              </button>
            </form>

            {/* Desktop Right Header Navigation */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsFavoritesOpen(true)}
                className="relative p-2 text-[#64748B] hover:text-[#0F172A] rounded-xl hover:bg-[#EEF0FF] transition cursor-pointer"
                title="Sevimlilar"
              >
                <Heart className={`w-5 h-5 ${Object.keys(favorites).length > 0 ? 'text-rose-500 fill-rose-500' : ''}`} />
                {Object.keys(favorites).length > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-xs font-bold flex items-center justify-center">
                    {Object.keys(favorites).length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsAiDrawerOpen(true)}
                title="AI Maslahatchi"
                aria-label="AI Maslahatchi"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white text-xs font-bold shadow-md shadow-indigo-500/25 hover:shadow-indigo-500/40 transition active:scale-95 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                <span className="hidden 2xl:inline">AI Maslahatchi</span>
              </button>

              <Link
                href="/my-requests"
                aria-label="So‘rovlarim"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#334155] hover:text-[#6366F1] border border-[#E7E9F2] rounded-xl hover:bg-white transition"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">So‘rovlarim</span>
              </Link>

              <Link
                href="/seller/dashboard"
                aria-label="Sotuvchi"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#334155] hover:text-[#6366F1] border border-[#E7E9F2] rounded-xl hover:bg-white transition"
              >
                <Store className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Sotuvchi</span>
              </Link>
            </div>
          </div>

          {/* MOBILE & TELEGRAM MINI APP VIEW (< lg) - HECH QACHON SIG'MAY QOLMAYDI */}
          <div className="lg:hidden flex flex-col w-full gap-2 py-1">
            {/* Top Bar: Logo + Compact Action Buttons */}
            <div className="flex items-center justify-between w-full">
              {/* Logo */}
              <button 
                type="button"
                onClick={openCatalog}
                className="flex items-center gap-1.5 bg-transparent border-0 p-0 text-left cursor-pointer" 
                aria-label="Arzon oling"
              >
                <img src="/logo-mark.png" alt="" width={40} height={40} className="w-8 h-8 object-contain shrink-0" />
                <span className="font-extrabold text-[20px] whitespace-nowrap tracking-tight text-[#0F172A] leading-none">
                  Arzon <span className="text-[#0EA5E9]">oling</span>
                </span>
              </button>

              {/* Mobile Actions: Katalog, Hudud, AI, Sevimlilar */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsAiDrawerOpen(true)}
                  className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-xs"
                  title="AI Maslahatchi"
                >
                  <Sparkles className="w-5 h-5" />
                </button>

                <Link
                  href="/my-requests"
                  className="w-10 h-10 shrink-0 flex items-center justify-center text-[#475569] rounded-xl bg-white border border-[#E7E9F2]"
                  title="So‘rovlarim"
                  aria-label="So‘rovlarim"
                >
                  <ClipboardList className="w-5 h-5" />
                </Link>

                <button
                  type="button"
                  onClick={() => setIsFavoritesOpen(true)}
                  className="relative w-10 h-10 shrink-0 flex items-center justify-center text-[#475569] rounded-xl bg-white border border-[#E7E9F2]"
                  title="Sevimlilar"
                >
                  <Heart className={`w-5 h-5 ${Object.keys(favorites).length > 0 ? 'text-rose-500 fill-rose-500' : ''}`} />
                  {Object.keys(favorites).length > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-xs font-bold flex items-center justify-center">
                      {Object.keys(favorites).length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: 100% Full Width Hero Search Bar on Mobile */}
            <form className="flex items-center gap-1.5 w-full" onSubmit={handleSearchSubmit}>
              <div className="search-box flex-1 min-w-0 w-full !max-w-none !m-0 !py-1.5 !px-3 shadow-xs">
                <span className="text-[#64748B]">
                  <Search className="w-4 h-4 text-[#6366F1]" />
                </span>
                <input 
                  type="text" 
                  name="q" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mahsulot qidirish... " 
                  autoComplete="off"
                  className="!text-base"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-[#94A3B8] hover:text-[#0F172A] p-0.5 text-xs"
                    title="Tozalash"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
                <button 
                  type="button" 
                  onClick={() => setIsPhotoModalOpen(true)}
                  className="btn-photo !w-9 !h-9" 
                  aria-label="Foto orqali qidirish" 
                  title="Foto orqali qidirish"
                >
                  <Camera className="w-5 h-5" />
                </button>
              </div>
              <button
                type="submit"
                aria-label="Qidirish"
                className="w-12 h-12 flex items-center justify-center rounded-full bg-[#4F46E5] text-white shrink-0"
              >
                <Search className="w-5 h-5" />
              </button>
            </form>

            {/* Hudud: viloyat va tuman to'liq ko'rinadi */}
            <button
              type="button"
              onClick={() => setIsRegionModalOpen(true)}
              className="flex items-center gap-1.5 min-h-[36px] w-full text-left text-sm font-semibold text-[#334155]"
            >
              <MapPin className="w-4 h-4 text-[#4F46E5] shrink-0" />
              <span className="truncate">{hasSavedRegion ? [selectedRegion, selectedDistrict].filter(Boolean).join(', ') : 'Hududingizni tanlang'}</span>
              <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* Alert toast notification */}
      {alertSuccessToast && (
        <div className="fixed top-20 right-6 z-50 bg-[#16A34A] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm font-bold animate-fade-in">
          <Check className="w-5 h-5" />
          <span>Telegram orqali narx tushishi bildirishnomasi yoqildi!</span>
        </div>
      )}

      {/* =========================================================================
          2. MAIN CONTENT: KATALOG (if !activeQuery) OR RESULTS (if activeQuery)
          ========================================================================= */}
      <main className="flex-1">
        {/* =====================================================================
            A. KATALOG VIEW (MaxProfit 1:1 ko'rinishi) - activeQuery bo'lmaganda
            ===================================================================== */}
        {!activeQuery && (
          <div className="max-w-[1320px] mx-auto px-4 py-8">
            {/* Breadcrumb */}
            <div className="text-xs font-semibold text-[#64748B] mb-2 flex items-center gap-1.5">
              <span>Arzon oling</span>
              <ChevronRight className="w-3 h-3 text-[#94A3B8]" />
              <span className="text-[#0F172A] font-bold">Katalog</span>
            </div>

            {/* Title & Description */}
            <h1 className="text-3xl font-extrabold text-[#0F172A] tracking-tight">Katalog</h1>
            <p className="text-sm text-[#64748B] mt-1.5 font-medium">
              Toifani tanlang yoki mahsulot nomini yozing: O‘zbekiston do‘konlaridagi narxlar, xususiyatlar va solishtirish bir joyda.
            </p>

            {/* Asosiy Qidiruv Markazi (Hero Search Engine - Asosiy Katta Komponent) */}
            <div className="mt-5 mb-8 bg-gradient-to-br from-white via-[#F8F9FE] to-[#EFF2FE] border-2 border-[#6366F1]/25 rounded-3xl p-4 sm:p-7 shadow-lg shadow-indigo-500/5">
              <div className="max-w-5xl mx-auto">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-[#4338CA] text-xs font-bold">
                    <Sparkles className="w-3.5 h-3.5 text-[#6366F1]" />
                    <span>Aqlli Qidiruv va Rasmiy Do‘konlar Tahlili</span>
                  </div>
                  <span className="text-xs font-semibold text-[#64748B]">
                    📍 {hasSavedRegion ? selectedRegion : 'Hudud tanlanmagan'}{selectedDistrict ? `, ${selectedDistrict}` : ''}
                  </span>
                </div>
                
                {/* Big Search Bar */}
                <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row items-center gap-2">
                  <div className="relative flex-1 w-full flex items-center bg-white rounded-2xl border-2 border-[#DDE2FB] focus-within:border-[#6366F1] focus-within:ring-4 focus-within:ring-[#6366F1]/15 transition-all shadow-sm px-3.5 py-3">
                    <Search className="w-5 h-5 text-[#6366F1] shrink-0 mr-2.5" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Qanday mahsulot qidiryapsiz? (iPhone 15, inverter konditsioner, 55 TV...)"
                      className="w-full bg-transparent border-0 outline-none text-sm sm:text-base text-[#0F172A] placeholder:text-[#94A3B8] font-medium"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="p-1 text-[#94A3B8] hover:text-[#0F172A] mr-1"
                        title="Tozalash"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsPhotoModalOpen(true)}
                      className="p-1.5 text-[#6366F1] hover:bg-indigo-50 rounded-xl transition"
                      title="Foto orqali qidirish"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#6366F1] to-[#4F46E5] text-white font-extrabold text-sm sm:text-base shadow-md shadow-indigo-500/25 hover:shadow-indigo-500/40 hover:scale-[1.01] active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    Qidirish
                  </button>
                </form>

                {/* Popular Search Suggestions */}
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-[#94A3B8] uppercase tracking-wider mr-1">Tavsiya:</span>
                  {['iPhone 15 128GB', 'Inverter konditsioner', 'Samsung 55" UHD', 'MacBook Air M2', 'PlayStation 5', 'Shivaki muzlatgich'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setSearchQuery(tag);
                        executeSearch(tag);
                      }}
                      className="px-2.5 py-1 rounded-xl bg-white hover:bg-indigo-50 border border-[#E7E9F2] hover:border-[#6366F1] text-xs font-semibold text-[#475569] hover:text-[#4338CA] transition cursor-pointer shadow-2xs"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Xaridor kabineti: yuborilgan so'rovlar va ularga kelgan takliflar */}
            <Link
              href="/my-requests"
              className="mt-4 flex items-center gap-3 bg-white border border-[#E7E9F2] hover:border-[#6366F1] rounded-2xl px-4 py-3.5 transition"
            >
              <span className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#4F46E5] flex items-center justify-center shrink-0">
                <ClipboardList className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-extrabold text-[#0F172A]">So‘rovlarim</span>
                <span className="block text-xs text-[#64748B]">Yuborgan so‘rovlaringiz va sotuvchilar takliflari</span>
              </span>
              <ChevronRight className="w-5 h-5 text-[#94A3B8] shrink-0" />
            </Link>

            {/* Tartibli katalog: guruh → toifa → brend */}
            <CatalogTree onSearch={(q) => { setSearchQuery(q); executeSearch(q); }} />

          </div>
        )}

        {/* =====================================================================
            B. SEARCH RESULTS VIEW (Foydalanuvchi qidirganida ko'rinadi)
            ===================================================================== */}
        {activeQuery && (
          <div className="results-wrap">
            {/* Back to Catalog Breadcrumb */}
            <div className="pt-3 mb-1 flex items-center gap-2 text-sm font-semibold text-[#64748B]">
              <button
                type="button"
                onClick={goBackStep}
                className="min-h-[44px] pl-2.5 pr-4 rounded-xl bg-white border border-[#E2E5F0] text-[#334155] font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
                <span>Orqaga</span>
              </button>
              <button type="button" onClick={openCatalog} className="min-h-[44px] px-1 hover:text-[#4F46E5] cursor-pointer">
                Katalog
              </button>
              <span>/</span>
              <span className="text-[#0F172A] font-bold truncate max-w-[200px] sm:max-w-none">&ldquo;{activeQuery}&rdquo;</span>
            </div>

            {/* Results Head */}
            <div className="results-head flex flex-wrap items-center justify-between gap-2">
              <h2>
                {isLoading ? 'Qidirilmoqda' : <>Natijalar: <span>{products.length} ta tekshirilgan taklif</span></>} — &ldquo;{correctedQuery || activeQuery}&rdquo;
              </h2>

              {/* Quick Category / Dynamic Chips */}
              {dynamicChips.length > 0 && !smart.type && (
                <div className="flex flex-wrap gap-1.5">
                  {dynamicChips.slice(0, 4).map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        // Tavsiya joriy so'rovni toraytiradi: yolg'iz o'zi qidirilmaydi
                        const next = `${correctedQuery || activeQuery} ${chip}`;
                        setSearchQuery(next);
                        executeSearch(next);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-[#E7E9F2] text-[#475569] hover:text-[#6366F1] hover:border-[#6366F1] transition cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {correctedQuery && !isLoading && (
              <p className="mb-3 text-sm text-[#475569]">
                &ldquo;{activeQuery}&rdquo; so‘zi <b className="text-[#0F172A]">&ldquo;{correctedQuery}&rdquo;</b> deb tushunildi.
              </p>
            )}

            {/* Loading Indicator */}
            {isLoading && (
              <div className="my-6 p-6 rounded-2xl bg-white border border-[#E7E9F2] shadow-sm flex items-center justify-center gap-3">
                <div className="w-5 h-5 border-2 border-[#6366F1] border-t-transparent rounded-full animate-spin"></div>
                <span className="text-sm font-bold text-[#6366F1]">O‘zbekiston rasmiy do‘konlaridan narxlar saralanmoqda...</span>
              </div>
            )}

            {/* Aniqlashtirish: keng so'rovda brend / o'lcham / byudjet — bosilsa qidiruv shu variant bilan qayta bajariladi */}
            {clarify && !isLoading && Object.keys(smart.selected).length === 0 && (
              <div className="my-3 rounded-2xl bg-white border border-[#DDE2FB] p-3.5 sm:p-4 space-y-3">
                <div>
                  <div className="text-base font-extrabold text-[#0F172A]">{clarify.question}</div>
                  {clarify.market && <div className="text-sm text-[#64748B] mt-0.5">{clarify.market}</div>}
                </div>
                {clarify.groups.map((g) => (
                  <div key={g.id} className="space-y-1.5">
                    <div className="text-sm font-bold text-[#64748B]">{g.label}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {g.options.map((o) => (
                        <button
                          key={o.query}
                          type="button"
                          onClick={() => {
                            setSearchQuery(o.query);
                            executeSearch(o.query);
                            window.scrollTo({ top: 0 });
                          }}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F7F8FC] hover:bg-[#EEF0FF] border border-[#E7E9F2] hover:border-[#6366F1] text-sm font-bold text-[#334155] hover:text-[#4338CA] transition cursor-pointer"
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {budgetNote && !isLoading && products.length > 0 && (
              <div className={`my-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold border ${budgetNote.over ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                {budgetNote.over
                  ? `${budgetNote.max.toLocaleString('ru-RU')} so‘mgacha taklif topilmadi — eng yaqin (qimmatroq) variantlar ko‘rsatilmoqda.`
                  : `Faqat ${budgetNote.max.toLocaleString('ru-RU')} so‘mgacha bo‘lgan takliflar ko‘rsatilmoqda.`}
              </div>
            )}

            {/* =================================================================
                A. BEST BANNER (Eng arzon narx toj bilan)
                ================================================================= */}
            {cheapest && !isLoading && (
              <div className="best-banner">
                <div className="best-media">
                  <ProductImage className="best-img" src={cheapest.thumbnail} alts={cheapest.images} alt={cheapest.title} />
                  <span className="best-crown" title="Eng arzon taklif">👑</span>
                </div>
                <div className="best-info">
                  <div className="t">Eng arzon narx</div>
                  <div className="n" title={cheapest.title}>{cheapest.title}</div>
                  <div className="best-store">
                    <span className="w-3.5 h-3.5 flex items-center justify-center">
                      {getStoreBrandConfig(cheapest.source).logoSvg}
                    </span>
                    <StoreLink item={cheapest} />
                  </div>
                </div>
                <div className="best-right">
                  <div className="p">{cheapest.price}</div>
                  <div className="flex flex-wrap items-center gap-2 justify-end">
                    <CheaperButton item={cheapest} onClick={setCheaperModalProduct} className="px-4 py-2.5 text-xs" />
                  </div>
                </div>
              </div>
            )}

            {/* =================================================================
                C. FILTERS BAR (Do'konlar, narx oralig'i, saralash)
                ================================================================= */}
            {extraStatus !== 'idle' && (
              <div className="flex items-center gap-2 text-xs font-semibold text-[#475569] bg-white border border-[#E7E9F2] rounded-xl px-3 py-2 mb-3">
                {extraStatus === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#2563EB] shrink-0" />
                    <span>Texnomart, Mediapark, Uzum, Idea va boshqa do‘konlardan ham qidirilmoqda… natijalar tayyor bo‘lishi bilan qo‘shiladi.</span>
                  </>
                ) : extraFound > 0 ? (
                  <span>✅ Boshqa do‘konlardan yana {extraFound} ta taklif qo‘shildi. AI topgan takliflar narxini do‘kon sahifasida tekshirib oling.</span>
                ) : (
                  <span>Qo‘shimcha do‘konlar ham tekshirildi.</span>
                )}
              </div>
            )}

            <MarketSummary
              products={products}
              selectedBrand={smart.selected.brand?.length === 1 ? smart.selected.brand[0] : 'all'}
              selectedStore={smart.selected.store?.length === 1 ? smart.selected.store[0] : 'all'}
              onBrand={(b) => pickSingle('brand', b)}
              onStore={(st) => pickSingle('store', st)}
            />

            <SmartFilters
              key={activeQuery}
              facets={smart.views}
              selected={smart.selected}
              onChange={smart.setSelected}
              shown={smart.filtered.length}
              fromQuery={smart.fromQuery}
              unknown={smart.unknown}
              showUnknown={smart.showUnknown}
              onShowUnknown={smart.setShowUnknown}
              loading={smart.loading}
              onSearchMore={smart.terms && smart.filtered.length < 8 && refinedFor !== JSON.stringify(smart.selected) ? searchMoreWithFilters : null}
              searchingMore={refining}
            />

            <div className="filters" id="filters">
              {/* Right: Min-Max Price & Sort Select */}
              <div className="fright">
                <div className="fprice">
                  <input 
                    type="number" 
                    id="fmin" 
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    placeholder="dan" 
                    inputMode="numeric"
                  />
                  <span>—</span>
                  <input 
                    type="number" 
                    id="fmax" 
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="gacha" 
                    inputMode="numeric"
                  />
                  <span className="text-xs font-bold text-[#64748B]">so‘m</span>
                </div>

                <select 
                  id="fsort" 
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="fsort-select"
                >
                  <option value="cheap">Avval arzonlari</option>
                  <option value="exp">Avval qimmatlari</option>
                  <option value="disc">Chegirma bo‘yicha</option>
                  <option value="brand">Brend bo‘yicha</option>
                  <option value="store">Do‘kon bo‘yicha</option>
                </select>
              </div>
            </div>

            {/* =================================================================
                D. PRODUCT ROWS LIST (1:1 with rlist & rrow on MaxProfit)
                ================================================================= */}
            <div className="rlist" id="rlist">
              {displayedProducts.length === 0 && !isLoading ? (
                <div className="p-12 text-center bg-white rounded-2xl border border-[#E7E9F2]">
                  <p className="text-[#475569] font-semibold text-sm">
                    {searchFailed
                      ? 'Qidiruvda uzilish bo‘ldi. Birozdan keyin qayta urinib ko‘ring.'
                      : products.length === 0
                        ? extraStatus === 'loading'
                          ? 'Hozircha mos taklif topilmadi, boshqa do‘konlar tekshirilmoqda…'
                          : aiAdvice || 'Mos taklif topilmadi. Mahsulot nomini boshqacha yozib ko‘ring.'
                        : 'Tanlangan filtrlarning hammasiga mos taklif yo‘q. Bittasini olib tashlab ko‘ring.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (products.length === 0) { executeSearch(activeQuery); return; }
                      smart.reset();
                      setMinPrice('');
                      setMaxPrice('');
                    }}
                    className="mt-3 px-4 py-2 bg-[#EEF0FF] text-[#4338CA] font-bold text-sm rounded-xl hover:bg-[#6366F1] hover:text-white transition cursor-pointer"
                  >
                    {products.length === 0 ? 'Qayta qidirish' : 'Filtrlarni tozalash'}
                  </button>
                </div>
              ) : (
                displayedProducts.slice(0, rowLimit).map((prod, index) => {
                  const brand = getStoreBrandConfig(prod.source);
                  const isFav = !!favorites[prod.id];
                  const isCompared = compareItems.some(c => c.id === prod.id);
                  const rankClass = index === 0 ? 'rank-1' : index === 1 ? 'rank-2' : index === 2 ? 'rank-3' : '';

                  return (
                    <article 
                      key={prod.id || index}
                      onClick={() => setSelectedProduct(prod)}
                      className={`rrow ${rankClass} cursor-pointer group`}
                    >
                      {/* 1. Image */}
                      <div className="rimg">
                        <ProductImage src={prod.thumbnail} alts={prod.images} alt={prod.title} className="group-hover:scale-105 transition-transform duration-200" />
                      </div>

                      {/* 2. Info */}
                      <div className="rinfo">
                        <div className="rtop">
                          <StoreLink item={prod} className="badge-store">
                            <span className="w-3.5 h-3.5 flex items-center justify-center">
                              {brand.logoSvg}
                            </span>
                            <span>{prod.source}</span>
                          </StoreLink>
                          {(() => {
                            const k = modelKey(prod.title);
                            const same = k ? sameModelGroups.get(k) : undefined;
                            if (!same) return null;
                            const stores = new Set(same.map((x) => x.source)).size;
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSameModelItems(same);
                                }}
                                className="px-2 py-0.5 rounded-full bg-indigo-50 text-[#4338CA] border border-indigo-200 text-xs font-extrabold"
                                title="Shu modelni turli do‘konlarda yonma-yon ko‘rish"
                              >
                                🏪 {stores} ta do‘konda — solishtirish
                              </button>
                            );
                          })()}
                          {cheapest?.id === prod.id && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-extrabold flex items-center gap-1">
                              👑 Eng past narx
                            </span>
                          )}
                          {prod.storeBadge && (
                            <span className="text-xs text-[#64748B] font-semibold">
                              {prod.storeBadge}
                            </span>
                          )}
                        </div>

                        <h3 className="rname group-hover:text-[#6366F1] transition-colors">
                          {prod.title}
                        </h3>

                        <div className="rmeta">
                          {prod.deliveryInfo && <span>🚚 {prod.deliveryInfo}</span>}
                          {prod.warranty && <span>🛡️ {prod.warranty}</span>}
                        </div>
                        {prod.installment && (
                          <div className="rnasiya">
                            <span className="nas-ico">💳 Muddatli to‘lov:</span>
                            <span className="nas-chip">{prod.installment}</span>
                          </div>
                        )}
                      </div>

                      {/* 3. Price */}
                      <div className="rprice">
                        <div className="price">
                          {prod.price.replace(" so'm", '').replace(" so‘m", '')}
                          <span className="cur">so‘m</span>
                        </div>

                        {prod.oldPrice && (
                          <div className="pold">
                            <span className="old">{prod.oldPrice.replace(" so'm", '').replace(" so‘m", '')}</span>
                            {prod.discount && prod.discount > 0 && (
                              <span className="disc">−{prod.discount}%</span>
                            )}
                          </div>
                        )}

                        {prod.installment && (
                          <div className="inst">
                            {prod.installment}
                          </div>
                        )}
                      </div>

                      {/* 4. Action (Yanada arzonroq olish, Alternativlari, Texnik tasnifi, Solishtirish) */}
                      <div className="ract flex flex-wrap sm:flex-col items-end gap-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-between sm:justify-end w-full sm:w-auto">
                          {/* Solishtirish toggle */}
                          <button
                            type="button"
                            onClick={(e) => toggleCompare(prod, e)}
                            className={`px-1.5 sm:px-2.5 py-1.5 rounded-xl border text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              isCompared 
                                ? 'bg-amber-500 text-white border-amber-600 shadow-sm' 
                                : 'bg-white border-[#E7E9F2] text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F3FB]'
                            }`}
                            title={isCompared ? "Solishtirishdan olib tashlash" : "Modellarni solishtirishga qo‘shish"}
                          >
                            <Scale className="w-3.5 h-3.5" />
                            <span>{isCompared ? 'Tanlandi ⚖️' : 'Solishtirish'}</span>
                          </button>

                          {/* Alternativlari */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAlternativesProduct(prod);
                              setIsAlternativesModalOpen(true);
                            }}
                            className="px-1.5 sm:px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#4338CA] text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                            title="Ushbu modelning arzonroq yoki sifatli muqobillari"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-[#6366F1]" />
                            <span>Muqobillar</span>
                          </button>

                          {/* Texnik tasnifi */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSpecsProduct(prod);
                              setIsSpecsModalOpen(true);
                            }}
                            className="px-1.5 sm:px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-[#475569] text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                            title="Mahsulotning texnik parametrlari"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-stone-500" />
                            <span>Parametrlar</span>
                          </button>

                          {/* Sevimlilar */}
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(prod, e)}
                            className={`btn-fav ${isFav ? 'on' : ''}`}
                            title={isFav ? "Sevimlilardan o'chirish" : "Sevimlilarga qo'shish"}
                          >
                            <Heart className={`w-4 h-4 ${isFav ? 'text-[#F43F5E] fill-[#F43F5E]' : 'text-[#94A3B8]'}`} />
                          </button>
                        </div>

                        {/* Maishiy texnikada — arzonroq taklif so'rash; boshqa tovarda faqat do'konga havola */}
                        <CheaperButton item={prod} onClick={setCheaperModalProduct} className="px-4 py-2.5 text-xs" />
                        {!canAskCheaper(prod) && (
                          <StoreLink item={prod} className="justify-center px-4 py-2.5 rounded-xl border border-[#DDE2FB] text-[#4338CA] text-xs font-bold">Do‘konda ko‘rish</StoreLink>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
            {displayedProducts.length > rowLimit && !isLoading && (
              <button type="button" onClick={() => setRowLimit((n) => n + ROWS_STEP)} className="w-full min-h-[48px] mt-3 rounded-xl bg-white border border-[#DDE2FB] hover:border-[#6366F1] text-sm font-bold text-[#4338CA] cursor-pointer">
                Yana {Math.min(ROWS_STEP, displayedProducts.length - rowLimit)} ta ko‘rsatish ({displayedProducts.length - rowLimit} ta qoldi)
              </button>
            )}
          </div>
        )}
      </main>

      {/* =========================================================================
          3. FLOATING COGNITIVE AI ADVISOR TRIGGER (Desktop; mobilda headerda bor)
          ========================================================================= */}
      <button
        type="button"
        onClick={() => setIsAiDrawerOpen(true)}
        className="hidden md:flex fixed bottom-6 right-6 z-40 items-center gap-2.5 px-4 py-3 rounded-2xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white font-extrabold text-sm shadow-2xl shadow-indigo-500/40 hover:scale-105 active:scale-95 transition-all cursor-pointer"
      >
        <span className="relative flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
          <span className="relative inline-flex rounded-full h-3 w-3 bg-white"></span>
        </span>
        <Bot className="w-5 h-5" />
        <span>AI Maslahatchi</span>
      </button>

      {/* =========================================================================
          4. AI COGNITIVE DRAWER ("ONGLI TIZIM" & BOSH MASLAHATCHI)
          ========================================================================= */}
      {isAiDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs animate-fade-in">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between border-l border-[#E7E9F2]">
            {/* Drawer Header */}
            <div className="p-4 border-b border-[#E7E9F2] flex items-center justify-between bg-[#F7F8FC]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#6366F1] to-[#8B5CF6] text-white flex items-center justify-center shadow-md">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-[#0F172A] flex items-center gap-1.5">
                    <span>AI Maslahatchi</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-[#4338CA] text-xs font-black">
                      GPT-4o-mini
                    </span>
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Iqtisodiy tahlil va xarid yordamchisi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAiDrawerOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#EEF0FF] hover:text-[#0F172A] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Lead Economist Analysis Box */}
            <div className="p-3 bg-gradient-to-r from-[#EEF0FF] to-[#F3EEFF] border-b border-[#DDE2FB] text-xs space-y-2">
              <div className="font-black text-[#4338CA] flex items-center gap-1.5 text-xs">
                <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>Arzon oling ekspertizasi (450 so‘m/kVt bazaviy tarif):</span>
              </div>
              <p className="text-[#334155] leading-relaxed font-medium">
                {aiAdvice || (activeQuery ? `${activeQuery} uchun rasmiy do‘konlar (Texnomart, Olcha, Idea, BeeMarket) narxlari solishtirildi.` : `Assalomu alaykum! Men sizning intellektual xarid maslahatchisingizman. Narxlar tahlili, rasmiy do‘konlar yoki texnik parametrlar bo‘yicha savollaringizga erkin javob berishga tayyorman.`)}
              </p>
            </div>

            {/* Chat Messages */}
            <div ref={chatScrollRef} className="flex-1 p-4 overflow-y-auto space-y-3">
              {chatMessages.map(msg => (
                <div
                  key={msg.id}
                  className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'model' && (
                    <div className="w-7 h-7 rounded-lg bg-[#EEF0FF] text-[#6366F1] flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed font-medium whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-[#6366F1] text-white rounded-tr-none'
                        : 'bg-[#F1F3FB] text-[#0F172A] rounded-tl-none'
                    }`}
                  >
                    {msg.content.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*)/g).map((part, i) => {
                      const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
                      if (linkMatch) {
                        return (
                          <a
                            key={i}
                            href={linkMatch[2]}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex items-center gap-1 font-bold underline ${
                              msg.role === 'user' ? 'text-white' : 'text-[#4F46E5] hover:text-[#3730A3]'
                            }`}
                          >
                            <span>{linkMatch[1]}</span>
                            <ExternalLink className="w-3 h-3 inline" />
                          </a>
                        );
                      }
                      const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
                      if (boldMatch) {
                        return <strong key={i} className="font-extrabold">{boldMatch[1]}</strong>;
                      }
                      return <React.Fragment key={i}>{part}</React.Fragment>;
                    })}
                  </div>
                </div>
              ))}

              {isChatThinking && (
                <div className="flex gap-2 items-center text-xs text-[#64748B] font-semibold">
                  <div className="w-4 h-4 border-2 border-[#6366F1] border-t-transparent rounded-full animate-spin"></div>
                  <span>AI o‘ylamoqda...</span>
                </div>
              )}
            </div>

            {/* Quick Clarification Chips */}
            <div className="p-2 border-t border-[#EEF0FF] flex flex-wrap gap-1.5 bg-[#FAFBFD]">
              {['Kafolati qanday?', 'Muddatli to‘lov qancha?', 'Yetkazib berish muddati?', 'Eng arzoni qaysi?'].map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    handleSendChatMessage(q);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-[#E7E9F2] text-[#475569] hover:border-[#6366F1] hover:text-[#6366F1] transition cursor-pointer active:scale-95"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Input Bar */}
            <div className="p-3 border-t border-[#E7E9F2] bg-white flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendChatMessage()}
                placeholder="Savolingizni yozing..."
                className="flex-1 bg-[#F1F3FB] border border-[#E7E9F2] rounded-xl px-3.5 py-2 text-xs font-medium outline-none focus:border-[#6366F1]"
              />
              <button
                type="button"
                onClick={() => handleSendChatMessage()}
                className="w-9 h-9 rounded-xl bg-[#6366F1] text-white flex items-center justify-center hover:bg-[#5457E5] transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          5. TELEGRAM PRICE ALERT MODAL
          ========================================================================= */}
      {isAlertModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-[#E7E9F2] space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-2xl bg-[#EEF2FF] text-[#6366F1] flex items-center justify-center">
                <Bell className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setIsAlertModalOpen(false)}
                className="w-8 h-8 rounded-lg text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F3FB] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <h3 className="font-extrabold text-base text-[#0F172A]">
                Narx tushishini kuzatish
              </h3>
              <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                &ldquo;{activeQuery}&rdquo; narxi pasayganda Telegram botimiz orqali birinchi bo‘lib xabar oling.
              </p>
            </div>

            <form onSubmit={handleAlertSubscribe} className="space-y-3">
              <input
                type="text"
                value={telegramContact}
                onChange={(e) => setTelegramContact(e.target.value)}
                placeholder="@username yoki telefon raqam"
                required
                className="w-full bg-[#F7F8FC] border border-[#E7E9F2] rounded-xl px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-[#6366F1]"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#6366F1] hover:bg-[#5457E5] text-white font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer"
              >
                Obuna bo‘lish
              </button>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          6. PHOTO SEARCH MODAL (Rasm orqali qidirish)
          ========================================================================= */}
      {isPhotoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E7E9F2] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#6366F1] flex items-center justify-center">
                  <Camera className="w-4 h-4" />
                </div>
                <h3 className="font-extrabold text-sm text-[#0F172A]">
                  Rasm orqali tovar qidirish
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPhotoModalOpen(false)}
                className="w-8 h-8 rounded-lg text-[#94A3B8] hover:text-[#0F172A] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border-2 border-dashed border-[#DDE2FB] rounded-2xl p-6 text-center bg-[#F7F8FC] hover:bg-[#EEF0FF] transition cursor-pointer">
              <Camera className="w-8 h-8 text-[#6366F1] mx-auto mb-2" />
              <p className="text-xs font-bold text-[#0F172A]">Rasmni bu yerga tashlang</p>
              <p className="text-xs text-[#64748B] mt-0.5">yoki faylni tanlash uchun bosing</p>
            </div>

            <div>
              <p className="text-xs font-bold text-[#64748B] mb-2">Namuna rasmlar:</p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { title: 'Samsung TV 55', q: 'televizor samsung 55' },
                  { title: 'LG Konditsioner', q: 'konditsioner lg inverter' },
                  { title: 'iPhone 15 Pro', q: 'iphone 15 pro max' }
                ].map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setIsPhotoModalOpen(false);
                      setSearchQuery(item.q);
                      executeSearch(item.q);
                    }}
                    className="p-2 rounded-xl bg-[#F7F8FC] border border-[#E7E9F2] text-center hover:border-[#6366F1] transition cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#0F172A]">{item.title}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          7. FAVORITES DRAWER
          ========================================================================= */}
      {isFavoritesOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs animate-fade-in">
          <div className="w-full max-w-sm bg-white h-full shadow-2xl flex flex-col justify-between border-l border-[#E7E9F2]">
            <div className="p-4 border-b border-[#E7E9F2] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Heart className="w-5 h-5 text-rose-500 fill-rose-500" />
                <h3 className="font-extrabold text-sm text-[#0F172A]">
                  Saqlangan tovarlar ({Object.keys(favorites).length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFavoritesOpen(false)}
                className="w-8 h-8 rounded-lg text-[#64748B] hover:bg-[#F1F3FB] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {Object.keys(favorites).length === 0 ? (
                <div className="py-12 text-center text-[#64748B] text-xs font-semibold">
                  Hozircha saqlangan tovarlar yo‘q. Mahsulot kartasidagi yurakcha belgisini bosing.
                </div>
              ) : (
                Object.values(favorites).map(item => (
                  <div key={item.id} className="p-3 rounded-xl border border-[#E7E9F2] flex items-center gap-3 bg-[#FAFBFD]">
                    <ProductImage src={item.thumbnail} alts={item.images} alt="" className="w-12 h-12 object-contain bg-white rounded-lg p-1 border border-[#E7E9F2]" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] truncate">{item.title}</p>
                      <p className="text-xs font-extrabold text-[#6366F1] mt-0.5">{item.price}</p>
                      <p className="text-xs text-[#64748B]">{item.source}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(item)}
                      className="text-rose-500 p-1 hover:bg-rose-50 rounded-lg"
                      title="O'chirish"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {Object.keys(favorites).length > 0 && (
              <div className="p-3 border-t border-[#E7E9F2]">
                <button
                  type="button"
                  onClick={() => saveFavorites({})}
                  className="w-full py-2 text-xs font-bold text-rose-600 bg-rose-50 rounded-xl hover:bg-rose-100 transition cursor-pointer"
                >
                  Hammasini tozalash
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          8. PRODUCT DETAIL MODAL
          ========================================================================= */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-[#E7E9F2] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="badge-store">
                {selectedProduct.source}
              </span>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="w-8 h-8 rounded-lg text-[#94A3B8] hover:text-[#0F172A] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-32 h-32 bg-[#F7F8FC] border border-[#E7E9F2] rounded-2xl flex items-center justify-center p-3 shrink-0">
                <ProductImage src={selectedProduct.thumbnail} alts={selectedProduct.images} alt={selectedProduct.title} className="max-h-full max-w-full object-contain" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-[#0F172A] leading-snug">
                  {selectedProduct.title}
                </h3>
                <div className="text-xl font-black text-[#6366F1] mt-2">
                  {selectedProduct.price}
                </div>
                {selectedProduct.installment && (
                  <div className="text-xs font-bold text-[#4338CA] mt-1">
                    {selectedProduct.installment}
                  </div>
                )}
              </div>
            </div>

            {/* Specs & Guarantees */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F7F8FC] border border-[#E7E9F2]">
                <span className="text-[#64748B] block text-xs font-bold">Yetkazib berish</span>
                <span className="font-extrabold text-[#0F172A] mt-0.5 block">{selectedProduct.deliveryInfo || 'Do‘kondan aniqlang'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F8FC] border border-[#E7E9F2]">
                <span className="text-[#64748B] block text-xs font-bold">Kafolat muddati</span>
                <span className="font-extrabold text-[#0F172A] mt-0.5 block">{selectedProduct.warranty || 'Do‘kondan aniqlang'}</span>
              </div>
            </div>

            {/* Asosiy amal: so'rov yuborish; do'kon nomi — mahsulot sahifasiga havola */}
            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  setSpecsProduct(selectedProduct);
                  setIsSpecsModalOpen(true);
                }}
                className="px-3 py-3 rounded-xl border border-[#DDE2FB] text-[#4338CA] text-xs font-extrabold"
              >
                Parametrlar
              </button>
              <CheaperButton
                item={selectedProduct}
                onClick={setCheaperModalProduct}
                className="flex-1 py-3 text-sm"
              />
            </div>
            <p className="text-center text-xs text-[#64748B]">
              Do‘konning o‘zidan olish: <StoreLink item={selectedProduct} className="font-extrabold text-[#4338CA]" />
            </p>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODELLARNI SOLISHTIRISH (FLOATING COMPARISON DOCK)
          ========================================================================= */}
      {compareItems.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#0F172A] text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in border border-slate-700">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-black">{compareItems.length} ta model tanlandi</span>
          </div>
          <button
            type="button"
            onClick={() => setIsCompareModalOpen(true)}
            className="px-3.5 py-1.5 bg-[#6366F1] hover:bg-[#4F46E5] rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 active:scale-95"
          >
            <span>Yonma-yon solishtirish ⚖️</span>
          </button>
          <button
            type="button"
            onClick={() => setCompareItems([])}
            className="text-slate-400 hover:text-white text-xs font-bold transition cursor-pointer p-1"
            title="Tozalash"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* =========================================================================
          MODELLARNI YONMA-YON SOLISHTIRISH MODALI
          ========================================================================= */}
      {isCompareModalOpen && compareItems.length > 0 && (
        <CompareModal
          items={compareItems}
          fallbackSpecs={getProductSpecs}
          onRemove={(p) => toggleCompare(p)}
          onClose={() => setIsCompareModalOpen(false)}
          onCheaper={(p) => setCheaperModalProduct(p)}
        />
      )}

      {sameModelItems && (
        <SameModelModal items={sameModelItems} onClose={() => setSameModelItems(null)} onCheaper={(p) => setCheaperModalProduct(p)} />
      )}

      {/* =========================================================================
          ALTERNATIBLARI MODALI (SMART ALTERNATIVES)
          ========================================================================= */}
      {isAlternativesModalOpen && alternativesProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-[#E7E9F2] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7E9F2]">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#6366F1] flex items-center justify-center">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-[#0F172A]">
                    Muqobil (Alternativ) variantlar
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    &ldquo;{alternativesProduct.title}&rdquo; o‘rniga tavsiya etiladigan arzon va sifatli modellar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAlternativesModalOpen(false)}
                className="w-8 h-8 rounded-lg text-[#94A3B8] hover:text-[#0F172A] flex items-center justify-center hover:bg-[#F1F3FB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {getProductAlternatives(alternativesProduct).length === 0 && (
                <p className="text-sm text-[#64748B] bg-[#FAFBFD] border border-[#E7E9F2] rounded-2xl p-4">
                  Bu qidiruvda boshqa model topilmadi. Kengroq so‘z bilan qidirib ko‘ring yoki AI maslahatchidan muqobil so‘rang.
                </p>
              )}
              {getProductAlternatives(alternativesProduct).map((alt) => (
                <div key={alt.id} className="p-3.5 rounded-2xl border border-[#E7E9F2] bg-[#FAFBFD] hover:bg-white flex flex-col sm:flex-row items-center justify-between gap-3 transition">
                  <div className="flex items-center gap-3">
                    <ProductImage src={alt.thumbnail} alts={alt.images} alt={alt.title} className="w-14 h-14 object-contain bg-white rounded-xl p-1 border border-[#E7E9F2] shrink-0" />
                    <div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-black uppercase">
                        {alt.storeBadge || 'Arzonroq muqobil'}
                      </span>
                      <h4 className="font-bold text-xs text-[#0F172A] mt-1">{alt.title}</h4>
                      <p className="text-xs text-[#64748B]">{alt.source}{alt.warranty ? ` · ${alt.warranty}` : ''}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <div className="text-right">
                      <div className="text-sm font-black text-[#6366F1]">{alt.price}</div>
                      <div className="text-xs text-emerald-600 font-bold">🚚 {selectedRegion}da mavjud</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAlternativesModalOpen(false);
                        setSearchQuery(alt.title);
                        executeSearch(alt.title);
                      }}
                      className="px-3 py-2 bg-[#6366F1] hover:bg-[#4F46E5] text-white text-xs font-black rounded-xl transition cursor-pointer"
                    >
                      Batafsil ko‘rish
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TEXNIK TASNIFI MODALI (DETAILED SPECS)
          ========================================================================= */}
      {isSpecsModalOpen && specsProduct && (
        <SpecsModal
          item={specsProduct}
          fallback={getProductSpecs(specsProduct)}
          onClose={() => setIsSpecsModalOpen(false)}
          onCheaper={(p) => setCheaperModalProduct(p)}
        />
      )}

      {/* =========================================================================
          HUDUDNI TANLASH MODALI (DELIVERY REGION SELECTOR)
          ========================================================================= */}
      {isRegionModalOpen && (
        <RegionModal
          region={hasSavedRegion ? selectedRegion : ''}
          district={selectedDistrict}
          startAtDistrict={hasSavedRegion && !selectedDistrict}
          onSelect={handleSelectRegion}
          onClose={() => setIsRegionModalOpen(false)}
        />
      )}

      {/* Request Success Toast */}
      {requestSuccessToast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:max-w-md z-50 bg-[#16A34A] text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs sm:text-sm font-bold animate-fade-in">
          <Check className="w-5 h-5 shrink-0" />
          <span>{requestSuccessToast}</span>
        </div>
      )}

      {/* =========================================================================
          8b. YANADA ARZONROQ OLISH (SO'ROV YUBORISH / DO'KONDAN OLISH MODALI)
          ========================================================================= */}
      {cheaperModalProduct && (
        <CheaperRequestModal
          item={cheaperModalProduct}
          defaultRegion={hasSavedRegion ? selectedRegion : ''}
          defaultDistrict={selectedDistrict}
          onClose={() => setCheaperModalProduct(null)}
          onSuccess={(msg) => {
            setCheaperModalProduct(null);
            setSelectedProduct(null);
            setIsSpecsModalOpen(false);
            setRequestSuccessToast(msg);
            setTimeout(() => setRequestSuccessToast(''), 6000);
          }}
        />
      )}

      {/* =========================================================================
          9. FOOTER
          ========================================================================= */}
      <footer className="border-t border-[#E7E9F2] bg-white py-6 mt-auto">
        <div className="max-w-[1320px] mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-[#0F172A]">Arzon oling</span>
            <span>— O‘zbekiston onlayn do‘konlaridagi narxlar taqqoslagichi va intellektual xarid dasturi</span>
          </div>
          <div className="flex items-center gap-4">
            <button 
              type="button" 
              onClick={() => setIsAiDrawerOpen(true)}
              className="hover:text-[#6366F1] font-semibold transition cursor-pointer"
            >
              AI Maslahatchi
            </button>
            <Link href="/seller/dashboard" className="hover:text-[#6366F1] font-semibold transition">
              Sotuvchilar
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
