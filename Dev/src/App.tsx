import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { DashboardToastHost } from './components/common/DashboardToastHost';
import { useAuthStore } from './store/authStore';
import {initializeDevicePush,resetDevicePush} from './store/devicePushStore';
import { ProtectedRoute, AdminRoute } from './components/auth/ProtectedRoute';
import {userCache} from './lib/userCache';
import { LoadingSplashScreen } from './components/common/LoadingSplashScreen';
const Login=lazy(()=>import('./pages/auth/Login').then(module=>({default:module.Login})));
const SetCloudflarePassword=lazy(()=>import('./pages/auth/SetCloudflarePassword').then(module=>({default:module.SetCloudflarePassword})));
const Register=lazy(()=>import('./pages/auth/Register').then(module=>({default:module.Register})));
import { DashboardLayout } from './components/layouts/DashboardLayout';
const Overview=lazy(()=>import('./pages/Overview').then(module=>({default:module.Overview})));
const WorkflowManagement=lazy(()=>import('./pages/WorkflowManagement').then(module=>({default:module.WorkflowManagement})));
const HomePage=lazy(()=>import('./pages/HomePage').then(module=>({default:module.HomePage})));
const ChatPage=lazy(()=>import('./pages/ChatPage').then(module=>({default:module.ChatPage})));
const InboxPage=lazy(()=>import('./pages/InboxPage').then(module=>({default:module.InboxPage})));
const UpdatesPage=lazy(()=>import('./pages/UpdatesPage').then(module=>({default:module.UpdatesPage})));
const OrgChartPage=lazy(()=>import('./pages/OrgChartPage').then(module=>({default:module.OrgChartPage})));
const TaskList=lazy(()=>import('./pages/TaskList').then(module=>({default:module.TaskList})));
const AssetInventory=lazy(()=>import('./pages/AssetInventory').then(module=>({default:module.AssetInventory})));
const BorrowRequests=lazy(()=>import('./pages/BorrowRequests').then(module=>({default:module.BorrowRequests})));
const Reports=lazy(()=>import('./pages/Reports').then(module=>({default:module.Reports})));
const MemberManagement=lazy(()=>import('./pages/MemberManagement').then(module=>({default:module.MemberManagement})));
const Projects=lazy(()=>import('./pages/Projects').then(module=>({default:module.Projects})));
const MainReadOnly=lazy(()=>import('./pages/MainReadOnly'));
const SoftwareUpdate=lazy(()=>import('./pages/SoftwareUpdate'));
const MobileHomeHub=lazy(()=>import('./components/mobile/MobileHomeHub'));
import { useLocation } from 'react-router-dom';
import { useUiStore } from './store/uiStore';

function RootRedirect() {
  const loading = useAuthStore(state => state.loading);
  const location = useLocation();

  if (loading) return null;

  // Preserve query params if coming with project/campaign links
  if (location.search && (location.search.includes('project=') || location.search.includes('campaign='))) {
    return <Navigate to={`/workflow${location.search}`} replace />;
  }

  // Mobile flow: default to mobile home hub on mobile screens
  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1280;
  if (isMobileViewport) {
    return <Navigate to="/mobile-home" replace />;
  }

  return <Navigate to="/home" replace />;
}

function MobileHomeRoute({ children }: { children: React.ReactNode }) {
  const loading = useAuthStore(state => state.loading);

  if (loading) return null;

  const isDesktopViewport = typeof window !== 'undefined' && window.innerWidth >= 1280;
  if (isDesktopViewport) {
    return <Navigate to="/home" replace />;
  }

  return <>{children}</>;
}

function App() {
  const initialize = useAuthStore(state => state.initialize);
  const session = useAuthStore(state => state.session);
  const profileId = useAuthStore(state => state.profile?.id);
  const originalProfileId = useAuthStore(state=>state.originalProfile?.id);
  const previewBusy = useAuthStore(state=>state.previewBusy);
  const ownAccount=Boolean(profileId && profileId===originalProfileId && !previewBusy);
  const setIntroFinished = useUiStore(state => state.setIntroFinished);
  const introDisabled = useUiStore(state => state.introDisabled);

  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    const isScanFlow =
      window.location.pathname.includes('/scan') ||
      window.location.search.includes('code=') ||
      window.location.search.includes('asset=');
    const isVisualize = window.location.pathname.includes('/reports/visualize');
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let bootIntroDisabled = false;
    try {
      bootIntroDisabled = window.localStorage.getItem('kcoffee_intro_disabled_v1') === 'true';
    } catch {
      bootIntroDisabled = false;
    }
    if (isScanFlow || isVisualize || prefersReducedMotion || bootIntroDisabled) {
      return false;
    }
    return true;
  });
  const [isSplashExiting, setIsSplashExiting] = useState(false);

  const handleSkipSplash = useCallback(() => {
    try {
      sessionStorage.setItem('ps_intro_played_v1', 'true');
    } catch {
      // ignore storage errors
    }
    setShowSplash(false);
    setIntroFinished(true);
  }, [setIntroFinished]);

  useEffect(() => {
    if (introDisabled) {
      setShowSplash(false);
      setIntroFinished(true);
    }
  }, [introDisabled, setIntroFinished]);

  useEffect(() => {
    if (!showSplash) {
      setIntroFinished(true);
      return;
    }
    setIntroFinished(false);

    const exitTimer = setTimeout(() => {
      setIsSplashExiting(true);
    }, 4300);

    const finishTimer = setTimeout(() => {
      try {
        sessionStorage.setItem('ps_intro_played_v1', 'true');
      } catch {
        // ignore storage errors
      }
      setShowSplash(false);
      setIntroFinished(true);
    }, 5000);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(finishTimer);
    };
  }, [showSplash, setIntroFinished]);

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (userId && ownAccount) {
      void initializeDevicePush(userId,true);
    } else resetDevicePush();
  }, [session?.user?.id, session?.access_token, ownAccount]);

  useEffect(() => {
    if (profileId == null) return;
    void userCache.sync(profileId);
    const refresh = () => { if (document.visibilityState === 'visible') void userCache.sync(profileId); };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      userCache.cancelPending(profileId);
    };
  }, [profileId]);

  return (
    <>
      {showSplash && (
        <LoadingSplashScreen
          isIntro
          isExiting={isSplashExiting}
          onSkip={handleSkipSplash}
        />
      )}
      <DashboardToastHost />
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Suspense fallback={<div role="status" className="grid min-h-screen place-items-center text-sm text-gray-500 dark:text-gray-400"><span className="inline-grid grid-flow-col auto-cols-max items-center gap-2"><span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />Đang tải…</span></div>}><Routes>
          {import.meta.env.VITE_DASHBOARD_UNUSED_DRAFT_ACTIVATION === 'true' && <Route path="/activate" element={<SetCloudflarePassword />} />}
          <Route path="/login"  element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/reports/visualize" element={<Reports standalone />} />
          <Route path="/" element={
            <ProtectedRoute>
              <DashboardLayout />
            </ProtectedRoute>
          }>
            <Route index element={<RootRedirect />} />
            <Route path="mobile-home" element={<MobileHomeRoute><MobileHomeHub /></MobileHomeRoute>} />
            <Route path="home" element={<HomePage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="inbox" element={<InboxPage />} />
            <Route path="updates" element={<UpdatesPage />} />
            <Route path="org-chart" element={<OrgChartPage />} />
            <Route path="workflow" element={<WorkflowManagement />} />
            <Route path="workflow-management-2" element={<Navigate to="/workflow" replace />} />
            <Route path="overview" element={<AdminRoute><Overview /></AdminRoute>} />
            <Route path="ui-dashboard" element={<Navigate to="/home" replace />} />
            <Route path="tasks" element={<TaskList />} />
            <Route path="projects" element={<Projects />} />
            <Route path="agents" element={<Navigate to="/tasks" replace />} />
            <Route path="main-view" element={<MainReadOnly />} />
            <Route path="my-tasks" element={<Navigate to="/home" replace />} />
            <Route path="departments-2" element={<Navigate to="/tasks" replace />} />
            <Route path="assets" element={<AssetInventory />} />
            <Route path="borrow-requests" element={<BorrowRequests />} />
            <Route path="team" element={<Navigate to="/members" replace />} />
            <Route path="reports" element={<Reports />} />
            <Route path="members" element={<MemberManagement />} />
            <Route path="software-update" element={<SoftwareUpdate />} />
            <Route path="*" element={
              <div className="glass-panel p-10 m-8 rounded-3xl text-center flex flex-col items-center justify-center min-h-[300px]">
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Module Coming Soon</h2>
                <p className="text-gray-500 mt-2">This feature is planned for the next Phase.</p>
              </div>
            } />
          </Route>
        </Routes></Suspense>
      </BrowserRouter>
    </>
  );
}

export default App;
