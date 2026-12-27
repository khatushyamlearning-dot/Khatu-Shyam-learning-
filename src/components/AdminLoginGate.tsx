import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import type { DeviceInfo, PortalSettings } from '../types.ts';
import { api } from '../lib/api.ts';
import { BrandEmblem } from './BrandEmblem.tsx';

interface Props {
  settings: PortalSettings | null;
  deviceInfo: DeviceInfo | null;
  onUnlocked: (adminToken: string) => void;
  onGoHome: () => void;
}

export function AdminLoginGate({ settings, deviceInfo, onUnlocked, onGoHome }: Props) {
  const [passcode, setPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (!trimmed) {
      setError('Please enter the admin access code.');
      return;
    }
    if (!deviceInfo) {
      setError('Verifying device... please try again in a second.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.adminLogin(trimmed, deviceInfo);
      setPasscode('');
      onUnlocked(res.adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect admin access code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-admin-canvas text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#0d0c12]/95 border border-amber-500/40 p-6 sm:p-8 shadow-[0_0_60px_rgba(245,158,11,0.16)]">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandEmblem logoUrl={settings?.logoUrl} size="lg" className="mb-3" />
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-bold tracking-[0.16em] uppercase mb-2">
            <Lock className="w-3 h-3" />
            Owner Portal
          </span>
          <h1 className="font-display font-extrabold text-2xl text-white tracking-tight">
            {settings?.appName || 'Khatu Shyam Learning'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Standalone Admin Command Center · Protected Access
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="admin-passcode" className="block text-xs font-semibold text-slate-300 mb-1.5">
              Admin Access Code
            </label>
            <div className="relative">
              <input
                id="admin-passcode"
                type={showPass ? 'text' : 'password'}
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter owner passcode"
                autoFocus
                autoComplete="current-password"
                className="w-full h-12 pl-4 pr-11 rounded-xl bg-black/70 border border-white/15 focus:border-amber-400 text-white placeholder:text-slate-500 text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide passcode' : 'Show passcode'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-amber-300 cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-400 font-medium bg-rose-950/40 border border-rose-500/35 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !passcode.trim()}
            className="w-full h-12 rounded-xl glow-amber-btn text-black font-extrabold text-sm tracking-wide uppercase cursor-pointer disabled:opacity-50 transition-transform active:scale-[0.98]"
          >
            {busy ? 'Verifying...' : 'Unlock Admin Panel'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-amber-300 font-semibold cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Student App</span>
          </button>
          <span className="inline-flex items-center gap-1 text-emerald-400/85 font-mono-num">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{deviceInfo?.deviceId ? deviceInfo.deviceId.slice(0, 10) : 'Protected'}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
