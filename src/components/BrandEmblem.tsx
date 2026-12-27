import { useState } from 'react';
import {
  BookOpen,
  Clapperboard,
  ClipboardCheck,
  Crown,
  Globe2,
  GraduationCap,
  HelpCircle,
  Newspaper,
  PhoneCall,
  Smartphone,
  Trophy,
} from 'lucide-react';
import type { StoreCategory, StoreItemPublic } from '../types.ts';

export function BrandEmblem({
  logoUrl,
  size = 'lg',
  className = '',
}: {
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [imgErr, setImgErr] = useState(false);
  const dim =
    size === 'sm'
      ? 'w-10 h-10 rounded-xl'
      : size === 'md'
        ? 'w-14 h-14 rounded-2xl'
        : size === 'xl'
          ? 'w-24 h-24 sm:w-28 sm:h-28 rounded-3xl'
          : 'w-20 h-20 rounded-2xl';

  if (logoUrl && !imgErr) {
    return (
      <div className={`${dim} overflow-hidden bg-black/80 glow-emblem shrink-0 ${className}`}>
        <img
          src={logoUrl}
          alt="Khatu Shyam Learning"
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dim} relative overflow-hidden bg-gradient-to-br from-[#3a2205] via-[#170e03] to-[#050403] glow-emblem flex items-center justify-center shrink-0 ${className}`}
    >
      <svg viewBox="0 0 120 120" className="w-[86%] h-[86%]">
        <defs>
          <linearGradient id="kslGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="48%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <radialGradient id="kslHalo" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#000" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="52" fill="url(#kslHalo)" />
        <circle cx="60" cy="60" r="46" fill="none" stroke="url(#kslGold)" strokeWidth="2.8" />
        <circle cx="60" cy="60" r="39" fill="none" stroke="#fbbf24" strokeWidth="0.9" strokeDasharray="3 4" opacity="0.65" />
        {/* Peacock crown feather */}
        <path
          d="M60 18 C67 28, 72 34, 80 39 C72 46, 68 54, 60 62 C52 54, 48 46, 40 39 C48 34, 53 28, 60 18 Z"
          fill="url(#kslGold)"
        />
        <ellipse cx="60" cy="41" rx="7" ry="8" fill="#0c4a6e" />
        <circle cx="60" cy="41" r="3.6" fill="#38bdf8" />
        <circle cx="60" cy="40" r="1.4" fill="#e0f2fe" />
        {/* Open Sacred Book */}
        <path
          d="M31 69 Q45 62 60 71 Q75 62 89 69 L89 88 Q75 81 60 90 Q45 81 31 88 Z"
          fill="url(#kslGold)"
          opacity="0.96"
        />
        <line x1="60" y1="71" x2="60" y2="90" stroke="#1f1203" strokeWidth="2" />
      </svg>
    </div>
  );
}

export function AppCardIcon({ item }: { item: Pick<StoreItemPublic, 'title' | 'iconUrl' | 'accentColor'> }) {
  const [imgErr, setImgErr] = useState(false);

  if (item.iconUrl && !imgErr) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full p-0.5 bg-gradient-to-br from-amber-300/70 via-white/30 to-indigo-400/50 shadow-[0_0_24px_rgba(255,255,255,0.14)] mx-auto overflow-hidden">
        <img
          src={item.iconUrl}
          alt={item.title}
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="w-full h-full object-cover rounded-full bg-slate-900"
        />
      </div>
    );
  }

  const t = item.title.toUpperCase();
  if (t.includes('PHYSICS')) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-black border-2 border-white/85 ring-4 ring-white/10 shadow-[0_0_28px_rgba(255,255,255,0.2)] flex items-center justify-center mx-auto">
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border border-white/40 flex flex-col items-center justify-center leading-none">
          <span className="font-display font-extrabold text-xl sm:text-2xl text-white -ml-2 tracking-tight">P</span>
          <span className="font-display font-extrabold text-xl sm:text-2xl text-white ml-2 -mt-2 tracking-tight">W</span>
        </div>
      </div>
    );
  }

  if (t.includes('SCIENCE')) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-yellow-300 border-2 border-sky-300/80 shadow-[0_0_28px_rgba(250,204,21,0.38)] flex flex-col items-center justify-center mx-auto">
        <span className="font-display font-black text-2xl sm:text-[26px] text-slate-950 tracking-tighter leading-none">S&amp;F</span>
        <span className="text-[8px] font-bold text-slate-800 tracking-wide mt-0.5">Science &amp; Fun</span>
      </div>
    );
  }

  if (t.includes('NEXT')) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-slate-700 border-2 border-emerald-400/50 shadow-[0_0_28px_rgba(16,185,129,0.28)] flex items-center justify-center mx-auto">
        <svg viewBox="0 0 64 64" className="w-12 h-12">
          <path d="M18 16 L34 32 L18 48 L27 48 L43 32 L27 16 Z" fill="#10b981" />
          <path d="M29 22 L39 32 L29 42 L35 42 L45 32 L35 22 Z" fill="#34d399" opacity="0.85" />
        </svg>
      </div>
    );
  }

  if (t.includes('RWA')) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white border-[4px] border-red-600 ring-2 ring-slate-200/80 shadow-[0_0_28px_rgba(239,68,68,0.35)] flex flex-col items-center justify-center mx-auto">
        <span className="text-[7px] font-extrabold text-red-700 tracking-widest uppercase">Rojgar</span>
        <div className="bg-sky-500 text-white font-display font-extrabold text-sm px-2.5 py-0.5 rounded-full my-0.5">
          RWA
        </div>
        <span className="text-[7px] font-extrabold text-red-700 tracking-widest uppercase">Ankit</span>
      </div>
    );
  }

  if (t.includes('VIDYAKUL')) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white border border-indigo-200 shadow-[0_0_28px_rgba(99,102,241,0.35)] flex flex-col items-center justify-center mx-auto">
        <span className="font-display font-black text-3xl text-indigo-600 leading-none">V</span>
        <span className="text-[8px] font-extrabold text-slate-700 tracking-[0.18em] mt-1">VIDYAKUL</span>
      </div>
    );
  }

  if (t.includes('SELECTION')) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#11151f] border-2 border-cyan-400/55 shadow-[0_0_28px_rgba(6,182,212,0.35)] flex items-center justify-center mx-auto">
        <span className="font-display font-black text-2xl bg-gradient-to-br from-cyan-300 to-white bg-clip-text text-transparent">SW</span>
      </div>
    );
  }

  if (t.includes('TARGET')) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-black border-2 border-amber-400/80 shadow-[0_0_28px_rgba(245,158,11,0.4)] flex flex-col items-center justify-center mx-auto">
        <span className="font-display font-black text-2xl text-amber-400 leading-none">TB</span>
        <span className="text-[7px] font-bold text-amber-200 tracking-wider mt-1">TARGET</span>
      </div>
    );
  }

  const initials = item.title
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-white/40 shadow-[0_0_24px_rgba(245,158,11,0.28)] flex items-center justify-center mx-auto font-display font-extrabold text-2xl text-white"
      style={{
        background: `radial-gradient(circle at 30% 25%, ${item.accentColor || '#f59e0b'}, #0b0d17 85%)`,
      }}
    >
      {initials}
    </div>
  );
}

export function getCategoryIcon(category: StoreCategory) {
  switch (category) {
    case 'Apps':
      return Smartphone;
    case 'Batch':
      return GraduationCap;
    case 'Books':
      return BookOpen;
    case 'Test':
      return ClipboardCheck;
    case 'Quiz':
      return HelpCircle;
    case 'Newspaper':
      return Newspaper;
    case 'Cricket':
      return Trophy;
    case 'Movie':
      return Clapperboard;
    case 'Current Affairs':
      return Globe2;
    case 'Khatu Premium Number':
      return PhoneCall;
    default:
      return Crown;
  }
}

export function CategoryThumbnailArt({ item }: { item: StoreItemPublic }) {
  const [imgErr, setImgErr] = useState(false);
  const Icon = getCategoryIcon(item.category);

  if (item.thumbnailUrl && !imgErr) {
    return (
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-950">
        <img
          src={item.thumbnailUrl}
          alt={item.title}
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
      </div>
    );
  }

  const gradientByCategory: Record<StoreCategory, string> = {
    Apps: 'from-indigo-900 via-slate-900 to-amber-950',
    Batch: 'from-amber-900/90 via-stone-950 to-indigo-950',
    Books: 'from-sky-900/90 via-slate-950 to-blue-950',
    Test: 'from-rose-900/90 via-slate-950 to-indigo-950',
    Quiz: 'from-yellow-900/80 via-neutral-950 to-amber-950',
    Newspaper: 'from-slate-800 via-zinc-950 to-stone-900',
    Cricket: 'from-emerald-900/90 via-slate-950 to-teal-950',
    Movie: 'from-pink-900/85 via-slate-950 to-purple-950',
    'Current Affairs': 'from-orange-900/90 via-slate-950 to-red-950',
    'Khatu Premium Number': 'from-amber-700/90 via-yellow-950 to-black',
  };

  return (
    <div className={`relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br ${gradientByCategory[item.category]} flex items-center justify-center p-4`}>
      <div
        className="absolute -top-10 -right-10 w-36 h-36 rounded-full blur-2xl opacity-35"
        style={{ backgroundColor: item.accentColor || '#f59e0b' }}
      />
      <div className="relative z-10 flex flex-col items-center text-center gap-2">
        <div className="w-12 h-12 rounded-2xl bg-black/45 border border-white/20 flex items-center justify-center shadow-lg">
          <Icon className="w-6 h-6 text-amber-300" />
        </div>
        {item.category === 'Khatu Premium Number' && (
          <span className="font-mono-num text-sm sm:text-base font-bold text-amber-200 tracking-wider">
            {item.title.split('·')[0].trim()}
          </span>
        )}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
    </div>
  );
}
