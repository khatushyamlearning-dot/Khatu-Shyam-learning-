import type {
  AdminDashboardPayload,
  ApprovalRequest,
  DeviceInfo,
  PortalSettings,
  PublicPortalPayload,
  ShieldConfig,
  StoreCategory,
  StoreItemPublic,
  StudentSession,
} from '../types.ts';

const STUDENT_SESSION_KEY = 'ksl_student_session_v1';
const ADMIN_TOKEN_KEY = 'ksl_admin_token_v1';

export function getSavedStudentSession(): StudentSession | null {
  try {
    const raw = localStorage.getItem(STUDENT_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StudentSession;
  } catch {
    return null;
  }
}

export function saveStudentSession(session: StudentSession | null) {
  try {
    if (!session) localStorage.removeItem(STUDENT_SESSION_KEY);
    else localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function getSavedAdminToken(): string | null {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveAdminToken(token: string | null) {
  try {
    if (!token) sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    else sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    // ignore storage errors
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  bearerToken?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error('Unexpected server response');
  }
  if (!res.ok) {
    const errObj = data as { error?: string; code?: string };
    const err = new Error(errObj?.error || `Request failed (${res.status})`) as Error & { code?: string; status?: number };
    err.code = errObj?.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  getPublicPortal: () => apiRequest<PublicPortalPayload>('/api/portal/public'),

  verifyAccessCode: (code: string, deviceInfo: DeviceInfo) =>
    apiRequest<{
      type: 'admin' | 'access_code';
      adminToken?: string;
      codeInfo?: { code: string; label: string; priceAmount: number };
    }>('/api/access/verify', {
      method: 'POST',
      body: JSON.stringify({ code, deviceInfo }),
    }),

  startDemoSession: (deviceInfo: DeviceInfo) =>
    apiRequest<{ session: StudentSession }>('/api/access/demo', {
      method: 'POST',
      body: JSON.stringify({ deviceInfo }),
    }),

  submitApproval: (payload: {
    name: string;
    phone: string;
    accessCode: string;
    utr: string;
    referralCode: string;
    screenshotData: string;
    deviceInfo: DeviceInfo;
  }) =>
    apiRequest<{ approval: Pick<ApprovalRequest, 'id' | 'name' | 'phone' | 'status' | 'deviceId' | 'createdAt' | 'rejectReason'> }>('/api/approvals/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkApprovalStatus: (phone: string, deviceInfo: DeviceInfo) =>
    apiRequest<{
      found: boolean;
      status: 'pending' | 'approved' | 'rejected' | 'banned' | 'device_locked';
      message: string;
      name?: string;
      phone?: string;
      deviceId?: string;
      lockedDeviceLabel?: string;
      rejectReason?: string;
      createdAt?: string;
      session?: StudentSession;
    }>('/api/approvals/status', {
      method: 'POST',
      body: JSON.stringify({ phone, deviceInfo }),
    }),

  verifyStudentSession: (token: string, deviceId: string) =>
    apiRequest<{ valid: boolean; session?: StudentSession; reason?: string }>('/api/session/verify', {
      method: 'POST',
      body: JSON.stringify({ deviceId }),
    }, token),

  getStoreCatalog: (token: string, params?: { category?: StoreCategory | 'All'; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'All') qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    return apiRequest<{
      items: StoreItemPublic[];
      settings: PortalSettings;
      banners: PublicPortalPayload['banners'];
      soonItems: PublicPortalPayload['soonItems'];
    }>(`/api/store/items?${qs.toString()}`, {}, token);
  },

  requestViewerTicket: (token: string, itemId: string, serverId: string, deviceId: string) =>
    apiRequest<{ ticket: string; viewerPath: string; title: string; serverLabel: string; mode: string }>(
      '/api/viewer/ticket',
      {
        method: 'POST',
        body: JSON.stringify({ itemId, serverId, deviceId }),
      },
      token,
    ),

  // Admin APIs
  adminLogin: (passcode: string, deviceInfo: DeviceInfo) =>
    apiRequest<{ adminToken: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode, deviceInfo }),
    }),

  adminGetDashboard: (token: string) =>
    apiRequest<AdminDashboardPayload>('/api/admin/dashboard', {}, token),

  adminActionApproval: (
    token: string,
    id: string,
    action: 'approve' | 'reject' | 'ban' | 'unban' | 'unlock_device' | 'delete',
    reason?: string,
  ) =>
    apiRequest<{ ok: boolean; dashboard: AdminDashboardPayload }>(
      `/api/admin/approvals/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action, reason }),
      },
      token,
    ),

  adminBulkApprove: (token: string, ids: string[]) =>
    apiRequest<{ ok: boolean; count: number }>('/api/admin/approvals/bulk-approve', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }, token),

  adminManualApprove: (token: string, payload: { name: string; phone: string; accessCode?: string; note?: string }) =>
    apiRequest<{ ok: boolean }>('/api/admin/approvals/manual', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token),

  adminSaveItem: (token: string, item: Record<string, unknown>) =>
    apiRequest<{ ok: boolean; item: unknown }>('/api/admin/items', {
      method: 'POST',
      body: JSON.stringify(item),
    }, token),

  adminDeleteItem: (token: string, id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  adminSaveCode: (token: string, payload: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>('/api/admin/codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token),

  adminBulkGenerateCodes: (token: string, payload: { prefix: string; count: number; label: string; priceAmount: number; maxUses: number; expiresAt: string }) =>
    apiRequest<{ ok: boolean; created: number }>('/api/admin/codes/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token),

  adminDeleteCode: (token: string, id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/codes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  adminSaveSettings: (token: string, settings: Partial<PortalSettings>) =>
    apiRequest<{ ok: boolean; settings: PortalSettings }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }, token),

  adminSaveShield: (token: string, shield: Partial<ShieldConfig>) =>
    apiRequest<{ ok: boolean; shield: ShieldConfig }>('/api/admin/shield', {
      method: 'PUT',
      body: JSON.stringify(shield),
    }, token),

  adminSaveBanner: (token: string, banner: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>('/api/admin/banners', {
      method: 'POST',
      body: JSON.stringify(banner),
    }, token),

  adminDeleteBanner: (token: string, id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/banners/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  adminSaveNotice: (token: string, notice: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>('/api/admin/notices', {
      method: 'POST',
      body: JSON.stringify(notice),
    }, token),

  adminDeleteNotice: (token: string, id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/notices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  adminSaveSoon: (token: string, item: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>('/api/admin/soon', {
      method: 'POST',
      body: JSON.stringify(item),
    }, token),

  adminDeleteSoon: (token: string, id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/soon/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  adminUpdatePasscode: (token: string, currentPasscode: string, newPasscode: string) =>
    apiRequest<{ ok: boolean; adminToken: string }>('/api/admin/passcode', {
      method: 'PUT',
      body: JSON.stringify({ currentPasscode, newPasscode }),
    }, token),

  adminToggleBanDevice: (token: string, deviceId: string, banned: boolean) =>
    apiRequest<{ ok: boolean }>('/api/admin/devices/ban', {
      method: 'POST',
      body: JSON.stringify({ deviceId, banned }),
    }, token),

  adminClearLogs: (token: string) =>
    apiRequest<{ ok: boolean }>('/api/admin/logs', {
      method: 'DELETE',
    }, token),

  adminTestProxy: (token: string, url: string) =>
    apiRequest<{ ok: boolean; ticket: string; viewerPath: string; strippedCount: number; status: number }>(
      '/api/admin/shield/test',
      {
        method: 'POST',
        body: JSON.stringify({ url }),
      },
      token,
    ),

  adminExportBackup: (token: string) =>
    apiRequest<Record<string, unknown>>('/api/admin/backup/export', {}, token),

  adminImportBackup: (token: string, data: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>('/api/admin/backup/import', {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),
};
