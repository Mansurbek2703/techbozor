/** Har bir web jarayoni ishga tushganda bir marta bajariladi */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build') return;
    // Avval sahifalar ochilsin, og'ir hisob keyin boshlanadi
    setTimeout(async () => {
      const started = Date.now();
      try {
        const { warmTypeOffers } = await import('./lib/type-offers');
        await warmTypeOffers();
        console.log(`[filtrlar] katalog tayyor: ${Date.now() - started} ms`);
      } catch (e: any) {
        console.warn('[filtrlar] oldindan yuklanmadi:', e?.message);
      }
    }, 3000).unref();
  }
}
