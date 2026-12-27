import { useRef, useState } from 'react';
import { Bell, CalendarClock, ImagePlus, Plus, Save, Trash2 } from 'lucide-react';
import {
  STORE_CATEGORIES,
  type ComingSoonItem,
  type HeroBanner,
  type PortalNotice,
  type PortalSettings,
  type StoreCategory,
} from '../../types.ts';
import { api } from '../../lib/api.ts';
import { compressImageToDataUrl } from '../../lib/device.ts';

interface Props {
  adminToken: string;
  settings: PortalSettings;
  banners: HeroBanner[];
  notices: PortalNotice[];
  soonItems: ComingSoonItem[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export function AdminBrandingTab({
  adminToken,
  settings: initialSettings,
  banners,
  notices,
  soonItems,
  onRefresh,
  notify,
}: Props) {
  const [form, setForm] = useState<PortalSettings>(initialSettings);
  const [saving, setSaving] = useState(false);

  const logoRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLInputElement>(null);

  const [newNotice, setNewNotice] = useState({ title: '', message: '', type: 'offer' as 'offer' | 'update' | 'alert' });
  const [newBanner, setNewBanner] = useState({ title: '', subtitle: '', imageUrl: '', ctaLabel: 'Explore', ctaCategory: 'Apps' as StoreCategory | 'All', accentFrom: '#082f49', accentTo: '#1e1b4b' });
  const [newSoon, setNewSoon] = useState({ title: '', category: 'Batch' as StoreCategory, description: '', launchDate: '' });

  const saveSettings = async () => {
    setSaving(true);
    try {
      await api.adminSaveSettings(adminToken, form);
      await onRefresh();
      notify('Branding, landing page & payment settings saved live!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* First Page & Payment CMS */}
      <section className="rounded-3xl bg-[#0d101b]/95 border border-amber-500/30 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-white">Landing Page &amp; Payment Settings</h3>
            <p className="text-slate-400">Everything on the first screen, Telegram, Demo, Referral &amp; UPI QR updates live.</p>
          </div>
          <button onClick={saveSettings} disabled={saving} className="h-10 px-5 rounded-xl glow-amber-btn text-black font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">App Name</label>
            <input value={form.appName} onChange={(e) => setForm({ ...form, appName: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Tagline</label>
            <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Tagline Highlight Word</label>
            <input value={form.taglineHighlight} onChange={(e) => setForm({ ...form, taglineHighlight: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Top Announcement Ticker</label>
            <input value={form.topTickerText} onChange={(e) => setForm({ ...form, topTickerText: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Limited Offer Pill Text</label>
            <input value={form.limitedOfferText} onChange={(e) => setForm({ ...form, limitedOfferText: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Active Members Count (Base)</label>
            <input type="number" value={form.activeMembersDisplay} onChange={(e) => setForm({ ...form, activeMembersDisplay: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Telegram Channel URL</label>
            <input value={form.telegramUrl} onChange={(e) => setForm({ ...form, telegramUrl: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">WhatsApp Support URL</label>
            <input value={form.whatsappUrl} onChange={(e) => setForm({ ...form, whatsappUrl: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Install Button Text</label>
            <input value={form.installAppText} onChange={(e) => setForm({ ...form, installAppText: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payment Amount (₹)</label>
            <input type="number" value={form.paymentAmount} onChange={(e) => setForm({ ...form, paymentAmount: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payment UPI ID (Auto QR)</label>
            <input value={form.paymentUpiId} onChange={(e) => setForm({ ...form, paymentUpiId: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-amber-300 font-mono-num" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Referral Reward (₹)</label>
            <input type="number" value={form.referralReward} onChange={(e) => setForm({ ...form, referralReward: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
          </div>
        </div>

        {/* Logo & Payment QR uploads */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-black/45 border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-200">Portal Logo Image</span>
              <button type="button" onClick={() => logoRef.current?.click()} className="text-amber-300 font-bold inline-flex items-center gap-1 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" /> Upload
              </button>
            </div>
            <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setForm({ ...form, logoUrl: await compressImageToDataUrl(f, 360, 0.85) });
            }} />
            <input value={form.logoUrl.startsWith('data:') ? '(Uploaded Logo)' : form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} placeholder="Leave blank for glowing golden emblem" className="w-full h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
          </div>

          <div className="rounded-2xl bg-black/45 border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-200">Custom Payment QR Image (Optional)</span>
              <button type="button" onClick={() => qrRef.current?.click()} className="text-amber-300 font-bold inline-flex items-center gap-1 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" /> Upload QR
              </button>
            </div>
            <input ref={qrRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setForm({ ...form, paymentQrImageUrl: await compressImageToDataUrl(f, 640, 0.9) });
            }} />
            <div className="flex gap-2">
              <input value={form.paymentQrImageUrl.startsWith('data:') ? '(Uploaded QR Image)' : form.paymentQrImageUrl} onChange={(e) => setForm({ ...form, paymentQrImageUrl: e.target.value })} placeholder="Blank = auto-generated UPI QR" className="flex-1 h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
              {form.paymentQrImageUrl && (
                <button type="button" onClick={() => setForm({ ...form, paymentQrImageUrl: '' })} className="px-2.5 rounded-lg bg-rose-500/20 text-rose-300 cursor-pointer">Clear</button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Store Marquee Text</label>
            <input value={form.storeMarqueeText} onChange={(e) => setForm({ ...form, storeMarqueeText: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payment Instructions</label>
            <input value={form.paymentInstructions} onChange={(e) => setForm({ ...form, paymentInstructions: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Owner Name</label>
            <input value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Owner Handle</label>
            <input value={form.ownerHandle} onChange={(e) => setForm({ ...form, ownerHandle: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
            <input type="checkbox" checked={form.demoEnabled} onChange={(e) => setForm({ ...form, demoEnabled: e.target.checked })} className="accent-amber-500" />
            Demo Mode Button Enabled
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
            <input type="checkbox" checked={form.strictDeviceLock} onChange={(e) => setForm({ ...form, strictDeviceLock: e.target.checked })} className="accent-emerald-500" />
            Strict Device Lock Bot Enabled
          </label>
        </div>
      </section>

      {/* Hero Banners Manager */}
      <section className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-4">
        <h3 className="font-display text-base font-bold text-white">Store Hero Banners (Carousel)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <input value={newBanner.title} onChange={(e) => setNewBanner({ ...newBanner, title: e.target.value })} placeholder="Banner Title" className="h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
          <input value={newBanner.subtitle} onChange={(e) => setNewBanner({ ...newBanner, subtitle: e.target.value })} placeholder="Subtitle" className="h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
          <input value={newBanner.imageUrl} onChange={(e) => setNewBanner({ ...newBanner, imageUrl: e.target.value })} placeholder="Image URL (optional)" className="h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
          <div className="flex gap-2">
            <select value={newBanner.ctaCategory} onChange={(e) => setNewBanner({ ...newBanner, ctaCategory: e.target.value as StoreCategory | 'All' })} className="flex-1 h-9 px-2 rounded-lg bg-black/70 border border-white/15 text-white">
              <option value="All">All</option>
              {STORE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button onClick={async () => {
              if (!newBanner.title.trim()) return;
              await api.adminSaveBanner(adminToken, newBanner);
              setNewBanner({ title: '', subtitle: '', imageUrl: '', ctaLabel: 'Explore', ctaCategory: 'Apps', accentFrom: '#082f49', accentTo: '#1e1b4b' });
              await onRefresh();
              notify('Banner added.');
            }} className="h-9 px-3 rounded-lg glow-amber-btn text-black font-bold inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {banners.map((b) => (
            <div key={b.id} className="rounded-xl bg-black/50 border border-white/10 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-white truncate">{b.title}</div>
                <div className="text-[11px] text-amber-300 truncate">{b.subtitle}</div>
              </div>
              <button onClick={async () => { await api.adminDeleteBanner(adminToken, b.id); await onRefresh(); notify('Banner removed.'); }} className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-300 flex items-center justify-center cursor-pointer shrink-0">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Notices & Soon */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2"><Bell className="w-4 h-4 text-amber-400" /> Notification Bell Notices</h3>
          <div className="space-y-2">
            <div className="flex gap-2">
              <input value={newNotice.title} onChange={(e) => setNewNotice({ ...newNotice, title: e.target.value })} placeholder="Notice title" className="flex-1 h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
              <select value={newNotice.type} onChange={(e) => setNewNotice({ ...newNotice, type: e.target.value as 'offer' | 'update' | 'alert' })} className="h-9 px-2 rounded-lg bg-black/70 border border-white/15 text-white">
                <option value="offer">Offer</option>
                <option value="update">Update</option>
                <option value="alert">Alert</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input value={newNotice.message} onChange={(e) => setNewNotice({ ...newNotice, message: e.target.value })} placeholder="Message details" className="flex-1 h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
              <button onClick={async () => {
                if (!newNotice.title.trim()) return;
                await api.adminSaveNotice(adminToken, newNotice);
                setNewNotice({ title: '', message: '', type: 'offer' });
                await onRefresh();
                notify('Notice published.');
              }} className="h-9 px-3 rounded-lg glow-amber-btn text-black font-bold cursor-pointer">Add</button>
            </div>
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto">
            {notices.map((n) => (
              <div key={n.id} className="rounded-xl bg-black/45 border border-white/10 p-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-amber-300">{n.title}</div>
                  <div className="text-[11px] text-slate-400">{n.message}</div>
                </div>
                <button onClick={async () => { await api.adminDeleteNotice(adminToken, n.id); await onRefresh(); }} className="text-rose-400 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2"><CalendarClock className="w-4 h-4 text-amber-400" /> Coming Soon (&ldquo;SOON&rdquo; Tab)</h3>
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input value={newSoon.title} onChange={(e) => setNewSoon({ ...newSoon, title: e.target.value })} placeholder="Drop title" className="h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
              <input type="date" value={newSoon.launchDate} onChange={(e) => setNewSoon({ ...newSoon, launchDate: e.target.value })} className="h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
            </div>
            <div className="flex gap-2">
              <input value={newSoon.description} onChange={(e) => setNewSoon({ ...newSoon, description: e.target.value })} placeholder="Short description" className="flex-1 h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white" />
              <button onClick={async () => {
                if (!newSoon.title.trim()) return;
                await api.adminSaveSoon(adminToken, newSoon);
                setNewSoon({ title: '', category: 'Batch', description: '', launchDate: '' });
                await onRefresh();
                notify('Upcoming drop added.');
              }} className="h-9 px-3 rounded-lg glow-amber-btn text-black font-bold cursor-pointer">Add</button>
            </div>
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto">
            {soonItems.map((s) => (
              <div key={s.id} className="rounded-xl bg-black/45 border border-white/10 p-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-white">{s.title} <span className="text-[10px] text-emerald-400 font-mono-num">({s.launchDate || 'TBA'})</span></div>
                  <div className="text-[11px] text-slate-400">{s.description}</div>
                </div>
                <button onClick={async () => { await api.adminDeleteSoon(adminToken, s.id); await onRefresh(); }} className="text-rose-400 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
