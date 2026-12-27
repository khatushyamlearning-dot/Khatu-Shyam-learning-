export type StoreCategory =
  | 'Apps'
  | 'Batch'
  | 'Books'
  | 'Test'
  | 'Quiz'
  | 'Newspaper'
  | 'Cricket'
  | 'Movie'
  | 'Current Affairs'
  | 'Khatu Premium Number';

export const STORE_CATEGORIES: StoreCategory[] = [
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

export type CardStyle = 'app_card' | 'thumbnail';

export type ServerMode = 'proxy_shield' | 'auto_skip_modal' | 'pdf_viewer' | 'direct_embed';

export interface AppServerPublic {
  id: string;
  label: string;
  status: 'ready' | 'maintenance';
  mode: ServerMode;
}

export interface AppServerAdmin extends AppServerPublic {
  targetUrl: string;
}

export interface StoreItemPublic {
  id: string;
  title: string;
  category: StoreCategory;
  subtitle: string;
  description: string;
  cardStyle: CardStyle;
  iconUrl: string;
  thumbnailUrl: string;
  accentColor: string;
  badge: string;
  priceText: string;
  isVip: boolean;
  isFeatured: boolean;
  isActive: boolean;
  order: number;
  servers: AppServerPublic[];
  contactNumber?: string;
  blockedKeywords?: string[];
  createdAt: string;
}

export interface StoreItemAdmin extends Omit<StoreItemPublic, 'servers'> {
  servers: AppServerAdmin[];
}

export interface HeroBanner {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  accentFrom: string;
  accentTo: string;
  ctaLabel: string;
  ctaCategory: StoreCategory | 'All';
  isActive: boolean;
  order: number;
}

export interface PortalNotice {
  id: string;
  title: string;
  message: string;
  type: 'offer' | 'update' | 'alert';
  createdAt: string;
  isActive: boolean;
}

export interface ComingSoonItem {
  id: string;
  title: string;
  category: StoreCategory;
  description: string;
  launchDate: string;
  iconUrl: string;
  isActive: boolean;
}

export interface AccessCode {
  id: string;
  code: string;
  label: string;
  priceAmount: number;
  maxUses: number; // 0 = unlimited
  usedCount: number;
  expiresAt: string;
  isActive: boolean;
  createdAt: string;
}

export interface DeviceInfo {
  deviceId: string;
  deviceLabel: string;
  platform: string;
  browser: string;
  screen: string;
  timezone: string;
  language: string;
  userAgent: string;
  hardwareConcurrency?: number;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'banned';

export interface ApprovalRequest {
  id: string;
  name: string;
  phone: string;
  accessCode: string;
  utr: string;
  referralCode: string;
  screenshotData: string;
  status: ApprovalStatus;
  rejectReason: string;
  deviceId: string;
  deviceInfo: DeviceInfo;
  deviceLocked: boolean;
  ipHint: string;
  loginCount: number;
  lastLoginAt: string;
  createdAt: string;
  updatedAt: string;
  approvedAt: string;
}

export interface SecurityLogEntry {
  id: string;
  event: 'device_mismatch' | 'device_unlocked' | 'banned_attempt' | 'admin_login' | 'admin_login_failed' | 'user_approved' | 'user_rejected' | 'manual_approve' | 'proxy_blocked';
  phone: string;
  deviceId: string;
  lockedDeviceId?: string;
  deviceLabel: string;
  message: string;
  timestamp: string;
}

export interface ShieldConfig {
  blockedDomains: string[];
  blockedKeywords: string[];
  autoClickLabels: string[];
  stripExternalLinks: boolean;
  hideReferrer: boolean;
  blockPopups: boolean;
}

export interface PortalSettings {
  appName: string;
  tagline: string;
  taglineHighlight: string;
  logoUrl: string;
  topTickerText: string;
  limitedOfferText: string;
  activeMembersDisplay: number;
  telegramUrl: string;
  whatsappUrl: string;
  ownerName: string;
  ownerHandle: string;
  ownerBio: string;
  storeMarqueeText: string;
  storeBannerBadge: string;
  demoEnabled: boolean;
  demoLabel: string;
  referralReward: number;
  referralEnabled: boolean;
  paymentAmount: number;
  paymentUpiId: string;
  paymentUpiName: string;
  paymentQrImageUrl: string;
  paymentInstructions: string;
  strictDeviceLock: boolean;
  maxAttemptsPerPhone: number;
  maintenanceMode: boolean;
  installAppText: string;
}

export interface PublicPortalPayload {
  settings: PortalSettings;
  banners: HeroBanner[];
  notices: PortalNotice[];
  soonItems: ComingSoonItem[];
  categories: StoreCategory[];
  stats: {
    activeMembers: number;
    totalItems: number;
    totalApps: number;
  };
}

export interface AdminDashboardPayload {
  settings: PortalSettings;
  shield: ShieldConfig;
  items: StoreItemAdmin[];
  banners: HeroBanner[];
  notices: PortalNotice[];
  soonItems: ComingSoonItem[];
  accessCodes: AccessCode[];
  approvals: ApprovalRequest[];
  securityLogs: SecurityLogEntry[];
  bannedDevices: string[];
  analytics: {
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
    bannedCount: number;
    lockedDevicesCount: number;
    blockedAttemptsCount: number;
    totalItems: number;
    activeCodesCount: number;
    totalReferrals: number;
    estimatedRevenue: number;
  };
}

export interface StudentSession {
  token: string;
  name: string;
  phone: string;
  deviceId: string;
  mode: 'member' | 'demo';
  approvedAt: string;
}
