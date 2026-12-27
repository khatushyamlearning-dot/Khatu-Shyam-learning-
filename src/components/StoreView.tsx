import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Crown,
  Gift,
  Home,
  Lock,
  LogOut,
  Maximize2,
  Mic,
  Minimize2,
  PhoneCall,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  User,
  X,
  Zap,
  MessageCircle,
  CalendarClock,
} from 'lucide-react';
import {
  STORE_CATEGORIES,
  type ComingSoonItem,
  type DeviceInfo,
  type HeroBanner,
  type PortalSettings,
  type StoreCategory,
  type StoreItemPublic,
  type StudentSession,
} from '../types.ts';
import { api } from '../lib/api.ts';
import { AppCardIcon, BrandEmblem, CategoryThumbnailArt, getCategoryIcon } from './BrandEmblem.tsx';

interface Props {
  session: StudentSession;
  deviceInfo: DeviceInfo;
  settings: PortalSettings;
  banners: HeroBanner[];
  soonItems: ComingSoonItem[];
  hasAdminToken: boolean;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

type DockTab = 'home' | 'owner' | 'soon';

export function StoreView({
  session,
  deviceInfo,
  settings: initialSettings,
  banners: initialBanners,
  soonItems: initialSoon,
  hasAdminToken,
  onOpenAdmin,
  onLogout,
}: Props) {
  const [settings, setSettings] = useState(initialSettings);
  const [banners, setBanners] = useState(initialBanners);
  const [soonItems, setSoonItems] = useState(initialSoon);
  const [items, setItems] = useState<StoreItemPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [dockTab, setDockTab] = useState<DockTab>('home');
  const [category, setCategory] = useState<StoreCategory | 'All'>('All');
  const [search, setSearch] = useState('');
  const [listening, setListening] = useState(false);
  const [bannerIdx, setBannerIdx] = useState(0);

  // Screenshot 2 bottom-sheet Server Picker
  const [selectedItem, setSelectedItem] = useState<StoreItemPublic | null>(null);
  const [launchingSrvId, setLaunchingSrvId] = useState<string | null>(null);

  // Screenshot 1 Protected Hidden Viewer
  const [viewer, setViewer] = useState<{
    viewerPath: string;
    title: string;
    serverLabel: string;
    fastMode: boolean;
    key: number;
  } | null>(null);
  const [viewerFullscreen, setViewerFullscreen] = useState(false);
  const [viewerLoading, setViewerLoading] = useState(false);
  const viewerContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewer) return;
    setViewerLoading(true);
    const t = window.setTimeout(() => setViewerLoading(false), 3000);
    return () => window.clearTimeout(t);
  }, [viewer?.key, viewer?.viewerPath, viewer?.fastMode]);

  const loadCatalog = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getStoreCatalog(session.token);
      setItems(data.items);
      setSettings(data.settings);
      setBanners(data.banners);
      setSoonItems(data.soonItems);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load store.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token]);

  // Auto-slide hero banners
  useEffect(() => {
    if (banners.length <= 1) return;
    const t = window.setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % banners.length);
    }, 4800);
    return () => window.clearInterval(t);
  }, [banners.length]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [items, category, search]);

  const appItems = useMemo(
    () => filteredItems.filter((i) => i.cardStyle === 'app_card' || i.category === 'Apps'),
    [filteredItems],
  );

  const thumbnailItems = useMemo(
    () => filteredItems.filter((i) => i.cardStyle !== 'app_card' && i.category !== 'Apps'),
    [filteredItems],
  );

  const handleVoiceSearch = () => {
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      setListening(true);
      rec.onresult = (ev: SpeechRecognitionEvent) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        setSearch(transcript);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleOpenServer = async (item: StoreItemPublic, serverId: string) => {
    setLaunchingSrvId(serverId);
    try {
      const ticket = await api.requestViewerTicket(session.token, item.id, serverId, deviceInfo.deviceId);
      setSelectedItem(null);
      setViewer({
        viewerPath: ticket.viewerPath,
        title: ticket.title,
        serverLabel: ticket.serverLabel,
        fastMode: ticket.mode === 'direct_embed',
        key: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch protected viewer.');
    } finally {
      setLaunchingSrvId(null);
    }
  };

  const toggleFullscreen = async () => {
    if (!viewerContainerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await viewerContainerRef.current.requestFullscreen();
        setViewerFullscreen(true);
      } else {
        await document.exitFullscreen();
        setViewerFullscreen(false);
      }
    } catch {
      setViewerFullscreen((v) => !v);
    }
  };

  const activeBanner = banners[bannerIdx % Math.max(1, banners.length)];

  // Full-Screen Protected Hidden Viewer (Screenshot 1 header, ZERO URL bar, ZERO community popup!)
  if (viewer) {
    return (
      <div
        ref={viewerContainerRef}
        className="fixed inset-0 z-[100] bg-[#05060b] flex flex-col"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="h-14 shrink-0 px-3 sm:px-4 bg-[#0b0d16]/95 border-b border-amber-500/25 flex items-center justify-between gap-2 backdrop-blur-md">
          <button
            onClick={() => {
              if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
              setViewer(null);
            }}
            className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/15 hover:border-amber-400/60 flex items-center justify-center text-white cursor-pointer shrink-0 transition-colors"
            aria-label="Back to store"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex flex-col items-center min-w-0">
            <div className="font-display font-bold text-sm sm:text-base text-white truncate max-w-[60vw]">
              {viewer.serverLabel} — {viewer.title}
            </div>
            <div className="h-0.5 w-10 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 mt-0.5" />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setViewer({ ...viewer, fastMode: !viewer.fastMode, key: Date.now() })}
              title={viewer.fastMode ? 'Switch to Shield Proxy' : 'Switch to Fast Direct Mode'}
              className={`h-9 px-2.5 rounded-full border text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewer.fastMode
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
              }`}
            >
              {viewer.fastMode ? <Zap className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{viewer.fastMode ? 'Fast' : 'Shield'}</span>
            </button>
            <button
              onClick={() => setViewer({ ...viewer, key: Date.now() })}
              className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/15 hover:border-amber-400/60 flex items-center justify-center text-white cursor-pointer transition-colors"
              aria-label="Refresh viewer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={toggleFullscreen}
              className="hidden sm:flex w-9 h-9 rounded-full bg-white/[0.06] border border-white/15 hover:border-amber-400/60 items-center justify-center text-white cursor-pointer transition-colors"
              aria-label="Toggle fullscreen"
            >
              {viewerFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="relative flex-1 w-full bg-[#05070e]">
          {viewerLoading && (
            <div className="absolute inset-0 z-10 bg-[#05070e]/90 flex flex-col items-center justify-center gap-3 pointer-events-none">
              <RefreshCw className="w-7 h-7 text-amber-400 animate-spin" />
              <div className="text-xs font-semibold text-amber-200 tracking-wide">
                {viewer.fastMode ? 'Opening in Fast Mode...' : 'Opening protected view...'}
              </div>
            </div>
          )}
          <iframe
            key={viewer.key}
            src={viewer.fastMode ? `${viewer.viewerPath}?__ksl_fast=1` : viewer.viewerPath}
            title={viewer.title}
            referrerPolicy="same-origin"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write; accelerometer; gyroscope; microphone; camera"
            allowFullScreen
            onLoad={() => setViewerLoading(false)}
            sandbox="allow-scripts allow-forms allow-same-origin allow-presentation allow-downloads allow-modals"
            className="w-full h-full bg-[#05070e] border-0"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-store-canvas text-slate-100 pb-28">
      {/* Top Bar matching Screenshot 4 */}
      <header className="sticky top-0 z-30 bg-[#050914]/90 backdrop-blur-xl border-b border-sky-500/15">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandEmblem logoUrl={settings.logoUrl} size="sm" />
              <div className="min-w-0">
                <h1 className="font-display font-extrabold text-sm sm:text-base tracking-wide text-white uppercase truncate">
                  {settings.appName}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/70 border border-emerald-400/50 text-emerald-300 text-[10px] sm:text-xs font-bold tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                LIVE
              </span>
              {hasAdminToken && (
                <button
                  onClick={onOpenAdmin}
                  className="px-3 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-amber-500/30 transition-colors"
                >
                  <Lock className="w-3 h-3" />
                  Admin
                </button>
              )}
              <button
                onClick={onLogout}
                title="Sign out"
                className="w-8 h-8 rounded-full bg-white/5 border border-white/15 hover:border-rose-400/60 flex items-center justify-center text-slate-300 hover:text-rose-300 cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Glowing Search Bar (only on Home tab) */}
          {dockTab === 'home' && (
            <div className="flex items-center gap-2.5 h-11 sm:h-12 px-4 rounded-2xl bg-[#0a1224]/90 border border-sky-400/30 focus-within:border-sky-400/75 shadow-[0_0_24px_rgba(14,165,233,0.12)] transition-all">
              <Search className="w-4 h-4 text-emerald-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="SEARCH APP, BATCH, BOOKS, TEST, CRICKET..."
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-medium text-white placeholder:text-slate-400/85 focus:outline-none tracking-wide"
              />
              {search && (
                <button onClick={() => setSearch('')} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleVoiceSearch}
                title="Voice search"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${listening ? 'bg-emerald-500/25 text-emerald-300' : 'text-emerald-400 hover:bg-white/5'}`}
              >
                <Mic className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-4 space-y-5">
        {dockTab === 'home' && (
          <>
            {/* Hero Banner Carousel matching Screenshot 4 */}
            {activeBanner && !search && (
              <div
                className="relative rounded-3xl overflow-hidden border border-sky-400/35 shadow-[0_0_40px_rgba(14,165,233,0.2)] cursor-pointer"
                onClick={() => setCategory(activeBanner.ctaCategory || 'All')}
                style={{
                  background: `linear-gradient(135deg, ${activeBanner.accentFrom} 0%, ${activeBanner.accentTo} 100%)`,
                }}
              >
                {activeBanner.imageUrl && (
                  <img
                    src={activeBanner.imageUrl}
                    alt={activeBanner.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-55"
                  />
                )}
                <div className="relative z-10 px-6 py-8 sm:py-12 text-center bg-gradient-to-t from-black/75 via-black/35 to-black/20">
                  <h2 className="font-display font-extrabold text-2xl sm:text-4xl text-white tracking-tight uppercase drop-shadow-[0_0_24px_rgba(56,189,248,0.45)] mb-2 text-balance">
                    {activeBanner.title}
                  </h2>
                  <p className="text-xs sm:text-sm font-bold tracking-[0.2em] text-amber-300 uppercase mb-4">
                    {activeBanner.subtitle}
                  </p>
                  <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/15 border border-white/25 text-white text-xs font-bold backdrop-blur-sm">
                    {activeBanner.ctaLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>

                  {banners.length > 1 && (
                    <div className="flex items-center justify-center gap-2 mt-5" onClick={(e) => e.stopPropagation()}>
                      {banners.map((b, idx) => (
                        <button
                          key={b.id}
                          onClick={() => setBannerIdx(idx)}
                          aria-label={`Slide ${idx + 1}`}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === bannerIdx ? 'w-6 bg-sky-400 shadow-[0_0_10px_#38bdf8]' : 'w-2 bg-white/40'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Scrolling Marquee + Telegram Join Now strip matching Screenshot 4 */}
            <div className="rounded-2xl overflow-hidden border border-sky-400/30 bg-[#081221]/90 flex items-stretch shadow-[0_0_24px_rgba(14,165,233,0.1)]">
              <div className="flex-1 overflow-hidden flex items-center py-2.5">
                <div className="animate-marquee whitespace-nowrap text-xs font-bold tracking-[0.14em] text-slate-100 uppercase">
                  <span className="px-4">{settings.storeMarqueeText}</span>
                  <span className="px-4">{settings.storeMarqueeText}</span>
                </div>
              </div>
              <a
                href={settings.telegramUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 px-3.5 sm:px-5 py-2.5 bg-gradient-to-r from-sky-700 to-cyan-600 hover:brightness-110 transition-all flex items-center gap-2 text-white border-l border-sky-400/30"
              >
                <div className="w-7 h-7 rounded-full bg-sky-400/30 flex items-center justify-center">
                  <Send className="w-3.5 h-3.5" />
                </div>
                <div className="text-left leading-tight">
                  <div className="text-[9px] font-semibold tracking-wider opacity-90 uppercase">Telegram</div>
                  <div className="text-[11px] font-extrabold tracking-wide uppercase whitespace-nowrap">Join Now</div>
                </div>
              </a>
            </div>

            {/* Category Filter Bar (ALL 10 Requested Categories!) */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
              {(['All', ...STORE_CATEGORIES] as const).map((cat) => {
                const active = category === cat;
                const Icon = cat === 'All' ? Crown : getCategoryIcon(cat);
                return (
                  <button
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`h-10 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                      active
                        ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.45)]'
                        : 'bg-[#0b1020]/85 text-slate-300 border-white/10 hover:border-amber-400/45 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>

            {session.mode === 'demo' && (
              <div className="rounded-2xl bg-amber-950/35 border border-amber-500/35 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="text-amber-200 font-medium">
                  Viewing in <strong>Demo Mode</strong>. Full VIP unlocks after payment approval.
                </span>
                <button onClick={onLogout} className="text-amber-300 font-bold underline underline-offset-4 whitespace-nowrap cursor-pointer">
                  Upgrade
                </button>
              </div>
            )}

            {error && (
              <div className="rounded-2xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                {error}
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 pt-2">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-56 rounded-3xl bg-white/[0.04] animate-pulse border border-white/10" />
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-3xl bg-white/[0.03] border border-white/10 py-14 px-4 text-center">
                <p className="text-sm font-semibold text-slate-300 mb-1">No items match your filter</p>
                <p className="text-xs text-slate-500 mb-4">Try another category or clear your search term.</p>
                <button
                  onClick={() => {
                    setCategory('All');
                    setSearch('');
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  Show All Items
                </button>
              </div>
            ) : (
              <div className="space-y-8">
                {/* APPS SECTION — Exact Screenshots 4 & 5 Style! */}
                {appItems.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="font-display text-lg sm:text-xl font-extrabold text-white tracking-tight">
                        VIP Study Apps
                      </h2>
                      <span className="text-xs text-amber-300/80 font-mono-num">
                        {appItems.length} Protected Apps
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-6 sm:gap-5 pt-2">
                      {appItems.map((item) => (
                        <div
                          key={item.id}
                          className="relative rounded-3xl glow-app-card p-3.5 sm:p-5 pt-7 flex flex-col items-center text-center transition-transform duration-200 hover:-translate-y-1"
                        >
                          {/* Top Crown VIP badge */}
                          {(item.isVip || item.badge) && (
                            <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[10px] font-extrabold tracking-wider uppercase inline-flex items-center gap-1 shadow-[0_4px_14px_rgba(245,158,11,0.55)] whitespace-nowrap">
                              <Crown className="w-3 h-3" />
                              {item.badge || 'VIP'}
                            </span>
                          )}

                          <div className="mb-3.5">
                            <AppCardIcon item={item} />
                          </div>

                          <h3 className="font-display font-extrabold text-sm sm:text-base text-white tracking-wide uppercase line-clamp-1 mb-1">
                            {item.title}
                          </h3>
                          <p className="text-[11px] text-amber-300/80 mb-4 line-clamp-1">
                            {item.subtitle || 'Protected Hidden View'}
                          </p>

                          <button
                            onClick={() => setSelectedItem(item)}
                            className="mt-auto w-full h-10 sm:h-11 px-3 rounded-full glow-indigo-pill text-white font-extrabold text-[11px] sm:text-xs tracking-wider uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-95"
                          >
                            <span className="truncate">Open This App</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* ALL OTHER 9 CATEGORIES — Thumbnail Card Layout */}
                {thumbnailItems.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="font-display text-lg sm:text-xl font-extrabold text-white tracking-tight">
                        {category === 'All' ? 'Batches, Books, Tests & More' : category}
                      </h2>
                      <span className="text-xs text-slate-400 font-mono-num">
                        {thumbnailItems.length} Resources
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {thumbnailItems.map((item) => (
                        <article
                          key={item.id}
                          className="group rounded-3xl overflow-hidden bg-[#0c101d]/95 border border-white/12 hover:border-amber-400/50 shadow-[0_10px_30px_-15px_rgba(0,0,0,0.85)] flex flex-col transition-all"
                        >
                          <div className="relative">
                            <CategoryThumbnailArt item={item} />
                            <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                              <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-amber-300 text-[10px] font-bold tracking-wider uppercase">
                                {item.category}
                              </span>
                              {item.badge && (
                                <span className="px-2.5 py-1 rounded-full bg-amber-500 text-black text-[10px] font-extrabold tracking-wider uppercase">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-4 flex-1 flex flex-col">
                            <h3 className="font-display font-bold text-base text-white mb-1 line-clamp-1">
                              {item.title}
                            </h3>
                            <p className="text-xs text-amber-300/85 mb-2 line-clamp-1">
                              {item.subtitle}
                            </p>
                            <p className="text-xs text-slate-400 line-clamp-2 mb-4 leading-relaxed">
                              {item.description}
                            </p>

                            <div className="mt-auto flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                              <span className="font-mono-num text-xs font-extrabold text-emerald-300">
                                {item.priceText || 'FREE'}
                              </span>
                              <button
                                onClick={() => setSelectedItem(item)}
                                className="h-9 px-4 rounded-full glow-amber-btn text-black font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
                              >
                                <span>{item.category === 'Khatu Premium Number' ? 'Book Number' : 'Open Now'}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </>
        )}

        {/* OWNER TAB */}
        {dockTab === 'owner' && (
          <div className="max-w-2xl mx-auto space-y-4">
            <div className="rounded-3xl bg-[#0c0f1b]/95 border border-amber-500/35 p-6 text-center shadow-[0_0_40px_rgba(245,158,11,0.12)]">
              <div className="flex justify-center mb-4">
                <BrandEmblem logoUrl={settings.logoUrl} size="lg" />
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white mb-1">{settings.ownerName}</h2>
              <p className="text-xs text-amber-400 font-semibold mb-3">{settings.ownerHandle}</p>
              <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto mb-5">{settings.ownerBio}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href={settings.telegramUrl || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-12 rounded-2xl bg-sky-500/20 border border-sky-400/45 text-sky-200 font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-sky-500/30 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  Telegram Channel
                </a>
                <a
                  href={settings.whatsappUrl || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-500/30 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp Support
                </a>
              </div>
            </div>

            {/* Active Student & Device Lock Card */}
            <div className="rounded-3xl bg-[#0b0e18]/95 border border-white/12 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Your Account &amp; Locked Device
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-black/50 border border-white/10 p-3">
                  <div className="text-slate-400 mb-0.5">Name</div>
                  <div className="text-white font-semibold truncate">{session.name}</div>
                </div>
                <div className="rounded-xl bg-black/50 border border-white/10 p-3">
                  <div className="text-slate-400 mb-0.5">Mobile</div>
                  <div className="text-amber-300 font-mono-num font-semibold">{session.phone}</div>
                </div>
                <div className="rounded-xl bg-black/50 border border-white/10 p-3 col-span-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-400 mb-0.5">Device Lock Fingerprint</div>
                    <div className="text-emerald-300 font-mono-num font-semibold">{deviceInfo.deviceId}</div>
                    <div className="text-[11px] text-slate-500">{deviceInfo.deviceLabel}</div>
                  </div>
                  <Smartphone className="w-5 h-5 text-emerald-400 shrink-0" />
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-2">
                <button
                  onClick={() => navigator.clipboard?.writeText(`KSL-${deviceInfo.deviceId.slice(-6)}`)}
                  className="flex-1 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5" />
                  Copy Referral (₹{settings.referralReward})
                </button>
                <button
                  onClick={onLogout}
                  className="h-10 px-4 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              </div>
            </div>
          </div>
        )}

        {/* COMING SOON TAB */}
        {dockTab === 'soon' && (
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-extrabold text-white">Upcoming Releases</h2>
              <span className="text-xs text-amber-300 font-mono-num">{soonItems.length} Drops</span>
            </div>

            {soonItems.length === 0 ? (
              <div className="rounded-3xl bg-white/[0.03] border border-white/10 p-10 text-center text-sm text-slate-400">
                No upcoming releases scheduled yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {soonItems.map((s) => (
                  <div key={s.id} className="rounded-3xl bg-[#0c101d]/95 border border-amber-500/25 p-5 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        {s.category}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono-num text-emerald-300">
                        <CalendarClock className="w-3.5 h-3.5" />
                        {s.launchDate || 'TBA'}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-base text-white">{s.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{s.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Floating Navigation Dock matching Screenshots 4 & 5 */}
      <nav className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-md">
        <div className="grid grid-cols-3 p-1.5 rounded-3xl bg-[#0a0c14]/92 backdrop-blur-xl border border-amber-500/25 shadow-[0_14px_40px_rgba(0,0,0,0.85)]">
          {[
            { id: 'home' as DockTab, label: 'HOME', icon: Home },
            { id: 'owner' as DockTab, label: 'OWNER', icon: User },
            { id: 'soon' as DockTab, label: 'SOON', icon: Clock },
          ].map((tab) => {
            const active = dockTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setDockTab(tab.id)}
                className={`h-12 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-b from-amber-500/25 to-amber-600/10 border border-amber-400/45 text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.18)]'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-bold tracking-wider">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Server Picker Bottom Sheet matching Screenshot 2 */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="animate-sheet-up w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0e111b] border-t sm:border border-amber-500/35 p-5 pb-safe shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-white/20 mx-auto mb-4 sm:hidden" />

            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-14 h-14 rounded-2xl overflow-hidden bg-black border border-amber-400/40 flex items-center justify-center shrink-0">
                  {selectedItem.iconUrl ? (
                    <img src={selectedItem.iconUrl} alt={selectedItem.title} className="w-full h-full object-cover" />
                  ) : (
                    <Crown className="w-6 h-6 text-amber-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-extrabold text-lg text-white uppercase truncate">
                    {selectedItem.title}
                  </h3>
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider mt-0.5">
                    <span className="text-slate-400">{selectedItem.category}</span>
                    <span className="text-amber-400">·</span>
                    <span className="text-amber-300">{selectedItem.priceText || 'FREE ACCESS'}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedItem(null)}
                className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-4">
              Pick a server below — it opens inside the app in full-screen with hidden link &amp; community blocker active.
            </p>

            <div className="space-y-2.5 max-h-[50dvh] overflow-y-auto">
              {(selectedItem.servers || []).map((srv, idx) => (
                <button
                  key={srv.id}
                  onClick={() => handleOpenServer(selectedItem, srv.id)}
                  disabled={launchingSrvId === srv.id || srv.status === 'maintenance'}
                  className="w-full rounded-2xl bg-[#151a2a] hover:bg-[#1a2135] border border-white/12 hover:border-amber-400/55 p-3.5 flex items-center justify-between gap-3 transition-all cursor-pointer disabled:opacity-50 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-400/30 text-amber-200 font-mono-num font-bold text-sm flex items-center justify-center shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-white truncate">{srv.label}</div>
                      <div className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        {srv.status === 'maintenance' ? 'Maintenance' : 'Ready · in-app player'}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-amber-300 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                    {launchingSrvId === srv.id ? 'Opening...' : 'Open →'}
                  </span>
                </button>
              ))}

              {selectedItem.category === 'Khatu Premium Number' && selectedItem.contactNumber && (
                <a
                  href={`https://wa.me/${selectedItem.contactNumber.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I want to book VIP Number: ${selectedItem.title}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <PhoneCall className="w-4 h-4" />
                  Book on WhatsApp ({selectedItem.priceText})
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Type shims for Web Speech API
interface SpeechRecognitionEvent {
  results?: { [index: number]: { [index: number]: { transcript?: string } } };
}
interface SpeechRecognition {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}
