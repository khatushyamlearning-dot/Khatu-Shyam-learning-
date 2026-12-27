import crypto from 'node:crypto';
import type { ShieldConfig } from '../src/types.ts';

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (!h || h === 'localhost' || h === '0.0.0.0' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const ipv4Match = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function normalizeTargetUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('internal://')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  // Auto-prepend https:// when admin pastes e.g. "scienceandfun.live"
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

export function validateExternalUrl(rawUrl: string): URL | null {
  try {
    const normalized = normalizeTargetUrl(rawUrl);
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isPrivateOrBlockedHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isAiStudioPreviewUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  return /^ais-(pre|dev)-.+\.run\.app$/i.test(host);
}

export function isAuthGateRedirectUrl(targetUrl: URL): boolean {
  const host = targetUrl.hostname.toLowerCase();
  const pathname = targetUrl.pathname.toLowerCase();
  if (pathname === '/__cookie_check.html' || pathname.startsWith('/__cookie_check')) return true;
  if (host === 'aistudio.google.com' && pathname.startsWith('/applet-auth-bridge')) return true;
  if (host === 'accounts.google.com') return true;
  return false;
}

export function detectEmbedUrl(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  // YouTube -> privacy-enhanced embed
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const v = parsed.searchParams.get('v');
    if (v) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}?autoplay=0&rel=0&modestbranding=1`;
    const shorts = parsed.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]+)/);
    if (shorts) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(shorts[1])}?rel=0`;
    const live = parsed.pathname.match(/^\/live\/([a-zA-Z0-9_-]+)/);
    if (live) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(live[1])}?rel=0`;
  }
  if (host === 'youtu.be') {
    const id = parsed.pathname.replace(/^\//, '').split('/')[0];
    if (id) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1`;
  }
  // Google Drive file viewer
  if (host === 'drive.google.com') {
    const m = parsed.pathname.match(/\/file\/d\/([^/]+)/);
    if (m) return `https://drive.google.com/file/d/${encodeURIComponent(m[1])}/preview`;
  }
  return null;
}

export function escapeHtml(str: string): string {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function encryptProxyUrl(url: string, secret: string): string {
  const key = crypto.createHash('sha256').update(secret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(url, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptProxyUrl(token: string, secret: string): string | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const key = crypto.createHash('sha256').update(secret).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function isBlockedCommunityUrl(url: string, shield: ShieldConfig): boolean {
  const lower = url.toLowerCase();
  return shield.blockedDomains.some((domain) => {
    const d = domain.toLowerCase().trim();
    if (!d) return false;
    try {
      const host = new URL(lower).hostname;
      return host === d || host.endsWith(`.${d}`);
    } catch {
      return lower.includes(`//${d}`) || lower.includes(`.${d}/`);
    }
  });
}

/**
 * Rewrites HTML safely for our path-based reverse proxy (/api/p/<ticket>/...)
 * Preserves Next.js, React, Vite, AppX, and SPA execution without breaking bundles or freezing mobile Chrome.
 */
export function sanitizeAndShieldHtml(
  html: string,
  baseUrl: URL,
  ticketId: string,
  shield: ShieldConfig,
  extraKeywords: string[],
  mode: string,
  cookieSeed?: Record<string, string>,
): { html: string; strippedCount: number } {
  let out = html;
  let strippedCount = 0;

  const prefix = `/api/p/${ticketId}`;
  const allKeywords = Array.from(
    new Set(
      [...shield.blockedKeywords, ...(extraKeywords || [])]
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  const blockedDomains = shield.blockedDomains.map((d) => d.trim().toLowerCase()).filter(Boolean);
  const autoClickLabels = shield.autoClickLabels.map((l) => l.trim().toLowerCase()).filter(Boolean);

  // Only pass safe non-auth UI/config cookies (e.g. ClassX `base_url`) into client document.cookie seed
  const safeCookieEntries: Array<[string, string]> = [];
  if (cookieSeed) {
    for (const [k, v] of Object.entries(cookieSeed)) {
      if (/^(base_url|app_config|user_app_category|theme|lang|locale)$/i.test(k) && v.length < 512) {
        safeCookieEntries.push([k, v]);
      }
    }
  }

  // 1. Strip CSP / X-Frame-Options / meta refresh headers that block iframe rendering
  out = out.replace(/<meta[^>]+http-equiv=["']?(content-security-policy|refresh|x-frame-options)["']?[^>]*>/gi, () => {
    strippedCount++;
    return '';
  });

  // 2. Strip subresource integrity & crossorigin so proxied JS/CSS chunks never get blocked
  out = out.replace(/\s+integrity=(["'])[^"']*\1/gi, '');
  out = out.replace(/\s+crossorigin=(["'])[^"']*\1/gi, '');

  // 3. Remove upstream <base> tags
  out = out.replace(/<base\b[^>]*>/gi, '');

  // 4. Rewrite root-relative src/href/action attributes to go through /api/p/<ticket>/...
  //    AND neutralize direct blocked community links (t.me, whatsapp.com, etc.) safely.
  const rewriteRootRelative = (val: string): { next: string; blocked: boolean } => {
    const trimmed = val.trim();
    if (
      !trimmed ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('javascript:') ||
      trimmed.startsWith('mailto:') ||
      trimmed.startsWith('tel:') ||
      trimmed.startsWith(prefix)
    ) {
      return { next: val, blocked: false };
    }

    if (shield.stripExternalLinks && isBlockedCommunityUrl(trimmed, shield)) {
      return { next: '#ksl-blocked', blocked: true };
    }

    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      return { next: `${prefix}${trimmed}`, blocked: false };
    }

    try {
      const u = new URL(trimmed);
      if (u.origin === baseUrl.origin) {
        return { next: `${prefix}${u.pathname}${u.search}${u.hash}`, blocked: false };
      }
    } catch {
      // leave relative paths alone
    }

    return { next: val, blocked: false };
  };

  // Rewrite <a href="...">
  out = out.replace(/<a\b([^>]*?)\bhref=(["'])([^"']*)\2([^>]*)>/gi, (full, pre, q, href, post) => {
    const r = rewriteRootRelative(href);
    if (r.blocked) {
      strippedCount++;
      return `<a${pre}href="#"${post} data-ksl-blocked="1" style="display:none !important;pointer-events:none !important;">`;
    }
    if (r.next !== href) return `<a${pre}href=${q}${r.next}${q}${post}>`;
    return full;
  });

  // Rewrite tag attributes with safe tag-name capture (handles newlines/tabs inside tags!)
  const rewriteTagAttr = (regex: RegExp, attr: string) => {
    out = out.replace(regex, (full, tag, pre, q, val, post) => {
      const r = rewriteRootRelative(val);
      if (r.blocked) {
        strippedCount++;
        return full.replace(`${attr}=${q}${val}${q}`, `${attr}="" data-ksl-blocked="1"`);
      }
      if (r.next !== val) return `<${tag}${pre}${attr}=${q}${r.next}${q}${post}>`;
      return full;
    });
  };

  rewriteTagAttr(/<(script)\b([^>]*?)\bsrc=(["'])([^"']*)\3([^>]*)>/gi, 'src');
  rewriteTagAttr(/<(link)\b([^>]*?)\bhref=(["'])([^"']*)\3([^>]*)>/gi, 'href');
  rewriteTagAttr(/<(img)\b([^>]*?)\bsrc=(["'])([^"']*)\3([^>]*)>/gi, 'src');
  rewriteTagAttr(/<(source)\b([^>]*?)\bsrc=(["'])([^"']*)\3([^>]*)>/gi, 'src');
  rewriteTagAttr(/<(video)\b([^>]*?)\bsrc=(["'])([^"']*)\3([^>]*)>/gi, 'src');
  rewriteTagAttr(/<(form)\b([^>]*?)\baction=(["'])([^"']*)\3([^>]*)>/gi, 'action');

  // 5. Inject lightweight runtime proxy bridge + cookie seed + SPA history guard + anti-community shield
  const bridgeAndShield = `
<style id="ksl-shield-css">
  [data-ksl-blocked="1"],
  a[href*="t.me/"],
  a[href*="telegram.me/"],
  a[href*="telegram.org/"],
  a[href*="chat.whatsapp.com"],
  a[href*="whatsapp.com/channel"],
  a[href*="wa.me/"],
  a[href*="discord.gg/"] {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
</style>
<script id="ksl-shield-js">
(function(){
  var PROXY_PREFIX = ${JSON.stringify(prefix)};
  var UPSTREAM_ORIGIN = ${JSON.stringify(baseUrl.origin)};
  var blockedDomains = ${JSON.stringify(blockedDomains)};
  var blockedKeywords = ${JSON.stringify(allKeywords)};
  var autoClickLabels = ${JSON.stringify(mode === 'auto_skip_modal' ? autoClickLabels : [])};
  var blockPopups = ${JSON.stringify(Boolean(shield.blockPopups))};
  var cookieSeed = ${JSON.stringify(safeCookieEntries)};

  var COMMUNITY_JOIN_PHRASES = [
    'join telegram', 'join whatsapp', 'join our telegram', 'join our whatsapp',
    'join community', 'join our community', 'join channel', 'join our channel',
    'telegram channel', 'telegram group', 'whatsapp group', 'whatsapp channel',
    'follow on telegram', 'follow on whatsapp', 'subscribe telegram'
  ];
  var SAFE_DISMISS_LABELS = [
    'start learning', 'continue', 'skip', 'enter app', 'close popup',
    'close', 'dismiss', 'later', 'no thanks', 'got it', '×', '✕', '✖'
  ];

  // Seed safe non-auth config cookies (e.g. ClassX base_url) even when third-party cookies are blocked in preview iframe
  try {
    for (var c = 0; c < cookieSeed.length; c++) {
      var ck = cookieSeed[c][0], cv = cookieSeed[c][1];
      if (document.cookie.indexOf(ck + '=') === -1) {
        document.cookie = ck + '=' + cv + '; path=/; SameSite=None; Secure';
      }
    }
  } catch (e) {}

  function rewriteRuntimeUrl(raw) {
    if (!raw || typeof raw !== 'string') return raw;
    var s = raw.trim();
    if (!s || s.indexOf('data:') === 0 || s.indexOf('blob:') === 0 || s.indexOf('javascript:') === 0 || s.indexOf('#') === 0) return raw;
    if (s.indexOf(PROXY_PREFIX) === 0 || s.indexOf('/api/p/') === 0) return raw;
    if (s.charAt(0) === '/' && s.charAt(1) !== '/') {
      return PROXY_PREFIX + s;
    }
    if (s.indexOf(UPSTREAM_ORIGIN) === 0) {
      return PROXY_PREFIX + (s.slice(UPSTREAM_ORIGIN.length) || '/');
    }
    return raw;
  }

  function isBlockedUrl(u) {
    if (!u) return false;
    var s = String(u).toLowerCase();
    for (var i = 0; i < blockedDomains.length; i++) {
      var d = blockedDomains[i];
      if (!d) continue;
      if (s.indexOf('//' + d) !== -1 || s.indexOf('.' + d + '/') !== -1 || s.indexOf('.' + d + '?') !== -1 || s.indexOf('://' + d) !== -1) return true;
    }
    return false;
  }

  function matchesCommunityPhrase(txt) {
    if (!txt) return false;
    for (var i = 0; i < COMMUNITY_JOIN_PHRASES.length; i++) {
      if (txt.indexOf(COMMUNITY_JOIN_PHRASES[i]) !== -1) return true;
    }
    for (var j = 0; j < blockedKeywords.length; j++) {
      var k = blockedKeywords[j];
      if (k && k.length >= 4 && txt.indexOf(k) !== -1) return true;
    }
    return false;
  }

  function isProtectedAppContainer(node) {
    if (!node || !node.tagName) return true;
    var tag = node.tagName.toUpperCase();
    if (tag === 'HTML' || tag === 'BODY' || tag === 'MAIN' || tag === 'HEADER' || tag === 'NAV' || tag === 'ARTICLE' || tag === 'SECTION') return true;
    var id = (node.id || '').toLowerCase();
    if (id === '__next' || id === 'root' || id === 'app' || id === '__nuxt') return true;
    return false;
  }

  function isCommunityModalContentSafe(node) {
    if (!node || isProtectedAppContainer(node)) return false;
    // Never hide real study/login/player content!
    if (node.querySelector && node.querySelector('video, audio, iframe, input[type="password"], input[type="email"], input[type="tel"]')) {
      return false;
    }
    var rawText = (node.textContent || '').toLowerCase().replace(/\\s+/g, ' ').trim();
    // Community popups are compact; never hide large page wrappers or course lists
    if (!rawText || rawText.length > 520) return false;
    var linkCount = node.querySelectorAll ? node.querySelectorAll('a, button').length : 0;
    if (linkCount > 12) return false;
    var hasBlockedLink = false;
    if (node.querySelectorAll) {
      var links = node.querySelectorAll('a[href]');
      for (var l = 0; l < links.length; l++) {
        if (isBlockedUrl(links[l].getAttribute('href') || '')) {
          hasBlockedLink = true;
          break;
        }
      }
    }
    return hasBlockedLink || matchesCommunityPhrase(rawText);
  }

  function dismissModalAndUnlockScroll(node) {
    try {
      var labels = autoClickLabels.length > 0 ? autoClickLabels.concat(SAFE_DISMISS_LABELS) : SAFE_DISMISS_LABELS;
      if (node.querySelectorAll) {
        var btns = node.querySelectorAll('button, a, [role="button"]');
        for (var b = 0; b < btns.length; b++) {
          var btn = btns[b];
          var href = btn.getAttribute && (btn.getAttribute('href') || '');
          if (href && isBlockedUrl(href)) continue;
          var bt = (btn.textContent || '').toLowerCase().replace(/\\s+/g, ' ').trim();
          var al = (btn.getAttribute && (btn.getAttribute('aria-label') || '')).toLowerCase();
          if (
            labels.some(function(lbl){ return bt === lbl || (bt.length < 30 && bt.indexOf(lbl) !== -1); }) ||
            al.indexOf('close') !== -1 || al.indexOf('dismiss') !== -1
          ) {
            try { btn.click(); } catch (err) {}
            break;
          }
        }
      }
      node.style.setProperty('display', 'none', 'important');
      node.style.setProperty('pointer-events', 'none', 'important');
      node.setAttribute('data-ksl-blocked', '1');
      if (document.body && (document.body.style.overflow === 'hidden' || getComputedStyle(document.body).overflow === 'hidden')) {
        document.body.style.overflow = '';
      }
      if (document.documentElement && document.documentElement.style.overflow === 'hidden') {
        document.documentElement.style.overflow = '';
      }
    } catch (e) {}
  }

  // Keep Next.js / React SPA history API inside /api/p/<ticket> so navigation & reloads never break!
  try {
    var origPush = history.pushState.bind(history);
    var origReplace = history.replaceState.bind(history);
    history.pushState = function(state, title, url) {
      if (typeof url === 'string') url = rewriteRuntimeUrl(url);
      return origPush(state, title, url);
    };
    history.replaceState = function(state, title, url) {
      if (typeof url === 'string') url = rewriteRuntimeUrl(url);
      return origReplace(state, title, url);
    };
  } catch (e) {}

  // Transparently route same-origin fetch() calls through our hidden proxy
  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        if (typeof input === 'string') {
          if (isBlockedUrl(input)) return Promise.resolve(new Response('', { status: 204 }));
          input = rewriteRuntimeUrl(input);
        } else if (input && typeof input.url === 'string') {
          var nextUrl = rewriteRuntimeUrl(input.url);
          if (nextUrl !== input.url) {
            input = new Request(nextUrl, input);
          }
        }
      } catch (e) {}
      return origFetch(input, init);
    };
  }

  // Transparently route same-origin XMLHttpRequest through our hidden proxy
  if (typeof XMLHttpRequest !== 'undefined') {
    var origXhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url) {
      try {
        if (typeof url === 'string' && !isBlockedUrl(url)) {
          arguments[1] = rewriteRuntimeUrl(url);
        }
      } catch (e) {}
      return origXhrOpen.apply(this, arguments);
    };
  }

  // Block community popups via window.open ONLY (real links stay allowed!)
  if (blockPopups) {
    var origOpen = window.open;
    window.open = function(url) {
      if (isBlockedUrl(url)) return null;
      return origOpen ? origOpen.apply(this, arguments) : null;
    };
  }

  document.addEventListener('contextmenu', function(e){ e.preventDefault(); }, true);

  // Block ONLY Telegram/WhatsApp/Join Community clicks — never block real study content links!
  document.addEventListener('click', function(e) {
    var el = e.target;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.tagName === 'A' || el.tagName === 'BUTTON') {
        var href = (el.getAttribute && el.getAttribute('href')) || '';
        var txt = (el.textContent || '').toLowerCase().replace(/\\s+/g, ' ').trim();
        if ((href && isBlockedUrl(href)) || (txt.length > 0 && txt.length <= 50 && matchesCommunityPhrase(txt))) {
          e.preventDefault();
          e.stopPropagation();
          el.style.setProperty('display', 'none', 'important');
          return false;
        }
      }
      el = el.parentElement;
    }
  }, true);

  // Smart content-safe reader: hides ONLY Telegram/WhatsApp/Join Community links, buttons, and popups!
  var scrubTimer = null;
  var scrubRuns = 0;
  function scrubCommunityNodes() {
    if (scrubRuns > 35) return;
    scrubRuns++;
    try {
      // 1. Hide community links & buttons anywhere on page
      var actionEls = document.querySelectorAll('a[href], button');
      for (var i = 0; i < actionEls.length; i++) {
        var a = actionEls[i];
        if (!a || a.getAttribute('data-ksl-blocked') === '1') continue;
        var href = a.getAttribute('href') || '';
        if (href && isBlockedUrl(href)) {
          a.style.setProperty('display', 'none', 'important');
          a.setAttribute('data-ksl-blocked', '1');
          continue;
        }
        var btxt = (a.textContent || '').toLowerCase().replace(/\\s+/g, ' ').trim();
        if (btxt.length > 0 && btxt.length <= 50 && matchesCommunityPhrase(btxt)) {
          a.style.setProperty('display', 'none', 'important');
          a.setAttribute('data-ksl-blocked', '1');
        }
      }

      // 2. Detect & dismiss custom Telegram / WhatsApp / Join Community popup modals & overlays
      var modals = document.querySelectorAll(
        '[role="dialog"], [aria-modal="true"], .modal, .popup, .telegram-popup, .whatsapp-popup, div.fixed, div[style*="position: fixed"], div[style*="position:fixed"]'
      );
      for (var m = 0; m < modals.length; m++) {
        var modal = modals[m];
        if (!modal || modal.getAttribute('data-ksl-blocked') === '1') continue;
        if (isCommunityModalContentSafe(modal)) {
          dismissModalAndUnlockScroll(modal);
          // Also hide an empty full-screen backdrop right behind/before it
          var prev = modal.previousElementSibling;
          if (prev && prev.tagName === 'DIV' && (prev.textContent || '').trim().length === 0) {
            var ps = getComputedStyle(prev);
            if (ps.position === 'fixed' && Number(ps.zIndex || 0) >= 10) {
              prev.style.setProperty('display', 'none', 'important');
            }
          }
        }
      }
    } catch (e) {}
  }

  function scheduleScrub() {
    if (scrubTimer || scrubRuns > 35) return;
    scrubTimer = setTimeout(function() {
      scrubTimer = null;
      scrubCommunityNodes();
    }, 450);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scrubCommunityNodes);
  } else {
    scrubCommunityNodes();
  }
  setTimeout(scrubCommunityNodes, 1200);
  setTimeout(scrubCommunityNodes, 3000);
  if (typeof MutationObserver !== 'undefined') {
    var obs = new MutationObserver(scheduleScrub);
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function() { try { obs.disconnect(); } catch (e) {} }, 60000);
  }
})();
</script>`;

  if (/<head\b[^>]*>/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (m) => `${m}\n${bridgeAndShield}\n`);
  } else {
    out = `${bridgeAndShield}\n${out}`;
  }

  return { html: out, strippedCount };
}

export function rewriteCssUrls(css: string, ticketId: string, baseUrl: URL): string {
  const prefix = `/api/p/${ticketId}`;
  return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (full, q, val) => {
    const t = String(val || '').trim();
    if (!t || t.startsWith('data:') || t.startsWith('blob:') || t.startsWith('#') || t.startsWith(prefix)) return full;
    if (t.startsWith('/') && !t.startsWith('//')) return `url(${q}${prefix}${t}${q})`;
    try {
      const u = new URL(t);
      if (u.origin === baseUrl.origin) return `url(${q}${prefix}${u.pathname}${u.search}${u.hash}${q})`;
    } catch {
      // keep relative URL intact
    }
    return full;
  });
}

export function isFrameBlockedByHeaders(headers: Headers): boolean {
  const xfo = (headers.get('x-frame-options') || '').toLowerCase().trim();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) return true;
  const csp = (headers.get('content-security-policy') || '').toLowerCase();
  if (csp) {
    const match = csp.match(/frame-ancestors\s+([^;]+)/);
    if (match) {
      const val = match[1].trim();
      if (!val.includes('*') && (val.includes("'none'") || val.includes("'self'"))) return true;
    }
  }
  return false;
}

export function renderDirectEmbedWrapper(embedUrl: string, title: string): string {
  const safeTitle = escapeHtml(title || 'Protected View');
  const safeUrl = escapeHtml(embedUrl);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #05070e; overflow: hidden; }
  iframe { width: 100%; height: 100%; border: 0; display: block; background: #05070e; }
</style>
</head>
<body oncontextmenu="return false">
  <iframe
    src="${safeUrl}"
    title="${safeTitle}"
    referrerpolicy="origin"
    allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write; accelerometer; gyroscope; microphone; camera"
    allowfullscreen
  ></iframe>
</body>
</html>`;
}

export function renderPdfEmbedWrapper(pdfUrl: string, title: string): string {
  const safeTitle = escapeHtml(title || 'Document Viewer');
  const viewerUrl = `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(pdfUrl)}`;
  return renderDirectEmbedWrapper(viewerUrl, safeTitle);
}

export function renderErrorFallbackPage(title: string, message: string, retryHref: string): string {
  const safeTitle = escapeHtml(title || 'Unable to Open Link');
  const safeMsg = escapeHtml(message || 'This server took too long or refused the connection.');
  const safeRetry = escapeHtml(retryHref);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    background: radial-gradient(ellipse at 50% 0%, #1e1b4b 0%, #05070e 60%);
    color: #f8fafc;
    font-family: system-ui, -apple-system, sans-serif;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
  .box {
    max-width: 420px;
    width: 100%;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(251, 191, 36, 0.35);
    border-radius: 22px;
    padding: 28px 22px;
    text-align: center;
  }
  h2 { font-size: 19px; font-weight: 800; margin-bottom: 10px; color: #fff; }
  p { font-size: 13px; color: #cbd5e1; line-height: 1.55; margin-bottom: 20px; }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 11px 22px;
    border-radius: 12px;
    background: linear-gradient(135deg, #fbbf24, #f59e0b);
    color: #0b0a08;
    font-weight: 800;
    font-size: 13px;
    text-decoration: none;
    border: none;
    cursor: pointer;
  }
</style>
</head>
<body>
  <div class="box">
    <h2>${safeTitle}</h2>
    <p>${safeMsg}</p>
    <a class="btn" href="${safeRetry}">Try Again</a>
  </div>
</body>
</html>`;
}

export function renderInternalProtectedPage(slug: string, title: string, category: string): string {
  const safeTitle = escapeHtml(title || 'Protected Study View');
  const safeCat = escapeHtml(category || 'Apps');

  const isQuiz = slug.includes('quiz') || category === 'Quiz';
  const isTest = slug.includes('test') || category === 'Test';
  const isCricket = slug.includes('cricket') || category === 'Cricket';
  const isPremiumNum = slug.includes('premium-number') || category === 'Khatu Premium Number';

  const moduleList = isQuiz
    ? [
        { q: 'Which article of the Indian Constitution guarantees Right to Equality?', opts: ['Article 14', 'Article 19', 'Article 21', 'Article 32'], ans: 0 },
        { q: 'What is the SI unit of Electric Potential Difference?', opts: ['Ampere', 'Ohm', 'Volt', 'Watt'], ans: 2 },
        { q: 'Who is known as the Missile Man of India?', opts: ['Homi Bhabha', 'Vikram Sarabhai', 'Dr. A.P.J. Abdul Kalam', 'C.V. Raman'], ans: 2 },
        { q: 'Which planet is known as the Red Planet?', opts: ['Venus', 'Mars', 'Jupiter', 'Saturn'], ans: 1 },
      ]
    : [];

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: radial-gradient(ellipse at 50% 0%, #172554 0%, #060812 52%, #030408 100%);
    color: #f8fafc;
    font-family: system-ui, -apple-system, sans-serif;
    min-height: 100vh;
    padding: 20px 16px 48px;
  }
  .wrap { max-width: 820px; margin: 0 auto; }
  .hero {
    background: linear-gradient(135deg, rgba(245,158,11,0.14), rgba(99,102,241,0.16));
    border: 1px solid rgba(251,191,36,0.35);
    border-radius: 20px;
    padding: 24px;
    margin-bottom: 18px;
  }
  .kicker { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #fbbf24; font-weight: 700; margin-bottom: 8px; }
  h1 { font-size: 24px; font-weight: 800; color: #fff; margin-bottom: 8px; }
  p.sub { font-size: 13px; color: #cbd5e1; line-height: 1.5; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-top: 16px; }
  .card {
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 16px;
    padding: 16px;
    transition: transform .15s, border-color .15s;
  }
  .card:hover { transform: translateY(-2px); border-color: rgba(245,158,11,0.55); }
  .card h3 { font-size: 15px; font-weight: 700; color: #fff; margin-bottom: 6px; }
  .card p { font-size: 12px; color: #94a3b8; line-height: 1.4; }
  .tag { display: inline-block; font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: rgba(16,185,129,0.16); color: #34d399; margin-bottom: 8px; }
  .btn {
    margin-top: 12px; display: inline-flex; align-items: center; gap: 6px;
    background: linear-gradient(135deg, #fbbf24, #f59e0b); color: #0b0a08;
    border: none; border-radius: 10px; padding: 9px 14px; font-size: 12px; font-weight: 700; cursor: pointer;
  }
  .opt {
    display: block; width: 100%; text-align: left; margin-top: 8px;
    padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(148,163,184,0.25);
    background: rgba(15,23,42,0.85); color: #f8fafc; cursor: pointer; font-size: 13px;
  }
  .opt.correct { border-color: #10b981; background: rgba(16,185,129,0.2); }
  .opt.wrong { border-color: #ef4444; background: rgba(239,68,68,0.2); }
  .note {
    margin-top: 20px; padding: 14px 16px; border-radius: 14px;
    background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.28);
    font-size: 12px; color: #a7f3d0; line-height: 1.5;
  }
</style>
</head>
<body oncontextmenu="return false">
  <div class="wrap">
    <div class="hero">
      <div class="kicker">Protected Hidden View · ${safeCat}</div>
      <h1>${safeTitle}</h1>
      <p class="sub">Shield Active: Source link is fully hidden and all Telegram / WhatsApp / community popups are blocked automatically.</p>
    </div>

    ${
      isQuiz
        ? `<div class="card">
            <span class="tag">Interactive Quiz</span>
            <h3 id="q-title">Loading question...</h3>
            <div id="q-opts"></div>
            <p id="q-score" style="margin-top:12px;color:#fbbf24;font-weight:700;"></p>
            <button class="btn" id="q-next" style="display:none;">Next Question →</button>
           </div>
           <script>
             const qs = ${JSON.stringify(moduleList)};
             let idx = 0, score = 0, locked = false;
             function render() {
               locked = false;
               const cur = qs[idx];
               document.getElementById('q-title').textContent = (idx + 1) + '. ' + cur.q;
               const opts = document.getElementById('q-opts');
               opts.innerHTML = '';
               cur.opts.forEach((o, i) => {
                 const b = document.createElement('button');
                 b.className = 'opt';
                 b.textContent = o;
                 b.onclick = () => {
                   if (locked) return;
                   locked = true;
                   if (i === cur.ans) { b.classList.add('correct'); score++; }
                   else { b.classList.add('wrong'); opts.children[cur.ans].classList.add('correct'); }
                   document.getElementById('q-score').textContent = 'Score: ' + score + ' / ' + (idx + 1);
                   document.getElementById('q-next').style.display = idx < qs.length - 1 ? 'inline-flex' : 'none';
                 };
                 opts.appendChild(b);
               });
             }
             document.getElementById('q-next').onclick = () => { idx++; render(); };
             render();
           </script>`
        : isTest
          ? `<div class="grid">
               <div class="card"><span class="tag">Full Length Mock</span><h3>Paper 01 · Physics & Chemistry</h3><p>60 Questions · 90 Minutes · Live Timer</p><button class="btn" onclick="this.textContent='Mock Session Started ✓'">Start Mock Test</button></div>
               <div class="card"><span class="tag">Speed Drill</span><h3>Paper 02 · Mathematics & Reasoning</h3><p>40 Questions · 45 Minutes · Auto Score</p><button class="btn" onclick="this.textContent='Drill Started ✓'">Start Drill</button></div>
             </div>`
          : isCricket
            ? `<div class="grid">
                 <div class="card"><span class="tag">Live Scorecard</span><h3>IND vs AUS · T20 Series</h3><p>Protected HD scoreboard & commentary stream ready. Zero popups.</p><button class="btn" onclick="this.textContent='Stream Connected ✓'">Watch Live HD</button></div>
                 <div class="card"><span class="tag">Highlights</span><h3>Top Boundaries & Wickets</h3><p>Instant full-screen replay channel configured from Admin Panel.</p></div>
               </div>`
            : isPremiumNum
              ? `<div class="card">
                   <span class="tag">VIP Booking Ready</span>
                   <h3>Reserve ${safeTitle}</h3>
                   <p>Contact the Khatu Shyam Admin Desk through the Owner tab to confirm instant ownership transfer & UPC code delivery.</p>
                 </div>`
              : `<div class="grid">
                   <div class="card"><span class="tag">Live & Recorded</span><h3>Chapter Lectures</h3><p>High-definition classroom videos with distraction-free player and zero community popups.</p></div>
                   <div class="card"><span class="tag">Notes & DPPs</span><h3>PDF Study Material</h3><p>Crisp downloadable chapter notes, formula sheets, and daily practice papers.</p></div>
                   <div class="card"><span class="tag">Test & Doubts</span><h3>Revision Series</h3><p>Chapter-wise mock quizzes and solved previous year question papers.</p></div>
                 </div>`
    }

    <div class="note">
      <strong>Admin Tip:</strong> Paste any real website URL (for example <strong>https://scienceandfun.live</strong>), YouTube link, or PDF link inside <strong>Admin Panel → Store Items Manager</strong>. All Next.js, React, and AppX links open cleanly inside this protected viewer with community popups blocked.
    </div>
  </div>
</body>
</html>`;
}
