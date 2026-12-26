'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { 
  Loader2,
  Search, 
  Camera, 
  BookOpen, 
  Layers, 
  Heart, 
  Bell, 
  Check, 
  ChevronRight, 
  ChevronLeft,
  X, 
  TrendingUp, 
  TrendingDown, 
  ShieldCheck, 
  Truck, 
  ShoppingBag, 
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
  isDishwareQuery,
  detectCategoryKey
} from '@/lib/serpapi';
import { getStoreBrandConfig } from '@/lib/store-logos';
import CatalogTree from '@/components/catalog/CatalogTree';
import ProductImage from '@/components/product/ProductImage';
import MarketSummary from '@/components/product/MarketSummary';
import { filterBrand } from '@/components/product/brand';
import { SpecsModal, CompareModal, SameModelModal, CheaperRequestModal, StoreLink } from '@/components/product/ProductModals';
import SmartFilters from '@/components/product/SmartFilters';
import { useSmartFilters } from '@/components/product/useSmartFilters';
import CheaperButton from '@/components/product/CheaperButton';
import { factsFromTitle } from '@/lib/title-facts';
import Overlay from '@/components/Overlay';
import Adviser, { type SearchEntry } from '@/components/Adviser';
import AdviserButton from '@/components/AdviserButton';
import { byPrice } from '@/components/product/cheapest';
import { canAskCheaper } from '@/lib/appliances';
import { groupSameModel, modelKey } from '@/components/product/model-key';
import { getTelegramInitData, telegramHeaders } from '@/lib/seller-client';
import { pushStep, useBackClose, useStepChange } from '@/lib/back-stack';
import { useGoBack } from '@/components/BackNavigation';
import RegionModal from '@/components/RegionModal';
import { isValidDistrict } from '@/lib/districts';

// =========================================================================
// 1:1 MAXPROFIT AUTHENTIC KATALOG KATEGORIYALARI (15 TA ASOSIY GURUHLAR)
// =========================================================================

// OMMABOP MAHSULOTLAR SARALANMASI (KATALOG VIEW UCHUN)

/** Qidiruv natijalari xotirasi: boshqa sahifadan orqaga qaytilganda natijalar qayta qidirilmasdan darhol chiqadi */
const searchCache: Record<string, any> = {};

const ROWS_STEP = 40;
const NO_PRODUCTS: SerpProductItem[] = [];

export default function ArzonOlingSearchPage() {
  // 1. Search Query State (Boshlang'ich holatda televizor qidirmaydi, foydalanuvchi yozganini qidiradi)
  const [searchQuery, setSearchQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // 2. Results Data
  const [products, setProducts] = useState<SerpProductItem[]>([]);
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

  /** Bitta qidiruv dvigateli: yuqoridagi qidiruv ham, maslahatchi ham shu orqali topadi. Uzilishda null */
  const runSearch = async (q: string): Promise<SearchEntry | null> => {
    const cacheKey = `${q.toLowerCase()}__${regionRef.current || ''}`;
    if (clientCache.current[cacheKey]) return clientCache.current[cacheKey];
    try {
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: q, turn_count: 2, region: regionRef.current || undefined, defer_analysis: true })
      });
      if (!res.ok) return null;
      const data = await res.json();
      return (clientCache.current[cacheKey] = {
        products: data.products || data.data?.products || [],
        ai_advice: data.ai_reply || data.message || '',
        dynamic_chips: Array.isArray(data.dynamic_chips) ? data.dynamic_chips : [],
        corrected_query: data.corrected_query || null,
        appliance_key: data.appliance_key || null,
        clarify: data.clarify && Array.isArray(data.clarify.groups) && data.clarify.groups.length > 0 ? data.clarify : null,
        budget_note: data.budget_max ? { max: Number(data.budget_max), over: data.over_budget === true } : null,
      });
    } catch (err) {
      console.error('Search error:', err);
      return null;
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
    setSearchFailed(false);
    setExtraStatus('idle');
    setExtraFound(0);

    const cacheKey = `${q.toLowerCase()}__${regionRef.current || ''}`;
    latestQueryRef.current = cacheKey;
    const show = (entry: SearchEntry | null) => {
      setProducts(entry?.products || []);
      setAiAdvice(entry?.ai_advice || '');
      setDynamicChips(entry?.dynamic_chips || []);
      setCorrectedQuery(entry?.corrected_query || null);
      setClarify(entry?.clarify || null);
      setBudgetNote(entry?.budget_note || null);
    };
    let entry: SearchEntry | null = clientCache.current[cacheKey] || null;
    show(entry);
    if (!entry) {
      setIsLoading(true);
      entry = await runSearch(q);
      // Shu orada boshqa narsa qidirilgan bo'lsa, kechikkan javob ekranga chiqmaydi
      if (latestQueryRef.current !== cacheKey) return;
      if (entry) show(entry); else setSearchFailed(true);
    }
    setIsLoading(false);
    if (entry) void loadExtraStores(entry.corrected_query || q, cacheKey, entry.appliance_key);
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
    // Boshqa sahifadagi robot tugmasi shu manzil bilan ochadi
    const forAdviser = new URLSearchParams(window.location.search).has('maslahat');
    if (forAdviser) {
      window.history.replaceState(window.history.state, '', '/');
      setIsAiDrawerOpen(true);
    }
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
      // Maslahatchi ochilgan bo'lsa, ustidan hudud oynasi chiqmaydi: qidiruvga hudud shart emas
      if ((!region || !district) && !forAdviser) setIsRegionModalOpen(true);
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
      list.sort((a, b) => filterBrand(a.title).localeCompare(filterBrand(b.title)) || (a.priceNumber || 0) - (b.priceNumber || 0));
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
    () => byPrice(smart.filtered)[0] || null,
    [smart.filtered]
  );

  // Eng arzon taklif yuqorida alohida turadi: ro'yxatda ikkinchi marta chiqmaydi
  const otherProducts = useMemo(() => {
    if (!cheapest) return displayedProducts;
    const same = (p: SerpProductItem) => p.id === cheapest.id || (p.source === cheapest.source && p.title === cheapest.title && p.priceNumber === cheapest.priceNumber);
    return displayedProducts.filter((p) => !same(p));
  }, [displayedProducts, cheapest]);

  // Subscribe to Telegram alert
  // Bir xil model turli do'konlarda bo'lsa — yonma-yon ko'rish uchun guruhlar
  const sameModelGroups = useMemo(() => groupSameModel(products), [products]);

  const sameModelButton = (prod: SerpProductItem) => {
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
  };

  /** Taklif tugmalari: eng arzon taklifda ham, ro'yxatda ham bir xil */
  const offerActions = (prod: SerpProductItem) => {
    const fav = !!favorites[prod.id];
    const compared = compareItems.some((c) => c.id === prod.id);
    return (
      <>
        <div className="flex items-center gap-1 sm:gap-1.5">
          {/* Solishtirish toggle */}
          <button
            type="button"
            onClick={(e) => toggleCompare(prod, e)}
            className={`flex-1 sm:flex-none min-w-0 justify-center min-h-[40px] px-1 sm:px-2.5 rounded-xl border text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
              compared 
                ? 'bg-amber-500 text-white border-amber-600 shadow-sm' 
                : 'bg-white border-[#E7E9F2] text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F3FB]'
            }`}
            title={compared ? "Solishtirishdan olib tashlash" : "Modellarni solishtirishga qo‘shish"}
          >
            <Scale className="hidden sm:block w-3.5 h-3.5" />
            <span>{compared ? 'Tanlandi' : 'Solishtirish'}</span>
          </button>
          {/* Alternativlari */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAlternativesProduct(prod);
              setIsAlternativesModalOpen(true);
            }}
            className="flex-1 sm:flex-none min-w-0 justify-center min-h-[40px] px-1 sm:px-2.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#4338CA] text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            title="Ushbu modelning arzonroq yoki sifatli muqobillari"
          >
            <RefreshCw className="hidden sm:block w-3.5 h-3.5 text-[#6366F1]" />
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
            className="flex-1 sm:flex-none min-w-0 justify-center min-h-[40px] px-1 sm:px-2.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-[#475569] text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            title="Mahsulotning texnik parametrlari"
          >
            <SlidersHorizontal className="hidden sm:block w-3.5 h-3.5 text-stone-500" />
            <span>Parametrlar</span>
          </button>
          {/* Sevimlilar */}
          <button
            type="button"
            onClick={(e) => toggleFavorite(prod, e)}
            className={`btn-fav ${fav ? 'on' : ''}`}
            title={fav ? "Sevimlilardan o'chirish" : "Sevimlilarga qo'shish"}
          >
            <Heart className={`w-4 h-4 ${fav ? 'text-[#F43F5E] fill-[#F43F5E]' : 'text-[#94A3B8]'}`} />
          </button>
        </div>
        {/* Maishiy texnikada — arzonroq taklif so'rash; boshqa tovarda faqat do'konga havola */}
        <CheaperButton item={prod} onClick={setCheaperModalProduct} className="px-4 min-h-[44px] text-sm" />
        {!canAskCheaper(prod) && (
          <StoreLink item={prod} className="justify-center px-4 min-h-[44px] rounded-xl border border-[#DDE2FB] text-[#4338CA] text-sm font-bold">Do‘konda ko‘rish</StoreLink>
        )}
      </>
    );
  };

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
                <span className="hidden min-[1800px]:block text-xs uppercase tracking-wider font-bold text-[#64748B]">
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
            <form className="mp-header-search flex-1 min-w-0 max-w-[680px] flex items-center gap-2" onSubmit={handleSearchSubmit}>
              <div className="search-box flex-1 min-w-0 shadow-sm hover:shadow-md transition">
                <span className="text-[#64748B]">
                  <Search className="w-4 h-4 text-[#6366F1]" />
                </span>
                <input 
                  type="text" 
                  name="q" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Televizor, muzlatgich, konditsioner…" 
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
          </div>
        </div>
      </header>

      {/* Telefonda hudud: sahifa bilan birga suriladi, joy olmaydi */}
      <button
        type="button"
        onClick={() => setIsRegionModalOpen(true)}
        className="lg:hidden flex items-center gap-1.5 min-h-[44px] w-full px-4 border-b border-[#EEF0F7] bg-white text-left text-sm font-semibold text-[#334155]"
      >
        <MapPin className="w-4 h-4 text-[#4F46E5] shrink-0" />
        <span className="truncate">{hasSavedRegion ? [selectedRegion, selectedDistrict].filter(Boolean).join(', ') : 'Hududingizni tanlang'}</span>
        <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
      </button>

      {/* Alert toast notification */}
      {alertSuccessToast && (
        <div className="fixed top-[calc(var(--tg-top)+5rem)] right-6 z-[60] bg-[#16A34A] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm font-bold animate-fade-in">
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
          <div className="max-w-[1320px] mx-auto px-4 py-5 sm:py-8">
            {/* Title & Description */}
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">Katalog</h1>
            <p className="text-sm text-[#64748B] mt-1.5 font-medium">
              Toifani tanlang yoki yuqoridagi qidiruvga mahsulot nomini yozing.
            </p>

            {/* Qidiruv maydoni yuqorida doim ko'rinib turadi, shu yerda faqat tayyor misollar */}
            <div className="mt-4 -mx-4 px-4 flex sm:flex-wrap items-center gap-2 overflow-x-auto [scrollbar-width:none]">
              {['Inverter konditsioner', 'Muzlatgich 300 litr', 'Televizor 55 dyuym', 'Kir yuvish mashinasi 7 kg', 'Robot changyutgich', 'Suv isitgich 80 litr'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => { setSearchQuery(tag); executeSearch(tag); }}
                  className="shrink-0 min-h-[40px] px-3.5 rounded-xl bg-white border border-[#DDE2FB] hover:border-[#6366F1] hover:bg-indigo-50 text-sm font-semibold text-[#334155] hover:text-[#4338CA] transition cursor-pointer"
                >
                  {tag}
                </button>
              ))}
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
              <div className="best-banner cursor-pointer" onClick={() => setSelectedProduct(cheapest)}>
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
                  <div className="flex flex-wrap items-center gap-2 mt-2 empty:hidden">
                    {sameModelButton(cheapest)}
                    {cheapest.storeBadge && cheapest.storeBadge !== cheapest.source && <span className="text-xs text-[#64748B] font-semibold">{cheapest.storeBadge}</span>}
                    {cheapest.installment && <span className="nas-chip">{cheapest.installment}</span>}
                  </div>
                </div>
                <div className="best-right" onClick={(e) => e.stopPropagation()}>
                  <div className="p">
                    {cheapest.price}
                    {cheapest.oldPrice && <span className="ml-2 text-sm font-semibold text-[#64748B] line-through">{cheapest.oldPrice}</span>}
                  </div>
                  {offerActions(cheapest)}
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
            {cheapest && !isLoading && (
              <p className="my-3 text-sm font-semibold text-[#475569]">
                {otherProducts.length > 0 ? `Eng arzonidan tashqari yana ${otherProducts.length} ta taklif` : 'Hozircha boshqa taklif yo‘q: topilgani yuqorida turibdi'}
              </p>
            )}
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
                otherProducts.slice(0, rowLimit).map((prod, index) => {
                  const brand = getStoreBrandConfig(prod.source);

                  return (
                    <article 
                      key={prod.id || index}
                      onClick={() => setSelectedProduct(prod)}
                      className="rrow cursor-pointer group"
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
                          {sameModelButton(prod)}
                          {prod.storeBadge && prod.storeBadge !== prod.source && (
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
                      </div>

                      {/* 4. Action (Yanada arzonroq olish, Alternativlari, Texnik tasnifi, Solishtirish) */}
                      <div className="ract flex-col !items-stretch" onClick={(e) => e.stopPropagation()}>
                        {offerActions(prod)}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
            {otherProducts.length > rowLimit && !isLoading && (
              <button type="button" onClick={() => setRowLimit((n) => n + ROWS_STEP)} className="w-full min-h-[48px] mt-3 rounded-xl bg-white border border-[#DDE2FB] hover:border-[#6366F1] text-sm font-bold text-[#4338CA] cursor-pointer">
                Yana {Math.min(ROWS_STEP, otherProducts.length - rowLimit)} ta ko‘rsatish ({otherProducts.length - rowLimit} ta qoldi)
              </button>
            )}
          </div>
        )}
      </main>

      {/* =========================================================================
          4. MASLAHATCHI: doim ko'rinadigan robot tugmasi va oynasi
          ========================================================================= */}
      <AdviserButton onClick={() => setIsAiDrawerOpen(true)} />
      <Adviser
        open={isAiDrawerOpen}
        onClose={() => setIsAiDrawerOpen(false)}
        query={activeQuery ? correctedQuery || activeQuery : ''}
        type={activeQuery ? smart.type : null}
        shown={activeQuery ? smart.filtered : NO_PRODUCTS}
        search={runSearch}
        onOpen={setSelectedProduct}
        onShowAll={(q, facets) => {
          setIsAiDrawerOpen(false);
          setSearchQuery(q);
          void executeSearch(q);
          // executeSearch eski filtrlarni tozalaydi, maslahatchi tanlagan o'lcham keyin qo'yiladi
          if (facets) smart.setSelected(facets);
        }}
      />

      {/* =========================================================================
          5. TELEGRAM PRICE ALERT MODAL
          ========================================================================= */}
      {isAlertModalOpen && (
        <Overlay onClose={() => setIsAlertModalOpen(false)}>
          <div className="app-panel sm:max-w-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-2xl bg-[#EEF2FF] text-[#6366F1] flex items-center justify-center">
                <Bell className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setIsAlertModalOpen(false)}
                className="w-11 h-11 shrink-0 rounded-xl cursor-pointer text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F3FB] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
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
        </Overlay>
      )}

      {/* =========================================================================
          6. PHOTO SEARCH MODAL (Rasm orqali qidirish)
          ========================================================================= */}
      {isPhotoModalOpen && (
        <Overlay onClose={() => setIsPhotoModalOpen(false)}>
          <div className="app-panel sm:max-w-md p-5 sm:p-6 space-y-4">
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
                className="w-11 h-11 shrink-0 rounded-xl cursor-pointer text-[#475569] hover:text-[#0F172A] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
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
        </Overlay>
      )}

      {/* =========================================================================
          7. FAVORITES DRAWER
          ========================================================================= */}
      {isFavoritesOpen && (
        <Overlay side onClose={() => setIsFavoritesOpen(false)}>
          <div className="w-full max-w-sm bg-white h-full shadow-2xl flex flex-col justify-between">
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
                className="w-11 h-11 shrink-0 rounded-xl cursor-pointer text-[#475569] hover:bg-[#F1F3FB] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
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
        </Overlay>
      )}

      {/* =========================================================================
          8. PRODUCT DETAIL MODAL
          ========================================================================= */}
      {selectedProduct && (
        <Overlay onClose={() => setSelectedProduct(null)}>
          <div className="app-panel sm:max-w-lg p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="badge-store">
                {selectedProduct.source}
              </span>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="w-11 h-11 shrink-0 rounded-xl cursor-pointer text-[#475569] hover:text-[#0F172A] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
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
        </Overlay>
      )}

      {/* =========================================================================
          MODELLARNI SOLISHTIRISH (FLOATING COMPARISON DOCK)
          ========================================================================= */}
      {compareItems.length > 0 && (
        <div className="fixed bottom-[calc(var(--tg-bottom)+16px)] left-3 right-20 sm:right-3 mx-auto w-fit z-40 bg-[#0F172A] text-white px-3 sm:px-5 py-2.5 rounded-2xl shadow-2xl flex items-center gap-2 sm:gap-3 whitespace-nowrap border border-slate-700">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-black">{compareItems.length} ta <span className="hidden sm:inline">model </span>tanlandi</span>
          </div>
          <button
            type="button"
            onClick={() => setIsCompareModalOpen(true)}
            className="px-3.5 min-h-[40px] bg-[#6366F1] hover:bg-[#4F46E5] rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 active:scale-95"
          >
            <span className="sm:hidden">Solishtirish</span>
            <span className="hidden sm:inline">Yonma-yon solishtirish</span>
          </button>
          <button
            type="button"
            onClick={() => setCompareItems([])}
            className="text-slate-400 hover:text-white w-10 h-10 flex items-center justify-center transition cursor-pointer"
            title="Tozalash"
            aria-label="Tozalash"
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
        <Overlay onClose={() => setIsAlternativesModalOpen(false)}>
          <div className="app-panel sm:max-w-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7E9F2]">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 shrink-0 rounded-xl bg-indigo-50 text-[#6366F1] flex items-center justify-center">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-[#0F172A]">
                    Muqobil modellar
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    &ldquo;{alternativesProduct.title}&rdquo; o‘rniga ko‘rish mumkin bo‘lgan modellar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAlternativesModalOpen(false)}
                className="w-11 h-11 shrink-0 rounded-xl cursor-pointer text-[#475569] hover:text-[#0F172A] flex items-center justify-center hover:bg-[#F1F3FB]"
              >
                <X className="w-5 h-5" />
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
                      <h4 className="font-bold text-sm text-[#0F172A]">{alt.title}</h4>
                      <p className="text-xs text-[#64748B]">{alt.source}{alt.warranty ? ` · ${alt.warranty}` : ''}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <div className="text-right">
                      <div className="text-base font-black text-[#4338CA] whitespace-nowrap">{alt.price}</div>
                      {Number(alt.priceNumber) > 0 && Number(alt.priceNumber) < Number(alternativesProduct.priceNumber) && (
                        <div className="text-xs text-emerald-700 font-bold">{(Number(alternativesProduct.priceNumber) - Number(alt.priceNumber)).toLocaleString('ru-RU').replace(/\u00a0/g, ' ')} so‘m arzon</div>
                      )}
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
        </Overlay>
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
        <div className="fixed top-[calc(var(--tg-top)+5rem)] right-4 left-4 sm:left-auto sm:max-w-md z-[60] bg-[#16A34A] text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs sm:text-sm font-bold animate-fade-in">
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
      <footer className="border-t border-[#E7E9F2] bg-white pt-6 mt-auto adviser-space">
        <div className="max-w-[1320px] mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-[#0F172A]">Arzon oling</span>
            <span>— O‘zbekiston onlayn do‘konlaridagi narxlar taqqoslagichi va intellektual xarid dasturi</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/seller/dashboard" className="hover:text-[#6366F1] font-semibold transition">
              Sotuvchilar
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
