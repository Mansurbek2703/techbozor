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
  BestBannerData,
  isDishwareQuery,
  detectCategoryKey
} from '@/lib/serpapi';
import { getStoreBrandConfig } from '@/lib/store-logos';
import CatalogTree from '@/components/catalog/CatalogTree';
import ProductImage from '@/components/product/ProductImage';
import MarketSummary from '@/components/product/MarketSummary';
import { detectBrand } from '@/components/product/brand';
import { SpecsModal, CompareModal, SameModelModal, CheaperRequestModal, StoreLink } from '@/components/product/ProductModals';
import { groupSameModel, modelKey } from '@/components/product/model-key';
import { telegramHeaders } from '@/lib/seller-client';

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

export default function ArzonOlingSearchPage() {
  // 1. Search Query State (Boshlang'ich holatda televizor qidirmaydi, foydalanuvchi yozganini qidiradi)
  const [searchQuery, setSearchQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // 2. Results Data
  const [products, setProducts] = useState<SerpProductItem[]>([]);
  const [bestBanner, setBestBanner] = useState<BestBannerData | null>(null);
  const [priceInsight, setPriceInsight] = useState<PriceInsightData | null>(null);
  const [totalResultsCount, setTotalResultsCount] = useState<number>(0);
  const [aiAdvice, setAiAdvice] = useState<string>('');
  const [dynamicChips, setDynamicChips] = useState<string[]>([]);
  // Keng so'rov uchun aniqlashtirish variantlari (brend / o'lcham / byudjet) va so'rovdagi byudjet
  const [clarify, setClarify] = useState<{ question: string; market: string | null; groups: Array<{ id: string; label: string; options: Array<{ label: string; query: string }> }> } | null>(null);
  const [budgetNote, setBudgetNote] = useState<{ max: number; over: boolean } | null>(null);

  // 3. Filters & Sorting
  const [selectedStore, setSelectedStore] = useState<string>('all');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [sortBy, setSortBy] = useState<'cheap' | 'exp' | 'disc' | 'brand' | 'store'>('cheap');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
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
  const [isRegionModalOpen, setIsRegionModalOpen] = useState(false);

  // 6. Modellarni solishtirish (Compare Tray)
  const [compareItems, setCompareItems] = useState<SerpProductItem[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  // 7. Alternativlar Modali (Smart Alternatives)
  const [alternativesProduct, setAlternativesProduct] = useState<SerpProductItem | null>(null);
  const [isAlternativesModalOpen, setIsAlternativesModalOpen] = useState(false);

  // 8. Texnik tasnifi Modali
  const [specsProduct, setSpecsProduct] = useState<SerpProductItem | null>(null);
  const [isSpecsModalOpen, setIsSpecsModalOpen] = useState(false);

  // 8b. Yanada arzonroq olish (Admin / Tadbirkor talab yuborish + Telegram Auto Phone)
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
  const clientCache = useRef<Record<string, any>>({});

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
    const rows: Array<{ label: string; value: string }> = [];
    const loose: string[] = [];
    for (const spec of item.keySpecs || []) {
      const [k, ...rest] = String(spec).split(':');
      if (rest.length) rows.push({ label: k.trim(), value: rest.join(':').trim() });
      else if (String(spec).trim()) loose.push(String(spec).trim());
    }
    if (loose.length) rows.push({ label: 'Asosiy xususiyatlar', value: loose.join(', ') });
    if (item.brand) rows.push({ label: 'Brend', value: item.brand });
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
  const loadExtraStores = async (q: string, cacheKey: string) => {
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
        body: JSON.stringify({ query: q, region: selectedRegion || undefined }),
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
        clientCache.current[cacheKey].total_results_count = clientCache.current[cacheKey].products.length;
      }
      if (latestQueryRef.current === cacheKey) {
        setProducts((prev) => {
          const merged = merge(prev);
          setExtraFound(merged.length - prev.length);
          setTotalResultsCount(merged.length);
          return merged;
        });
      }
      if (latestQueryRef.current === cacheKey) setExtraStatus(res.ok ? 'done' : 'idle');
    } catch {
      // Qo'shimcha manbalar ixtiyoriy: xato asosiy natijalarga ta'sir qilmaydi, holat qatori yashiriladi
      if (latestQueryRef.current === cacheKey) setExtraStatus('idle');
    }
  };

  const executeSearch = async (queryToSearch: string) => {
    const q = queryToSearch.trim();
    if (!q) return;

    setActiveQuery(q);
    setSelectedBrand('all');
    setSelectedStore('all');

    // Ultra-fast client-side cache hit (0ms instant response)
    const cacheKey = `${q.toLowerCase()}__${selectedRegion || ''}`;
    latestQueryRef.current = cacheKey;
    setExtraStatus('idle');
    setExtraFound(0);
    if (clientCache.current[cacheKey]) {
      const cached = clientCache.current[cacheKey];
      setProducts(cached.products);
      if (cached.price_insight) setPriceInsight(cached.price_insight);
      if (cached.best_banner) setBestBanner(cached.best_banner);
      setTotalResultsCount(cached.total_results_count);
      setAiAdvice(cached.ai_advice);
      if (cached.dynamic_chips) setDynamicChips(cached.dynamic_chips);
      setClarify(cached.clarify || null);
      setBudgetNote(cached.budget_note || null);
      setIsLoading(false);
      void loadExtraStores(q, cacheKey);
      return;
    }

    setIsLoading(true);
    setClarify(null);
    setBudgetNote(null);

    try {
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: q, turn_count: 2, region: selectedRegion || undefined, defer_analysis: true })
      });

      if (res.ok) {
        const data = await res.json();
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

        // Best Banner
        let computedBb = data.best_banner || data.data?.best_banner;
        if ((!computedBb || !computedBb.title) && prods.length > 0) {
          const cheapest = prods[0];
          computedBb = {
            title: cheapest.title,
            image: cheapest.thumbnail,
            store: cheapest.source,
            price: cheapest.price,
            link: cheapest.link
          };
        }
        if (computedBb) setBestBanner(computedBb);

        // Total Count
        const count = data.total_results_count || prods.length;
        setTotalResultsCount(count);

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
          best_banner: computedBb,
          total_results_count: count,
          ai_advice: advice,
          dynamic_chips: chips,
          clarify: clarifyData,
          budget_note: budgetInfo
        };
        void loadExtraStores(q, cacheKey);

        // AI xulosasi alohida so'raladi: takliflar darhol ko'rinadi, xulosa 1-3 soniyadan keyin yangilanadi
        if (data.analysis_pending && prods.length > 0) {
          void (async () => {
            try {
              const sres = await fetch('/api/ai/summary', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  query: q,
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
      }
    } catch (err) {
      console.error('Search error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Initial load on mount (URL parametrlarini tekshirish + Telegram Mini App Auto-Phone)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlQ = params.get('q');
      if (urlQ && urlQ.trim()) {
        const cleanQ = urlQ.trim();
        setSearchQuery(cleanQ);
        executeSearch(cleanQ);
      }

      try {
        const savedPhone = localStorage.getItem('iqtisodchi_user_phone');
        if (savedPhone) setUserPhone(savedPhone);

        const savedRegion = localStorage.getItem('iqtisodchi_user_region');
        if (savedRegion) {
          setSelectedRegion(savedRegion);
        }

        const tg = (window as any).Telegram?.WebApp;
        if (tg) {
          tg.ready?.();
          tg.expand?.();
          const u = tg.initDataUnsafe?.user;
          if (u?.id) {
            const tgIdStr = String(u.id);
            setTgUser({
              id: tgIdStr,
              firstName: [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Mijoz',
              username: u.username || '',
            });
            fetch('/api/user/contact', { headers: telegramHeaders() })
              .then(r => r.json())
              .then(d => {
                if (d?.phone) {
                  setUserPhone(d.phone);
                  localStorage.setItem('iqtisodchi_user_phone', d.phone);
                }
                if (d?.region) {
                  setSelectedRegion(d.region);
                  localStorage.setItem('iqtisodchi_user_region', d.region);
                } else if (!savedRegion) {
                  setIsRegionModalOpen(true);
                }
              })
              .catch(() => {
                if (!savedRegion) setIsRegionModalOpen(true);
              });
          } else if (!savedRegion) {
            setIsRegionModalOpen(true);
          }
        } else if (!savedRegion) {
          setIsRegionModalOpen(true);
        }
      } catch {}
    }
  }, []);

  const handleSelectRegion = (reg: string) => {
    setSelectedRegion(reg);
    setIsRegionModalOpen(false);
    try {
      localStorage.setItem('iqtisodchi_user_region', reg);
    } catch {}
    if (tgUser.id) {
      fetch('/api/user/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
        body: JSON.stringify({
          region: reg,
          username: tgUser.username,
          firstName: tgUser.firstName,
        }),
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
      setActiveQuery('');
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

  // Compute Store counts for Filter pills
  const storeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      counts[p.source] = (counts[p.source] || 0) + 1;
    }
    return counts;
  }, [products]);

  // Filtered & Sorted Products
  const displayedProducts = useMemo(() => {
    let list = [...products];

    // Store filter
    if (selectedStore !== 'all') {
      list = list.filter(p => p.source.toLowerCase() === selectedStore.toLowerCase());
    }

    // Brend filtri
    if (selectedBrand !== 'all') {
      list = list.filter(p => detectBrand(p.title).toLowerCase() === selectedBrand.toLowerCase());
    }

    // Min price
    if (minPrice) {
      const minVal = parseInt(minPrice.replace(/\D/g, ''), 10);
      if (!isNaN(minVal)) {
        list = list.filter(p => (p.priceNumber || 0) >= minVal);
      }
    }

    // Max price
    if (maxPrice) {
      const maxVal = parseInt(maxPrice.replace(/\D/g, ''), 10);
      if (!isNaN(maxVal)) {
        list = list.filter(p => (p.priceNumber || 0) <= maxVal);
      }
    }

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
  }, [products, selectedStore, selectedBrand, minPrice, maxPrice, sortBy]);

  // Brendlar ro'yxati (filtr tugmalari uchun)
  const brandCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      const b = detectBrand(p.title);
      counts[b] = (counts[b] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [products]);

  // Subscribe to Telegram alert
  // Bir xil model turli do'konlarda bo'lsa — yonma-yon ko'rish uchun guruhlar
  const sameModelGroups = useMemo(() => groupSameModel(products), [products]);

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
          {/* DESKTOP VIEW (md:flex) */}
          <div className="hidden md:flex items-center justify-between gap-3 w-full">
            {/* Logo */}
            <button 
              type="button"
              onClick={() => {
                setActiveQuery('');
                setSearchQuery('');
                window.scrollTo({ top: 0 });
              }}
              className="mp-logo bg-transparent border-0 p-0 text-left cursor-pointer shrink-0" 
              aria-label="Arzon oling"
            >
              <img src="/logo-mark.png" alt="" width={40} height={40} className="w-10 h-10 object-contain shrink-0" />
              <div className="flex flex-col">
                <span className="font-extrabold text-[19px] tracking-tight text-[#0F172A] leading-none">
                  Arzon <span className="text-[#0EA5E9]">oling</span>
                </span>
                <span className="text-[9px] uppercase tracking-wider font-bold text-[#64748B]">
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
              <span>{selectedRegion}</span>
              <ChevronDown className="w-3 h-3 text-[#94A3B8]" />
            </button>

            {/* Desktop Search Form (ASOSIY KATTA KOMPONENT) */}
            <form className="mp-header-search flex-1 max-w-[560px] flex items-center gap-2" onSubmit={handleSearchSubmit}>
              <div className="search-box flex-1 shadow-sm hover:shadow-md transition">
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
                    onClick={() => {
                      setSearchQuery('');
                      setActiveQuery('');
                    }}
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
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {Object.keys(favorites).length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsAiDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white text-xs font-bold shadow-md shadow-indigo-500/25 hover:shadow-indigo-500/40 transition active:scale-95 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                <span>AI Maslahatchi</span>
              </button>

              <Link
                href="/my-requests"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#334155] hover:text-[#6366F1] border border-[#E7E9F2] rounded-xl hover:bg-white transition"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>So‘rovlarim</span>
              </Link>

              <Link
                href="/seller/dashboard"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#334155] hover:text-[#6366F1] border border-[#E7E9F2] rounded-xl hover:bg-white transition"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Sotuvchi</span>
              </Link>
            </div>
          </div>

          {/* MOBILE & TELEGRAM MINI APP VIEW (< md) - HECH QACHON SIG'MAY QOLMAYDI */}
          <div className="md:hidden flex flex-col w-full gap-2 py-1">
            {/* Top Bar: Logo + Compact Action Buttons */}
            <div className="flex items-center justify-between w-full">
              {/* Logo */}
              <button 
                type="button"
                onClick={() => {
                  setActiveQuery('');
                  setSearchQuery('');
                  window.scrollTo({ top: 0 });
                }}
                className="flex items-center gap-1.5 bg-transparent border-0 p-0 text-left cursor-pointer" 
                aria-label="Arzon oling"
              >
                <img src="/logo-mark.png" alt="" width={40} height={40} className="w-8 h-8 object-contain shrink-0" />
                <span className="font-extrabold text-[15px] tracking-tight text-[#0F172A] leading-none">
                  Arzon <span className="text-[#0EA5E9]">oling</span>
                </span>
              </button>

              {/* Mobile Actions: Katalog, Hudud, AI, Sevimlilar */}
              <div className="flex items-center gap-1.5">
                <button 
                  type="button" 
                  onClick={() => setIsRegionModalOpen(true)}
                  className="flex items-center gap-0.5 px-2 py-1 rounded-lg text-xs font-bold text-[#475569] bg-white border border-[#E7E9F2] max-w-[120px] truncate"
                  title="Yetkazib berish hududi"
                >
                  <MapPin className="w-3 h-3 text-[#6366F1] shrink-0" />
                  <span className="truncate">{selectedRegion.replace(' shahri', '').replace(' viloyati', '')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsAiDrawerOpen(true)}
                  className="p-1.5 rounded-lg bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-xs"
                  title="AI Maslahatchi"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>

                <Link
                  href="/my-requests"
                  className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg bg-white border border-[#E7E9F2]"
                  title="So‘rovlarim"
                  aria-label="So‘rovlarim"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                </Link>

                <button
                  type="button"
                  onClick={() => setIsFavoritesOpen(true)}
                  className="relative p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg bg-white border border-[#E7E9F2]"
                  title="Sevimlilar"
                >
                  <Heart className={`w-3.5 h-3.5 ${Object.keys(favorites).length > 0 ? 'text-rose-500 fill-rose-500' : ''}`} />
                  {Object.keys(favorites).length > 0 && (
                    <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-rose-500 text-white text-[8px] font-bold flex items-center justify-center">
                      {Object.keys(favorites).length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: 100% Full Width Hero Search Bar on Mobile */}
            <form className="flex items-center gap-1.5 w-full" onSubmit={handleSearchSubmit}>
              <div className="search-box flex-1 w-full !max-w-none !m-0 !py-1.5 !px-3 shadow-xs">
                <span className="text-[#64748B]">
                  <Search className="w-4 h-4 text-[#6366F1]" />
                </span>
                <input 
                  type="text" 
                  name="q" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mahsulot qidirish... (iPhone, TV, konditsioner)" 
                  autoComplete="off"
                  className="!text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveQuery('');
                    }}
                    className="text-[#94A3B8] hover:text-[#0F172A] p-0.5 text-xs"
                    title="Tozalash"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button 
                  type="button" 
                  onClick={() => setIsPhotoModalOpen(true)}
                  className="btn-photo !w-7 !h-7" 
                  aria-label="Foto orqali qidirish" 
                  title="Foto orqali qidirish"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="submit"
                className="px-3.5 h-[38px] rounded-full bg-[#6366F1] hover:bg-[#4F46E5] text-white font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer shrink-0"
              >
                Qidirish
              </button>
            </form>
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
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    📍 {selectedRegion}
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
                  <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider mr-1">Tavsiya:</span>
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

            {/* Xaridor kabineti: yuborilgan talablar va ularga kelgan takliflar */}
            <Link
              href="/my-requests"
              className="mt-4 flex items-center gap-3 bg-white border border-[#E7E9F2] hover:border-[#6366F1] rounded-2xl px-4 py-3.5 transition"
            >
              <span className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#4F46E5] flex items-center justify-center shrink-0">
                <ClipboardList className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-extrabold text-[#0F172A]">So‘rovlarim</span>
                <span className="block text-xs text-[#64748B]">Yuborgan talablaringiz va sotuvchilar takliflari</span>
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
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[#64748B]">
              <button 
                type="button" 
                onClick={() => {
                  setActiveQuery('');
                  setSearchQuery('');
                  window.scrollTo({ top: 0 });
                }}
                className="hover:text-[#6366F1] flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Katalogga qaytish</span>
              </button>
              <span>/</span>
              <span className="text-[#0F172A] font-bold truncate max-w-[200px] sm:max-w-none">&ldquo;{activeQuery}&rdquo;</span>
            </div>

            {/* Results Head */}
            <div className="results-head flex flex-wrap items-center justify-between gap-2">
              <h2>
                Natijalar: <span>{totalResultsCount || products.length} ta tekshirilgan taklif</span> — &ldquo;{activeQuery}&rdquo;
              </h2>

              {/* Quick Category / Dynamic Chips */}
              {dynamicChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {dynamicChips.slice(0, 4).map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSearchQuery(chip);
                        executeSearch(chip);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-[#E7E9F2] text-[#475569] hover:text-[#6366F1] hover:border-[#6366F1] transition cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Loading Indicator */}
            {isLoading && (
              <div className="my-6 p-6 rounded-2xl bg-white border border-[#E7E9F2] shadow-sm flex items-center justify-center gap-3">
                <div className="w-5 h-5 border-2 border-[#6366F1] border-t-transparent rounded-full animate-spin"></div>
                <span className="text-sm font-bold text-[#6366F1]">O‘zbekiston rasmiy do‘konlaridan narxlar saralanmoqda...</span>
              </div>
            )}

            {/* Aniqlashtirish: keng so'rovda brend / o'lcham / byudjet — bosilsa qidiruv shu variant bilan qayta bajariladi */}
            {clarify && !isLoading && (
              <div className="my-3 rounded-2xl bg-white border border-[#DDE2FB] p-3.5 sm:p-4 space-y-3">
                <div>
                  <div className="text-sm font-extrabold text-[#0F172A]">{clarify.question}</div>
                  {clarify.market && <div className="text-[11px] text-[#64748B] mt-0.5">{clarify.market}</div>}
                </div>
                {clarify.groups.map((g) => (
                  <div key={g.id} className="space-y-1.5">
                    <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#64748B]">{g.label}</div>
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
                          className="px-3 py-1.5 rounded-xl bg-[#F7F8FC] hover:bg-[#EEF0FF] border border-[#E7E9F2] hover:border-[#6366F1] text-xs font-bold text-[#334155] hover:text-[#4338CA] transition cursor-pointer"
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
              <div className={`my-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${budgetNote.over ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                {budgetNote.over
                  ? `${budgetNote.max.toLocaleString('ru-RU')} so‘mgacha taklif topilmadi — eng yaqin (qimmatroq) variantlar ko‘rsatilmoqda.`
                  : `Faqat ${budgetNote.max.toLocaleString('ru-RU')} so‘mgacha bo‘lgan takliflar ko‘rsatilmoqda.`}
              </div>
            )}

            {/* =================================================================
                A. BEST BANNER (Eng arzon narx toj bilan)
                ================================================================= */}
            {bestBanner && bestBanner.title && !isLoading && (
              <div className="best-banner">
                <div className="best-media">
                  <ProductImage className="best-img" src={bestBanner.image} alt={bestBanner.title} />
                  <span className="best-crown" title="Eng arzon taklif">👑</span>
                </div>
                <div className="best-info">
                  <div className="t">Eng arzon narx</div>
                  <div className="n" title={bestBanner.title}>{bestBanner.title}</div>
                  <div className="best-store">
                    <span className="w-3.5 h-3.5 flex items-center justify-center">
                      {getStoreBrandConfig(bestBanner.store).logoSvg}
                    </span>
                    {bestBanner.link ? (
                      <a href={bestBanner.link} target="_blank" rel="noopener noreferrer" className="hover:underline inline-flex items-center gap-1" title="Do‘kon saytida ochish">
                        {bestBanner.store} <ExternalLink className="w-3 h-3 opacity-60" />
                      </a>
                    ) : (
                      <span>{bestBanner.store}</span>
                    )}
                  </div>
                </div>
                <div className="best-right">
                  <div className="p">{bestBanner.price}</div>
                  <div className="flex flex-wrap items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const p = products.find((x) => (x.directUrl || x.link) === bestBanner.link) || displayedProducts[0] || products[0];
                        if (p) setCheaperModalProduct(p);
                      }}
                      className="btn-open !bg-gradient-to-r !from-[#6366F1] !to-[#4F46E5] hover:!from-[#4F46E5] hover:!to-[#4338CA] !px-4 !py-2.5 !text-xs !font-black !shadow-md !shadow-indigo-500/20 active:scale-95 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300 animate-pulse" />
                      <span>Yanada arzonroq olish</span>
                    </button>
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
              selectedBrand={selectedBrand}
              selectedStore={selectedStore}
              onBrand={setSelectedBrand}
              onStore={setSelectedStore}
            />

            {brandCounts.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-1 -mx-1 px-1">
                <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider shrink-0 mr-1">Brend:</span>
                <button
                  type="button"
                  onClick={() => setSelectedBrand('all')}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${selectedBrand === 'all' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-[#475569] border-[#E7E9F2]'}`}
                >
                  Barchasi
                </button>
                {brandCounts.map(([b, n]) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setSelectedBrand(selectedBrand === b ? 'all' : b)}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${selectedBrand === b ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-[#475569] border-[#E7E9F2] hover:border-[#2563EB]'}`}
                  >
                    {b} <span className="opacity-70">{n}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="filters" id="filters">
              {/* Store Pills */}
              <div className="fstores">
                <button
                  type="button"
                  onClick={() => setSelectedStore('all')}
                  className={`fpill ${selectedStore === 'all' ? 'active' : ''}`}
                >
                  <span>Barchasi</span>
                  <span className="n">{products.length}</span>
                </button>

                {Object.entries(storeCounts).map(([storeName, count]) => {
                  const brand = getStoreBrandConfig(storeName);
                  const isActive = selectedStore.toLowerCase() === storeName.toLowerCase();

                  return (
                    <button
                      key={storeName}
                      type="button"
                      onClick={() => setSelectedStore(isActive ? 'all' : storeName)}
                      className={`fpill ${isActive ? 'active' : ''}`}
                    >
                      <span className="w-3.5 h-3.5 flex items-center justify-center">
                        {brand.logoSvg}
                      </span>
                      <span>{storeName}</span>
                      <span className="n">{count}</span>
                    </button>
                  );
                })}
              </div>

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
                  <span className="text-[11px] font-bold text-[#64748B]">so‘m</span>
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
                  <p className="text-[#64748B] font-semibold text-sm">
                    Ushbu filtrlar bo‘yicha tovar topilmadi. Filtr parametrlarini tozalab ko‘ring.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStore('all');
                      setSelectedBrand('all');
                      setMinPrice('');
                      setMaxPrice('');
                    }}
                    className="mt-3 px-4 py-2 bg-[#EEF0FF] text-[#6366F1] font-bold text-xs rounded-xl hover:bg-[#6366F1] hover:text-white transition cursor-pointer"
                  >
                    Filtrlarni tozalash
                  </button>
                </div>
              ) : (
                displayedProducts.map((prod, index) => {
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
                                className="px-2 py-0.5 rounded-full bg-indigo-50 text-[#4338CA] border border-indigo-200 text-[10px] font-extrabold"
                                title="Shu modelni turli do‘konlarda yonma-yon ko‘rish"
                              >
                                🏪 {stores} ta do‘konda — solishtirish
                              </button>
                            );
                          })()}
                          {index === 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold flex items-center gap-1">
                              👑 Eng past narx
                            </span>
                          )}
                          {prod.storeBadge && index !== 0 && (
                            <span className="text-[10px] text-[#64748B] font-semibold">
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
                            className={`px-1.5 sm:px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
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
                            className="px-1.5 sm:px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#4338CA] text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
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
                            className="px-1.5 sm:px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-[#475569] text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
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

                        {/* Yanada arzonroq olish (Talab yuborish / Do'konga o'tish) */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCheaperModalProduct(prod);
                          }}
                          className="btn-open !bg-gradient-to-r !from-[#6366F1] !to-[#4F46E5] hover:!from-[#4F46E5] hover:!to-[#4338CA] !px-4 !py-2.5 !text-xs !font-black !shadow-md !shadow-indigo-500/20 active:scale-95 flex items-center gap-1.5 cursor-pointer"
                          title="Sotuvchilardan bundan ham arzon narx so‘rash (talab yuborish)"
                        >
                          <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300 animate-pulse" />
                          <span>Yanada arzonroq olish</span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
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
                    <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-[#4338CA] text-[9px] font-black">
                      GPT-4o-mini
                    </span>
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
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
              <div className="font-black text-[#4338CA] flex items-center gap-1.5 text-[11px]">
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
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-white border border-[#E7E9F2] text-[#475569] hover:border-[#6366F1] hover:text-[#6366F1] transition cursor-pointer active:scale-95"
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
              <p className="text-[11px] text-[#64748B] mt-0.5">yoki faylni tanlash uchun bosing</p>
            </div>

            <div>
              <p className="text-[11px] font-bold text-[#64748B] mb-2">Namuna rasmlar:</p>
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
                    <span className="text-[11px] font-bold text-[#0F172A]">{item.title}</span>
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
                      <p className="text-[10px] text-[#64748B]">{item.source}</p>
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
                <span className="text-[#64748B] block text-[10px] font-bold">Yetkazib berish</span>
                <span className="font-extrabold text-[#0F172A] mt-0.5 block">{selectedProduct.deliveryInfo || 'Do‘kondan aniqlang'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F8FC] border border-[#E7E9F2]">
                <span className="text-[#64748B] block text-[10px] font-bold">Kafolat muddati</span>
                <span className="font-extrabold text-[#0F172A] mt-0.5 block">{selectedProduct.warranty || 'Do‘kondan aniqlang'}</span>
              </div>
            </div>

            {/* Asosiy amal: talab yuborish; do'kon nomi — mahsulot sahifasiga havola */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setSpecsProduct(selectedProduct);
                  setIsSpecsModalOpen(true);
                }}
                className="px-3 py-3 rounded-xl border border-[#DDE2FB] text-[#4338CA] text-xs font-extrabold"
              >
                📋 Parametrlar
              </button>
              <button
                type="button"
                onClick={() => {
                  setCheaperModalProduct(selectedProduct);
                  setSelectedProduct(null);
                }}
                className="btn-open flex-1 justify-center text-center py-3 !bg-gradient-to-r !from-[#6366F1] !to-[#4F46E5]"
              >
                <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
                <span>Yanada arzonroq olish</span>
              </button>
            </div>
            <p className="text-center text-[11px] text-[#64748B]">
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
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase">
                        {alt.storeBadge || 'Arzonroq muqobil'}
                      </span>
                      <h4 className="font-bold text-xs text-[#0F172A] mt-1">{alt.title}</h4>
                      <p className="text-[11px] text-[#64748B]">{alt.source}{alt.warranty ? ` · ${alt.warranty}` : ''}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <div className="text-right">
                      <div className="text-sm font-black text-[#6366F1]">{alt.price}</div>
                      <div className="text-[10px] text-emerald-600 font-bold">🚚 {selectedRegion}da mavjud</div>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E7E9F2] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7E9F2]">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-[#0F172A]">
                    Yetkazib berish hududini tanlang
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Har bir viloyat bo‘yicha aniq narxlar va rasmiy do‘konlar ko‘rsatiladi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRegionModalOpen(false)}
                className="w-8 h-8 rounded-lg text-[#94A3B8] hover:text-[#0F172A] flex items-center justify-center hover:bg-[#F1F3FB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                'Toshkent shahri', 'Toshkent viloyati', 'Samarqand', 'Farg‘ona',
                'Andijon', 'Namangan', 'Buxoro', 'Xorazm',
                'Qashqadaryo', 'Surxondaryo', 'Jizzax', 'Sirdaryo',
                'Navoiy', 'Qoraqalpog‘iston'
              ].map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => handleSelectRegion(reg)}
                  className={`p-3 rounded-2xl border text-xs font-bold text-left transition flex items-center justify-between cursor-pointer ${
                    selectedRegion === reg
                      ? 'border-[#6366F1] bg-[#EEF0FF] text-[#4338CA]'
                      : 'border-[#E7E9F2] bg-[#FAFBFD] hover:bg-white text-[#334155]'
                  }`}
                >
                  <span>{reg}</span>
                  {selectedRegion === reg && <Check className="w-4 h-4 text-[#6366F1]" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Request Success Toast */}
      {requestSuccessToast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:max-w-md z-50 bg-[#16A34A] text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs sm:text-sm font-bold animate-fade-in">
          <Check className="w-5 h-5 shrink-0" />
          <span>{requestSuccessToast}</span>
        </div>
      )}

      {/* =========================================================================
          8b. YANADA ARZONROQ OLISH (TALAB YUBORISH / DO'KONDAN OLISH MODALI)
          ========================================================================= */}
      {cheaperModalProduct && (
        <CheaperRequestModal
          item={cheaperModalProduct}
          defaultRegion={selectedRegion}
          onClose={() => setCheaperModalProduct(null)}
          onSuccess={(msg) => {
            setCheaperModalProduct(null);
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
