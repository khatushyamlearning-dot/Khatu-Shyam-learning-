import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type {
  DeviceInfo,
  PublicPortalPayload,
  StudentSession,
} from './types.ts';
import { auth, testConnection } from './firebase.ts';
import { fetchDeviceFingerprint } from './lib/device.ts';
import {
  api,
  getSavedAdminToken,
  getSavedStudentSession,
  saveAdminToken,
  saveStudentSession,
} from './lib/api.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingGate } from './components/LandingGate.tsx';
import { PaymentFlow } from './components/PaymentFlow.tsx';
import { StoreView } from './components/StoreView.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';
import { AdminLoginGate } from './components/AdminLoginGate.tsx';
import { BrandEmblem } from './components/BrandEmblem.tsx';

type AppRoute = 'gate' | 'payment' | 'store' | 'admin';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isAdminPathname(pathname: string): boolean {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  return clean === '/admin' || clean.startsWith('/admin/');
}

function navigatePath(pathname: string) {
  if (window.location.pathname !== pathname) {
    window.history.pushState({}, '', pathname);
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    isAdminPathname(window.location.pathname) ? 'admin' : 'gate',
  );
  const [booting, setBooting] = useState(true);
  const [portal, setPortal] = useState<PublicPortalPayload | null>(null);
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null);
  const [studentSession, setStudentSession] = useState<StudentSession | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(getSavedAdminToken());
  const [activeCodeInfo, setActiveCodeInfo] = useState<{ code: string; label: string; priceAmount: number } | null>(null);
  const [pendingResume, setPendingResume] = useState<{ phone: string; name: string } | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [bootError, setBootError] = useState('');

  const refreshPublicPortal = async () => {
    const data = await api.getPublicPortal();
    setPortal(data);
    return data;
  };

  useEffect(() => {
    const onPopState = () => {
      if (isAdminPathname(window.location.pathname)) {
        setRoute('admin');
      } else {
        setRoute((prev) => (prev === 'store' && studentSession ? 'store' : 'gate'));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [studentSession]);

  useEffect(() => {
    // Capture PWA install prompt
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // Firebase auth listener & connectivity check
    const unsubAuth = onAuthStateChanged(auth, () => {
      // Auth readiness tracked silently for optional cloud sync
    });
    testConnection();

    const onAdminUrl = isAdminPathname(window.location.pathname);

    (async () => {
      try {
        const [dev, pub] = await Promise.all([
          fetchDeviceFingerprint(),
          api.getPublicPortal(),
        ]);
        setDeviceInfo(dev);
        setPortal(pub);

        if (onAdminUrl) {
          setRoute('admin');
          return;
        }

        // Resume saved student session ONLY if device fingerprint matches server lock
        const saved = getSavedStudentSession();
        if (saved?.token) {
          try {
            const check = await api.verifyStudentSession(saved.token, dev.deviceId);
            if (check.valid && check.session) {
              setStudentSession(check.session);
              setRoute('store');
            } else {
              saveStudentSession(null);
            }
          } catch {
            saveStudentSession(null);
          }
        }
      } catch (err) {
        setBootError(err instanceof Error ? err.message : 'Unable to connect to server.');
      } finally {
        setBooting(false);
      }
    })();

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      unsubAuth();
    };
  }, []);

  const handleInstallApp = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
    } catch {
      // ignore cancelled prompt
    }
  };

  const handleStudentLogin = (session: StudentSession) => {
    setStudentSession(session);
    saveStudentSession(session);
    setPendingResume(null);
    setActiveCodeInfo(null);
    navigatePath('/');
    setRoute('store');
  };

  const handleAdminUnlocked = (token: string) => {
    setAdminToken(token);
    saveAdminToken(token);
    navigatePath('/admin');
    setRoute('admin');
  };

  const handleOpenStoreFromAdmin = async () => {
    if (!deviceInfo) return;
    await refreshPublicPortal();
    if (!studentSession) {
      try {
        const demo = await api.startDemoSession(deviceInfo);
        setStudentSession(demo.session);
      } catch {
        setStudentSession({
          token: adminToken || '',
          name: 'Admin Preview',
          phone: 'ADMIN',
          deviceId: deviceInfo.deviceId,
          mode: 'demo',
          approvedAt: new Date().toISOString(),
        });
      }
    }
    navigatePath('/');
    setRoute('store');
  };

  const handleStudentLogout = () => {
    setStudentSession(null);
    saveStudentSession(null);
    navigatePath('/');
    setRoute('gate');
    refreshPublicPortal().catch(() => {});
  };

  const handleAdminExit = async () => {
    setAdminToken(null);
    saveAdminToken(null);
    await refreshPublicPortal().catch(() => {});
    // Keep standalone /admin URL on its login gate cleanly
    navigatePath('/admin');
    setRoute('admin');
  };

  if (booting) {
    return (
      <div className="min-h-dvh bg-gate-canvas text-white flex flex-col items-center justify-center p-6 text-center">
        <BrandEmblem size="lg" className="mb-4" />
        <h1 className="font-display font-extrabold text-2xl glow-gold-text mb-1">
          Khatu Shyam Learning
        </h1>
        <p className="text-xs text-amber-300/80 tracking-widest uppercase">
          Verifying Device &amp; Loading Portal...
        </p>
      </div>
    );
  }

  if (bootError || !portal) {
    return (
      <div className="min-h-dvh bg-gate-canvas text-white flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl bg-[#0e0c0a] border border-rose-500/40 p-6 text-center space-y-3">
          <h2 className="font-display font-bold text-lg text-rose-300">Connection Error</h2>
          <p className="text-xs text-slate-300">{bootError || 'Portal could not be loaded.'}</p>
          <button onClick={() => window.location.reload()} className="glow-amber-btn text-black font-bold text-xs px-5 py-2.5 rounded-xl cursor-pointer">
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {route === 'admin' ? (
        adminToken ? (
          <AdminPanel
            adminToken={adminToken}
            onTokenRotated={(newToken) => {
              setAdminToken(newToken);
              saveAdminToken(newToken);
            }}
            onOpenStorePreview={handleOpenStoreFromAdmin}
            onExit={handleAdminExit}
          />
        ) : (
          <AdminLoginGate
            settings={portal.settings}
            deviceInfo={deviceInfo}
            onUnlocked={handleAdminUnlocked}
            onGoHome={() => {
              navigatePath('/');
              setRoute(studentSession ? 'store' : 'gate');
            }}
          />
        )
      ) : route === 'store' && studentSession && deviceInfo ? (
        <StoreView
          session={studentSession}
          deviceInfo={deviceInfo}
          settings={portal.settings}
          banners={portal.banners}
          soonItems={portal.soonItems}
          hasAdminToken={Boolean(adminToken)}
          onOpenAdmin={() => {
            navigatePath('/admin');
            setRoute('admin');
          }}
          onLogout={handleStudentLogout}
        />
      ) : route === 'payment' && deviceInfo ? (
        <PaymentFlow
          settings={portal.settings}
          codeInfo={
            activeCodeInfo || {
              code: 'VIP',
              label: portal.settings.appName,
              priceAmount: portal.settings.paymentAmount,
            }
          }
          deviceInfo={deviceInfo}
          initialPending={pendingResume}
          onBack={() => {
            setPendingResume(null);
            setRoute('gate');
          }}
          onApproved={handleStudentLogin}
        />
      ) : (
        <LandingGate
          settings={portal.settings}
          notices={portal.notices}
          activeMembers={portal.stats.activeMembers}
          deviceInfo={deviceInfo}
          installPromptAvailable={Boolean(deferredPrompt)}
          onInstallApp={handleInstallApp}
          onAccessCodeAccepted={(info) => {
            setActiveCodeInfo(info);
            setPendingResume(null);
            setRoute('payment');
          }}
          onStudentLogin={handleStudentLogin}
          onResumePending={(phone, name) => {
            setPendingResume({ phone, name });
            setRoute('payment');
          }}
        />
      )}
    </ErrorBoundary>
  );
}
