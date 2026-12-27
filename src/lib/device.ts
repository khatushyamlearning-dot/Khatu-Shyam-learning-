import type { DeviceInfo } from '../types.ts';

const DEVICE_STORAGE_KEY = 'ksl_device_anchor_v1';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for older webviews
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0').repeat(4);
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, 120, 22);
    ctx.fillStyle = '#05070e';
    ctx.fillText('KSL-DeviceLock-Bot', 4, 4);
    ctx.strokeStyle = '#6366f1';
    ctx.arc(160, 24, 14, 0, Math.PI * 2);
    ctx.stroke();
    return canvas.toDataURL().slice(-64);
  } catch {
    return 'canvas-blocked';
  }
}

function parseBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return 'Chrome';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'Safari';
  if (/wv\)/i.test(ua)) return 'Android WebView';
  return 'Browser';
}

function parsePlatform(ua: string): string {
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android\s([\d.]+)/i);
    return match ? `Android ${match[1]}` : 'Android';
  }
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Windows NT 10/i.test(ua)) return 'Windows 10/11';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Unknown Device';
}

export async function fetchDeviceFingerprint(): Promise<DeviceInfo> {
  const ua = navigator.userAgent || '';
  const platform = parsePlatform(ua);
  const browser = parseBrowser(ua);
  const screenStr = `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio || 1}x`;
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const language = navigator.language || 'en';
  const hardwareConcurrency = navigator.hardwareConcurrency || 0;
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  const canvasSig = getCanvasSignature();

  let anchor = '';
  try {
    anchor = localStorage.getItem(DEVICE_STORAGE_KEY) || '';
    if (!anchor) {
      const rawSeed = `${Date.now()}-${Math.random().toString(36).slice(2)}-${screenStr}`;
      anchor = rawSeed.slice(0, 28);
      localStorage.setItem(DEVICE_STORAGE_KEY, anchor);
    }
  } catch {
    anchor = 'ephemeral';
  }

  // Combine stable hardware signals with persisted device anchor
  const rawFingerprint = [
    platform,
    screenStr,
    timezone,
    language,
    hardwareConcurrency,
    maxTouchPoints,
    canvasSig,
    anchor,
  ].join('|');

  const fullHash = await sha256Hex(rawFingerprint);
  const deviceId = `DEV-${fullHash.slice(0, 12).toUpperCase()}`;

  return {
    deviceId,
    deviceLabel: `${platform} · ${browser}`,
    platform,
    browser,
    screen: screenStr,
    timezone,
    language,
    userAgent: ua.slice(0, 220),
    hardwareConcurrency,
  };
}

export function compressImageToDataUrl(file: File, maxDim = 960, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
