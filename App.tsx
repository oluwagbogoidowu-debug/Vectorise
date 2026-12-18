import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Toaster } from 'sonner';
import Header from './components/Header';
import BottomNavigation from './components/BottomNavigation';
import TopBanner from './components/TopBanner';
import { NotificationManager } from './components/NotificationManager';
import { DormancyPrompt } from './components/DormancyPrompt';

import { sprintService } from './services/sprintService';
import { pushNotificationService } from './services/pushNotificationService';
import PWAInstallPrompt from './components/PWAInstallPrompt';
import { analyticsTracker } from './services/analyticsTracker';
import { AppRoutes } from './routes';
import { UserRole } from './types';
import { localNotificationScheduler } from './services/localNotificationScheduler';
import { appInstallTrackingService } from './services/appInstallTrackingService';
import OfflineBanner from './components/OfflineBanner';
import FloatingSprintBar from './components/FloatingSprintBar';
import SprintConflictManager from './components/SprintConflictManager';
import ErrorBoundary from './components/ErrorBoundary';

const AppContent: React.FC = () => {
  const { user, activeRole, loading, logout } = useAuth();
  const location = useLocation();
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      console.log('[PWA] App installed event caught by browser');
      localStorage.setItem('vec_pwa_installed', 'true');
      appInstallTrackingService.trackAppDownload({
        id: user?.id,
        email: user?.email,
        name: (user as any)?.name
      }, {
        source: 'browser_appinstalled_event',
        outcome: 'installed'
      }).catch(err => console.error("[App] Install tracking error:", err));
    };

    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [user?.id, user?.email]);

  useEffect(() => {
    let interval: any;
    if (user) {
      analyticsTracker.identify(user.id, user.email);
      
      // Update activity state and sync user timezone on load
      pushNotificationService.updateActivity(user.id, 'Active');
      pushNotificationService.syncUserTimezone(user.id);

      // Periodically update activity while user is active
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          pushNotificationService.updateActivity(user.id, 'Active');
        }
      }, 2 * 60 * 1000); // Every 2 minutes

      if (!sessionStorage.getItem('analytics_login_tracked')) {
        analyticsTracker.trackEvent('login', {}, user.id, user.email);
        sessionStorage.setItem('analytics_login_tracked', 'true');
      }
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [user?.id]);

  // Set up local task reminders checker for active participant sprints
  useEffect(() => {
    if (!user || activeRole !== UserRole.PARTICIPANT) return;

    let unsub: (() => void) | null = null;
    let checkInterval: any = null;

    try {
      unsub = sprintService.subscribeToUserEnrollments(user.id, async (enrollments = []) => {
        const activeEnrollments = (enrollments || []).filter(e => e && e.status === 'active');
        
        const enrichedSprints = await Promise.all(activeEnrollments.map(async (e) => {
          try {
            const sprintDetails = e.sprint_id ? await sprintService.getSprintById(e.sprint_id) : null;
            const progress = Array.isArray(e.progress) ? e.progress : [];
            const nextDayIdx = progress.findIndex(p => p && !p.completed);
            const currentDayNum = nextDayIdx !== -1 ? nextDayIdx + 1 : 1;
            return {
              id: e.sprint_id,
              title: sprintDetails?.title || 'Active Sprint Task',
              currentDayNum: currentDayNum
            };
          } catch (err) {
            const progress = Array.isArray(e.progress) ? e.progress : [];
            const nextDayIdx = progress.findIndex(p => p && !p.completed);
            const currentDayNum = nextDayIdx !== -1 ? nextDayIdx + 1 : 1;
            return {
              id: e.sprint_id,
              title: 'Active Sprint Task',
              currentDayNum: currentDayNum
            };
          }
        }));

        // Re-check periodically while user is actively in the app
        if (checkInterval) clearInterval(checkInterval);
        checkInterval = setInterval(() => {
          localNotificationScheduler.checkAndTriggerDueReminders(enrichedSprints, user.id);
        }, 60 * 1000);
      });
    } catch (e) {
      console.error('[NotificationScheduler] Setup failed:', e);
    }

    return () => {
      if (unsub) unsub();
      if (checkInterval) clearInterval(checkInterval);
    };
  }, [user?.id, activeRole]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const refFromUrl = urlParams.get('ref');
    const hashParams = new URLSearchParams(window.location.hash.split('?')[1] || "");
    const refFromHash = hashParams.get('ref');
    const finalRef = refFromUrl || refFromHash;
    const sprintId = urlParams.get('sprintId') || hashParams.get('sprintId');
    
    if (finalRef) {
      const sessionProcessedKey = `vec_click_${finalRef}_${sprintId || 'main'}`;
      const isAlreadyProcessed = sessionStorage.getItem(sessionProcessedKey);

      if (!isAlreadyProcessed) {
        sprintService.incrementLinkClick(finalRef, sprintId);
        sessionStorage.setItem(sessionProcessedKey, 'true');
        const existingRef = localStorage.getItem('vectorise_ref');
        if (!existingRef) {
          localStorage.setItem('vectorise_ref', finalRef);
          const expires = new Date();
          expires.setTime(expires.getTime() + (30 * 24 * 60 * 60 * 1000));
          document.cookie = `vectorise_ref=${finalRef};expires=${expires.toUTCString()};path=/;SameSite=Lax`;
        }
      }
    }

    if (sprintId) {
      localStorage.setItem('vectorise_last_sprint', sprintId);
    }
  }, [location.pathname]);

  const isOnboardingRoute = location.pathname.startsWith('/onboarding') || 
                            location.pathname === '/recommended' || 
                            location.pathname === '/coach/onboarding/complete' ||
                            location.pathname.startsWith('/join/') ||
                            location.pathname === '/partner/apply';
  
  const isAuthRoute = 
    location.pathname === '/login' || 
    location.pathname === '/signup' || 
    location.pathname === '/verify-email' ||
    location.pathname === '/payment-success';

  const isFullBleed = 
    location.pathname.startsWith('/participant/day-success') || 
    location.pathname.startsWith('/participant/sprint') || 
    location.pathname.startsWith('/participant/active-sprint') || 
    location.pathname.startsWith('/participant/next-sprint') || 
    location.pathname.startsWith('/participant/recommendation') || 
    location.pathname.startsWith('/sprint') ||
    location.pathname.startsWith('/coach/sprint/preview') ||
    location.pathname.startsWith('/profile/settings');

  const showGlobalHeader = false;

  const showParticipantNav = false; // ParticipantLayout handles bottom navigation for participants

  const showTopBanner = Boolean(user) && !isOnboardingRoute && !isAuthRoute && !isFullBleed;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#FAFAFA] dark:bg-[#121212] transition-colors duration-300">
        <div className="w-10 h-10 border-4 border-[#0E7850] dark:border-[#10b981] border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen font-sans ${isOnboardingRoute ? 'bg-primary text-white' : 'bg-[#FAFAFA] dark:bg-[#121212] text-dark dark:text-gray-100 transition-colors duration-300'}`}>
      {showTopBanner && <TopBanner deferredPrompt={deferredPrompt} />}
      <Toaster position="top-center" richColors visibleToasts={1} />
      {showGlobalHeader && <Header />}
      <main className={showGlobalHeader ? "container mx-auto px-4 md:px-6 lg:px-8" : ""}>
        <ErrorBoundary resetKey={location.pathname}>
          <AppRoutes />
        </ErrorBoundary>
      </main>
      {showParticipantNav && <BottomNavigation />}
      <NotificationManager />
      <OfflineBanner />
      <DormancyPrompt />
      <PWAInstallPrompt deferredPrompt={deferredPrompt} />
      <ErrorBoundary fallback={null}>
        <FloatingSprintBar />
      </ErrorBoundary>
      <ErrorBoundary fallback={null}>
        <SprintConflictManager />
      </ErrorBoundary>


    </div>
  );
};


const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
};

export default App;