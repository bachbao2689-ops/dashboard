import {MobileActionHint} from '../common/MobileActionHint';
import '../../styles/mobile-actions.css';
import '../../styles/cockpit-entrance.css';
import {useMobileChrome} from '../../hooks/useMobileChrome';
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { GlobalRail } from './GlobalRail';
import { MobileNav } from './MobileNav';
import { PushNotificationPrompt } from '../features/notifications/PushNotificationPrompt';
import { MobileTopBar } from './MobileTopBar';
import { useUiStore } from '../../store/uiStore';
import {PageErrorBoundary} from '../common/PageErrorBoundary';
import {NotificationPopupStack} from '../features/notifications/NotificationPopupStack';
import {FloatingChatDock} from '../features/chat/FloatingChatDock';
import {useAuthStore} from '../../store/authStore';

export const DashboardLayout: React.FC = () => {
  const location = useLocation();
  const {profile,originalProfile,user,previewBusy,scopeRevision}=useAuthStore();
  const scopeKey=JSON.stringify([profile?.id,profile?.role,profile?.employment_level,profile?.department_id,profile?.is_active,scopeRevision]);
  const isMobileHome = location.pathname === '/mobile-home';
  const isChatRoute = location.pathname.startsWith('/chat');
  const isMobileChatRoom =
    isChatRoute &&
    (location.search.includes('channel=') || location.search.includes('dm=') || location.search.includes('new='));
  const lockDesktopViewportHeight = location.pathname === '/home' || isChatRoute;

  const mobileChromeHidden = useMobileChrome();
  const isSidebarCollapsed = useUiStore(state => state.isSidebarCollapsed);
  const showWorkSidebar = true;
  const workSidebarWidth = isSidebarCollapsed
    ? '56px'
    : 'var(--sidebar-width, 256px)';
  const introFinished = useUiStore(state => state.introFinished);
  const isScanMode = useUiStore(state => state.isScanMode);
  const [dockingActive, setDockingActive] = useState(false);

  const visitedRoutesRef = useRef<Set<string>>(new Set());
  const routeAnimStateRef = useRef<{ path: string; animate: boolean }>({ path: '', animate: false });
  if (routeAnimStateRef.current.path !== location.pathname) {
    const firstVisit = !visitedRoutesRef.current.has(location.pathname);
    visitedRoutesRef.current.add(location.pathname);
    routeAnimStateRef.current = { path: location.pathname, animate: firstVisit };
  }
  const mobileRouteSlideIn = routeAnimStateRef.current.animate;

  useEffect(() => {
    if (!introFinished) return;
    setDockingActive(true);
    const timer = setTimeout(() => setDockingActive(false), 1750);
    return () => clearTimeout(timer);
  }, [introFinished]);

  return (
    <>
      <div className="liquid-bg-container">
        <div className="liquid-blob-1"></div>
        <div className="liquid-blob-2"></div>
        <div className="liquid-blob-3"></div>
      </div>
      
      <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] h-[100dvh] max-h-[100dvh] overflow-hidden bg-transparent text-gray-800">
        {/* Left 2-Tier Sidebar: Fixed 56px GlobalRail + Work Sidebar (256px expanded / 56px collapsed) - Desktop only */}
        <div
          className={`left-sidebar-shell hidden xl:grid grid-rows-[minmax(0,1fr)] items-stretch h-full min-h-0 max-h-full overflow-hidden pl-3.5 py-3.5 pr-0 shrink-0 ${
            !introFinished ? "cockpit-dock-waiting" : dockingActive ? "cockpit-dock-left" : ""
          }`}
        >
          <div className="app-sidebar-outer min-h-0 max-h-full overflow-hidden">
            <div className="app-sidebar-inner grid grid-cols-[56px_auto] grid-rows-[minmax(0,1fr)] items-stretch h-full min-h-0 max-h-full">
              <GlobalRail />
              <div
                style={{ '--work-sidebar-w': workSidebarWidth } as React.CSSProperties}
                className={`w-[var(--work-sidebar-w)] h-full min-h-0 transition-[width,opacity] duration-300 ease-in-out will-change-[width] overflow-hidden ${
                  showWorkSidebar ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                <div className="w-full min-w-0 h-full min-h-0 overflow-hidden">
                  <Sidebar />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div
          className={`main-shell relative min-w-0 min-h-0 overflow-hidden ${
            showWorkSidebar ? 'xl:rounded-tl-none' : 'xl:rounded-tl-[12px]'
          }`}
        >
            <MobileTopBar scrollHidden={mobileChromeHidden || isScanMode || isMobileChatRoom} />
            <NotificationPopupStack />
            <MobileActionHint />
            <main
              id="main-scroll-container"
              className={`dashboard-scroll-surface h-full w-full min-h-0 overflow-x-hidden xl:overflow-x-auto ${
                isChatRoute ? 'overflow-hidden' : 'overflow-y-auto'
              } ${
                lockDesktopViewportHeight ? 'xl:overflow-hidden xl:pb-4' : ''
              } ${
                isScanMode
                  ? "px-0 pt-0 pb-0 xl:px-5 xl:py-4"
                  : isMobileHome
                  ? "px-0 pt-[calc(62px+env(safe-area-inset-top,0px))] pb-0 xl:px-5 xl:py-4"
                  : isMobileChatRoom
                  ? "px-0 pt-[calc(6px+env(safe-area-inset-top,0px))] pb-0 xl:px-5 xl:py-4 xl:pb-4"
                  : isChatRoute
                  ? "px-2 sm:px-3 pt-[calc(62px+env(safe-area-inset-top,0px))] pb-[calc(82px+env(safe-area-inset-bottom,0px))] xl:px-5 xl:py-4 xl:pb-4"
                  : "px-3 sm:px-4 pt-[calc(62px+env(safe-area-inset-top,0px))] xl:px-5 xl:py-4 pb-[calc(100px+env(safe-area-inset-bottom,0px))] xl:pb-8"
              } relative z-0 ${!introFinished ? "cockpit-dock-waiting" : dockingActive ? "cockpit-dock-main" : ""}`}
            >
              <PageErrorBoundary key={scopeKey}>
                <Suspense fallback={<div className="p-8 animate-pulse text-gray-500" role="status">Đang tải…</div>}>
                  {previewBusy || (!profile && Boolean(originalProfile || user))
                    ? <div className="p-8 text-gray-500 dark:text-gray-400" role="status">{previewBusy ? 'Đang xác nhận scope kiểm thử…' : 'Chưa xác nhận được scope. Khôi phục tài khoản gốc trong Dev Tools hoặc tải lại trang.'}</div>
                    : <div key={location.pathname} className={`cockpit-route-stage ${mobileRouteSlideIn ? 'mobile-route-slide-in' : ''} grid grid-cols-1 items-stretch min-h-full ${isChatRoute ? 'h-full' : ''} ${lockDesktopViewportHeight ? 'xl:h-full' : ''} w-full`}><Outlet /></div>}
                </Suspense>
              </PageErrorBoundary>
            </main>
        </div>
        <MobileNav scrollHidden={mobileChromeHidden || isScanMode} />
      </div>
      <PushNotificationPrompt />
      <div className="hidden xl:contents"><FloatingChatDock /></div>
    </>
  );
};

export default DashboardLayout;
