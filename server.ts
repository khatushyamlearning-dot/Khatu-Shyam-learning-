import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccessCode,
  ApprovalRequest,
  ComingSoonItem,
  DeviceInfo,
  HeroBanner,
  PortalNotice,
  PortalSettings,
  SecurityLogEntry,
  ShieldConfig,
  StoreCategory,
  StoreItemAdmin,
  StoreItemPublic,
  StudentSession,
} from './src/types.ts';
import {
  createSeedAccessCodes,
  createSeedBanners,
  createSeedItems,
  createSeedNotices,
  createSeedSettings,
  createSeedShield,
  createSeedSoonItems,
  type ServerDatabase,
} from './server/seed.ts';
import {
  decryptProxyUrl,
  detectEmbedUrl,
  isAiStudioPreviewUrl,
  isAuthGateRedirectUrl,
  isBlockedCommunityUrl,
  isFrameBlockedByHeaders,
  normalizeTargetUrl,
  renderDirectEmbedWrapper,
  renderErrorFallbackPage,
  renderInternalProtectedPage,
  renderPdfEmbedWrapper,
  rewriteCssUrls,
  sanitizeAndShieldHtml,
  validateExternalUrl,
} from './server/proxy.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
const DATA_DIR = IS_VERCEL ? path.join('/tmp', 'ksl-data') : path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'ksl-store.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(`ksl-secret-${process.env.APP_URL || process.env.VERCEL_URL || 'local'}`).digest('hex');
const DEFAULT_ADMIN_CODE = process.env.ADMIN_ACCESS_CODE || 'Shivkumari872@';

function hashPasscode(code: string, salt: string): string {
  return crypto.scryptSync(code, salt, 64).toString('hex');
}

function verifyPasscode(code: string, salt: string, storedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(code, salt, 64);
    const expected = Buffer.from(storedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function loadDatabase(): ServerDatabase {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as ServerDatabase;
      if (parsed && parsed.settings && Array.isArray(parsed.items)) {
        return parsed;
      }
    } catch {
      // fall through to re-seed
    }
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const seeded: ServerDatabase = {
    adminPasscodeHash: hashPasscode(DEFAULT_ADMIN_CODE, salt),
    adminPasscodeSalt: salt,
    settings: createSeedSettings(),
    shield: createSeedShield(),
    items: createSeedItems(),
    banners: createSeedBanners(),
    notices: createSeedNotices(),
    soonItems: createSeedSoonItems(),
    accessCodes: createSeedAccessCodes(),
    approvals: [],
    securityLogs: [],
    bannedDevices: [],
  };
  fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf8');
  return seeded;
}

const db: ServerDatabase = loadDatabase();

function saveDatabase() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

// HMAC token helpers
function signToken(payload: Record<string, unknown>, ttlMs: number): string {
  const body = { ...payload, exp: Date.now() + ttlMs };
  const b64 = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

function verifyToken<T extends Record<string, unknown>>(token: string | undefined): T | null {
  if (!token || !token.includes('.')) return null;
  const [b64, sig] = token.split('.');
  if (!b64 || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as T & { exp?: number };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearer(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) return authHeader.slice(7).trim();
  return undefined;
}

function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) return digits.slice(-10);
  return digits.slice(-12);
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
}

function pushSecurityLog(entry: Omit<SecurityLogEntry, 'id' | 'timestamp'>) {
  db.securityLogs.unshift({
    ...entry,
    id: makeId('log'),
    timestamp: new Date().toISOString(),
  });
  if (db.securityLogs.length > 250) {
    db.securityLogs = db.securityLogs.slice(0, 250);
  }
}

function toPublicItem(item: StoreItemAdmin): StoreItemPublic {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    subtitle: item.subtitle,
    description: item.description,
    cardStyle: item.cardStyle,
    iconUrl: item.iconUrl,
    thumbnailUrl: item.thumbnailUrl,
    accentColor: item.accentColor,
    badge: item.badge,
    priceText: item.priceText,
    isVip: item.isVip,
    isFeatured: item.isFeatured,
    isActive: item.isActive,
    order: item.order,
    contactNumber: item.contactNumber,
    blockedKeywords: item.blockedKeywords,
    createdAt: item.createdAt,
    // Strip targetUrl completely — real URLs NEVER leave the server!
    servers: (item.servers || []).map((srv) => ({
      id: srv.id,
      label: srv.label,
      status: srv.status,
      mode: srv.mode,
    })),
  };
}

function buildAdminDashboard() {
  const approvals = db.approvals;
  const pendingCount = approvals.filter((a) => a.status === 'pending').length;
  const approvedCount = approvals.filter((a) => a.status === 'approved').length;
  const rejectedCount = approvals.filter((a) => a.status === 'rejected').length;
  const bannedCount = approvals.filter((a) => a.status === 'banned').length;
  const lockedDevicesCount = approvals.filter((a) => a.status === 'approved' && a.deviceLocked && a.deviceId).length;
  const blockedAttemptsCount = db.securityLogs.filter((l) => l.event === 'device_mismatch' || l.event === 'banned_attempt').length;
  const totalReferrals = approvals.filter((a) => a.referralCode && a.referralCode.trim().length > 0).length;
  const estimatedRevenue = approvedCount * (db.settings.paymentAmount || 0);

  return {
    settings: db.settings,
    shield: db.shield,
    items: [...db.items].sort((a, b) => a.order - b.order),
    banners: [...db.banners].sort((a, b) => a.order - b.order),
    notices: db.notices,
    soonItems: db.soonItems,
    accessCodes: db.accessCodes,
    approvals: db.approvals,
    securityLogs: db.securityLogs,
    bannedDevices: db.bannedDevices,
    analytics: {
      pendingCount,
      approvedCount,
      rejectedCount,
      bannedCount,
      lockedDevicesCount,
      blockedAttemptsCount,
      totalItems: db.items.length,
      activeCodesCount: db.accessCodes.filter((c) => c.isActive).length,
      totalReferrals,
      estimatedRevenue,
    },
  };
}

// Short-lived opaque viewer tickets stored in server memory
interface ViewerTicket {
  targetUrl: string;
  origin: string;
  title: string;
  category: string;
  mode: string;
  blockedKeywords: string[];
  cookies: Map<string, string>;
  createdAt: number;
  exp: number;
}
const viewerTickets = new Map<string, ViewerTicket>();

function issueViewerTicket(ticket: Omit<ViewerTicket, 'origin' | 'cookies' | 'createdAt' | 'exp'>): string {
  const now = Date.now();
  for (const [k, v] of viewerTickets.entries()) {
    if (now > v.exp) viewerTickets.delete(k);
  }
  const normalized = normalizeTargetUrl(ticket.targetUrl);
  const parsed = normalized.startsWith('internal://') ? null : validateExternalUrl(normalized);
  const id = crypto.randomBytes(18).toString('base64url');
  viewerTickets.set(id, {
    ...ticket,
    targetUrl: normalized,
    origin: parsed ? parsed.origin : '',
    cookies: new Map<string, string>(),
    createdAt: now,
    exp: now + 60 * 60 * 1000,
  });
  return id;
}

function storeUpstreamCookies(entry: ViewerTicket, upstreamHeaders: Headers) {
  const rawList: string[] =
    typeof (upstreamHeaders as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
      ? (upstreamHeaders as unknown as { getSetCookie: () => string[] }).getSetCookie()
      : (() => {
          const single = upstreamHeaders.get('set-cookie');
          return single ? [single] : [];
        })();
  for (const sc of rawList) {
    const firstPart = sc.split(';')[0] || '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (name) entry.cookies.set(name, val);
    }
  }
}

function buildCookieHeader(entry: ViewerTicket, browserCookieHeader?: string): string {
  const merged = new Map<string, string>();
  if (browserCookieHeader) {
    for (const part of browserCookieHeader.split(';')) {
      const eq = part.indexOf('=');
      if (eq > 0) {
        const k = part.slice(0, eq).trim();
        const v = part.slice(eq + 1).trim();
        if (k && !k.startsWith('ksl_')) merged.set(k, v);
      }
    }
  }
  for (const [k, v] of entry.cookies.entries()) merged.set(k, v);
  return Array.from(merged.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

function isKslOwnApiPath(pathname: string): boolean {
  return (
    pathname.startsWith('/api/portal/') ||
    pathname.startsWith('/api/access/') ||
    pathname.startsWith('/api/approvals/') ||
    pathname.startsWith('/api/session/') ||
    pathname.startsWith('/api/store/') ||
    pathname.startsWith('/api/viewer/') ||
    pathname.startsWith('/api/admin/') ||
    pathname.startsWith('/api/p/') ||
    pathname.startsWith('/api/proxy')
  );
}

// In-memory LRU response cache for fast repeat loads & sub-millisecond Next.js/CSS/font chunks
interface CachedProxyResponse {
  status: number;
  contentType: string;
  body: Buffer;
  frameBlocked: boolean;
  cacheControl: string;
  cookies: Record<string, string>;
  finalUrl: string;
  exp: number;
}
const PROXY_CACHE_MAX_BYTES = 50 * 1024 * 1024;
const proxyCache = new Map<string, CachedProxyResponse>();
let proxyCacheBytes = 0;

function getProxyCache(key: string): CachedProxyResponse | null {
  const hit = proxyCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.exp) {
    proxyCacheBytes -= hit.body.length;
    proxyCache.delete(key);
    return null;
  }
  // Refresh LRU position
  proxyCache.delete(key);
  proxyCache.set(key, hit);
  return hit;
}

function setProxyCache(key: string, entry: CachedProxyResponse) {
  if (entry.body.length > 5 * 1024 * 1024) return; // skip huge blobs > 5MB
  const prev = proxyCache.get(key);
  if (prev) {
    proxyCacheBytes -= prev.body.length;
    proxyCache.delete(key);
  }
  while (proxyCacheBytes + entry.body.length > PROXY_CACHE_MAX_BYTES && proxyCache.size > 0) {
    const oldestKey = proxyCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = proxyCache.get(oldestKey);
    if (oldest) proxyCacheBytes -= oldest.body.length;
    proxyCache.delete(oldestKey);
  }
  proxyCache.set(key, entry);
  proxyCacheBytes += entry.body.length;
}

function isStaticAssetPath(urlPath: string, contentType: string): boolean {
  if (urlPath.includes('/_next/static/') || urlPath.includes('/static/')) return true;
  if (/\.(js|mjs|css|woff2?|ttf|eot|otf|png|jpe?g|gif|webp|svg|ico|avif)(\?|$)/i.test(urlPath)) return true;
  return /^(application\/javascript|text\/javascript|text\/css|font\/|image\/)/i.test(contentType);
}

const DEFAULT_PROXY_UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

async function fetchWithRedirects(
  startUrl: string,
  method: string,
  fwdHeaders: Record<string, string>,
  body: BodyInit | undefined,
  entry: ViewerTicket,
  maxHops = 6,
): Promise<{ response: Response; finalUrl: URL; blockedCommunityRedirect: boolean; authGateRedirect: boolean }> {
  let currentUrl = new URL(startUrl);
  let curMethod = method;
  let curBody = body;

  for (let hop = 0; hop <= maxHops; hop++) {
    const resp = await fetch(currentUrl.toString(), {
      method: curMethod,
      redirect: 'manual',
      headers: fwdHeaders,
      body: curMethod !== 'GET' && curMethod !== 'HEAD' ? curBody : undefined,
      signal: AbortSignal.timeout(12000),
    });
    storeUpstreamCookies(entry, resp.headers);

    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const loc = resp.headers.get('location');
      if (!loc) return { response: resp, finalUrl: currentUrl, blockedCommunityRedirect: false, authGateRedirect: false };
      const nextUrl = new URL(loc, currentUrl);
      if (isAuthGateRedirectUrl(nextUrl)) {
        return { response: resp, finalUrl: nextUrl, blockedCommunityRedirect: false, authGateRedirect: true };
      }
      if (isBlockedCommunityUrl(nextUrl.toString(), db.shield)) {
        return { response: resp, finalUrl: nextUrl, blockedCommunityRedirect: true, authGateRedirect: false };
      }
      if (!validateExternalUrl(nextUrl.toString())) {
        return { response: resp, finalUrl: currentUrl, blockedCommunityRedirect: false, authGateRedirect: false };
      }
      // Follow redirects server-side for GET/HEAD/303 to prevent browser 302 loops & save round-trips!
      if (curMethod === 'GET' || curMethod === 'HEAD' || resp.status === 303) {
        if (resp.status === 303) {
          curMethod = 'GET';
          curBody = undefined;
        }
        const cookieHdr = buildCookieHeader(entry);
        if (cookieHdr) fwdHeaders.Cookie = cookieHdr;
        currentUrl = nextUrl;
        continue;
      }
      return { response: resp, finalUrl: currentUrl, blockedCommunityRedirect: false, authGateRedirect: false };
    }

    return { response: resp, finalUrl: currentUrl, blockedCommunityRedirect: false, authGateRedirect: false };
  }

  throw new Error('Too many redirects');
}

function prewarmTicketUrl(ticketId: string) {
  const entry = viewerTickets.get(ticketId);
  if (!entry || entry.targetUrl.startsWith('internal://')) return;
  const parsed = validateExternalUrl(entry.targetUrl);
  if (!parsed || detectEmbedUrl(parsed) || /\.pdf(\?|$)/i.test(parsed.pathname)) return;
  const cacheKey = `html:${parsed.toString()}`;
  if (getProxyCache(cacheKey)) return;

  // Fire-and-forget warm-up so iframe opens immediately from memory cache
  void (async () => {
    try {
      const headers: Record<string, string> = {
        'User-Agent': DEFAULT_PROXY_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.8',
      };
      const { response, finalUrl, blockedCommunityRedirect, authGateRedirect } = await fetchWithRedirects(
        parsed.toString(),
        'GET',
        headers,
        undefined,
        entry,
      );
      if (blockedCommunityRedirect || authGateRedirect || !response.ok) return;
      const ct = response.headers.get('content-type') || '';
      if (!ct.includes('text/html')) return;
      const rawHtml = await response.text();
      entry.origin = finalUrl.origin;
      setProxyCache(cacheKey, {
        status: response.status,
        contentType: ct,
        body: Buffer.from(rawHtml, 'utf8'),
        frameBlocked: isFrameBlockedByHeaders(response.headers),
        cacheControl: 'private, max-age=45',
        cookies: Object.fromEntries(entry.cookies),
        finalUrl: finalUrl.toString(),
        exp: Date.now() + 45 * 1000,
      });
    } catch {
      // ignore pre-warm failures
    }
  })();
}

async function handleProxiedRequest(
  req: express.Request,
  res: express.Response,
  ticketId: string,
  targetUrlStr: string,
  isRootEntry: boolean,
) {
  const entry = viewerTickets.get(ticketId);
  if (!entry || Date.now() > entry.exp) {
    res.status(403).setHeader('Referrer-Policy', 'same-origin');
    res.send(renderInternalProtectedPage('expired', 'Session Expired', 'Please reopen this app from the Store.'));
    return;
  }

  entry.exp = Date.now() + 60 * 60 * 1000;
  const forceFastDirect = String(req.query.__ksl_fast || '') === '1';

  if (isRootEntry && entry.targetUrl.startsWith('internal://')) {
    const slug = entry.targetUrl.replace('internal://', '');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.send(renderInternalProtectedPage(slug, entry.title, entry.category));
    return;
  }

  const parsed = validateExternalUrl(targetUrlStr);
  if (!parsed) {
    res.status(400).setHeader('Referrer-Policy', 'same-origin');
    res.send(renderErrorFallbackPage('Invalid Link', 'Please check the link entered inside Admin Panel.', `/api/p/${ticketId}/`));
    return;
  }

  // Catch private Google AI Studio preview links (ais-pre-*.run.app / ais-dev-*.run.app) immediately!
  // Google enforces cookie-check & frame-ancestors headers that freeze inside embedded viewers.
  if (isRootEntry && isAiStudioPreviewUrl(parsed)) {
    res.status(403).setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.send(
      renderErrorFallbackPage(
        'Private Preview Link Cannot Load Here',
        'This server is using an AI Studio preview link (ais-pre / ais-dev), which Google blocks from loading inside other apps (causing an infinite spinner). Open Admin Panel → Store Items Manager and replace it with the public live website link (for example https://scienceandfun.live or a published domain).',
        `/api/p/${ticketId}/`,
      ),
    );
    return;
  }

  if (isBlockedCommunityUrl(parsed.toString(), db.shield)) {
    pushSecurityLog({
      event: 'proxy_blocked',
      phone: 'VIEWER',
      deviceId: 'proxy',
      deviceLabel: 'Anti-Community Shield',
      message: `Blocked direct community link inside ${entry.title}.`,
    });
    res.status(403).setHeader('Referrer-Policy', 'same-origin');
    res.send(renderInternalProtectedPage('blocked', 'Community Link Blocked', 'Shield Active'));
    return;
  }

  // Handle YouTube / Google Drive / PDFs immediately on root entry (zero latency!)
  if (isRootEntry) {
    const embedUrl = detectEmbedUrl(parsed);
    if (embedUrl) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.send(renderDirectEmbedWrapper(embedUrl, entry.title));
      return;
    }
    if (entry.mode === 'pdf_viewer' || /\.pdf(\?|$)/i.test(parsed.pathname)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.send(renderPdfEmbedWrapper(parsed.toString(), entry.title));
      return;
    }
  }

  const method = req.method.toUpperCase();
  const isGet = method === 'GET';
  const staticHint = isStaticAssetPath(parsed.pathname, '');

  // Strip internal __ksl_fast query param before forwarding upstream
  const upstreamUrlObj = new URL(parsed.toString());
  upstreamUrlObj.searchParams.delete('__ksl_fast');
  const upstreamUrl = upstreamUrlObj.toString();

  // Check in-memory LRU cache FIRST (instant open!)
  const assetCacheKey = `asset:${upstreamUrl}`;
  const htmlCacheKey = `html:${upstreamUrl}`;
  if (isGet) {
    const cachedAsset = staticHint ? getProxyCache(assetCacheKey) : null;
    if (cachedAsset) {
      res.status(cachedAsset.status);
      res.setHeader('Content-Type', cachedAsset.contentType);
      res.setHeader('Cache-Control', cachedAsset.cacheControl || 'public, max-age=3600');
      res.setHeader('Referrer-Policy', 'same-origin');
      if (cachedAsset.contentType.includes('text/css')) {
        res.send(rewriteCssUrls(cachedAsset.body.toString('utf8'), ticketId, new URL(cachedAsset.finalUrl)));
        return;
      }
      res.send(cachedAsset.body);
      return;
    }

    if (isRootEntry) {
      const cachedHtml = getProxyCache(htmlCacheKey);
      if (cachedHtml) {
        const finalParsed = new URL(cachedHtml.finalUrl);
        entry.origin = finalParsed.origin;
        for (const [ck, cv] of Object.entries(cachedHtml.cookies)) entry.cookies.set(ck, cv);
        res.setHeader('Referrer-Policy', 'same-origin');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if ((forceFastDirect || entry.mode === 'direct_embed') && !cachedHtml.frameBlocked) {
          res.send(renderDirectEmbedWrapper(cachedHtml.finalUrl, entry.title));
          return;
        }
        const { html } = sanitizeAndShieldHtml(
          cachedHtml.body.toString('utf8'),
          finalParsed,
          ticketId,
          db.shield,
          entry.blockedKeywords,
          entry.mode,
          cachedHtml.cookies,
        );
        res.send(html);
        return;
      }
    }
  }

  try {
    const fwdHeaders: Record<string, string> = {
      'User-Agent': DEFAULT_PROXY_UA,
      Accept: String(req.headers.accept || '*/*'),
      'Accept-Language': String(req.headers['accept-language'] || 'en-IN,en;q=0.9,hi;q=0.8'),
    };
    const cookieHeader = buildCookieHeader(entry, req.headers.cookie);
    if (cookieHeader) fwdHeaders.Cookie = cookieHeader;
    if (req.headers.range) fwdHeaders.Range = String(req.headers.range);
    if (req.headers['content-type'] && method !== 'GET' && method !== 'HEAD') {
      fwdHeaders['Content-Type'] = String(req.headers['content-type']);
    }

    let body: BodyInit | undefined;
    if (method !== 'GET' && method !== 'HEAD' && req.body !== undefined) {
      if (Buffer.isBuffer(req.body)) body = new Uint8Array(req.body);
      else if (typeof req.body === 'string') body = req.body;
      else if (Object.keys(req.body).length > 0) {
        body = JSON.stringify(req.body);
        if (!fwdHeaders['Content-Type']) fwdHeaders['Content-Type'] = 'application/json';
      }
    }

    const { response: upstream, finalUrl, blockedCommunityRedirect, authGateRedirect } = await fetchWithRedirects(
      upstreamUrl,
      method,
      fwdHeaders,
      body,
      entry,
    );

    if (authGateRedirect) {
      res.status(403).setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.send(
        renderErrorFallbackPage(
          'Login / Cookie Check Blocked',
          'This website redirected to a Google login or cookie-check page that cannot load inside the hidden viewer. Please update this link in Admin Panel to a public website URL.',
          `/api/p/${ticketId}/`,
        ),
      );
      return;
    }

    if (blockedCommunityRedirect) {
      res.status(403).setHeader('Referrer-Policy', 'same-origin');
      res.send(renderInternalProtectedPage('blocked', 'Community Redirect Blocked', 'Shield Active'));
      return;
    }

    // Update ticket origin when legitimate root redirect moves e.g. apex -> www
    if (isRootEntry && finalUrl.origin !== entry.origin) {
      entry.origin = finalUrl.origin;
      entry.targetUrl = finalUrl.toString();
    }

    // Non-followed POST redirect
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const loc = upstream.headers.get('location');
      if (loc) {
        const nextUrl = new URL(loc, finalUrl);
        res.redirect(302, `/api/p/${ticketId}${nextUrl.pathname}${nextUrl.search}`);
        return;
      }
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const frameBlocked = isFrameBlockedByHeaders(upstream.headers);

    // Handle root PDF responses cleanly (avoids Chrome sandbox broken-plugin icon!)
    if (isRootEntry && contentType.includes('application/pdf')) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.send(renderPdfEmbedWrapper(finalUrl.toString(), entry.title));
      return;
    }

    // Fast Direct Mode: only embed directly when upstream allows framing!
    if (isRootEntry && (forceFastDirect || entry.mode === 'direct_embed') && !frameBlocked && upstream.ok) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.send(renderDirectEmbedWrapper(finalUrl.toString(), entry.title));
      return;
    }

    // If WAF returned 403/503 on root HTML, ONLY try direct embed if it doesn't block framing; otherwise show dark fallback!
    if (isRootEntry && (upstream.status === 403 || upstream.status === 503)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Referrer-Policy', 'same-origin');
      if (!frameBlocked) {
        res.send(renderDirectEmbedWrapper(finalUrl.toString(), entry.title));
      } else {
        res.status(upstream.status).send(
          renderErrorFallbackPage(
            'Protected Site Blocked Frame',
            'This website blocked automatic loading inside the viewer. Tap Try Again or switch server in the store.',
            `/api/p/${ticketId}/`,
          ),
        );
      }
      return;
    }

    res.status(upstream.status);
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Type', contentType);
    const acceptRanges = upstream.headers.get('accept-ranges');
    const contentRange = upstream.headers.get('content-range');
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (method === 'HEAD') {
      res.end();
      return;
    }

    if (contentType.includes('text/html')) {
      const rawHtml = await upstream.text();
      const cookieObj = Object.fromEntries(entry.cookies);
      if (isGet && isRootEntry && upstream.ok) {
        setProxyCache(htmlCacheKey, {
          status: upstream.status,
          contentType,
          body: Buffer.from(rawHtml, 'utf8'),
          frameBlocked,
          cacheControl: 'private, max-age=45',
          cookies: cookieObj,
          finalUrl: finalUrl.toString(),
          exp: Date.now() + 45 * 1000,
        });
      }
      const { html } = sanitizeAndShieldHtml(rawHtml, finalUrl, ticketId, db.shield, entry.blockedKeywords, entry.mode, cookieObj);
      res.send(html);
      return;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    const cacheable = isGet && upstream.ok && !contentRange && isStaticAssetPath(finalUrl.pathname, contentType);
    if (cacheable) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      setProxyCache(assetCacheKey, {
        status: upstream.status,
        contentType,
        body: buf,
        frameBlocked,
        cacheControl: 'public, max-age=3600',
        cookies: {},
        finalUrl: finalUrl.toString(),
        exp: Date.now() + 15 * 60 * 1000,
      });
    } else if (!contentType.includes('text/html')) {
      const cc = upstream.headers.get('cache-control');
      if (cc) res.setHeader('Cache-Control', cc);
    }

    if (contentType.includes('text/css')) {
      res.send(rewriteCssUrls(buf.toString('utf8'), ticketId, finalUrl));
      return;
    }

    res.send(buf);
  } catch {
    if (isRootEntry) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.status(502).send(
        renderErrorFallbackPage(
          'Connection Timed Out',
          'The target site took too long to respond. Tap Try Again to reload fast.',
          `/api/p/${ticketId}/`,
        ),
      );
      return;
    }
    res.status(502).end();
  }
}

const ALL_CATEGORIES: StoreCategory[] = [
  'Apps',
  'Batch',
  'Books',
  'Test',
  'Quiz',
  'Newspaper',
  'Cricket',
  'Movie',
  'Current Affairs',
  'Khatu Premium Number',
];

function requireAdmin(req: express.Request, res: express.Response): boolean {
  const token = extractBearer(req);
  const decoded = verifyToken<{ role?: string; pv?: string }>(token);
  const currentPv = db.adminPasscodeHash.slice(0, 12);
  if (!decoded || decoded.role !== 'admin' || decoded.pv !== currentPv) {
    res.status(401).json({ error: 'Admin session expired or unauthorized.' });
    return false;
  }
  return true;
}

function getValidStudentToken(req: express.Request) {
  const token = extractBearer(req);
  return verifyToken<{
    role?: string;
    mode?: 'member' | 'demo';
    approvalId?: string;
    phone?: string;
    name?: string;
    deviceId?: string;
  }>(token);
}

export function createExpressApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  // Public portal payload (NO secrets, NO target URLs, NO PII)
  app.get('/api/portal/public', (_req, res) => {
    res.json({
      settings: db.settings,
      banners: db.banners.filter((b) => b.isActive).sort((a, b) => a.order - b.order),
      notices: db.notices.filter((n) => n.isActive),
      soonItems: db.soonItems.filter((s) => s.isActive),
      categories: ALL_CATEGORIES,
      stats: {
        activeMembers: db.settings.activeMembersDisplay + db.approvals.filter((a) => a.status === 'approved').length,
        totalItems: db.items.filter((i) => i.isActive).length,
        totalApps: db.items.filter((i) => i.isActive && i.category === 'Apps').length,
      },
    });
  });

  // Verify Student Access Code (Admin login is separated strictly at /admin -> /api/admin/login)
  app.post('/api/access/verify', (req, res) => {
    const rawCode = String(req.body?.code || '').trim();
    if (!rawCode) {
      res.status(400).json({ error: 'Please enter your access code.' });
      return;
    }

    // Check student access codes (case-insensitive)
    const upper = rawCode.toUpperCase();
    const found = db.accessCodes.find((c) => c.code.toUpperCase() === upper && c.isActive);
    if (!found) {
      res.status(404).json({ error: 'Invalid or paused access code. Please check with Admin.' });
      return;
    }
    if (found.expiresAt && new Date(found.expiresAt).getTime() < Date.now() - 86400000) {
      res.status(410).json({ error: 'This access code has expired.' });
      return;
    }
    if (found.maxUses > 0 && found.usedCount >= found.maxUses) {
      res.status(410).json({ error: 'This access code has reached its maximum usage limit.' });
      return;
    }

    res.json({
      type: 'access_code',
      codeInfo: {
        code: found.code,
        label: found.label,
        priceAmount: found.priceAmount || db.settings.paymentAmount,
      },
    });
  });

  // Demo mode access
  app.post('/api/access/demo', (req, res) => {
    if (!db.settings.demoEnabled) {
      res.status(403).json({ error: 'Demo mode is currently disabled by Admin.' });
      return;
    }
    const deviceInfo = (req.body?.deviceInfo || {}) as Partial<DeviceInfo>;
    const deviceId = String(deviceInfo.deviceId || 'DEMO-DEVICE');
    const token = signToken(
      { role: 'student', mode: 'demo', name: 'Demo Learner', phone: 'DEMO', deviceId },
      4 * 60 * 60 * 1000,
    );
    const session: StudentSession = {
      token,
      name: 'Demo Learner',
      phone: 'DEMO',
      deviceId,
      mode: 'demo',
      approvedAt: new Date().toISOString(),
    };
    res.json({ session });
  });

  // Submit payment screenshot + name + phone + device lock fingerprint
  app.post('/api/approvals/submit', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const phone = normalizePhone(String(req.body?.phone || ''));
    const accessCode = String(req.body?.accessCode || '').trim().toUpperCase().slice(0, 40);
    const utr = String(req.body?.utr || '').trim().slice(0, 60);
    const referralCode = String(req.body?.referralCode || '').trim().slice(0, 40);
    const screenshotData = String(req.body?.screenshotData || '');
    const deviceInfoRaw = (req.body?.deviceInfo || {}) as DeviceInfo;
    const deviceId = String(deviceInfoRaw.deviceId || '').trim().slice(0, 80);

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!phone || phone.length < 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit WhatsApp / Mobile number.' });
      return;
    }
    if (!screenshotData || !screenshotData.startsWith('data:image/')) {
      res.status(400).json({ error: 'Please upload your payment screenshot.' });
      return;
    }
    if (screenshotData.length > 4_500_000) {
      res.status(400).json({ error: 'Screenshot file is too large. Please upload a smaller image.' });
      return;
    }
    if (!deviceId) {
      res.status(400).json({ error: 'Device fingerprint could not be verified. Please refresh and try again.' });
      return;
    }
    if (db.bannedDevices.includes(deviceId)) {
      pushSecurityLog({
        event: 'banned_attempt',
        phone,
        deviceId,
        deviceLabel: String(deviceInfoRaw.deviceLabel || 'Unknown'),
        message: 'Banned device attempted to submit an approval request.',
      });
      saveDatabase();
      res.status(403).json({ error: 'This device has been blocked by Admin.' });
      return;
    }

    const existingReq = db.approvals.find((a) => a.phone === phone);
    if (existingReq) {
      if (existingReq.status === 'banned') {
        res.status(403).json({ error: 'This phone number has been banned by Admin.' });
        return;
      }
      if (existingReq.status === 'approved') {
        if (db.settings.strictDeviceLock && existingReq.deviceLocked && existingReq.deviceId !== deviceId) {
          pushSecurityLog({
            event: 'device_mismatch',
            phone,
            deviceId,
            lockedDeviceId: existingReq.deviceId,
            deviceLabel: String(deviceInfoRaw.deviceLabel || 'Unknown'),
            message: `Blocked duplicate registration for locked number ${phone}.`,
          });
          saveDatabase();
          res.status(403).json({
            code: 'DEVICE_LOCKED',
            error: 'This number is already approved and locked to another device. Contact Admin to reset device lock.',
          });
          return;
        }
        res.json({
          approval: {
            id: existingReq.id,
            name: existingReq.name,
            phone: existingReq.phone,
            status: existingReq.status,
            deviceId: existingReq.deviceId,
            createdAt: existingReq.createdAt,
            rejectReason: existingReq.rejectReason,
          },
        });
        return;
      }
      // Update existing pending/rejected request
      existingReq.name = name;
      existingReq.accessCode = accessCode;
      existingReq.utr = utr;
      existingReq.referralCode = referralCode;
      existingReq.screenshotData = screenshotData;
      existingReq.status = 'pending';
      existingReq.rejectReason = '';
      existingReq.deviceId = deviceId;
      existingReq.deviceInfo = {
        ...deviceInfoRaw,
        deviceId,
        deviceLabel: String(deviceInfoRaw.deviceLabel || 'Unknown Device').slice(0, 120),
      };
      existingReq.deviceLocked = true;
      existingReq.updatedAt = new Date().toISOString();
      saveDatabase();
      res.json({
        approval: {
          id: existingReq.id,
          name: existingReq.name,
          phone: existingReq.phone,
          status: existingReq.status,
          deviceId: existingReq.deviceId,
          createdAt: existingReq.createdAt,
          rejectReason: existingReq.rejectReason,
        },
      });
      return;
    }

    // Increment access code usage count
    const codeObj = db.accessCodes.find((c) => c.code.toUpperCase() === accessCode);
    if (codeObj) codeObj.usedCount += 1;

    const now = new Date().toISOString();
    const ipHint = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 64);

    const newApproval: ApprovalRequest = {
      id: makeId('apr'),
      name,
      phone,
      accessCode,
      utr,
      referralCode,
      screenshotData,
      status: 'pending',
      rejectReason: '',
      deviceId,
      deviceInfo: {
        deviceId,
        deviceLabel: String(deviceInfoRaw.deviceLabel || 'Unknown Device').slice(0, 120),
        platform: String(deviceInfoRaw.platform || '').slice(0, 60),
        browser: String(deviceInfoRaw.browser || '').slice(0, 60),
        screen: String(deviceInfoRaw.screen || '').slice(0, 40),
        timezone: String(deviceInfoRaw.timezone || '').slice(0, 60),
        language: String(deviceInfoRaw.language || '').slice(0, 20),
        userAgent: String(deviceInfoRaw.userAgent || '').slice(0, 220),
        hardwareConcurrency: Number(deviceInfoRaw.hardwareConcurrency || 0),
      },
      deviceLocked: true,
      ipHint,
      loginCount: 0,
      lastLoginAt: '',
      createdAt: now,
      updatedAt: now,
      approvedAt: '',
    };

    db.approvals.unshift(newApproval);
    saveDatabase();

    res.status(201).json({
      approval: {
        id: newApproval.id,
        name: newApproval.name,
        phone: newApproval.phone,
        status: newApproval.status,
        deviceId: newApproval.deviceId,
        createdAt: newApproval.createdAt,
        rejectReason: newApproval.rejectReason,
      },
    });
  });

  // Check Approval Status + Device Lock Bot Verification
  app.post('/api/approvals/status', (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    const deviceInfo = (req.body?.deviceInfo || {}) as Partial<DeviceInfo>;
    const deviceId = String(deviceInfo.deviceId || '').trim();

    if (!phone || phone.length < 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    if (db.bannedDevices.includes(deviceId)) {
      pushSecurityLog({
        event: 'banned_attempt',
        phone,
        deviceId,
        deviceLabel: String(deviceInfo.deviceLabel || 'Unknown'),
        message: `Banned device tried checking status for ${phone}.`,
      });
      saveDatabase();
      res.json({
        found: true,
        status: 'banned',
        message: 'This device has been permanently blocked by Admin.',
      });
      return;
    }

    const record = db.approvals.find((a) => a.phone === phone);
    if (!record) {
      res.json({
        found: false,
        status: 'pending',
        message: 'No request found for this number. Enter your access code on the home screen to submit payment proof.',
      });
      return;
    }

    if (record.status === 'banned') {
      res.json({
        found: true,
        status: 'banned',
        name: record.name,
        phone: record.phone,
        message: 'This account has been suspended by Admin.',
      });
      return;
    }

    if (record.status === 'rejected') {
      res.json({
        found: true,
        status: 'rejected',
        name: record.name,
        phone: record.phone,
        deviceId: record.deviceId,
        rejectReason: record.rejectReason || 'Payment screenshot could not be verified.',
        message: 'Your request was rejected. You can re-upload a clear screenshot using your access code.',
      });
      return;
    }

    // Device Lock Check (if approved or locked)
    if (db.settings.strictDeviceLock && record.deviceLocked && record.deviceId && deviceId && record.deviceId !== deviceId) {
      pushSecurityLog({
        event: 'device_mismatch',
        phone: record.phone,
        deviceId,
        lockedDeviceId: record.deviceId,
        deviceLabel: String(deviceInfo.deviceLabel || 'Unknown Device'),
        message: `Device lock bot blocked ${String(deviceInfo.deviceLabel || deviceId)} from logging into ${record.phone} (locked to ${record.deviceInfo?.deviceLabel || record.deviceId}).`,
      });
      saveDatabase();
      res.json({
        found: true,
        status: 'device_locked',
        name: record.name,
        phone: record.phone,
        deviceId,
        lockedDeviceLabel: record.deviceInfo?.deviceLabel || 'Registered Device',
        message: 'This number is locked to another device. Please login from your registered device or request Admin to unlock.',
      });
      return;
    }

    if (record.status === 'pending') {
      res.json({
        found: true,
        status: 'pending',
        name: record.name,
        phone: record.phone,
        deviceId: record.deviceId,
        createdAt: record.createdAt,
        message: 'Payment submitted! Waiting for Admin approval. Once approved, this screen logs you in automatically.',
      });
      return;
    }

    // If unlocked by admin and user signs in from new device, re-lock to this device!
    if (!record.deviceLocked || !record.deviceId) {
      record.deviceId = deviceId;
      record.deviceInfo = {
        deviceId,
        deviceLabel: String(deviceInfo.deviceLabel || 'Unknown Device').slice(0, 120),
        platform: String(deviceInfo.platform || '').slice(0, 60),
        browser: String(deviceInfo.browser || '').slice(0, 60),
        screen: String(deviceInfo.screen || '').slice(0, 40),
        timezone: String(deviceInfo.timezone || '').slice(0, 60),
        language: String(deviceInfo.language || '').slice(0, 20),
        userAgent: String(deviceInfo.userAgent || '').slice(0, 220),
        hardwareConcurrency: Number(deviceInfo.hardwareConcurrency || 0),
      };
      record.deviceLocked = true;
    }

    record.loginCount += 1;
    record.lastLoginAt = new Date().toISOString();
    saveDatabase();

    const token = signToken(
      {
        role: 'student',
        mode: 'member',
        approvalId: record.id,
        name: record.name,
        phone: record.phone,
        deviceId: record.deviceId,
      },
      30 * 24 * 60 * 60 * 1000,
    );

    const session: StudentSession = {
      token,
      name: record.name,
      phone: record.phone,
      deviceId: record.deviceId,
      mode: 'member',
      approvedAt: record.approvedAt || record.updatedAt,
    };

    res.json({
      found: true,
      status: 'approved',
      name: record.name,
      phone: record.phone,
      deviceId: record.deviceId,
      message: 'Approved! Logging you in now...',
      session,
    });
  });

  // Verify existing student session + enforce device lock
  app.post('/api/session/verify', (req, res) => {
    const decoded = getValidStudentToken(req);
    const deviceId = String(req.body?.deviceId || '').trim();
    if (!decoded || decoded.role !== 'student') {
      res.status(401).json({ valid: false, reason: 'Session expired' });
      return;
    }
    if (decoded.mode === 'demo') {
      res.json({
        valid: true,
        session: {
          token: extractBearer(req) || '',
          name: 'Demo Learner',
          phone: 'DEMO',
          deviceId: deviceId || decoded.deviceId || '',
          mode: 'demo',
          approvedAt: new Date().toISOString(),
        },
      });
      return;
    }
    const record = db.approvals.find((a) => a.id === decoded.approvalId);
    if (!record || record.status !== 'approved') {
      res.status(403).json({ valid: false, reason: 'Approval revoked or account suspended.' });
      return;
    }
    if (db.bannedDevices.includes(deviceId)) {
      res.status(403).json({ valid: false, reason: 'This device is blocked.' });
      return;
    }
    if (db.settings.strictDeviceLock && record.deviceLocked && record.deviceId && deviceId && record.deviceId !== deviceId) {
      res.status(403).json({ valid: false, reason: 'Device lock mismatch.' });
      return;
    }
    res.json({
      valid: true,
      session: {
        token: extractBearer(req) || '',
        name: record.name,
        phone: record.phone,
        deviceId: record.deviceId,
        mode: 'member',
        approvedAt: record.approvedAt || record.updatedAt,
      },
    });
  });

  // Protected Store Catalog (strips all raw URLs!)
  app.get('/api/store/items', (req, res) => {
    const decoded = getValidStudentToken(req);
    const adminCheck = verifyToken<{ role?: string; pv?: string }>(extractBearer(req));
    const isAdminValid = adminCheck?.role === 'admin' && adminCheck.pv === db.adminPasscodeHash.slice(0, 12);
    if ((!decoded || decoded.role !== 'student') && !isAdminValid) {
      res.status(401).json({ error: 'Please log in with an approved account or Demo mode.' });
      return;
    }
    const category = String(req.query.category || 'All').trim();
    const search = String(req.query.search || '').trim().toLowerCase();

    const filtered = db.items
      .filter((item) => item.isActive)
      .filter((item) => category === 'All' || item.category === category)
      .filter((item) => {
        if (!search) return true;
        return (
          item.title.toLowerCase().includes(search) ||
          item.category.toLowerCase().includes(search) ||
          item.subtitle.toLowerCase().includes(search) ||
          item.description.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => a.order - b.order)
      .map(toPublicItem);

    res.json({
      items: filtered,
      settings: db.settings,
      banners: db.banners.filter((b) => b.isActive).sort((a, b) => a.order - b.order),
      soonItems: db.soonItems.filter((s) => s.isActive),
    });
  });

  // Issue opaque hidden-link viewer ticket (real URL never returned!)
  app.post('/api/viewer/ticket', (req, res) => {
    const decoded = getValidStudentToken(req);
    const deviceId = String(req.body?.deviceId || '').trim();
    if (!decoded || decoded.role !== 'student') {
      res.status(401).json({ error: 'Unauthorized viewer request.' });
      return;
    }
    if (decoded.mode === 'member') {
      const record = db.approvals.find((a) => a.id === decoded.approvalId);
      if (!record || record.status !== 'approved') {
        res.status(403).json({ error: 'Account access required.' });
        return;
      }
      if (db.settings.strictDeviceLock && record.deviceLocked && record.deviceId && deviceId && record.deviceId !== deviceId) {
        res.status(403).json({ error: 'Device lock mismatch.' });
        return;
      }
    }

    const itemId = String(req.body?.itemId || '');
    const serverId = String(req.body?.serverId || '');
    const item = db.items.find((i) => i.id === itemId && i.isActive);
    if (!item) {
      res.status(404).json({ error: 'App or resource not found.' });
      return;
    }
    const server = item.servers.find((s) => s.id === serverId);
    if (!server) {
      res.status(404).json({ error: 'Selected server not available.' });
      return;
    }

    const ticket = issueViewerTicket({
      targetUrl: server.targetUrl,
      title: item.title,
      category: item.category,
      mode: server.mode,
      blockedKeywords: item.blockedKeywords || [],
    });

    // Warm up the HTML cache in the background while the iframe mounts
    prewarmTicketUrl(ticket);

    res.json({
      ticket,
      viewerPath: `/api/p/${ticket}/`,
      title: item.title,
      serverLabel: server.label,
      mode: server.mode,
    });
  });

  // Path-Based Universal Hidden-Link Reverse Proxy (Next.js / React / Vite / AppX / PDF / Videos!)
  app.all('/api/p/:ticket', (req, res) => {
    const ticketId = String(req.params.ticket || '');
    const entry = viewerTickets.get(ticketId);
    if (!entry) {
      res.status(403).setHeader('Referrer-Policy', 'same-origin');
      res.send(renderInternalProtectedPage('expired', 'Session Expired', 'Please reopen this app from the Store.'));
      return;
    }
    const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    if (entry.targetUrl.startsWith('internal://')) {
      void handleProxiedRequest(req, res, ticketId, entry.targetUrl, true);
      return;
    }
    // Redirect bare /api/p/<ticket> to /api/p/<ticket>/ so relative paths resolve properly
    if (!req.path.endsWith('/')) {
      res.redirect(302, `/api/p/${ticketId}/${qs}`);
      return;
    }
    void handleProxiedRequest(req, res, ticketId, entry.targetUrl, true);
  });

  app.all('/api/p/:ticket/*', (req, res) => {
    const ticketId = String(req.params.ticket || '');
    const entry = viewerTickets.get(ticketId);
    if (!entry || Date.now() > entry.exp) {
      res.status(403).setHeader('Referrer-Policy', 'same-origin');
      res.send(renderInternalProtectedPage('expired', 'Session Expired', 'Please reopen this app from the Store.'));
      return;
    }
    // Preserve raw encoded subpath from originalUrl (fixes Next.js %5Bid%5D dynamic chunks!)
    const prefix = `/api/p/${ticketId}/`;
    const rawRest = req.originalUrl.startsWith(prefix) ? req.originalUrl.slice(prefix.length) : '';
    const qIdx = rawRest.indexOf('?');
    const subpath = qIdx >= 0 ? rawRest.slice(0, qIdx) : rawRest;
    const qs = qIdx >= 0 ? rawRest.slice(qIdx) : '';
    if (!subpath && req.method === 'GET') {
      void handleProxiedRequest(req, res, ticketId, entry.targetUrl, true);
      return;
    }
    const base = entry.origin || validateExternalUrl(entry.targetUrl)?.origin || '';
    if (!base) {
      res.status(400).end();
      return;
    }
    const targetUrl = `${base}/${subpath}${qs}`;
    void handleProxiedRequest(req, res, ticketId, targetUrl, false);
  });

  // Backwards-compatible /api/proxy/:ticket redirect
  app.get('/api/proxy/:ticket', (req, res) => {
    const ticketId = String(req.params.ticket || '');
    res.redirect(302, `/api/p/${ticketId}/`);
  });

  // Opaque navigation proxy (keeps clicked links hidden inside viewer!)
  app.get('/api/proxy-nav', async (req, res) => {
    const enc = String(req.query.r || '');
    const decodedUrl = decryptProxyUrl(enc, SESSION_SECRET);
    const parsed = decodedUrl ? validateExternalUrl(decodedUrl) : null;
    if (!parsed) {
      res.status(400).send('Invalid protected navigation.');
      return;
    }
    if (isBlockedCommunityUrl(parsed.toString(), db.shield)) {
      res.status(403).send('<body style="background:#05070e;color:#f87171;font-family:system-ui;padding:30px;text-align:center;"><h3>Community link blocked by Khatu Shyam Shield</h3></body>');
      return;
    }
    const ticket = issueViewerTicket({
      targetUrl: parsed.toString(),
      title: 'Protected View',
      category: 'Apps',
      mode: 'auto_skip_modal',
      blockedKeywords: [],
    });
    res.redirect(`/api/proxy/${ticket}`);
  });

  // Opaque sub-resource asset proxy (CSS, JS, images)
  app.get('/api/proxy-asset', async (req, res) => {
    const enc = String(req.query.r || '');
    const decodedUrl = decryptProxyUrl(enc, SESSION_SECRET);
    const parsed = decodedUrl ? validateExternalUrl(decodedUrl) : null;
    if (!parsed || isBlockedCommunityUrl(parsed.toString(), db.shield)) {
      res.status(204).end();
      return;
    }
    try {
      const upstream = await fetch(parsed.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      const ct = upstream.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      res.status(204).end();
    }
  });

  // ========= ADMIN ROUTES =========
  app.post('/api/admin/login', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    const deviceInfo = (req.body?.deviceInfo || {}) as Partial<DeviceInfo>;
    if (!verifyPasscode(passcode, db.adminPasscodeSalt, db.adminPasscodeHash)) {
      pushSecurityLog({
        event: 'admin_login_failed',
        phone: 'ADMIN',
        deviceId: String(deviceInfo.deviceId || 'unknown'),
        deviceLabel: String(deviceInfo.deviceLabel || 'Unknown Browser'),
        message: 'Failed Admin passcode attempt.',
      });
      saveDatabase();
      res.status(401).json({ error: 'Incorrect admin access code.' });
      return;
    }
    const pv = db.adminPasscodeHash.slice(0, 12);
    const adminToken = signToken({ role: 'admin', pv }, 12 * 60 * 60 * 1000);
    pushSecurityLog({
      event: 'admin_login',
      phone: 'ADMIN',
      deviceId: String(deviceInfo.deviceId || 'unknown'),
      deviceLabel: String(deviceInfo.deviceLabel || 'Admin Browser'),
      message: 'Admin logged in successfully.',
    });
    saveDatabase();
    res.json({ adminToken });
  });

  app.get('/api/admin/dashboard', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json(buildAdminDashboard());
  });

  app.patch('/api/admin/approvals/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const id = String(req.params.id);
    const action = String(req.body?.action || '');
    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    const idx = db.approvals.findIndex((a) => a.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }
    const target = db.approvals[idx];
    const now = new Date().toISOString();

    if (action === 'approve') {
      target.status = 'approved';
      target.rejectReason = '';
      target.deviceLocked = true;
      target.approvedAt = now;
      target.updatedAt = now;
      pushSecurityLog({
        event: 'user_approved',
        phone: target.phone,
        deviceId: target.deviceId,
        deviceLabel: target.deviceInfo?.deviceLabel || 'Unknown',
        message: `Approved ${target.name} (${target.phone}) and locked to ${target.deviceId}.`,
      });
    } else if (action === 'reject') {
      target.status = 'rejected';
      target.rejectReason = reason || 'Screenshot unclear or payment not received.';
      target.updatedAt = now;
      pushSecurityLog({
        event: 'user_rejected',
        phone: target.phone,
        deviceId: target.deviceId,
        deviceLabel: target.deviceInfo?.deviceLabel || 'Unknown',
        message: `Rejected ${target.name} (${target.phone}): ${target.rejectReason}`,
      });
    } else if (action === 'ban') {
      target.status = 'banned';
      target.updatedAt = now;
      if (target.deviceId && !db.bannedDevices.includes(target.deviceId)) {
        db.bannedDevices.push(target.deviceId);
      }
    } else if (action === 'unban') {
      target.status = 'approved';
      target.updatedAt = now;
      db.bannedDevices = db.bannedDevices.filter((d) => d !== target.deviceId);
    } else if (action === 'unlock_device') {
      const oldDev = target.deviceId;
      target.deviceId = '';
      target.deviceLocked = false;
      target.updatedAt = now;
      pushSecurityLog({
        event: 'device_unlocked',
        phone: target.phone,
        deviceId: oldDev,
        deviceLabel: target.deviceInfo?.deviceLabel || 'Previous Device',
        message: `Unlocked device binding for ${target.name} (${target.phone}). Next login will lock to the new device.`,
      });
    } else if (action === 'delete') {
      db.approvals.splice(idx, 1);
    } else {
      res.status(400).json({ error: 'Unknown action.' });
      return;
    }

    saveDatabase();
    res.json({ ok: true, dashboard: buildAdminDashboard() });
  });

  app.post('/api/admin/approvals/bulk-approve', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : [];
    const now = new Date().toISOString();
    let count = 0;
    for (const id of ids) {
      const target = db.approvals.find((a) => a.id === id);
      if (target && target.status === 'pending') {
        target.status = 'approved';
        target.deviceLocked = true;
        target.approvedAt = now;
        target.updatedAt = now;
        count++;
      }
    }
    saveDatabase();
    res.json({ ok: true, count });
  });

  app.post('/api/admin/approvals/manual', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const phone = normalizePhone(String(req.body?.phone || ''));
    const accessCode = String(req.body?.accessCode || 'MANUAL').trim().toUpperCase().slice(0, 40);
    if (!name || !phone || phone.length < 10) {
      res.status(400).json({ error: 'Enter valid name and 10-digit phone number.' });
      return;
    }
    const existing = db.approvals.find((a) => a.phone === phone);
    const now = new Date().toISOString();
    if (existing) {
      existing.name = name;
      existing.status = 'approved';
      existing.deviceId = '';
      existing.deviceLocked = false;
      existing.approvedAt = now;
      existing.updatedAt = now;
    } else {
      db.approvals.unshift({
        id: makeId('apr'),
        name,
        phone,
        accessCode,
        utr: 'MANUAL-ADMIN',
        referralCode: '',
        screenshotData: '',
        status: 'approved',
        rejectReason: '',
        deviceId: '',
        deviceInfo: {
          deviceId: '',
          deviceLabel: 'Awaiting first device login',
          platform: '',
          browser: '',
          screen: '',
          timezone: '',
          language: '',
          userAgent: '',
        },
        deviceLocked: false,
        ipHint: 'admin',
        loginCount: 0,
        lastLoginAt: '',
        createdAt: now,
        updatedAt: now,
        approvedAt: now,
      });
    }
    pushSecurityLog({
      event: 'manual_approve',
      phone,
      deviceId: '',
      deviceLabel: 'Admin Panel',
      message: `Manually pre-approved ${name} (${phone}). Will lock on first device login.`,
    });
    saveDatabase();
    res.json({ ok: true });
  });

  // Store Items CRUD
  app.post('/api/admin/items', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 100);
    const category = ALL_CATEGORIES.includes(b.category) ? (b.category as StoreCategory) : 'Apps';
    if (!title) {
      res.status(400).json({ error: 'Item title is required.' });
      return;
    }
    const rawServers = Array.isArray(b.servers) ? b.servers : [];
    const servers = rawServers
      .map((s: Record<string, unknown>, i: number) => ({
        id: String(s.id || `srv-${i + 1}`),
        label: String(s.label || `Server ${i + 1}`).slice(0, 40),
        status: s.status === 'maintenance' ? 'maintenance' : 'ready',
        mode: ['proxy_shield', 'auto_skip_modal', 'pdf_viewer', 'direct_embed'].includes(String(s.mode))
          ? String(s.mode)
          : 'auto_skip_modal',
        targetUrl: normalizeTargetUrl(String(s.targetUrl || '')).slice(0, 800),
      }))
      .filter((s: { targetUrl: string }) => s.targetUrl.length > 0 && s.targetUrl !== 'https://' && s.targetUrl !== 'http://');

    const item: StoreItemAdmin = {
      id: String(b.id || makeId('item')),
      title,
      category,
      subtitle: String(b.subtitle || (category === 'Apps' ? 'Protected Hidden View' : '')).slice(0, 120),
      description: String(b.description || '').slice(0, 500),
      cardStyle: b.cardStyle === 'app_card' || (!b.cardStyle && category === 'Apps') ? 'app_card' : 'thumbnail',
      iconUrl: String(b.iconUrl || '').slice(0, 500_000),
      thumbnailUrl: String(b.thumbnailUrl || '').slice(0, 800_000),
      accentColor: String(b.accentColor || '#f59e0b').slice(0, 20),
      badge: String(b.badge || '').slice(0, 30),
      priceText: String(b.priceText || 'FREE').slice(0, 30),
      isVip: Boolean(b.isVip),
      isFeatured: Boolean(b.isFeatured),
      isActive: b.isActive !== false,
      order: Number.isFinite(Number(b.order)) ? Number(b.order) : db.items.length + 1,
      contactNumber: String(b.contactNumber || '').slice(0, 30),
      blockedKeywords: Array.isArray(b.blockedKeywords)
        ? b.blockedKeywords.map((k: unknown) => String(k).trim()).filter(Boolean).slice(0, 30)
        : [],
      servers: servers as StoreItemAdmin['servers'],
      createdAt: String(b.createdAt || new Date().toISOString()),
    };

    const existingIdx = db.items.findIndex((x) => x.id === item.id);
    if (existingIdx >= 0) db.items[existingIdx] = item;
    else db.items.push(item);
    saveDatabase();
    res.json({ ok: true, item });
  });

  app.delete('/api/admin/items/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    db.items = db.items.filter((i) => i.id !== req.params.id);
    saveDatabase();
    res.json({ ok: true });
  });

  // Access Codes CRUD
  app.post('/api/admin/codes', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    const code = String(b.code || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 32);
    if (!code) {
      res.status(400).json({ error: 'Access code is required.' });
      return;
    }
    const item: AccessCode = {
      id: String(b.id || makeId('code')),
      code,
      label: String(b.label || 'VIP Access').slice(0, 80),
      priceAmount: Math.max(0, Number(b.priceAmount ?? db.settings.paymentAmount)),
      maxUses: Math.max(0, Math.floor(Number(b.maxUses || 0))),
      usedCount: Math.max(0, Math.floor(Number(b.usedCount || 0))),
      expiresAt: String(b.expiresAt || '').slice(0, 20),
      isActive: b.isActive !== false,
      createdAt: String(b.createdAt || new Date().toISOString()),
    };
    const idx = db.accessCodes.findIndex((c) => c.id === item.id);
    if (idx >= 0) db.accessCodes[idx] = item;
    else db.accessCodes.unshift(item);
    saveDatabase();
    res.json({ ok: true });
  });

  app.post('/api/admin/codes/bulk', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const prefix = String(req.body?.prefix || 'KSL').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'KSL';
    const count = Math.min(50, Math.max(1, Math.floor(Number(req.body?.count || 5))));
    const label = String(req.body?.label || 'Batch Pass').slice(0, 80);
    const priceAmount = Math.max(0, Number(req.body?.priceAmount ?? db.settings.paymentAmount));
    const maxUses = Math.max(0, Math.floor(Number(req.body?.maxUses ?? 1)));
    const expiresAt = String(req.body?.expiresAt || '').slice(0, 20);
    const now = new Date().toISOString();

    for (let i = 0; i < count; i++) {
      const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
      db.accessCodes.unshift({
        id: makeId('code'),
        code: `${prefix}${rand}`,
        label,
        priceAmount,
        maxUses,
        usedCount: 0,
        expiresAt,
        isActive: true,
        createdAt: now,
      });
    }
    saveDatabase();
    res.json({ ok: true, created: count });
  });

  app.delete('/api/admin/codes/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    db.accessCodes = db.accessCodes.filter((c) => c.id !== req.params.id);
    saveDatabase();
    res.json({ ok: true });
  });

  // Settings & Branding CMS
  app.put('/api/admin/settings', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = (req.body || {}) as Partial<PortalSettings>;
    db.settings = {
      ...db.settings,
      ...b,
      activeMembersDisplay: Math.max(0, Math.floor(Number(b.activeMembersDisplay ?? db.settings.activeMembersDisplay))),
      paymentAmount: Math.max(0, Number(b.paymentAmount ?? db.settings.paymentAmount)),
      referralReward: Math.max(0, Number(b.referralReward ?? db.settings.referralReward)),
      maxAttemptsPerPhone: Math.max(1, Math.min(50, Math.floor(Number(b.maxAttemptsPerPhone ?? db.settings.maxAttemptsPerPhone)))),
    };
    saveDatabase();
    res.json({ ok: true, settings: db.settings });
  });

  // Community Blocker Shield Rules
  app.put('/api/admin/shield', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = (req.body || {}) as Partial<ShieldConfig>;
    db.shield = {
      ...db.shield,
      ...b,
      blockedDomains: Array.isArray(b.blockedDomains) ? b.blockedDomains.map((d) => String(d).trim()).filter(Boolean) : db.shield.blockedDomains,
      blockedKeywords: Array.isArray(b.blockedKeywords) ? b.blockedKeywords.map((k) => String(k).trim()).filter(Boolean) : db.shield.blockedKeywords,
      autoClickLabels: Array.isArray(b.autoClickLabels) ? b.autoClickLabels.map((l) => String(l).trim()).filter(Boolean) : db.shield.autoClickLabels,
    };
    saveDatabase();
    res.json({ ok: true, shield: db.shield });
  });

  // Admin test proxy endpoint
  app.post('/api/admin/shield/test', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const url = String(req.body?.url || '').trim();
    const parsed = validateExternalUrl(url);
    if (!parsed) {
      res.status(400).json({ error: 'Enter a valid http:// or https:// URL.' });
      return;
    }
    const ticket = issueViewerTicket({
      targetUrl: parsed.toString(),
      title: 'Shield Test Preview',
      category: 'Apps',
      mode: 'auto_skip_modal',
      blockedKeywords: [],
    });
    let strippedCount = 0;
    let status = 200;
    try {
      const upstream = await fetch(parsed.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(10000),
      });
      status = upstream.status;
      if ((upstream.headers.get('content-type') || '').includes('text/html')) {
        const html = await upstream.text();
        const result = sanitizeAndShieldHtml(html, parsed, ticket, db.shield, [], 'auto_skip_modal');
        strippedCount = result.strippedCount;
      }
    } catch {
      status = 502;
    }
    res.json({ ok: true, ticket, viewerPath: `/api/p/${ticket}/`, strippedCount, status });
  });

  // Hero Banners CRUD
  app.post('/api/admin/banners', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    const banner: HeroBanner = {
      id: String(b.id || makeId('bnr')),
      title: String(b.title || 'New Banner').slice(0, 80),
      subtitle: String(b.subtitle || '').slice(0, 120),
      imageUrl: String(b.imageUrl || '').slice(0, 800_000),
      accentFrom: String(b.accentFrom || '#082f49').slice(0, 20),
      accentTo: String(b.accentTo || '#1e1b4b').slice(0, 20),
      ctaLabel: String(b.ctaLabel || 'Open').slice(0, 30),
      ctaCategory: ALL_CATEGORIES.includes(b.ctaCategory) || b.ctaCategory === 'All' ? b.ctaCategory : 'Apps',
      isActive: b.isActive !== false,
      order: Number.isFinite(Number(b.order)) ? Number(b.order) : db.banners.length + 1,
    };
    const idx = db.banners.findIndex((x) => x.id === banner.id);
    if (idx >= 0) db.banners[idx] = banner;
    else db.banners.push(banner);
    saveDatabase();
    res.json({ ok: true });
  });

  app.delete('/api/admin/banners/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    db.banners = db.banners.filter((b) => b.id !== req.params.id);
    saveDatabase();
    res.json({ ok: true });
  });

  // Notices CRUD
  app.post('/api/admin/notices', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    const notice: PortalNotice = {
      id: String(b.id || makeId('ntc')),
      title: String(b.title || 'Notice').slice(0, 90),
      message: String(b.message || '').slice(0, 320),
      type: b.type === 'offer' || b.type === 'alert' ? b.type : 'update',
      createdAt: String(b.createdAt || new Date().toISOString()),
      isActive: b.isActive !== false,
    };
    const idx = db.notices.findIndex((x) => x.id === notice.id);
    if (idx >= 0) db.notices[idx] = notice;
    else db.notices.unshift(notice);
    saveDatabase();
    res.json({ ok: true });
  });

  app.delete('/api/admin/notices/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    db.notices = db.notices.filter((n) => n.id !== req.params.id);
    saveDatabase();
    res.json({ ok: true });
  });

  // Coming Soon CRUD
  app.post('/api/admin/soon', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    const item: ComingSoonItem = {
      id: String(b.id || makeId('soon')),
      title: String(b.title || 'Upcoming Drop').slice(0, 90),
      category: ALL_CATEGORIES.includes(b.category) ? b.category : 'Apps',
      description: String(b.description || '').slice(0, 260),
      launchDate: String(b.launchDate || '').slice(0, 20),
      iconUrl: String(b.iconUrl || '').slice(0, 500_000),
      isActive: b.isActive !== false,
    };
    const idx = db.soonItems.findIndex((x) => x.id === item.id);
    if (idx >= 0) db.soonItems[idx] = item;
    else db.soonItems.unshift(item);
    saveDatabase();
    res.json({ ok: true });
  });

  app.delete('/api/admin/soon/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    db.soonItems = db.soonItems.filter((s) => s.id !== req.params.id);
    saveDatabase();
    res.json({ ok: true });
  });

  // Device Ban/Unban
  app.post('/api/admin/devices/ban', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const deviceId = String(req.body?.deviceId || '').trim();
    const banned = Boolean(req.body?.banned);
    if (!deviceId) {
      res.status(400).json({ error: 'Device ID required.' });
      return;
    }
    if (banned) {
      if (!db.bannedDevices.includes(deviceId)) db.bannedDevices.push(deviceId);
    } else {
      db.bannedDevices = db.bannedDevices.filter((d) => d !== deviceId);
    }
    saveDatabase();
    res.json({ ok: true });
  });

  app.delete('/api/admin/logs', (req, res) => {
    if (!requireAdmin(req, res)) return;
    db.securityLogs = [];
    saveDatabase();
    res.json({ ok: true });
  });

  // Update Admin Passcode
  app.put('/api/admin/passcode', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const currentPasscode = String(req.body?.currentPasscode || '');
    const newPasscode = String(req.body?.newPasscode || '').trim();
    if (!verifyPasscode(currentPasscode, db.adminPasscodeSalt, db.adminPasscodeHash)) {
      res.status(401).json({ error: 'Current passcode is incorrect.' });
      return;
    }
    if (newPasscode.length < 6) {
      res.status(400).json({ error: 'New passcode must be at least 6 characters.' });
      return;
    }
    const newSalt = crypto.randomBytes(16).toString('hex');
    db.adminPasscodeSalt = newSalt;
    db.adminPasscodeHash = hashPasscode(newPasscode, newSalt);
    saveDatabase();
    const pv = db.adminPasscodeHash.slice(0, 12);
    const adminToken = signToken({ role: 'admin', pv }, 12 * 60 * 60 * 1000);
    res.json({ ok: true, adminToken });
  });

  // Backup Export / Import
  app.get('/api/admin/backup/export', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const { adminPasscodeHash: _h, adminPasscodeSalt: _s, ...safeExport } = db;
    res.json({ exportedAt: new Date().toISOString(), ...safeExport });
  });

  app.post('/api/admin/backup/import', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const data = req.body || {};
    if (data.settings) db.settings = { ...db.settings, ...data.settings };
    if (data.shield) db.shield = { ...db.shield, ...data.shield };
    if (Array.isArray(data.items)) db.items = data.items;
    if (Array.isArray(data.banners)) db.banners = data.banners;
    if (Array.isArray(data.notices)) db.notices = data.notices;
    if (Array.isArray(data.soonItems)) db.soonItems = data.soonItems;
    if (Array.isArray(data.accessCodes)) db.accessCodes = data.accessCodes;
    saveDatabase();
    res.json({ ok: true });
  });

  // Referer-based transparent proxy fallback for dynamic Next.js / React / Vite / AppX sub-requests!
  // Any request coming from inside an /api/p/<ticket>/ iframe (e.g. /_next/static/..., /api/courses, /images/...)
  // is transparently forwarded to that ticket's upstream origin so ALL modern web apps load completely!
  app.use((req, res, next) => {
    const ref = String(req.headers.referer || '');
    const m = ref.match(/\/api\/p\/([a-zA-Z0-9_-]+)/);
    if (!m) {
      next();
      return;
    }
    const ticketId = m[1];
    const entry = viewerTickets.get(ticketId);
    if (!entry || !entry.origin || Date.now() > entry.exp) {
      next();
      return;
    }
    if (isKslOwnApiPath(req.path)) {
      next();
      return;
    }
    // Only intercept requests NOT belonging to our own Vite dev app assets
    if (req.path.startsWith('/@vite') || req.path.startsWith('/@fs') || req.path.startsWith('/src/') || req.path.startsWith('/node_modules/')) {
      next();
      return;
    }
    const targetUrl = `${entry.origin}${req.originalUrl}`;
    void handleProxiedRequest(req, res, ticketId, targetUrl, false);
  });

  return app;
}

async function startServer() {
  const app = createExpressApp();

  // Mount Vite dev server in development or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Khatu Shyam Learning server running on http://localhost:${PORT}`);
  });
}

if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
