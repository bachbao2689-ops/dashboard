import { useChatUnreadCounts } from '../../services/chatBackend';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { useTranslation } from '../../i18n/translations';
import { useSidebarTrackingData } from '../../hooks/useSidebarTrackingData';
import { appUpdateService, type UpdateInfo } from '../../services/appUpdateService';
import { isAssetApprover } from '../../lib/roleScope';
import { PhoneLockScreenNotifTester } from '../features/notifications/PhoneLockScreenNotifTester';
import { PushNotificationSettings } from '../features/notifications/PushNotificationSettings';
import toast from 'react-hot-toast';
import {
  Network,
  Box,
  Users,
  BarChart2,
  Sun,
  Moon,
  Bell,
  BellOff,
  Sparkles,
  RefreshCw,
  KeyRound,
  Globe,
  LogOut,
  ChevronRight,
  ArrowLeft,
  SlidersHorizontal,
  User,
  RotateCcw,
  Settings,
  Smartphone,
  MessageSquare,
} from '../common/icons';

interface PillRect {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

const HIDDEN_PILL: PillRect = { x: 0, y: 0, width: 0, height: 0, visible: false };
const WORK_ROUTES = ['/home', '/updates', '/inbox', '/workflow', '/tasks', '/projects', '/overview', '/software-update'];

export const GlobalRail: React.FC = () => {
  const chatUnreadTotal = useChatUnreadCounts().total;
  const location = useLocation();
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const isSidebarCollapsed = useUiStore((s) => s.isSidebarCollapsed);
  const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const setLang = useUiStore((s) => s.setLang);
  const notificationsMuted = useUiStore((s) => s.notificationsMuted);
  const toggleNotificationsMuted = useUiStore((s) => s.toggleNotificationsMuted);
  const liquidGlass = useUiStore((s) => s.liquidGlass);
  const setLiquidGlass = useUiStore((s) => s.setLiquidGlass);
  const setLiquidGlassStyle = useUiStore((s) => s.setLiquidGlassStyle);
  const resetLiquidGlass = useUiStore((s) => s.resetLiquidGlass);
  const introDisabled = useUiStore((s) => s.introDisabled);
  const toggleIntroDisabled = useUiStore((s) => s.toggleIntroDisabled);
  const { lang, t } = useTranslation();
  const cloudflareProfile = import.meta.env.VITE_DASHBOARD_UNUSED_DRAFT_ACTIVATION === 'true';
  const { summary } = useSidebarTrackingData();

  const canManageBorrow = isAssetApprover(profile);
  const borrowCount = summary.counts.borrowCount;

  const isWorkRoute = WORK_ROUTES.some((route) => location.pathname.startsWith(route));
  const activeKey = useMemo(() => {
    if (location.pathname.startsWith('/assets') || location.pathname.startsWith('/borrow-requests')) {
      return 'assets';
    }
    if (
      location.pathname.startsWith('/members') ||
      location.pathname.startsWith('/team') ||
      location.pathname.startsWith('/my-tasks') ||
      location.pathname.startsWith('/org-chart')
    ) {
      return 'members';
    }
    if (location.pathname.startsWith('/reports')) return 'reports';
    if (location.pathname.startsWith('/chat')) return 'chat';
    return 'work';
  }, [location.pathname]);

  const railNavRef = useRef<HTMLDivElement>(null);
  const [activePill, setActivePill] = useState<PillRect>(HIDDEN_PILL);
  const [isActiveInstant, setIsActiveInstant] = useState(true);
  const [hoverPill, setHoverPill] = useState<PillRect>(HIDDEN_PILL);
  const [isHoverInstant, setIsHoverInstant] = useState(true);
  const hasMovedActiveRef = useRef(false);
  const hasHoveredRef = useRef(false);

  const [activeSettingsGroup, setActiveSettingsGroup] = useState<null | 'system' | 'liquid' | 'personal'>(null);
  const [showLiquidPopover, setShowLiquidPopover] = useState(false);
  useEffect(() => {
    if (!showLiquidPopover) setActiveSettingsGroup(null);
  }, [showLiquidPopover]);
  const [showPhoneNotifTester, setShowPhoneNotifTester] = useState(false);
  const showLocalPhoneTester =
    typeof window !== 'undefined' &&
    (import.meta.env.DEV ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname));
  const [liquidPopoverPos, setLiquidPopoverPos] = useState<{ left: number; bottom: number }>({ left: 60, bottom: 12 });
  const liquidBtnRef = useRef<HTMLButtonElement>(null);
  const liquidPanelRef = useRef<HTMLDivElement>(null);

  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(() => appUpdateService.getUpdateInfo());

  useEffect(() => {
    return appUpdateService.subscribe(setUpdateInfo);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for Universal Search across all routes
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (window.innerWidth < 1280) return;
        event.preventDefault();
        const isChatRoute = location.pathname.startsWith('/chat');
        if (!isWorkRoute && !isChatRoute) {
          setSidebarCollapsed(false);
          navigate('/home');
          requestAnimationFrame(() => {
            window.dispatchEvent(new CustomEvent('kcoffee:open-universal-search'));
          });
        } else {
          setSidebarCollapsed(false);
          requestAnimationFrame(() => {
            window.dispatchEvent(new CustomEvent('kcoffee:open-universal-search'));
          });
        }
      }
    };
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isWorkRoute, location.pathname, navigate, setSidebarCollapsed]);

  useEffect(() => {
    if (!showLiquidPopover) return;
    const updatePos = () => {
      const rect = liquidBtnRef.current?.getBoundingClientRect();
      if (!rect) return;
      setLiquidPopoverPos({
        left: Math.min(rect.right + 8, Math.max(8, window.innerWidth - 272)),
        bottom: Math.max(8, Math.min(window.innerHeight - 240, window.innerHeight - rect.bottom)),
      });
    };
    updatePos();
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        liquidBtnRef.current &&
        !liquidBtnRef.current.contains(target) &&
        !liquidPanelRef.current?.contains(target)
      ) {
        setShowLiquidPopover(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowLiquidPopover(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePos);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePos);
    };
  }, [showLiquidPopover]);

  const updateActivePill = useCallback(() => {
    const surface = railNavRef.current;
    if (!surface) {
      setActivePill(HIDDEN_PILL);
      return;
    }
    const activeEl = surface.querySelector<HTMLElement>('[data-rail-item="true"].on');
    if (!activeEl) {
      setActivePill((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    if (!hasMovedActiveRef.current) {
      hasMovedActiveRef.current = true;
      setIsActiveInstant(true);
    } else {
      setIsActiveInstant(false);
    }
    setActivePill({
      x: activeEl.offsetLeft,
      y: activeEl.offsetTop,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
      visible: true,
    });
  }, []);

  useLayoutEffect(() => {
    updateActivePill();
  }, [activeKey, lang, updateActivePill]);

  useEffect(() => {
    const raf = requestAnimationFrame(updateActivePill);
    return () => cancelAnimationFrame(raf);
  }, [updateActivePill]);

  const handlePointerOver = (e: React.PointerEvent<HTMLDivElement>) => {
    const surface = railNavRef.current;
    if (!surface) return;
    const itemEl = (e.target as HTMLElement).closest<HTMLElement>('[data-rail-item="true"]');
    if (!itemEl || !surface.contains(itemEl)) return;

    if (!hasHoveredRef.current) {
      hasHoveredRef.current = true;
      setIsHoverInstant(true);
    } else {
      setIsHoverInstant(false);
    }
    setHoverPill({
      x: itemEl.offsetLeft,
      y: itemEl.offsetTop,
      width: itemEl.offsetWidth,
      height: itemEl.offsetHeight,
      visible: true,
    });
  };

  const handlePointerLeave = () => {
    hasHoveredRef.current = false;
    setHoverPill((prev) => ({ ...prev, visible: false }));
  };

  const handleWorkClick = () => {
    if (isSidebarCollapsed) {
      setSidebarCollapsed(false);
    }
    if (!isWorkRoute) {
      navigate('/home');
    }
  };

  return (
    <aside id="rail" aria-label={lang === 'en' ? 'App sections' : 'Khu vực ứng dụng'} className="!grid-rows-[minmax(0,1fr)_auto]">
      {/* Top/Middle: App Section Icons */}
      <div
        ref={railNavRef}
        onPointerOver={handlePointerOver}
        onPointerLeave={handlePointerLeave}
        className="railnav has-sliding-pill"
      >
        <div
          aria-hidden="true"
          data-visible={activePill.visible ? 'true' : 'false'}
          className={`sb-sliding-active-pill is-collapsed-pill [transform:translate3d(var(--pill-x,0px),var(--pill-y,0px),0)] w-[var(--pill-w,0px)] h-[var(--pill-h,0px)] opacity-0 data-[visible="true"]:opacity-100${isActiveInstant ? ' is-instant' : ''}`}
          style={
            {
              '--pill-x': `${activePill.x}px`,
              '--pill-y': `${activePill.y}px`,
              '--pill-w': `${activePill.width}px`,
              '--pill-h': `${activePill.height}px`,
            } as React.CSSProperties
          }
        />
        <div
          aria-hidden="true"
          data-visible={hoverPill.visible ? 'true' : 'false'}
          className={`sb-sliding-hover-pill is-collapsed-pill [transform:translate3d(var(--pill-x,0px),var(--pill-y,0px),0)] w-[var(--pill-w,0px)] h-[var(--pill-h,0px)] opacity-0 data-[visible="true"]:opacity-100${isHoverInstant ? ' is-instant' : ''}`}
          style={
            {
              '--pill-x': `${hoverPill.x}px`,
              '--pill-y': `${hoverPill.y}px`,
              '--pill-w': `${hoverPill.width}px`,
              '--pill-h': `${hoverPill.height}px`,
            } as React.CSSProperties
          }
        />

        <button
          type="button"
          data-rail-item="true"
          onClick={handleWorkClick}
          aria-current={activeKey === 'work' ? 'page' : undefined}
          title={lang === 'en' ? 'Work workspace' : 'Không gian Work'}
          aria-label={lang === 'en' ? 'Work workspace' : 'Không gian Work'}
          className={`railitem${activeKey === 'work' ? ' on' : ''}`}
        >
          <span className="railitem-icon">
            <Network size={16} strokeWidth={2.1} />
          </span>
        </button>

        <button
          type="button"
          data-rail-item="true"
          onClick={() => {
            if (isSidebarCollapsed) setSidebarCollapsed(false);
            navigate('/chat');
          }}
          aria-current={activeKey === 'chat' ? 'page' : undefined}
          title={lang === 'en' ? 'Chat' : 'Trò chuyện'}
          aria-label={lang === 'en' ? 'Chat' : 'Trò chuyện'}
          className={`railitem${activeKey === 'chat' ? ' on' : ''}`}
        >
          <span className="railitem-icon">
            <MessageSquare size={16} strokeWidth={2.1} />
          </span>
          {chatUnreadTotal > 0 && (
            <span className="rail-badge">
              {chatUnreadTotal > 99 ? '99+' : chatUnreadTotal}
            </span>
          )}
        </button>

        <button
          type="button"
          data-rail-item="true"
          onClick={() => navigate('/assets')}
          aria-current={activeKey === 'assets' ? 'page' : undefined}
          title={
            canManageBorrow && borrowCount > 0
              ? `${lang === 'en' ? 'Assets & Borrow' : 'Thiết bị & Mượn/Trả'} (${borrowCount})`
              : lang === 'en'
              ? 'Assets'
              : 'Thiết bị'
          }
          aria-label={lang === 'en' ? 'Assets' : 'Thiết bị'}
          className={`railitem${activeKey === 'assets' ? ' on' : ''}`}
        >
          <span className="railitem-icon">
            <Box size={16} strokeWidth={2.1} />
            {borrowCount > 0 && (
              <em className="rail-badge">{borrowCount > 99 ? '99+' : borrowCount}</em>
            )}
          </span>
        </button>

        <button
          type="button"
          data-rail-item="true"
          onClick={() => navigate('/members')}
          aria-current={activeKey === 'members' ? 'page' : undefined}
          title={lang === 'en' ? 'Members' : 'Thành viên'}
          aria-label={lang === 'en' ? 'Members' : 'Thành viên'}
          className={`railitem${activeKey === 'members' ? ' on' : ''}`}
        >
          <span className="railitem-icon">
            <Users size={16} strokeWidth={2.1} />
          </span>
        </button>

        <button
          type="button"
          data-rail-item="true"
          onClick={() => navigate('/reports')}
          aria-current={activeKey === 'reports' ? 'page' : undefined}
          title={lang === 'en' ? 'Reports' : 'Báo cáo'}
          aria-label={lang === 'en' ? 'Reports' : 'Báo cáo'}
          className={`railitem${activeKey === 'reports' ? ' on' : ''}`}
        >
          <span className="railitem-icon">
            <BarChart2 size={16} strokeWidth={2.1} />
          </span>
        </button>

        <a
          href="https://vanhanh.kcoffee.vn/login.html"
          target="_blank"
          rel="noopener noreferrer"
          data-rail-item="true"
          title={lang === 'en' ? 'Operations' : 'Vận hành'}
          aria-label={lang === 'en' ? 'Operations' : 'Vận hành'}
          className="railitem no-underline"
        >
          <span className="railitem-icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width={16}
              height={16}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.1}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20.453 8.911a9 9 0 00-6.696-5.738" />
              <path d="M21 22a4 4 0 00-8 0" />
              <path d="M3 12a4 4 0 017.963-.543" />
              <path d="M3.889 15.9a9 9 0 005.247 4.632" />
              <circle cx="17" cy="15" r="3" />
              <circle cx="7" cy="5" r="3" />
            </svg>
          </span>
        </a>
      </div>

      {/* Bottom: Local Phone Lock Screen Notif Tester + Unified Settings Button */}
      <div className="railfoot">
        {showLocalPhoneTester && (
          <button
            type="button"
            onClick={() => setShowPhoneNotifTester(true)}
            aria-expanded={showPhoneNotifTester}
            title={lang === 'en' ? 'Test Phone Lock Screen Notifications' : 'Test thông báo màn khóa điện thoại'}
            aria-label={lang === 'en' ? 'Test Phone Lock Screen Notifications' : 'Test thông báo màn khóa điện thoại'}
            className={`rail-foot-btn${showPhoneNotifTester ? ' on' : ''}`}
          >
            <Smartphone size={16} />
          </button>
        )}

        <button
          ref={liquidBtnRef}
          type="button"
          onClick={() => setShowLiquidPopover((prev) => !prev)}
          aria-expanded={showLiquidPopover}
          title={lang === 'en' ? 'Settings' : 'Cài đặt'}
          aria-label={lang === 'en' ? 'Settings' : 'Cài đặt'}
          className={`rail-foot-btn relative${showLiquidPopover ? ' on' : ''}`}
        >
          <Settings size={16} />
          {updateInfo && (
            <span
              aria-label={lang === 'en' ? 'New software update available' : 'Có bản cập nhật mới'}
              className="absolute top-1 right-1 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"
            />
          )}
        </button>
      </div>

      {/* Portal: Unified Settings Popover (anchored right of bottom-left Settings gear button) */}
      {showLiquidPopover &&
        createPortal(
          <div
            ref={liquidPanelRef}
            style={
              {
                '--rail-pop-x': `${liquidPopoverPos.left}px`,
                '--rail-pop-bottom': `${liquidPopoverPos.bottom}px`,
              } as React.CSSProperties
            }
            className="dropdown-liquid-glass fixed left-[var(--rail-pop-x)] bottom-[var(--rail-pop-bottom)] max-h-[calc(100vh-16px)] overflow-y-auto z-[2500] w-[264px] p-2.5 rounded-[14px] bg-white dark:bg-[#0a192f] border border-gray-100 dark:border-slate-700/80 shadow-2xl grid gap-1.5"
          >
            {activeSettingsGroup === null ? (
              <>
                <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 px-1.5 pb-1.5 border-b border-gray-100 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white">
                  <Settings size={13} className="text-[#002e6d] dark:text-sky-400" />
                  <span>{lang === 'en' ? 'Settings' : 'Cài đặt'}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup('system')}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <SlidersHorizontal size={15} className="text-[#002e6d] dark:text-sky-400" />
                  <span>System</span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup('liquid')}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <Sparkles size={15} className="text-sky-500 dark:text-cyan-400" />
                  <span>Liquid Glass</span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup('personal')}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <User size={15} className="text-[#002e6d] dark:text-amber-400" />
                  <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                    <span>Personal</span>
                    {updateInfo && (
                      <span className="px-1.5 py-px rounded-full text-[9px] font-bold bg-rose-500/15 text-rose-600 border border-rose-300/80 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40 leading-tight">
                        {lang === 'en' ? 'New' : 'Mới'}
                      </span>
                    )}
                  </span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>

                <div className="h-px bg-gray-100 dark:bg-slate-800 my-0.5" />

                <button
                  type="button"
                  onClick={() => {
                    setShowLiquidPopover(false);
                    useAuthStore.getState().signOut();
                  }}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold text-red-600 dark:text-red-400 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut size={15} />
                  <span>{lang === 'en' ? 'Sign out' : 'Đăng xuất'}</span>
                </button>
              </>
            ) : activeSettingsGroup === 'system' ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup(null)}
                  className="w-full text-left px-1.5 pb-1.5 border-b border-gray-100 dark:border-slate-800 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white hover:text-[#002e6d] dark:hover:text-sky-300 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>System</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={!notificationsMuted}
                  onClick={() => toggleNotificationsMuted()}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  {notificationsMuted ? (
                    <BellOff size={15} className="text-slate-400" />
                  ) : (
                    <Bell size={15} className="text-[#002e6d] dark:text-sky-400" />
                  )}
                  <span>{lang === 'en' ? 'Notification Sound' : 'Âm báo'}</span>
                  <span
                    aria-hidden="true"
                    className={`w-9 h-5 rounded-full grid items-center transition-colors ${
                      !notificationsMuted ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                        !notificationsMuted ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleTheme()}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  {theme === 'dark' ? (
                    <Sun size={15} className="text-amber-400" />
                  ) : (
                    <Moon size={15} className="text-indigo-600" />
                  )}
                  <span>{lang === 'en' ? 'Appearance' : 'Giao diện'}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-[6px] bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold uppercase">
                    {theme === 'dark' ? (lang === 'en' ? 'Dark' : 'Tối') : (lang === 'en' ? 'Light' : 'Sáng')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <Globe size={15} className="text-emerald-500" />
                  <span>{lang === 'en' ? 'Language' : 'Ngôn ngữ'}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-[6px] bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold uppercase">
                    {lang === 'vi' ? 'VIE' : 'ENG'}
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={!introDisabled}
                  onClick={() => {
                    const nextDisabled = !introDisabled;
                    toggleIntroDisabled();
                    toast.success(
                      nextDisabled
                        ? lang === 'en'
                          ? 'Intro disabled'
                          : 'Đã tắt Intro'
                        : lang === 'en'
                          ? 'Intro enabled'
                          : 'Đã bật Intro'
                    );
                  }}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <Sparkles size={15} className="text-violet-500 dark:text-violet-400" />
                  <span>Intro</span>
                  <span
                    aria-hidden="true"
                    className={`w-9 h-5 rounded-full grid items-center transition-colors ${
                      !introDisabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                        !introDisabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <div className="mt-1 rounded-[10px] border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-900/60 overflow-hidden [&>.push-settings]:border-b-0 [&>.push-settings]:p-2.5 [&:empty]:hidden">
                  <PushNotificationSettings hideWhenEnabled />
                </div>
              </>
            ) : activeSettingsGroup === 'liquid' ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup(null)}
                  className="w-full text-left px-1.5 pb-1.5 border-b border-gray-100 dark:border-slate-800 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white hover:text-[#002e6d] dark:hover:text-sky-300 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Liquid Glass</span>
                </button>

                <div className="p-2.5 rounded-[10px] bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70 grid gap-2.5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {lang === 'en' ? 'Glass Controls' : 'Thông số Kính'}
                  </span>
                  <button
                    type="button"
                    onClick={() => resetLiquidGlass()}
                    className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[10px] font-semibold text-slate-500 hover:text-[#002e6d] hover:bg-white dark:text-slate-400 dark:hover:text-sky-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={10} />
                    <span>{lang === 'en' ? 'Reset' : 'Mặc định'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[9px] bg-white/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70">
                  {([
                    { key: 'base', label: 'Default' },
                    { key: 'metal-blue', label: 'Liquid Metal Blue' },
                  ] as const).map((item) => {
                    const active = (liquidGlass.style || 'metal-blue') === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setLiquidGlassStyle(item.key)}
                        aria-pressed={active}
                        className={`py-1 px-1.5 rounded-[7px] text-[10.5px] font-bold transition-all cursor-pointer truncate ${
                          active
                            ? 'bg-[#002e6d] text-white dark:bg-sky-500 dark:text-slate-950 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 pt-0.5">
                  Custom
                </p>

                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Ambient Light Angle' : 'Xoay ánh sáng nền'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {liquidGlass.lightAngle ?? 45}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={liquidGlass.lightAngle ?? 45}
                    onChange={(e) => setLiquidGlass({ lightAngle: Number(e.target.value) })}
                    className="lg-liquid-slider w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Blur' : 'Độ mờ'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {liquidGlass.blur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={1}
                    value={Math.min(32, liquidGlass.blur)}
                    onChange={(e) => setLiquidGlass({ blur: Number(e.target.value) })}
                    className="lg-liquid-slider w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Saturation' : 'Độ bão hòa'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {liquidGlass.saturation}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={220}
                    step={5}
                    value={Math.min(220, liquidGlass.saturation)}
                    onChange={(e) => setLiquidGlass({ saturation: Number(e.target.value) })}
                    className="lg-liquid-slider w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Specular Rim' : 'Viền sáng'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {Math.round((liquidGlass.displacement / 80) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round((liquidGlass.displacement / 80) * 100)}
                    onChange={(e) => setLiquidGlass({ displacement: Math.round((Number(e.target.value) / 100) * 80) })}
                    className="lg-liquid-slider w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Rim Angle' : 'Xoay viền sáng'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {liquidGlass.rimAngle ?? 310}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={liquidGlass.rimAngle ?? 310}
                    onChange={(e) => setLiquidGlass({ rimAngle: Number(e.target.value) })}
                    className="lg-liquid-slider w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Rim Thickness' : 'Độ dày viền'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {Number((liquidGlass.rimWidth ?? 0).toFixed(2))}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.25}
                    value={liquidGlass.rimWidth ?? 0}
                    onChange={(e) => setLiquidGlass({ rimWidth: Number(e.target.value) })}
                    className="lg-liquid-slider w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup(null)}
                  className="w-full text-left px-1.5 pb-1.5 border-b border-gray-100 dark:border-slate-800 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white hover:text-[#002e6d] dark:hover:text-sky-300 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Personal</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowLiquidPopover(false);
                    navigate(cloudflareProfile ? '/home?action=edit-profile' : '/home?action=change-password');
                  }}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  {cloudflareProfile ? <User size={15} className="text-[#002e6d] dark:text-amber-400" /> : <KeyRound size={15} className="text-[#002e6d] dark:text-amber-400" />}
                  <span>{cloudflareProfile ? t('profile.editProfile') : lang === 'en' ? 'Change Password' : 'Đổi mật khẩu'}</span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowLiquidPopover(false);
                    navigate('/software-update');
                  }}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <RefreshCw
                    size={15}
                    className={updateInfo ? 'text-sky-600 dark:text-sky-400' : 'text-[#002e6d] dark:text-sky-400'}
                  />
                  <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                    <span className="truncate">Software Update</span>
                    {updateInfo && (
                      <span className="px-1.5 py-px rounded-full text-[9px] font-bold bg-rose-500/15 text-rose-600 border border-rose-300/80 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40 leading-tight">
                        {lang === 'en' ? 'New' : 'Mới'}
                      </span>
                    )}
                  </span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>
              </>
            )}
          </div>,
          document.body
        )}

      {showLocalPhoneTester && (
        <PhoneLockScreenNotifTester
          isOpen={showPhoneNotifTester}
          onClose={() => setShowPhoneNotifTester(false)}
        />
      )}
    </aside>
  );
};
