import { openMobileSearch, useOverlayStore } from '../../store/overlayStore';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  MessageSquare,
  Home,
  Clock,
  Mail,
  Plus,
  ChevronUp,
  FolderKanban,
  Layers,
  CheckSquare,
  Package,
  Users,
  TrendingUp,
  History,
  Search,
} from '../common/icons';
import { cn } from '../common/KpiCard';
import { useTranslation } from '../../i18n/translations';
import { useAuthStore } from '../../store/authStore';
import { useSidebarBadges } from '../../hooks/useSidebarBadges';
import { useChatUnreadCounts } from '../../services/chatBackend';
import { useNotificationCenter } from '../../hooks/useNotificationCenter';

type MobileDockMenu = 'more' | 'quickCreate' | null;

const readSlot4Key = (key: string): string => {
  if (typeof window === 'undefined') return 'home';
  try {
    return window.localStorage.getItem(key) || 'home';
  } catch {
    return 'home';
  }
};

export const MobileNav: React.FC<{ scrollHidden?: boolean }> = ({ scrollHidden = false }) => {
  const { t, lang } = useTranslation();
  const isEn = lang === 'en';
  const profileId = useAuthStore((s) => s.profile?.id);
  const storageKey = `kcoffee_mobile_dock_slot4_v1_${profileId || 'guest'}`;

  const navigate = useNavigate();
  const location = useLocation();
  const taskDetailsOpen = useOverlayStore((state) => state.taskDetails > 0);
  const mobileSearchOpen = useOverlayStore((s) => s.mobileSearchOpen);
  const isHidden = scrollHidden || taskDetailsOpen;
  const badges = useSidebarBadges();
  const chatUnreadTotal = useChatUnreadCounts().total;
  const { unread: unreadCount } = useNotificationCenter();

  const [activeMenu, setActiveMenu] = useState<MobileDockMenu>(null);
  const [slot4Key, setSlot4Key] = useState<string>(() => readSlot4Key(storageKey));
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    setSlot4Key(readSlot4Key(storageKey));
  }, [storageKey]);

  useEffect(() => () => clearLongPress(), []);

  const toggleMenu = (target: Exclude<MobileDockMenu, null>) => {
    setActiveMenu((prev) => (prev === target ? null : target));
  };

  useEffect(() => {
    if (isHidden) {
      setActiveMenu(null);
    }
  }, [isHidden]);

  useEffect(() => {
    if (!activeMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveMenu(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeMenu]);

  const isRecentActive = location.pathname === '/mobile-home';
  const isChatActive = location.pathname.startsWith('/chat');
  const isInboxActive = location.pathname.startsWith('/inbox');
  const isMobileChatRoom =
    location.pathname.startsWith('/chat') &&
    (location.search.includes('channel=') || location.search.includes('dm=') || location.search.includes('new='));

  if (isMobileChatRoom) {
    return null;
  }

  const moreTiles = [
    {
      key: 'home',
      label: isEn ? 'Overview' : 'Tổng quan',
      shortLabel: isEn ? 'Home' : 'Tổng quan',
      path: '/home',
      icon: <Home size={20} strokeWidth={1.9} />,
      active: location.pathname === '/home',
    },
    {
      key: 'projects',
      label: t('nav.projects'),
      shortLabel: isEn ? 'Projects' : 'Dự án',
      path: '/projects',
      icon: <FolderKanban size={20} strokeWidth={1.9} />,
      badgeCount: badges.projectCount,
      active: location.pathname === '/projects' || location.pathname.startsWith('/projects/'),
    },
    {
      key: 'workflow',
      label: t('nav.home'),
      shortLabel: isEn ? 'Workflow' : 'Tiến độ',
      path: '/workflow',
      icon: <Layers size={20} strokeWidth={1.9} />,
      badgeCount: badges.workflowCount,
      active: location.pathname === '/workflow' || location.pathname.startsWith('/workflow/'),
    },
    {
      key: 'tasks',
      label: t('nav.tasks'),
      shortLabel: isEn ? 'Tasks' : 'Công việc',
      path: '/tasks',
      icon: <CheckSquare size={20} strokeWidth={1.9} />,
      active:
        (location.pathname === '/tasks' || location.pathname.startsWith('/tasks/')) &&
        !location.search.includes('action=search'),
    },
    {
      key: 'assets',
      label: t('nav.assets'),
      shortLabel: isEn ? 'Assets' : 'Thiết bị',
      path: '/assets',
      icon: <Package size={20} strokeWidth={1.9} />,
      badgeCount: badges.borrowCount,
      active: location.pathname === '/assets' || location.pathname.startsWith('/assets/'),
    },
    {
      key: 'members',
      label: t('nav.members'),
      shortLabel: isEn ? 'Members' : 'Thành viên',
      path: '/members',
      icon: <Users size={20} strokeWidth={1.9} />,
      active: location.pathname === '/members' || location.pathname.startsWith('/members/'),
    },
    {
      key: 'reports',
      label: t('nav.reports'),
      shortLabel: isEn ? 'Reports' : 'Báo cáo',
      path: '/reports',
      icon: <TrendingUp size={20} strokeWidth={1.9} />,
      active: location.pathname === '/reports' || location.pathname.startsWith('/reports/'),
    },
    {
      key: 'updates',
      label: isEn ? 'Updates' : 'Hoạt động',
      shortLabel: isEn ? 'Updates' : 'Hoạt động',
      path: '/updates',
      icon: <History size={20} strokeWidth={1.9} />,
      active: location.pathname === '/updates' || location.pathname.startsWith('/updates/'),
    },
    {
      key: 'search',
      label: isEn ? 'Search' : 'Tìm kiếm',
      shortLabel: isEn ? 'Search' : 'Tìm kiếm',
      path: '/tasks?action=search',
      icon: <Search size={20} strokeWidth={1.9} />,
      active: location.pathname === '/tasks' && location.search.includes('action=search'),
    },
  ];

  const pinnedTile = moreTiles.find((item) => item.key === slot4Key) ?? moreTiles[0];
  const isSlot4Active = activeMenu === 'more' || (pinnedTile.key === 'search' ? mobileSearchOpen : pinnedTile.active);

  return (
    <>
      <style>{`
        .mobile-nav-container {
          max-width: 440px;
          margin: 0 auto;
          bottom: calc(14px + env(safe-area-inset-bottom));
          transform-origin: bottom center;
          transition: transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.42s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .mobile-nav-container.nav-hidden {
          transform: translateY(calc(100% + 40px + env(safe-area-inset-bottom)));
          opacity: 0;
          pointer-events: none;
        }
        .mobile-nav-container input[type="text"] {
          background-color: transparent !important;
          border: none !important;
          border-color: transparent !important;
          box-shadow: none !important;
          outline: none !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .mobile-nav-container { transition-duration: 0.01ms; }
        }
      `}</style>

      {/* Backdrop đóng khi chạm ngoài cho dropup chung box (Tổng quan) */}
      {activeMenu === 'more' && (
        <div
          onClick={() => setActiveMenu(null)}
          className="fixed inset-0 z-[98] xl:hidden bg-transparent"
          aria-hidden="true"
        />
      )}

      {/* Unified Bottom Bar: [Chung 1 Box: Dropup More + 4-button Dock] + Standalone Quick Create (+) */}
      <div
        inert={isHidden}
        aria-hidden={isHidden}
        className={cn(
          'xl:hidden fixed left-3 right-3 z-[99] mobile-nav-container transition-all grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2.5',
          isHidden && 'nav-hidden',
          taskDetailsOpen && 'nav-detail-hidden'
        )}
      >
        {/* Left Box: Chung 1 box duy nhất chứa phần mở rộng (nếu mở) + hàng 4 nút bottom */}
        <div className="dropdown-liquid-glass rounded-[24px] bg-white dark:bg-[#0a192f] border border-slate-200/90 dark:border-slate-700/80 shadow-2xl overflow-hidden grid grid-cols-1">

          {/* Dropup 2 (chung box): Grid 3x3 Dashboard Functions */}
          {activeMenu === 'more' && (
            <div
              role="menu"
              aria-label={isEn ? 'Dashboard Functions' : 'Chức năng Dashboard'}
              className="px-3 pt-3 pb-3 border-b border-slate-200/70 dark:border-slate-700/60"
            >
              <p className="text-[10.5px] font-semibold text-slate-400 text-center pb-2">
                {isEn ? 'Tap a tab to pin to bottom bar' : 'Chọn tab để ghim thao tác nhanh'}
              </p>
              <div className="grid grid-cols-3 gap-x-2 gap-y-3.5">
                {moreTiles.map((tile) => (
                  <button
                    key={tile.key}
                    type="button"
                    onClick={() => {
                      setSlot4Key(tile.key);
                      try {
                        window.localStorage.setItem(storageKey, tile.key);
                      } catch {
                        // Ignore storage errors
                      }
                      setActiveMenu(null);
                      if (tile.key === 'search') {
                        openMobileSearch();
                      } else {
                        navigate(tile.path);
                      }
                    }}
                    aria-current={tile.active ? 'page' : undefined}
                    className="grid justify-items-center content-start gap-1.5 cursor-pointer group"
                  >
                    <span
                      className={cn(
                        'w-11 h-11 rounded-[14px] grid place-items-center relative transition-colors',
                        tile.active
                          ? 'ring-2 ring-[#002e6d] dark:ring-sky-400 bg-[#002e6d]/10 dark:bg-sky-500/20 text-[#002e6d] dark:text-sky-300'
                          : 'bg-slate-100/90 dark:bg-slate-800/80 text-[#002e6d] dark:text-sky-400 group-hover:bg-slate-200/80 dark:group-hover:bg-slate-700/80'
                      )}
                    >
                      {tile.icon}
                      {Boolean(tile.badgeCount && tile.badgeCount > 0) && (
                        <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[8.5px] font-bold grid place-items-center ring-2 ring-white dark:ring-[#0a192f]">
                          {tile.badgeCount && tile.badgeCount > 99 ? '99+' : tile.badgeCount}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-semibold text-center leading-tight text-slate-700 dark:text-slate-200 line-clamp-2">
                      {tile.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Hàng 4 nút bottom luôn nằm ở phần đáy */}
          <div className="h-[58px] px-1.5 grid grid-cols-4 items-center gap-0.5">
            {/* 1. Recent */}
            <button
              type="button"
              onClick={() => {
                setActiveMenu(null);
                navigate('/mobile-home');
              }}
              aria-current={isRecentActive ? 'page' : undefined}
              aria-label="Recent"
              className={cn(
                'min-h-[46px] rounded-[18px] grid justify-items-center content-center gap-0.5 transition-colors cursor-pointer px-1',
                isRecentActive
                  ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300 font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              )}
            >
              <Clock size={18} strokeWidth={2} />
              <span className="text-[10px] leading-none font-semibold truncate max-w-full">Recent</span>
            </button>

            {/* 2. Chat */}
            <button
              type="button"
              onClick={() => {
                setActiveMenu(null);
                navigate('/chat');
              }}
              aria-current={isChatActive ? 'page' : undefined}
              aria-label="Chat"
              className={cn(
                'relative min-h-[46px] rounded-[18px] grid justify-items-center content-center gap-0.5 transition-colors cursor-pointer px-1',
                isChatActive
                  ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300 font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              )}
            >
              <div className="relative grid place-items-center">
                <MessageSquare size={18} strokeWidth={2} />
                {chatUnreadTotal > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[8.5px] font-bold grid place-items-center ring-2 ring-white dark:ring-[#0a192f]">
                    {chatUnreadTotal > 99 ? '99+' : chatUnreadTotal}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-none font-semibold truncate max-w-full">Chat</span>
            </button>

            {/* 3. Inbox */}
            <button
              type="button"
              onClick={() => {
                setActiveMenu(null);
                navigate('/inbox');
              }}
              aria-current={isInboxActive ? 'page' : undefined}
              aria-label="Inbox"
              className={cn(
                'relative min-h-[46px] rounded-[18px] grid justify-items-center content-center gap-0.5 transition-colors cursor-pointer px-1',
                isInboxActive
                  ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300 font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              )}
            >
              <div className="relative grid place-items-center">
                <Mail size={18} strokeWidth={2} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[8.5px] font-bold grid place-items-center ring-2 ring-white dark:ring-[#0a192f]">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-none font-semibold truncate max-w-full">Inbox</span>
            </button>

            {/* 4. Smart UX Slot: Nút chính đi thẳng + nút mũi tên ^ tách riêng ở mé phải */}
            <div
              className={cn(
                'relative min-h-[46px] rounded-[18px] grid grid-cols-[minmax(0,1fr)_22px] items-stretch overflow-hidden transition-colors select-none',
                isSlot4Active
                  ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300 font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              )}
            >
              <button
                type="button"
                onPointerDown={() => {
                  longPressTriggeredRef.current = false;
                  clearLongPress();
                  longPressTimerRef.current = window.setTimeout(() => {
                    longPressTriggeredRef.current = true;
                    toggleMenu('more');
                  }, 420);
                }}
                onPointerUp={clearLongPress}
                onPointerLeave={clearLongPress}
                onPointerCancel={clearLongPress}
                onClick={() => {
                  if (longPressTriggeredRef.current) {
                    longPressTriggeredRef.current = false;
                    return;
                  }
                  setActiveMenu(null);
                  if (pinnedTile.key === 'search') {
                    openMobileSearch();
                  } else {
                    navigate(pinnedTile.path);
                  }
                }}
                aria-current={pinnedTile.active ? 'page' : undefined}
                aria-label={pinnedTile.shortLabel}
                className="grid justify-items-center content-center gap-0.5 pl-1.5 pr-0.5 py-1 cursor-pointer min-w-0"
              >
                <span className="relative grid place-items-center">
                  {React.cloneElement(
                    pinnedTile.icon as React.ReactElement<{ size?: number; strokeWidth?: number }>,
                    { size: 18, strokeWidth: 2 }
                  )}
                  {Boolean(pinnedTile.badgeCount && pinnedTile.badgeCount > 0) && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[8.5px] font-bold grid place-items-center ring-2 ring-white dark:ring-[#0a192f]">
                      {pinnedTile.badgeCount && pinnedTile.badgeCount > 99 ? '99+' : pinnedTile.badgeCount}
                    </span>
                  )}
                </span>
                <span className="text-[10px] leading-none font-semibold truncate max-w-full">
                  {pinnedTile.shortLabel}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleMenu('more')}
                aria-expanded={activeMenu === 'more'}
                aria-label={isEn ? 'Switch pinned tab' : 'Đổi tab ghim'}
                className="h-full w-full grid place-items-center pr-1 text-current opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 active:bg-black/10 dark:active:bg-white/15 cursor-pointer transition-colors"
              >
                <ChevronUp size={12} strokeWidth={2.4} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Standalone Button: Quick Create (+) */}
        <button
          type="button"
          onClick={() => toggleMenu('quickCreate')}
          aria-expanded={activeMenu === 'quickCreate'}
          aria-label={isEn ? 'Quick Create' : 'Tạo nhanh'}
          className={cn(
            'w-[58px] h-[58px] rounded-full grid place-items-center active:scale-95 transition-all cursor-pointer shrink-0',
            activeMenu === 'quickCreate'
              ? 'bg-gradient-to-tr from-[#002e6d] to-[#0055b8] text-white border border-transparent shadow-xl shadow-blue-900/30'
              : 'dropdown-liquid-glass bg-white dark:bg-[#0a192f] border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 shadow-2xl'
          )}
        >
          <Plus
            size={22}
            strokeWidth={2.4}
            className={cn('transition-transform duration-200', activeMenu === 'quickCreate' && 'rotate-45')}
          />
        </button>
      </div>

      {/* Dropup 3: Quick Create Popup via createPortal */}
      {activeMenu === 'quickCreate' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] xl:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Quick Create' : 'Tạo nhanh'}
          >
            <div onClick={() => setActiveMenu(null)} className="absolute inset-0 bg-transparent" />
            <div className="dropdown-liquid-glass fixed bottom-[calc(82px+env(safe-area-inset-bottom))] right-3 w-56 max-w-[calc(100vw-24px)] p-1.5 rounded-[14px] bg-white dark:bg-[#0a192f] border border-slate-200/90 dark:border-slate-700/80 shadow-2xl grid grid-cols-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveMenu(null);
                  navigate('/tasks?action=new');
                }}
                className="w-full min-h-[40px] px-2.5 py-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-100 grid grid-cols-[auto_1fr] items-center gap-2 text-left transition-colors cursor-pointer"
              >
                <Plus size={14} className="text-[#002e6d] dark:text-sky-400 shrink-0" />
                <span className="truncate">{isEn ? 'New Task' : 'Tạo Task mới'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveMenu(null);
                  navigate('/projects?action=new');
                }}
                className="w-full min-h-[40px] px-2.5 py-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-100 grid grid-cols-[auto_1fr] items-center gap-2 text-left transition-colors cursor-pointer"
              >
                <Plus size={14} className="text-[#002e6d] dark:text-sky-400 shrink-0" />
                <span className="truncate">{isEn ? 'New Project / Campaign' : 'Tạo Project / Campaign mới'}</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
