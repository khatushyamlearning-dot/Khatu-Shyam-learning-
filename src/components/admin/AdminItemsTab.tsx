import { useRef, useState } from 'react';
import {
  Copy,
  Crown,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import {
  STORE_CATEGORIES,
  type AppServerAdmin,
  type ServerMode,
  type StoreCategory,
  type StoreItemAdmin,
} from '../../types.ts';
import { api } from '../../lib/api.ts';
import { compressImageToDataUrl } from '../../lib/device.ts';

interface Props {
  adminToken: string;
  items: StoreItemAdmin[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

const emptyItem = (category: StoreCategory = 'Apps'): StoreItemAdmin => ({
  id: '',
  title: '',
  category,
  subtitle: category === 'Apps' ? 'Protected Hidden View' : '',
  description: '',
  cardStyle: category === 'Apps' ? 'app_card' : 'thumbnail',
  iconUrl: '',
  thumbnailUrl: '',
  accentColor: '#f59e0b',
  badge: category === 'Apps' ? 'VIP' : '',
  priceText: category === 'Khatu Premium Number' ? '₹1,499' : 'FREE',
  isVip: category === 'Apps',
  isFeatured: false,
  isActive: true,
  order: 50,
  contactNumber: '',
  blockedKeywords: [],
  servers: [
    {
      id: 'srv-1',
      label: 'Server',
      status: 'ready',
      mode: 'auto_skip_modal',
      targetUrl: '',
    },
  ],
  createdAt: '',
});

export function AdminItemsTab({ adminToken, items, onRefresh, notify }: Props) {
  const [filterCat, setFilterCat] = useState<StoreCategory | 'All'>('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<StoreItemAdmin | null>(null);
  const [extraKeywordsStr, setExtraKeywordsStr] = useState('');
  const [saving, setSaving] = useState(false);

  const iconFileRef = useRef<HTMLInputElement>(null);
  const thumbFileRef = useRef<HTMLInputElement>(null);

  const filtered = items.filter((item) => {
    if (filterCat !== 'All' && item.category !== filterCat) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return item.title.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    }
    return true;
  });

  const openEditor = (item: StoreItemAdmin) => {
    setEditing({
      ...item,
      servers: item.servers?.length
        ? item.servers.map((s) => ({ ...s }))
        : [{ id: 'srv-1', label: 'Server', status: 'ready', mode: 'auto_skip_modal', targetUrl: '' }],
    });
    setExtraKeywordsStr((item.blockedKeywords || []).join(', '));
  };

  const handleSave = async () => {
    if (!editing || !editing.title.trim()) {
      notify('Please enter an item title.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...editing,
        blockedKeywords: extraKeywordsStr
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      await api.adminSaveItem(adminToken, payload as unknown as Record<string, unknown>);
      setEditing(null);
      await onRefresh();
      notify('Store item saved successfully.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.adminDeleteItem(adminToken, id);
      await onRefresh();
      notify('Item deleted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleToggleActive = async (item: StoreItemAdmin) => {
    try {
      await api.adminSaveItem(adminToken, { ...item, isActive: !item.isActive } as unknown as Record<string, unknown>);
      await onRefresh();
      notify(item.isActive ? 'Item hidden from store.' : 'Item published live.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDuplicate = async (item: StoreItemAdmin) => {
    try {
      const copy = { ...item, id: '', title: `${item.title} Copy`, order: item.order + 1 };
      await api.adminSaveItem(adminToken, copy as unknown as Record<string, unknown>);
      await onRefresh();
      notify('Item duplicated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Duplicate failed.');
    }
  };

  const addServerRow = () => {
    if (!editing) return;
    const nextIdx = editing.servers.length + 1;
    setEditing({
      ...editing,
      servers: [
        ...editing.servers,
        {
          id: `srv-${Date.now().toString(36)}`,
          label: `Server ${nextIdx}`,
          status: 'ready',
          mode: 'auto_skip_modal',
          targetUrl: '',
        },
      ],
    });
  };

  const updateServer = (idx: number, patch: Partial<AppServerAdmin>) => {
    if (!editing) return;
    const servers = [...editing.servers];
    servers[idx] = { ...servers[idx], ...patch };
    setEditing({ ...editing, servers });
  };

  const removeServer = (idx: number) => {
    if (!editing) return;
    setEditing({ ...editing, servers: editing.servers.filter((_, i) => i !== idx) });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search items..."
            className="h-10 px-3.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:border-amber-400 focus:outline-none w-48"
          />
          <select
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value as StoreCategory | 'All')}
            className="h-10 px-3 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:border-amber-400 focus:outline-none"
          >
            <option value="All">All Categories ({items.length})</option>
            {STORE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => openEditor(emptyItem(filterCat === 'All' ? 'Apps' : filterCat))}
            className="h-10 px-4 rounded-xl glow-amber-btn text-black font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add New Item
          </button>
        </div>
      </div>

      {/* Items grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((item) => (
          <div
            key={item.id}
            className={`rounded-2xl border p-4 flex flex-col gap-3 ${
              item.isActive
                ? 'bg-[#0e101a]/95 border-white/12'
                : 'bg-black/50 border-white/5 opacity-60'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">{item.category}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-[10px] text-slate-400">{item.cardStyle === 'app_card' ? 'App Card' : 'Thumbnail'}</span>
                  {item.isVip && <Crown className="w-3 h-3 text-amber-400" />}
                </div>
                <h4 className="font-display font-bold text-sm text-white truncate">{item.title}</h4>
                <p className="text-[11px] text-slate-400 truncate">{item.subtitle || item.priceText}</p>
              </div>
              <span className="text-[10px] font-mono-num text-slate-500">#{item.order}</span>
            </div>

            <div className="rounded-xl bg-black/50 border border-white/8 p-2.5 text-[11px] text-slate-300 space-y-1">
              <div className="flex items-center justify-between text-slate-400">
                <span className="inline-flex items-center gap-1"><Server className="w-3 h-3" /> {item.servers.length} Hidden Server(s)</span>
                <span className="text-emerald-400 font-mono-num">{item.priceText}</span>
              </div>
              {item.servers[0] && (
                <div className="truncate font-mono-num text-[10px] text-slate-500">
                  {item.servers[0].targetUrl}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 mt-auto pt-1">
              <button
                onClick={() => openEditor(item)}
                className="flex-1 h-9 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-amber-500/25"
              >
                <Pencil className="w-3 h-3" /> Edit
              </button>
              <button
                onClick={() => handleToggleActive(item)}
                title={item.isActive ? 'Hide item' : 'Show item'}
                className="h-9 px-2.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                {item.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={() => handleDuplicate(item)}
                title="Duplicate"
                className="h-9 px-2.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleDelete(item.id)}
                title="Delete"
                className="h-9 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-3xl bg-[#0c0e17] border border-amber-500/40 p-5 shadow-2xl max-h-[92dvh] flex flex-col">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
              <h3 className="font-display text-lg font-bold text-white">
                {editing.id ? 'Edit Store Item' : 'Add New Store Item'}
              </h3>
              <button onClick={() => setEditing(null)} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-slate-300 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto pr-1 flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Title *</label>
                  <input
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    placeholder="e.g. PHYSICS W"
                    className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Category *</label>
                  <select
                    value={editing.category}
                    onChange={(e) => {
                      const cat = e.target.value as StoreCategory;
                      setEditing({
                        ...editing,
                        category: cat,
                        cardStyle: cat === 'Apps' ? 'app_card' : 'thumbnail',
                        subtitle: editing.subtitle || (cat === 'Apps' ? 'Protected Hidden View' : ''),
                      });
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white focus:border-amber-400 focus:outline-none"
                  >
                    {STORE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Card Style</label>
                  <select
                    value={editing.cardStyle}
                    onChange={(e) => setEditing({ ...editing, cardStyle: e.target.value as 'app_card' | 'thumbnail' })}
                    className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white"
                  >
                    <option value="app_card">VIP App Card (Icon)</option>
                    <option value="thumbnail">Thumbnail Card</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Badge Text</label>
                  <input
                    value={editing.badge}
                    onChange={(e) => setEditing({ ...editing, badge: e.target.value })}
                    placeholder="VIP / LIVE / NEW"
                    className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Price / Label</label>
                  <input
                    value={editing.priceText}
                    onChange={(e) => setEditing({ ...editing, priceText: e.target.value })}
                    placeholder="FREE / ₹2,999"
                    className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Subtitle</label>
                  <input
                    value={editing.subtitle}
                    onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                    placeholder="Protected Hidden View"
                    className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Sort Order</label>
                    <input
                      type="number"
                      value={editing.order}
                      onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) })}
                      className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Accent Color</label>
                    <input
                      type="color"
                      value={editing.accentColor || '#f59e0b'}
                      onChange={(e) => setEditing({ ...editing, accentColor: e.target.value })}
                      className="w-full h-10 rounded-xl bg-black/70 border border-white/15 p-1 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full p-3 rounded-xl bg-black/70 border border-white/15 text-white"
                />
              </div>

              {/* Icon & Thumbnail Uploads */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-black/40 border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-300">App Icon (URL or Upload)</span>
                    <button type="button" onClick={() => iconFileRef.current?.click()} className="text-amber-300 font-bold inline-flex items-center gap-1 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" /> Upload
                    </button>
                  </div>
                  <input
                    ref={iconFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setEditing({ ...editing, iconUrl: await compressImageToDataUrl(f, 320, 0.85) });
                    }}
                  />
                  <input
                    value={editing.iconUrl.startsWith('data:') ? '(Uploaded image)' : editing.iconUrl}
                    onChange={(e) => setEditing({ ...editing, iconUrl: e.target.value })}
                    placeholder="https://... icon image URL"
                    className="w-full h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white"
                  />
                </div>

                <div className="rounded-2xl bg-black/40 border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-300">Thumbnail (URL or Upload)</span>
                    <button type="button" onClick={() => thumbFileRef.current?.click()} className="text-amber-300 font-bold inline-flex items-center gap-1 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" /> Upload
                    </button>
                  </div>
                  <input
                    ref={thumbFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setEditing({ ...editing, thumbnailUrl: await compressImageToDataUrl(f, 720, 0.8) });
                    }}
                  />
                  <input
                    value={editing.thumbnailUrl.startsWith('data:') ? '(Uploaded image)' : editing.thumbnailUrl}
                    onChange={(e) => setEditing({ ...editing, thumbnailUrl: e.target.value })}
                    placeholder="https://... thumbnail URL"
                    className="w-full h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white"
                  />
                </div>
              </div>

              {editing.category === 'Khatu Premium Number' && (
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Booking WhatsApp Number</label>
                  <input
                    value={editing.contactNumber || ''}
                    onChange={(e) => setEditing({ ...editing, contactNumber: e.target.value })}
                    placeholder="+91 98000 00000"
                    className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/15 text-white font-mono-num"
                  />
                </div>
              )}

              {/* Toggles */}
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                  <input type="checkbox" checked={editing.isActive} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} className="accent-amber-500" />
                  Published (Active)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                  <input type="checkbox" checked={editing.isVip} onChange={(e) => setEditing({ ...editing, isVip: e.target.checked })} className="accent-amber-500" />
                  VIP Crown Badge
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                  <input type="checkbox" checked={editing.isFeatured} onChange={(e) => setEditing({ ...editing, isFeatured: e.target.checked })} className="accent-amber-500" />
                  Featured
                </label>
              </div>

              {/* Hidden Servers Manager */}
              <div className="rounded-2xl bg-black/50 border border-amber-500/30 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-amber-300">Hidden Server Links (Protected Proxy)</div>
                    <div className="text-[11px] text-slate-400">Real URLs stay hidden on the server; community popups are stripped automatically.</div>
                  </div>
                  <button
                    type="button"
                    onClick={addServerRow}
                    className="h-8 px-3 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Server
                  </button>
                </div>

                {editing.servers.map((srv, idx) => (
                  <div key={srv.id} className="rounded-xl bg-[#0e111b] border border-white/10 p-3 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        value={srv.label}
                        onChange={(e) => updateServer(idx, { label: e.target.value })}
                        placeholder="Server label"
                        className="h-9 px-2.5 rounded-lg bg-black/70 border border-white/15 text-white"
                      />
                      <select
                        value={srv.mode}
                        onChange={(e) => updateServer(idx, { mode: e.target.value as ServerMode })}
                        className="h-9 px-2.5 rounded-lg bg-black/70 border border-white/15 text-white"
                      >
                        <option value="auto_skip_modal">Auto-Skip Community Modal</option>
                        <option value="proxy_shield">Hidden Proxy Shield</option>
                        <option value="pdf_viewer">PDF / Doc Viewer</option>
                        <option value="direct_embed">Safe Embed</option>
                      </select>
                      <div className="flex gap-1.5">
                        <select
                          value={srv.status}
                          onChange={(e) => updateServer(idx, { status: e.target.value as 'ready' | 'maintenance' })}
                          className="flex-1 h-9 px-2 rounded-lg bg-black/70 border border-white/15 text-white"
                        >
                          <option value="ready">Ready</option>
                          <option value="maintenance">Offline</option>
                        </select>
                        {editing.servers.length > 1 && (
                          <button type="button" onClick={() => removeServer(idx)} className="w-9 h-9 rounded-lg bg-rose-500/15 text-rose-300 flex items-center justify-center cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      value={srv.targetUrl}
                      onChange={(e) => updateServer(idx, { targetUrl: e.target.value })}
                      placeholder="https://scienceandfun.live (or any web / YouTube / PDF link)"
                      className="w-full h-9 px-3 rounded-lg bg-black/70 border border-emerald-500/30 text-emerald-200 font-mono-num"
                    />
                    {/ais-(pre|dev)-.+\.run\.app/i.test(srv.targetUrl) && (
                      <div className="rounded-lg bg-amber-950/50 border border-amber-500/40 px-2.5 py-2 text-[11px] text-amber-200 leading-snug">
                        This is a private AI Studio preview link (<span className="font-mono-num">ais-pre/dev</span>). Google blocks preview links from loading inside other apps (causes infinite spinner). Please use a <strong>public live website URL</strong> instead (e.g. <span className="font-mono-num">https://scienceandfun.live</span> or a published Vercel/custom domain).
                      </div>
                    )}
                  </div>
                ))}

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Per-App Extra Blocked Keywords (comma separated)</label>
                  <input
                    value={extraKeywordsStr}
                    onChange={(e) => setExtraKeywordsStr(e.target.value)}
                    placeholder="join channel, bonus link, whatsapp"
                    className="w-full h-9 px-3 rounded-lg bg-black/70 border border-white/15 text-white"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 mt-3 border-t border-white/10 flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="h-10 px-4 rounded-xl bg-white/10 text-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="h-10 px-5 rounded-xl glow-amber-btn text-black text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
