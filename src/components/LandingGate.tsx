import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Bell,
  ChevronRight,
  Download,
  Eye,
  Gift,
  KeyRound,
  Megaphone,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  X,
  CheckCircle2,
  Clock,
  Ban,
} from 'lucide-react';
import type { DeviceInfo, PortalNotice, PortalSettings, StudentSession } from '../types.ts';
import { BrandEmblem } from './BrandEmblem.tsx';
import { api } from '../lib/api.ts';

interface Props {
  settings: PortalSettings;
  notices: PortalNotice[];
  activeMembers: number;
  deviceInfo: DeviceInfo | null;
  installPromptAvailable: boolean;
  onInstallApp: () => void;
  onAccessCodeAccepted: (codeInfo: { code: string; label: string; priceAmount: number }) => void;
  onStudentLogin: (session: StudentSession) => void;
  onResumePending: (phone: string, name: string) => void;
}

export function LandingGate({
  settings,
  notices,
  activeMembers,
  deviceInfo,
  installPromptAvailable,
  onInstallApp,
  onAccessCodeAccepted,
  onStudentLogin,
  onResumePending,
}: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showNotices, setShowNotices] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showReferModal, setShowReferModal] = useState(false);
  const [statusPhone, setStatusPhone] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusResult, setStatusResult] = useState<{
    found: boolean;
    status: string;
    message: string;
    name?: string;
    phone?: string;
    lockedDeviceLabel?: string;
    rejectReason?: string;
  } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [showInstallHint, setShowInstallHint] = useState(false);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Please enter your access code.');
      return;
    }
    if (!deviceInfo) {
      setError('Preparing device verification. Please wait a second.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.verifyAccessCode(trimmed, deviceInfo);
      if (res.type === 'access_code' && res.codeInfo) {
        onAccessCodeAccepted(res.codeInfo);
        return;
      }
      setError('Invalid access code. Please check with your Admin.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify access code.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    if (!deviceInfo) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.startDemoSession(deviceInfo);
      onStudentLogin(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo mode unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!deviceInfo) return;
    setStatusBusy(true);
    setStatusResult(null);
    try {
      const res = await api.checkApprovalStatus(statusPhone.trim(), deviceInfo);
      if (res.status === 'approved' && res.session) {
        setStatusResult(res);
        setTimeout(() => onStudentLogin(res.session!), 700);
        return;
      }
      setStatusResult(res);
    } catch (err) {
      setStatusResult({
        found: false,
        status: 'error',
        message: err instanceof Error ? err.message : 'Could not check status.',
      });
    } finally {
      setStatusBusy(false);
    }
  };

  const renderTagline = () => {
    const hi = settings.taglineHighlight?.trim();
    if (!hi || !settings.tagline.includes(hi)) return settings.tagline;
    const parts = settings.tagline.split(hi);
    return (
      <>
        {parts[0]}
        <span className="text-amber-400 font-semibold">{hi}</span>
        {parts.slice(1).join(hi)}
      </>
    );
  };

  const referralCode = deviceInfo ? `KSL-${deviceInfo.deviceId.slice(-6)}` : 'KSL-VIP';

  const handleInstallClick = () => {
    if (installPromptAvailable) {
      onInstallApp();
    } else {
      setShowInstallHint(true);
    }
  };

  return (
    <div className="min-h-dvh bg-gate-canvas text-slate-100 flex flex-col">
      {/* Top announcement bar matching Screenshot 3 */}
      <header className="w-full px-3 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-2 max-w-6xl mx-auto">
        <button
          onClick={() => setShowNotices(true)}
          className="flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-full bg-rose-950/60 border border-rose-500/40 text-amber-100 text-[10px] sm:text-xs font-semibold tracking-wide max-w-[60%] truncate cursor-pointer hover:border-amber-400/60 transition-colors"
        >
          <Megaphone className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="truncate">{settings.topTickerText}</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {settings.limitedOfferText && (
            <button
              onClick={() => setShowNotices(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-amber-950/60 border border-amber-500/50 text-amber-300 text-[10px] font-bold tracking-wider uppercase cursor-pointer hover:bg-amber-900/50 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              {settings.limitedOfferText}
            </button>
          )}
          <button
            onClick={() => setShowNotices(true)}
            aria-label="Open notifications"
            className="relative w-9 h-9 rounded-full bg-black/70 border border-amber-500/40 flex items-center justify-center text-amber-300 hover:border-amber-400 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {notices.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-lg">
                {notices.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main centered content — fits cleanly on mobile AND scales beautifully on desktop */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-4 sm:py-8">
        <div className="w-full max-w-[440px] lg:max-w-[480px] flex flex-col items-center text-center">
          {/* Glowing emblem */}
          <BrandEmblem logoUrl={settings.logoUrl} size="xl" className="mb-4" />

          {/* 5 Golden Stars */}
          <div className="flex items-center justify-center gap-1 mb-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-amber-400 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.7)]" />
            ))}
          </div>

          <p className="text-[11px] sm:text-xs font-semibold tracking-[0.28em] text-slate-200 uppercase mb-1.5">
            Welcome To
          </p>

          <h1 className="font-display font-extrabold text-[clamp(2.1rem,8.5vw,3.3rem)] leading-[1.06] tracking-tight glow-gold-text text-balance mb-3">
            {settings.appName}
          </h1>

          <p className="text-sm sm:text-base text-slate-300 mb-3">
            {renderTagline()}
          </p>

          <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-[0.12em] text-amber-300/90 uppercase mb-5 font-mono-num">
            <Users className="w-3.5 h-3.5 text-amber-400" />
            <span>{activeMembers} Active Members</span>
          </div>

          {/* Action stack matching Screenshot 3 */}
          <div className="w-full space-y-3">
            {/* Join Telegram channel */}
            <a
              href={settings.telegramUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-[#11100e]/90 border border-white/10 hover:border-amber-500/45 transition-all group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-black/80 border border-white/15 flex items-center justify-center shrink-0">
                  <Send className="w-4 h-4 text-slate-100" />
                </div>
                <span className="text-sm font-semibold text-white truncate">
                  Join our Telegram channel
                </span>
              </div>
              <div className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 group-hover:text-amber-300 group-hover:border-amber-400/50 transition-colors shrink-0">
                <ArrowRight className="w-4 h-4" />
              </div>
            </a>

            {/* Access Code input box with Unlock button inside */}
            <form onSubmit={handleUnlock} className="w-full">
              <div className="w-full flex items-center gap-2 p-1.5 pl-3.5 rounded-full bg-[#090806]/95 glow-amber-ring focus-within:ring-2 focus-within:ring-amber-400/70 transition-all">
                <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                <input
                  type="text"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="ENTER ACCESS CODE"
                  autoComplete="off"
                  className="flex-1 min-w-0 bg-transparent text-white placeholder:text-slate-500 text-sm font-semibold tracking-wider focus:outline-none py-2"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="glow-amber-btn text-black font-bold text-sm px-5 py-2.5 rounded-full inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-60 transition-transform active:scale-95"
                >
                  <span>{busy ? 'Wait...' : 'Unlock'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              {error && (
                <p className="mt-2 text-xs text-rose-400 font-medium text-left px-3 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{error}</span>
                </p>
              )}
            </form>

            {/* CHECK MY STATUS */}
            <button
              onClick={() => {
                setStatusResult(null);
                setShowStatusModal(true);
              }}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-[#110e08]/95 border border-amber-500/40 hover:border-amber-400/80 shadow-[0_0_24px_rgba(245,158,11,0.12)] transition-all cursor-pointer text-left group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl glow-amber-btn flex items-center justify-center shrink-0">
                  <Search className="w-5 h-5 text-black stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold tracking-wide text-white uppercase">
                    Check My Status
                  </div>
                  <div className="text-[11px] text-amber-300/85 truncate">
                    Track your approval &amp; login instantly
                  </div>
                </div>
              </div>
              <div className="w-8 h-8 rounded-full border border-amber-500/40 flex items-center justify-center text-amber-300 group-hover:bg-amber-500/15 shrink-0">
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>

            {/* DEMO + Refer & Earn row */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={handleDemo}
                disabled={!settings.demoEnabled || busy}
                className="h-11 rounded-full bg-gradient-to-r from-[#3a0a0d] to-[#571216] border border-rose-500/50 text-rose-100 text-xs font-bold tracking-wider uppercase inline-flex items-center justify-center gap-2 hover:brightness-115 transition-all cursor-pointer disabled:opacity-45 shadow-[0_0_18px_rgba(225,29,72,0.22)]"
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="truncate">{settings.demoLabel || 'DEMO'}</span>
              </button>
              <button
                onClick={() => setShowReferModal(true)}
                className="h-11 rounded-full bg-gradient-to-r from-[#063225] to-[#0a4a36] border border-emerald-500/50 text-emerald-100 text-xs font-bold tracking-wide inline-flex items-center justify-center gap-1.5 hover:brightness-115 transition-all cursor-pointer shadow-[0_0_18px_rgba(16,185,129,0.2)]"
              >
                <Gift className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Refer &amp; Earn ₹{settings.referralReward}</span>
              </button>
            </div>

            {/* INSTALL APP */}
            <button
              onClick={handleInstallClick}
              className="w-full h-12 rounded-full glow-amber-btn text-black font-extrabold text-sm tracking-wider uppercase inline-flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <Download className="w-4 h-4 stroke-[2.5]" />
              <span>{settings.installAppText || 'INSTALL APP'}</span>
            </button>
          </div>

          {/* Subtle device lock status */}
          <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" />
              <span className="font-mono-num">{deviceInfo?.deviceId || 'Scanning device...'}</span>
            </span>
          </div>
        </div>
      </main>

      {/* Notices Modal */}
      {showNotices && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowNotices(false)}>
          <div
            className="animate-modal-in w-full max-w-md rounded-3xl bg-[#0e0c0a] border border-amber-500/40 p-5 shadow-2xl max-h-[80dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Bell className="w-5 h-5 text-amber-400" />
                Announcements &amp; Offers
              </h3>
              <button onClick={() => setShowNotices(false)} className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 overflow-y-auto pr-1">
              {notices.map((n) => (
                <div key={n.id} className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-bold text-amber-300">{n.title}</span>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">{n.type}</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{n.message}</p>
                </div>
              ))}
              {notices.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">No notices yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Check My Status Modal (with Device Lock Bot check) */}
      {showStatusModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowStatusModal(false)}>
          <div
            className="animate-modal-in w-full max-w-md rounded-3xl bg-[#0e0c0a] border border-amber-500/45 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">Check Approval Status</h3>
                <p className="text-xs text-slate-400">Device-Lock Bot verifies your phone &amp; hardware ID</p>
              </div>
              <button onClick={() => setShowStatusModal(false)} className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCheckStatus} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Registered WhatsApp / Mobile Number</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={statusPhone}
                  onChange={(e) => setStatusPhone(e.target.value)}
                  placeholder="Enter 10-digit number"
                  className="w-full h-12 px-4 rounded-xl bg-black/70 border border-white/15 focus:border-amber-400 text-white placeholder:text-slate-500 text-sm font-mono-num focus:outline-none"
                />
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2 text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span>Current Device</span>
                <span className="font-mono-num text-amber-300">{deviceInfo?.deviceId || 'Scanning...'}</span>
              </div>
              <button
                type="submit"
                disabled={statusBusy || !statusPhone.trim()}
                className="w-full h-12 rounded-xl glow-amber-btn text-black font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {statusBusy ? 'Checking Device & Status...' : 'Check Status & Login'}
              </button>
            </form>

            {statusResult && (
              <div
                className={`mt-4 rounded-2xl p-4 border text-left ${
                  statusResult.status === 'approved'
                    ? 'bg-emerald-950/50 border-emerald-500/45 text-emerald-100'
                    : statusResult.status === 'device_locked' || statusResult.status === 'banned'
                      ? 'bg-rose-950/55 border-rose-500/50 text-rose-100'
                      : statusResult.status === 'rejected'
                        ? 'bg-orange-950/50 border-orange-500/45 text-orange-100'
                        : 'bg-amber-950/45 border-amber-500/40 text-amber-100'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {statusResult.status === 'approved' && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />}
                  {statusResult.status === 'pending' && <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />}
                  {(statusResult.status === 'device_locked' || statusResult.status === 'banned') && <Ban className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />}
                  {statusResult.status === 'rejected' && <ShieldAlert className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />}
                  <div className="min-w-0">
                    <div className="text-sm font-bold capitalize mb-1">
                      {statusResult.status === 'device_locked'
                        ? 'Device Locked Alert'
                        : statusResult.status === 'pending'
                          ? 'Waiting for Approval'
                          : statusResult.status}
                    </div>
                    <p className="text-xs leading-relaxed opacity-90">{statusResult.message}</p>
                    {statusResult.lockedDeviceLabel && (
                      <p className="text-[11px] mt-1.5 font-mono-num text-rose-200">
                        Registered on: {statusResult.lockedDeviceLabel}
                      </p>
                    )}
                    {statusResult.found && statusResult.status === 'pending' && statusResult.phone && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowStatusModal(false);
                          onResumePending(statusResult.phone!, statusResult.name || 'Student');
                        }}
                        className="mt-3 text-xs font-bold text-amber-300 underline underline-offset-4 cursor-pointer"
                      >
                        Open Live Approval Tracker →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Referral Modal */}
      {showReferModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowReferModal(false)}>
          <div
            className="animate-modal-in w-full max-w-sm rounded-3xl bg-[#071510] border border-emerald-500/45 p-5 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center mx-auto mb-3">
              <Gift className="w-6 h-6" />
            </div>
            <h3 className="font-display text-xl font-bold text-white mb-1">Refer &amp; Earn ₹{settings.referralReward}</h3>
            <p className="text-xs text-emerald-100/80 mb-4 leading-relaxed">
              Share your referral code with friends. When they enter it while submitting payment proof, Admin credits ₹{settings.referralReward} per approved friend.
            </p>
            <div className="rounded-xl bg-black/60 border border-emerald-500/35 px-4 py-3 font-mono-num text-lg font-bold text-emerald-300 tracking-wider mb-3">
              {referralCode}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(referralCode);
                  setCopiedRef(true);
                  setTimeout(() => setCopiedRef(false), 1800);
                }}
                className="h-11 rounded-xl bg-emerald-500 text-black font-bold text-xs cursor-pointer"
              >
                {copiedRef ? 'Copied!' : 'Copy Code'}
              </button>
              <button
                onClick={() => setShowReferModal(false)}
                className="h-11 rounded-xl bg-white/10 text-white font-semibold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Install App Instructions Modal */}
      {showInstallHint && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowInstallHint(false)}>
          <div
            className="animate-modal-in w-full max-w-sm rounded-3xl bg-[#0e0c0a] border border-amber-500/40 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-white mb-2">Install {settings.appName}</h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              For full-screen app experience on your phone:
              <br />
              <span className="text-amber-300 font-semibold">Android Chrome:</span> Tap menu (⋮) → &ldquo;Add to Home screen&rdquo; / &ldquo;Install app&rdquo;.
              <br />
              <span className="text-amber-300 font-semibold">iPhone Safari:</span> Tap Share → &ldquo;Add to Home Screen&rdquo;.
            </p>
            <button onClick={() => setShowInstallHint(false)} className="w-full h-11 rounded-xl glow-amber-btn text-black font-bold text-sm cursor-pointer">
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
