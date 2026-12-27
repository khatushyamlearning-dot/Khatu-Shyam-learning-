import { useEffect, useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  ImagePlus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Upload,
} from 'lucide-react';
import type { DeviceInfo, PortalSettings, StudentSession } from '../types.ts';
import { api } from '../lib/api.ts';
import { compressImageToDataUrl } from '../lib/device.ts';
import { BrandEmblem } from './BrandEmblem.tsx';

interface Props {
  settings: PortalSettings;
  codeInfo: { code: string; label: string; priceAmount: number };
  deviceInfo: DeviceInfo;
  initialPending?: { phone: string; name: string } | null;
  onBack: () => void;
  onApproved: (session: StudentSession) => void;
}

export function PaymentFlow({
  settings,
  codeInfo,
  deviceInfo,
  initialPending,
  onBack,
  onApproved,
}: Props) {
  const [step, setStep] = useState<'form' | 'waiting'>(initialPending ? 'waiting' : 'form');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  const [name, setName] = useState(initialPending?.name || '');
  const [phone, setPhone] = useState(initialPending?.phone || '');
  const [utr, setUtr] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [screenshotData, setScreenshotData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [waitState, setWaitState] = useState<'pending' | 'rejected' | 'device_locked' | 'banned' | 'approved'>('pending');
  const [waitMessage, setWaitMessage] = useState('Your payment screenshot is under review. Once approved from Admin Panel, you will login automatically.');
  const [checking, setChecking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const amount = codeInfo.priceAmount || settings.paymentAmount || 99;
  const upiString = `upi://pay?pa=${encodeURIComponent(settings.paymentUpiId || 'khatushyam@upi')}&pn=${encodeURIComponent(settings.paymentUpiName || settings.appName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(codeInfo.code)}`;

  // Generate crisp scannable UPI QR code if admin hasn't uploaded custom image
  useEffect(() => {
    if (settings.paymentQrImageUrl) {
      setQrDataUrl(settings.paymentQrImageUrl);
      return;
    }
    QRCode.toDataURL(upiString, {
      width: 320,
      margin: 2,
      color: { dark: '#09090b', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [upiString, settings.paymentQrImageUrl]);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 960, 0.8);
      setScreenshotData(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load screenshot.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!screenshotData) {
      setError('Please upload your payment screenshot first.');
      return;
    }
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.submitApproval({
        name: name.trim(),
        phone: phone.trim(),
        accessCode: codeInfo.code,
        utr: utr.trim(),
        referralCode: referralCode.trim(),
        screenshotData,
        deviceInfo,
      });
      if (res.approval.status === 'approved') {
        await checkNow(phone.trim());
      } else {
        setStep('waiting');
        setWaitState('pending');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const checkNow = async (targetPhone?: string) => {
    const p = (targetPhone || phone).trim();
    if (!p) return;
    setChecking(true);
    try {
      const res = await api.checkApprovalStatus(p, deviceInfo);
      if (res.status === 'approved' && res.session) {
        setWaitState('approved');
        setWaitMessage('Approved! Entering Khatu Shyam Learning Store...');
        setTimeout(() => onApproved(res.session!), 700);
        return;
      }
      setWaitState(res.status);
      setWaitMessage(res.rejectReason ? `${res.message} Reason: ${res.rejectReason}` : res.message);
    } catch {
      // keep polling gracefully
    } finally {
      setChecking(false);
    }
  };

  // Gentle auto-poll while waiting for Admin approval
  useEffect(() => {
    if (step !== 'waiting' || waitState === 'approved' || waitState === 'banned' || waitState === 'device_locked') return;
    const timer = window.setInterval(() => {
      checkNow();
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, waitState, phone, deviceInfo.deviceId]);

  if (step === 'waiting') {
    return (
      <div className="min-h-dvh bg-gate-canvas text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-[#0f0c08]/95 border border-amber-500/45 p-6 text-center shadow-[0_0_50px_rgba(245,158,11,0.16)]">
          <div
            className={`w-20 h-20 rounded-full mx-auto mb-4 flex items-center justify-center border-2 ${
              waitState === 'approved'
                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-400'
                : waitState === 'rejected' || waitState === 'banned' || waitState === 'device_locked'
                  ? 'bg-rose-500/15 border-rose-400 text-rose-400'
                  : 'bg-amber-500/15 border-amber-400 text-amber-400 shadow-[0_0_32px_rgba(245,158,11,0.3)]'
            }`}
          >
            {waitState === 'approved' ? (
              <CheckCircle2 className="w-10 h-10" />
            ) : waitState === 'pending' ? (
              <Clock className="w-10 h-10" />
            ) : (
              <ShieldAlert className="w-10 h-10" />
            )}
          </div>

          <h2 className="font-display text-2xl font-extrabold text-white mb-2">
            {waitState === 'approved'
              ? 'Access Approved!'
              : waitState === 'rejected'
                ? 'Verification Rejected'
                : waitState === 'device_locked'
                  ? 'Device Locked Alert'
                  : waitState === 'banned'
                    ? 'Account Blocked'
                    : 'Waiting for Approval'}
          </h2>

          <p className="text-sm text-slate-300 leading-relaxed mb-5">{waitMessage}</p>

          <div className="rounded-2xl bg-black/60 border border-white/10 p-4 text-left space-y-2 text-xs mb-5">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Student Name</span>
              <span className="text-white font-semibold truncate">{name || '—'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Mobile Number</span>
              <span className="text-amber-300 font-mono-num font-semibold">{phone}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Access Code</span>
              <span className="text-white font-mono-num">{codeInfo.code}</span>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-slate-400 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Locked Device
              </span>
              <span className="text-emerald-300 font-mono-num">{deviceInfo.deviceId}</span>
            </div>
          </div>

          <div className="space-y-2.5">
            {waitState !== 'rejected' ? (
              <button
                onClick={() => checkNow()}
                disabled={checking}
                className="w-full h-12 rounded-xl glow-amber-btn text-black font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                <span>{checking ? 'Checking Approval...' : 'Refresh Approval Status'}</span>
              </button>
            ) : (
              <button
                onClick={() => setStep('form')}
                className="w-full h-12 rounded-xl glow-amber-btn text-black font-bold text-sm cursor-pointer"
              >
                Re-Upload Payment Screenshot
              </button>
            )}
            <button
              onClick={onBack}
              className="w-full h-11 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-sm font-semibold cursor-pointer"
            >
              Back to Home
            </button>
          </div>
          {waitState === 'pending' && (
            <p className="text-[11px] text-slate-500 mt-4">
              Auto-checking every 5 seconds. You can safely close and reopen anytime via &ldquo;Check My Status&rdquo;.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-gate-canvas text-slate-100 py-5 px-4">
      <div className="max-w-lg mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-5">
          <button
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-white hover:border-amber-400/60 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <BrandEmblem logoUrl={settings.logoUrl} size="sm" />
            <div className="min-w-0">
              <div className="font-display font-bold text-sm text-white truncate">Complete Payment</div>
              <div className="text-[11px] text-amber-300 font-mono-num">Code: {codeInfo.code}</div>
            </div>
          </div>
          <div className="px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono-num font-bold text-xs shrink-0">
            ₹{amount}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Step 1: Payment QR Card */}
          <div className="rounded-3xl bg-[#100d09]/95 border border-amber-500/40 p-5 text-center shadow-[0_0_40px_rgba(245,158,11,0.12)]">
            <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-amber-400 mb-1">
              Step 1 · Scan &amp; Pay
            </div>
            <h2 className="font-display text-xl font-extrabold text-white mb-1">{codeInfo.label}</h2>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">{settings.paymentInstructions}</p>

            {/* QR Frame */}
            <div className="w-56 h-56 mx-auto rounded-2xl bg-white p-3 shadow-[0_0_30px_rgba(255,255,255,0.18)] flex items-center justify-center mb-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="UPI Payment QR Code"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : (
                <div className="text-xs text-slate-500">Generating QR...</div>
              )}
            </div>

            {/* UPI ID copy strip */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-black/70 border border-white/15 px-3.5 py-2.5 max-w-xs mx-auto">
              <div className="text-left min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">UPI ID</div>
                <div className="text-xs font-mono-num text-amber-300 font-semibold truncate">
                  {settings.paymentUpiId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(settings.paymentUpiId);
                  setCopiedUpi(true);
                  setTimeout(() => setCopiedUpi(false), 1800);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedUpi ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Step 2: Upload Payment Screenshot */}
          <div className="rounded-3xl bg-[#0e0c0a]/95 border border-white/12 p-5">
            <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-amber-400 mb-3">
              Step 2 · Upload Payment Screenshot
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              className="hidden"
            />

            {screenshotData ? (
              <div className="space-y-3">
                <div className="rounded-2xl overflow-hidden border border-emerald-500/45 bg-black/60 max-h-64 flex items-center justify-center">
                  <img src={screenshotData} alt="Payment screenshot preview" className="max-h-64 w-auto object-contain" />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Screenshot attached
                  </span>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="text-amber-300 font-semibold underline underline-offset-4 cursor-pointer"
                  >
                    Change image
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-8 px-4 rounded-2xl border-2 border-dashed border-amber-500/40 bg-amber-500/[0.04] hover:bg-amber-500/[0.08] hover:border-amber-400/70 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-300 flex items-center justify-center">
                  <ImagePlus className="w-6 h-6" />
                </div>
                <div className="text-sm font-bold text-white">Tap to Upload Screenshot</div>
                <div className="text-xs text-slate-400">JPG, PNG or WebP · PhonePe / GPay / Paytm</div>
              </button>
            )}
          </div>

          {/* Step 3: Name, Number & Device Lock Bot */}
          <div className="rounded-3xl bg-[#0e0c0a]/95 border border-white/12 p-5 space-y-3.5">
            <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-amber-400">
              Step 3 · Your Details &amp; Device Lock
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Full Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your full name"
                required
                className="w-full h-12 px-4 rounded-xl bg-black/70 border border-white/15 focus:border-amber-400 text-white placeholder:text-slate-500 text-sm focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">WhatsApp / Mobile Number *</label>
              <input
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                required
                className="w-full h-12 px-4 rounded-xl bg-black/70 border border-white/15 focus:border-amber-400 text-white placeholder:text-slate-500 text-sm font-mono-num focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">UTR / Txn ID (Optional)</label>
                <input
                  type="text"
                  value={utr}
                  onChange={(e) => setUtr(e.target.value)}
                  placeholder="12-digit UTR"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/70 border border-white/15 focus:border-amber-400 text-white placeholder:text-slate-500 text-xs font-mono-num focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Referral Code (Optional)</label>
                <input
                  type="text"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value)}
                  placeholder="KSL-XXXXXX"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/70 border border-white/15 focus:border-amber-400 text-white placeholder:text-slate-500 text-xs font-mono-num focus:outline-none"
                />
              </div>
            </div>

            {/* Device Fetch Bot Banner */}
            <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/35 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="text-xs min-w-0">
                <div className="font-bold text-emerald-300">Device Fetching Lock Active</div>
                <p className="text-emerald-100/75 mt-0.5 leading-relaxed">
                  Your number will be locked strictly to <span className="font-semibold text-white">{deviceInfo.deviceLabel}</span> (<span className="font-mono-num text-amber-300">{deviceInfo.deviceId}</span>). No other device can log in with your number.
                </p>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-13 py-3.5 rounded-2xl glow-amber-btn text-black font-extrabold text-sm tracking-wide uppercase inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-transform active:scale-[0.98]"
            >
              <Upload className="w-4 h-4 stroke-[2.5]" />
              <span>{submitting ? 'Submitting Request...' : 'Submit for Approval'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
