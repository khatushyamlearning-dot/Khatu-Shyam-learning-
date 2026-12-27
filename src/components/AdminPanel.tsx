import { useEffect, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Palette,
  RefreshCw,
  Shield,
  ShieldAlert,
  Smartphone,
  Store,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import type { AdminDashboardPayload, ApprovalStatus, ShieldConfig } from '../types.ts';
import { api } from '../lib/api.ts';
import { auth, googleProvider, syncCatalogSnapshotToCloud } from '../firebase.ts';
import { AdminItemsTab } from './admin/AdminItemsTab.tsx';
import { AdminBrandingTab } from './admin/AdminBrandingTab.tsx';
import { BrandEmblem } from './BrandEmblem.tsx';

interface Props {
  adminToken: string;
  onTokenRotated: (newToken: string) => void;
  onOpenStorePreview: () => void;
  onExit: () => void;
}

type AdminTab =
  | 'overview'
  | 'approvals'
  | 'devices'
  | 'items'
  | 'codes'
  | 'branding'
  | 'shield'
  | 'settings';

export function AdminPanel({ adminToken, onTokenRotated, onOpenStorePreview, onExit }: Props) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Approvals state
  const [aprFilter, setAprFilter] = useState<ApprovalStatus | 'all'>('pending');
  const [aprSearch, setAprSearch] = useState('');
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [rejectModal, setRejectModal] = useState<{ id: string; name: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [manualUser, setManualUser] = useState({ name: '', phone: '', accessCode: 'MANUAL' });

  // Codes state
  const [newCode, setNewCode] = useState({ code: '', label: 'VIP Pass', priceAmount: 99, maxUses: 0, expiresAt: '' });
  const [bulkGen, setBulkGen] = useState({ prefix: 'KSL', count: 5, label: 'Batch Pass', priceAmount: 99, maxUses: 1, expiresAt: '' });

  // Shield state
  const [shieldDraft, setShieldDraft] = useState<ShieldConfig | null>(null);
  const [testUrl, setTestUrl] = useState('');
  const [testResult, setTestResult] = useState<{ viewerPath: string; strippedCount: number; status: number } | null>(null);

  // Settings / Passcode / Cloud Sync state
  const [passForm, setPassForm] = useState({ current: '', next: '' });
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(auth.currentUser?.email || null);
  const [syncBusy, setSyncBusy] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  };

  const loadDashboard = async () => {
    try {
      const d = await api.adminGetDashboard(adminToken);
      setData(d);
      setShieldDraft((prev) => prev || d.shield);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  const handleApprovalAction = async (
    id: string,
    action: 'approve' | 'reject' | 'ban' | 'unban' | 'unlock_device' | 'delete',
    reason?: string,
  ) => {
    try {
      const res = await api.adminActionApproval(adminToken, id, action, reason);
      setData(res.dashboard);
      notify(
        action === 'approve'
          ? 'Approved & locked to user device!'
          : action === 'unlock_device'
            ? 'Device unlocked! Next login binds to new device.'
            : action === 'reject'
              ? 'Request rejected.'
              : action === 'ban'
                ? 'User & device banned.'
                : action === 'unban'
                  ? 'User unbanned.'
                  : 'Record deleted.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleBulkApprovePending = async () => {
    if (!data) return;
    const pendingIds = data.approvals.filter((a) => a.status === 'pending').map((a) => a.id);
    if (pendingIds.length === 0) return;
    const res = await api.adminBulkApprove(adminToken, pendingIds);
    await loadDashboard();
    notify(`Approved ${res.count} pending request(s).`);
  };

  const exportUsersCsv = () => {
    if (!data) return;
    const header = 'Name,Phone,Status,AccessCode,UTR,Referral,DeviceID,DeviceLabel,ApprovedAt\n';
    const rows = data.approvals
      .map((a) =>
        [a.name, a.phone, a.status, a.accessCode, a.utr, a.referralCode, a.deviceId, a.deviceInfo?.deviceLabel || '', a.approvedAt]
          .map((v) => `"${String(v || '').replaceAll('"', '""')}"`)
          .join(','),
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ksl-users-${Date.now()}.csv`;
    a.click();
    notify('Users CSV exported.');
  };

  const exportJsonBackup = async () => {
    try {
      const payload = await api.adminExportBackup(adminToken);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ksl-backup-${Date.now()}.json`;
      a.click();
      notify('Full JSON backup downloaded.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup failed');
    }
  };

  const handleCloudSync = async () => {
    if (!data) return;
    setSyncBusy(true);
    try {
      let user = auth.currentUser;
      if (!user) {
        const cred = await signInWithPopup(auth, googleProvider);
        user = cred.user;
        setCloudUserEmail(user.email);
      }
      await syncCatalogSnapshotToCloud({
        appName: data.settings.appName,
        tagline: data.settings.tagline,
        activeMembersCount: data.settings.activeMembersDisplay + data.analytics.approvedCount,
        itemCount: data.items.length,
        approvalCount: data.approvals.length,
      });
      notify('Synced portal snapshot to Cloud Firestore!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setSyncBusy(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="min-h-dvh bg-admin-canvas text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
          <p className="text-sm text-slate-300">Loading Admin Command Center...</p>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'approvals', label: 'Approvals', icon: UserCheck, badge: data.analytics.pendingCount || undefined },
    { id: 'devices', label: 'Device Lock', icon: Smartphone, badge: data.analytics.blockedAttemptsCount || undefined },
    { id: 'items', label: 'Store Items', icon: Store },
    { id: 'codes', label: 'Access Codes', icon: KeyRound },
    { id: 'branding', label: 'Branding & CMS', icon: Palette },
    { id: 'shield', label: 'Link Shield', icon: Shield },
    { id: 'settings', label: 'Security & Backup', icon: Lock },
  ];

  const filteredApprovals = data.approvals.filter((a) => {
    if (aprFilter !== 'all' && a.status !== aprFilter) return false;
    if (aprSearch.trim()) {
      const q = aprSearch.toLowerCase();
      return (
        a.name.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.deviceId.toLowerCase().includes(q) ||
        a.utr.toLowerCase().includes(q) ||
        a.accessCode.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-dvh bg-admin-canvas text-slate-100 flex flex-col">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 bg-[#07080f]/95 backdrop-blur-xl border-b border-amber-500/25">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandEmblem logoUrl={data.settings.logoUrl} size="sm" />
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                Khatu Shyam Admin Center
              </h1>
              <p className="text-[10px] text-amber-400 font-semibold tracking-wider uppercase truncate">
                Full Control · Device Bot · Hidden Proxy
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={loadDashboard}
              title="Refresh data"
              className="w-9 h-9 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center text-slate-200 hover:border-amber-400/50 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={onOpenStorePreview}
              className="h-9 px-3 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">View Store</span>
            </button>
            <button
              onClick={onExit}
              className="h-9 px-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="max-w-7xl mx-auto px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                  active
                    ? 'glow-amber-btn text-black border-amber-300'
                    : 'bg-white/[0.04] text-slate-300 border-white/10 hover:border-amber-400/40 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge ? (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-bold ${active ? 'bg-black/25 text-black' : 'bg-rose-500 text-white'}`}>
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 space-y-5">
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-2xl bg-amber-500 text-black font-bold text-xs px-4 py-3 shadow-2xl animate-modal-in">
            {toast}
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Pending Approvals', value: data.analytics.pendingCount, color: 'text-amber-300 border-amber-500/40 bg-amber-950/25', onClick: () => setTab('approvals') },
                { label: 'Approved Members', value: data.analytics.approvedCount, color: 'text-emerald-300 border-emerald-500/35 bg-emerald-950/20', onClick: () => { setAprFilter('approved'); setTab('approvals'); } },
                { label: 'Locked Devices', value: data.analytics.lockedDevicesCount, color: 'text-sky-300 border-sky-500/35 bg-sky-950/20', onClick: () => setTab('devices') },
                { label: 'Blocked Attempts', value: data.analytics.blockedAttemptsCount, color: 'text-rose-300 border-rose-500/35 bg-rose-950/20', onClick: () => setTab('devices') },
                { label: 'Store Items', value: data.analytics.totalItems, color: 'text-white border-white/15 bg-white/[0.04]', onClick: () => setTab('items') },
                { label: 'Active Access Codes', value: data.analytics.activeCodesCount, color: 'text-indigo-300 border-indigo-500/35 bg-indigo-950/20', onClick: () => setTab('codes') },
                { label: 'Referrals Tracked', value: data.analytics.totalReferrals, color: 'text-teal-300 border-teal-500/35 bg-teal-950/20', onClick: () => setTab('approvals') },
                { label: 'Est. Revenue (₹)', value: `₹${data.analytics.estimatedRevenue}`, color: 'text-amber-200 border-amber-400/35 bg-amber-900/15', onClick: () => setTab('approvals') },
              ].map((stat) => (
                <button
                  key={stat.label}
                  onClick={stat.onClick}
                  className={`rounded-2xl border p-4 text-left hover:brightness-115 transition-all cursor-pointer ${stat.color}`}
                >
                  <div className="text-[11px] font-semibold opacity-80 mb-1">{stat.label}</div>
                  <div className="font-mono-num text-2xl sm:text-3xl font-extrabold">{stat.value}</div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-3xl bg-[#0c0f1b]/95 border border-white/12 p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display font-bold text-base text-white">Recent Approval Queue</h3>
                  <button onClick={() => setTab('approvals')} className="text-xs font-bold text-amber-300 cursor-pointer">Open All →</button>
                </div>
                <div className="space-y-2">
                  {data.approvals.slice(0, 5).map((a) => (
                    <div key={a.id} className="rounded-xl bg-black/50 border border-white/10 p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{a.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono-num">{a.phone} · {a.deviceId}</div>
                      </div>
                      <span className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-full ${
                        a.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300' :
                        a.status === 'pending' ? 'bg-amber-500/20 text-amber-300' :
                        'bg-rose-500/20 text-rose-300'
                      }`}>{a.status}</span>
                    </div>
                  ))}
                  {data.approvals.length === 0 && (
                    <p className="text-xs text-slate-500 py-6 text-center">No student submissions yet. Share an access code to start receiving approvals.</p>
                  )}
                </div>
              </div>

              <div className="rounded-3xl bg-[#0c0f1b]/95 border border-white/12 p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display font-bold text-base text-white">Recent Security &amp; Device Bot Logs</h3>
                  <button onClick={() => setTab('devices')} className="text-xs font-bold text-amber-300 cursor-pointer">Inspect →</button>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {data.securityLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="rounded-xl bg-black/50 border border-white/10 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="font-bold text-amber-300">{log.event.replaceAll('_', ' ')}</span>
                        <span className="text-[10px] text-slate-500 font-mono-num">{new Date(log.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <p className="text-[11px] text-slate-300">{log.message}</p>
                    </div>
                  ))}
                  {data.securityLogs.length === 0 && (
                    <p className="text-xs text-slate-500 py-6 text-center">No security events logged yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: APPROVALS QUEUE */}
        {tab === 'approvals' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['pending', 'approved', 'rejected', 'banned', 'all'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setAprFilter(s)}
                    className={`h-9 px-3.5 rounded-xl text-xs font-bold capitalize cursor-pointer border ${
                      aprFilter === s
                        ? 'bg-amber-500 text-black border-amber-300'
                        : 'bg-black/50 text-slate-300 border-white/10'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  value={aprSearch}
                  onChange={(e) => setAprSearch(e.target.value)}
                  placeholder="Search name / phone / UTR / device"
                  className="h-9 px-3 rounded-xl bg-black/60 border border-white/15 text-xs text-white w-56"
                />
                {data.analytics.pendingCount > 0 && (
                  <button onClick={handleBulkApprovePending} className="h-9 px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 text-xs font-bold cursor-pointer">
                    Bulk Approve All ({data.analytics.pendingCount})
                  </button>
                )}
              </div>
            </div>

            {/* Manual Pre-Approve Form */}
            <div className="rounded-2xl bg-[#0d101b]/95 border border-white/12 p-4 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-amber-300 inline-flex items-center gap-1 mr-1">
                <UserPlus className="w-4 h-4" /> Quick Pre-Approve:
              </span>
              <input value={manualUser.name} onChange={(e) => setManualUser({ ...manualUser, name: e.target.value })} placeholder="Student Name" className="h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white w-40" />
              <input value={manualUser.phone} onChange={(e) => setManualUser({ ...manualUser, phone: e.target.value })} placeholder="10-digit Phone" className="h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white font-mono-num w-36" />
              <button
                onClick={async () => {
                  try {
                    await api.adminManualApprove(adminToken, manualUser);
                    setManualUser({ name: '', phone: '', accessCode: 'MANUAL' });
                    await loadDashboard();
                    notify('Student pre-approved! Device will lock on their first login.');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed');
                  }
                }}
                className="h-9 px-4 rounded-lg glow-amber-btn text-black font-bold cursor-pointer"
              >
                Approve Directly
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredApprovals.map((a) => (
                <div key={a.id} className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-4 flex flex-col sm:flex-row gap-4">
                  {/* Screenshot thumbnail */}
                  <button
                    type="button"
                    onClick={() => a.screenshotData && setZoomImg(a.screenshotData)}
                    className="w-full sm:w-32 h-40 sm:h-auto min-h-[120px] rounded-2xl overflow-hidden bg-black/70 border border-amber-500/25 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {a.screenshotData ? (
                      <img src={a.screenshotData} alt="Payment proof" className="w-full h-full object-cover hover:scale-105 transition-transform" />
                    ) : (
                      <span className="text-[10px] text-slate-500 px-2 text-center">No Screenshot</span>
                    )}
                  </button>

                  <div className="flex-1 min-w-0 flex flex-col gap-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-display font-bold text-base text-white truncate">{a.name}</h4>
                        <div className="font-mono-num text-amber-300 font-semibold">{a.phone}</div>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                        a.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' :
                        a.status === 'pending' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' :
                        'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      }`}>{a.status}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <div>Code: <span className="text-white font-mono-num">{a.accessCode}</span></div>
                      <div>UTR: <span className="text-white font-mono-num">{a.utr || '—'}</span></div>
                      <div>Referral: <span className="text-emerald-300 font-mono-num">{a.referralCode || '—'}</span></div>
                      <div>Logins: <span className="text-white font-mono-num">{a.loginCount}</span></div>
                    </div>

                    <div className="rounded-xl bg-black/50 border border-white/10 p-2 text-[11px]">
                      <span className="text-emerald-400 font-bold">
                        {a.deviceLocked ? '🔒 LOCKED: ' : '🔓 UNLOCKED: '}
                      </span>
                      <span className="font-mono-num text-slate-200">{a.deviceId || 'Awaiting login'}</span>
                      <div className="text-slate-500 truncate">{a.deviceInfo?.deviceLabel}</div>
                    </div>

                    {a.rejectReason && (
                      <div className="text-[11px] text-rose-300">Reason: {a.rejectReason}</div>
                    )}

                    <div className="flex flex-wrap gap-1.5 mt-auto pt-1">
                      {a.status !== 'approved' && a.status !== 'banned' && (
                        <button onClick={() => handleApprovalAction(a.id, 'approve')} className="h-8 px-3 rounded-lg bg-emerald-500 text-black font-bold inline-flex items-center gap-1 cursor-pointer">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                      )}
                      {a.status === 'pending' && (
                        <button onClick={() => { setRejectModal({ id: a.id, name: a.name }); setRejectReason(''); }} className="h-8 px-3 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold inline-flex items-center gap-1 cursor-pointer">
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      )}
                      {a.deviceLocked && (
                        <button onClick={() => handleApprovalAction(a.id, 'unlock_device')} className="h-8 px-3 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 font-bold inline-flex items-center gap-1 cursor-pointer">
                          <Unlock className="w-3.5 h-3.5" /> Unlock Device
                        </button>
                      )}
                      {a.status !== 'banned' ? (
                        <button onClick={() => handleApprovalAction(a.id, 'ban')} className="h-8 px-2.5 rounded-lg bg-white/5 border border-white/10 text-rose-300 cursor-pointer" title="Ban">
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button onClick={() => handleApprovalAction(a.id, 'unban')} className="h-8 px-3 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold cursor-pointer">
                          Unban
                        </button>
                      )}
                      <button onClick={() => handleApprovalAction(a.id, 'delete')} className="h-8 px-2.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 hover:text-rose-400 cursor-pointer" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {filteredApprovals.length === 0 && (
                <div className="col-span-full rounded-3xl bg-white/[0.03] border border-white/10 p-10 text-center text-sm text-slate-400">
                  No requests found under this filter.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: DEVICE LOCK BOT & SECURITY */}
        {tab === 'devices' && (
          <div className="space-y-5 text-xs">
            <div className="rounded-3xl bg-[#0d101b]/95 border border-emerald-500/35 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-emerald-400" />
                  Device Fetching &amp; Hardware Lock Bot
                </h3>
                <p className="text-slate-400 mt-0.5">
                  Every approved mobile number is locked to its registered browser/device fingerprint. Logins from another phone are blocked &amp; logged below.
                </p>
              </div>
              <button
                onClick={async () => {
                  await api.adminSaveSettings(adminToken, { strictDeviceLock: !data.settings.strictDeviceLock });
                  await loadDashboard();
                  notify(`Strict Device Lock turned ${data.settings.strictDeviceLock ? 'OFF' : 'ON'}.`);
                }}
                className={`h-10 px-4 rounded-xl font-bold cursor-pointer border ${
                  data.settings.strictDeviceLock
                    ? 'bg-emerald-500 text-black border-emerald-300'
                    : 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                }`}
              >
                Strict Lock: {data.settings.strictDeviceLock ? 'ENABLED' : 'DISABLED'}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-3">
                <h4 className="font-display font-bold text-sm text-white">Active Device ↔ Phone Bindings</h4>
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {data.approvals.filter((a) => a.deviceId).map((a) => {
                    const isBanned = data.bannedDevices.includes(a.deviceId);
                    return (
                      <div key={a.id} className="rounded-xl bg-black/50 border border-white/10 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-bold text-white">{a.name} · <span className="font-mono-num text-amber-300">{a.phone}</span></div>
                          <div className="font-mono-num text-emerald-300">{a.deviceId}</div>
                          <div className="text-[11px] text-slate-500">{a.deviceInfo?.deviceLabel} · {a.deviceInfo?.screen}</div>
                        </div>
                        <div className="flex flex-col gap-1.5 shrink-0">
                          <button onClick={() => handleApprovalAction(a.id, 'unlock_device')} className="h-7 px-2.5 rounded-lg bg-sky-500/20 text-sky-300 font-bold cursor-pointer">Unlock</button>
                          <button onClick={async () => {
                            await api.adminToggleBanDevice(adminToken, a.deviceId, !isBanned);
                            await loadDashboard();
                            notify(isBanned ? 'Device unbanned.' : 'Device banned.');
                          }} className={`h-7 px-2.5 rounded-lg font-bold cursor-pointer ${isBanned ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                            {isBanned ? 'Unban' : 'Ban ID'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {data.approvals.filter((a) => a.deviceId).length === 0 && (
                    <p className="text-slate-500 text-center py-6">No bound devices yet.</p>
                  )}
                </div>
              </div>

              <div className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400" /> Security &amp; Attempt Logs
                  </h4>
                  <button onClick={async () => { await api.adminClearLogs(adminToken); await loadDashboard(); notify('Logs cleared.'); }} className="text-rose-400 font-bold cursor-pointer">
                    Clear
                  </button>
                </div>
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {data.securityLogs.map((l) => (
                    <div key={l.id} className="rounded-xl bg-black/50 border border-white/10 p-2.5">
                      <div className="flex justify-between gap-2 mb-0.5">
                        <span className={`font-bold uppercase text-[10px] ${l.event.includes('mismatch') || l.event.includes('banned') || l.event.includes('failed') ? 'text-rose-400' : 'text-amber-300'}`}>
                          {l.event.replaceAll('_', ' ')}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono-num">{new Date(l.timestamp).toLocaleString()}</span>
                      </div>
                      <p className="text-[11px] text-slate-300">{l.message}</p>
                    </div>
                  ))}
                  {data.securityLogs.length === 0 && <p className="text-slate-500 text-center py-6">Clean record — no blocked attempts.</p>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: STORE ITEMS */}
        {tab === 'items' && (
          <AdminItemsTab adminToken={adminToken} items={data.items} onRefresh={loadDashboard} notify={notify} />
        )}

        {/* TAB 5: ACCESS CODES */}
        {tab === 'codes' && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-3xl bg-[#0d101b]/95 border border-amber-500/30 p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-white">Create Single Access Code</h3>
                <div className="grid grid-cols-2 gap-2">
                  <input value={newCode.code} onChange={(e) => setNewCode({ ...newCode, code: e.target.value.toUpperCase() })} placeholder="e.g. POOJA8528" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
                  <input value={newCode.label} onChange={(e) => setNewCode({ ...newCode, label: e.target.value })} placeholder="Batch Label" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
                  <input type="number" value={newCode.priceAmount} onChange={(e) => setNewCode({ ...newCode, priceAmount: Number(e.target.value) })} placeholder="Amount ₹" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
                  <input type="number" value={newCode.maxUses} onChange={(e) => setNewCode({ ...newCode, maxUses: Number(e.target.value) })} placeholder="Max Uses (0=Unlimited)" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
                </div>
                <button
                  onClick={async () => {
                    if (!newCode.code.trim()) return;
                    await api.adminSaveCode(adminToken, newCode);
                    setNewCode({ code: '', label: 'VIP Pass', priceAmount: data.settings.paymentAmount, maxUses: 0, expiresAt: '' });
                    await loadDashboard();
                    notify('Access code created.');
                  }}
                  className="h-10 px-5 rounded-xl glow-amber-btn text-black font-extrabold cursor-pointer"
                >
                  Create Code
                </button>
              </div>

              <div className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-white">Bulk Random Code Generator</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input value={bulkGen.prefix} onChange={(e) => setBulkGen({ ...bulkGen, prefix: e.target.value })} placeholder="Prefix" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
                  <input type="number" value={bulkGen.count} onChange={(e) => setBulkGen({ ...bulkGen, count: Number(e.target.value) })} placeholder="Count" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
                  <input type="number" value={bulkGen.priceAmount} onChange={(e) => setBulkGen({ ...bulkGen, priceAmount: Number(e.target.value) })} placeholder="₹ Price" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
                  <input type="number" value={bulkGen.maxUses} onChange={(e) => setBulkGen({ ...bulkGen, maxUses: Number(e.target.value) })} placeholder="Max Uses" className="h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num" />
                </div>
                <button
                  onClick={async () => {
                    const res = await api.adminBulkGenerateCodes(adminToken, bulkGen);
                    await loadDashboard();
                    notify(`Generated ${res.created} random access codes!`);
                  }}
                  className="h-10 px-5 rounded-xl bg-indigo-500 text-white font-bold cursor-pointer"
                >
                  Generate {bulkGen.count} Codes
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.accessCodes.map((c) => (
                <div key={c.id} className="rounded-2xl bg-[#0d101b]/95 border border-white/12 p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-base font-extrabold text-amber-300">{c.code}</span>
                    <span className="font-mono-num text-emerald-300 font-bold">₹{c.priceAmount}</span>
                  </div>
                  <div className="text-slate-300">{c.label}</div>
                  <div className="text-[11px] text-slate-500 font-mono-num">
                    Used: {c.usedCount} / {c.maxUses === 0 ? '∞' : c.maxUses} {c.expiresAt ? `· Exp: ${c.expiresAt}` : ''}
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button onClick={() => { navigator.clipboard?.writeText(c.code); notify(`Copied ${c.code}`); }} className="h-8 px-3 rounded-lg bg-white/10 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                    <button onClick={async () => { await api.adminSaveCode(adminToken, { ...c, isActive: !c.isActive }); await loadDashboard(); }} className={`h-8 px-3 rounded-lg font-bold cursor-pointer ${c.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                      {c.isActive ? 'Active' : 'Paused'}
                    </button>
                    <button onClick={async () => { await api.adminDeleteCode(adminToken, c.id); await loadDashboard(); notify('Code deleted.'); }} className="ml-auto h-8 px-2.5 rounded-lg bg-rose-500/15 text-rose-300 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 6: BRANDING & CMS */}
        {tab === 'branding' && (
          <AdminBrandingTab
            adminToken={adminToken}
            settings={data.settings}
            banners={data.banners}
            notices={data.notices}
            soonItems={data.soonItems}
            onRefresh={loadDashboard}
            notify={notify}
          />
        )}

        {/* TAB 7: COMMUNITY BLOCKER & LINK SHIELD */}
        {tab === 'shield' && shieldDraft && (
          <div className="space-y-5 text-xs">
            <div className="rounded-3xl bg-[#0d101b]/95 border border-emerald-500/35 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Shield className="w-5 h-5 text-emerald-400" />
                    Anti-Community Blocker &amp; Hidden Link Proxy
                  </h3>
                  <p className="text-slate-400">Strips Telegram/WhatsApp modals &amp; links automatically while hiding every real URL behind an encrypted server ticket.</p>
                </div>
                <button
                  onClick={async () => {
                    await api.adminSaveShield(adminToken, shieldDraft);
                    await loadDashboard();
                    notify('Shield rules updated!');
                  }}
                  className="h-10 px-5 rounded-xl glow-amber-btn text-black font-extrabold cursor-pointer"
                >
                  Save Shield Rules
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-300 mb-1.5">Blocked Domains (one per line)</label>
                  <textarea
                    rows={7}
                    value={shieldDraft.blockedDomains.join('\n')}
                    onChange={(e) => setShieldDraft({ ...shieldDraft, blockedDomains: e.target.value.split('\n') })}
                    className="w-full p-3 rounded-xl bg-black/70 border border-white/15 text-rose-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1.5">Blocked Keywords / Phrases</label>
                  <textarea
                    rows={7}
                    value={shieldDraft.blockedKeywords.join('\n')}
                    onChange={(e) => setShieldDraft({ ...shieldDraft, blockedKeywords: e.target.value.split('\n') })}
                    className="w-full p-3 rounded-xl bg-black/70 border border-white/15 text-amber-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1.5">Auto-Click Bypass Buttons</label>
                  <textarea
                    rows={7}
                    value={shieldDraft.autoClickLabels.join('\n')}
                    onChange={(e) => setShieldDraft({ ...shieldDraft, autoClickLabels: e.target.value.split('\n') })}
                    className="w-full p-3 rounded-xl bg-black/70 border border-white/15 text-emerald-200"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5">
                <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={shieldDraft.stripExternalLinks} onChange={(e) => setShieldDraft({ ...shieldDraft, stripExternalLinks: e.target.checked })} className="accent-emerald-500" />
                  Strip Blocked Community Links
                </label>
                <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={shieldDraft.blockPopups} onChange={(e) => setShieldDraft({ ...shieldDraft, blockPopups: e.target.checked })} className="accent-emerald-500" />
                  Block Popup Overlays (window.open)
                </label>
                <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={shieldDraft.hideReferrer} onChange={(e) => setShieldDraft({ ...shieldDraft, hideReferrer: e.target.checked })} className="accent-emerald-500" />
                  Hide Referrer &amp; Origin Headers
                </label>
              </div>
            </div>

            <div className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-3">
              <h4 className="font-display font-bold text-sm text-white">Live Proxy Shield Tester</h4>
              <div className="flex flex-wrap gap-2">
                <input
                  value={testUrl}
                  onChange={(e) => setTestUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="flex-1 min-w-[220px] h-10 px-3.5 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num"
                />
                <button
                  onClick={async () => {
                    try {
                      const res = await api.adminTestProxy(adminToken, testUrl);
                      setTestResult(res);
                      notify(`Test ready — stripped ${res.strippedCount} unsafe tag(s).`);
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Test failed');
                    }
                  }}
                  className="h-10 px-4 rounded-xl bg-indigo-500 text-white font-bold cursor-pointer"
                >
                  Test Hidden Proxy
                </button>
              </div>
              {testResult && (
                <div className="space-y-2">
                  <div className="text-emerald-300 font-mono-num">
                    HTTP {testResult.status} · Stripped {testResult.strippedCount} element(s) · Real URL hidden
                  </div>
                  <iframe src={testResult.viewerPath} title="Proxy Test" className="w-full h-80 rounded-2xl border border-white/15 bg-black" />
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 8: SECURITY, CLOUD SYNC & BACKUP */}
        {tab === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="rounded-3xl bg-[#0d101b]/95 border border-amber-500/30 p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400" /> Change Admin Access Code
              </h3>
              <input type="password" value={passForm.current} onChange={(e) => setPassForm({ ...passForm, current: e.target.value })} placeholder="Current Admin Passcode" className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
              <input type="password" value={passForm.next} onChange={(e) => setPassForm({ ...passForm, next: e.target.value })} placeholder="New Admin Passcode (min 6 chars)" className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white" />
              <button
                onClick={async () => {
                  try {
                    const res = await api.adminUpdatePasscode(adminToken, passForm.current, passForm.next);
                    onTokenRotated(res.adminToken);
                    setPassForm({ current: '', next: '' });
                    notify('Admin passcode updated securely!');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed to update passcode');
                  }
                }}
                className="h-10 px-5 rounded-xl glow-amber-btn text-black font-extrabold cursor-pointer"
              >
                Update Passcode
              </button>
            </div>

            <div className="rounded-3xl bg-[#0d101b]/95 border border-white/12 p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <CloudUpload className="w-4 h-4 text-sky-400" /> Backups, Export &amp; Firebase Cloud Sync
              </h3>
              <div className="flex flex-wrap gap-2">
                <button onClick={exportUsersCsv} className="h-10 px-4 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Download className="w-4 h-4" /> Export Users CSV
                </button>
                <button onClick={exportJsonBackup} className="h-10 px-4 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Download className="w-4 h-4" /> Export JSON Backup
                </button>
                <label className="h-10 px-4 rounded-xl bg-white/10 border border-white/15 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-4 h-4" /> Import JSON
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
                        await api.adminImportBackup(adminToken, parsed);
                        await loadDashboard();
                        notify('Backup imported successfully!');
                      } catch {
                        notify('Invalid JSON backup file.');
                      }
                    }}
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-white/10 space-y-2">
                <p className="text-slate-400">
                  Sync your non-PII catalog summary to Firebase Firestore with your verified Google account.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleCloudSync}
                    disabled={syncBusy}
                    className="h-10 px-4 rounded-xl bg-sky-500 text-black font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <CloudUpload className="w-4 h-4" />
                    {syncBusy ? 'Syncing...' : 'Sync Snapshot to Firestore'}
                  </button>
                  {cloudUserEmail && (
                    <button
                      onClick={async () => { await signOut(auth); setCloudUserEmail(null); notify('Signed out from Google Cloud sync.'); }}
                      className="h-10 px-3 rounded-xl bg-white/5 text-slate-300 cursor-pointer"
                    >
                      {cloudUserEmail} (Sign Out)
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Screenshot Lightbox */}
      {zoomImg && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setZoomImg(null)}>
          <button onClick={() => setZoomImg(null)} className="fixed top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5" />
          </button>
          <img src={zoomImg} alt="Full payment screenshot" className="max-h-[90dvh] max-w-[95vw] rounded-2xl border border-amber-400/35 shadow-2xl" />
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setRejectModal(null)}>
          <div className="w-full max-w-sm rounded-3xl bg-[#0f1018] border border-rose-500/40 p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-white">Reject {rejectModal.name}</h3>
              <button onClick={() => setRejectModal(null)} className="text-slate-400 cursor-pointer"><ArrowLeft className="w-4 h-4" /></button>
            </div>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Screenshot blurry or payment not received yet."
              className="w-full p-3 rounded-xl bg-black/70 border border-white/15 text-xs text-white"
            />
            <button
              onClick={async () => {
                await handleApprovalAction(rejectModal.id, 'reject', rejectReason);
                setRejectModal(null);
              }}
              className="w-full h-10 rounded-xl bg-rose-500 text-white font-bold text-xs cursor-pointer"
            >
              Confirm Rejection
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
