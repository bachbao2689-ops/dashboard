import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ChevronRight,
  ArrowLeft,
  SlidersHorizontal,
  User,
  Sun,
  Moon,
  Globe,
  LogOut,
  RefreshCw,
  KeyRound,
  Bell,
  BellOff,
  Sparkles,
  RotateCcw,
  Search,
  X,
} from '../common/icons';
import { Avatar } from '../common/Avatar';
import { PhucSinhLogoMotion } from '../common/PhucSinhLogoMotion';
import { SidebarUniversalSearch } from './SidebarUniversalSearch';
import { PushNotificationSettings } from '../features/notifications/PushNotificationSettings';
import { cn } from '../common/KpiCard';
import { useTranslation } from '../../i18n/translations';
import { useAuthStore } from '../../store/authStore';
import { isAdmin } from '../../lib/roleScope';
import { useUiStore } from '../../store/uiStore';
import { useOverlayStore, closeMobileSearch } from '../../store/overlayStore';
import { useSidebarTrackingData } from '../../hooks/useSidebarTrackingData';
import { appUpdateService, type UpdateInfo } from '../../services/appUpdateService';

export const MobileTopBar: React.FC<{ scrollHidden?: boolean }> = ({ scrollHidden = false }) => {
  const { t, lang } = useTranslation();
  const cloudflareProfile = import.meta.env.VITE_DASHBOARD_UNUSED_DRAFT_ACTIVATION === 'true';
  const {
    theme,
    toggleTheme,
    setLang,
    notificationsMuted,
    toggleNotificationsMuted,
    liquidGlass,
    setLiquidGlass,
    setLiquidGlassStyle,
    resetLiquidGlass,
    introDisabled,
    toggleIntroDisabled,
  } = useUiStore();
  const navigate = useNavigate();
  const location = useLocation();
  const profile = useAuthStore((s) => s.profile);
  const isEn = lang === 'en';

  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [activeSettingsGroup, setActiveSettingsGroup] = useState<null | 'system' | 'liquid' | 'personal'>(null);
  useEffect(() => {
    if (!avatarMenuOpen) setActiveSettingsGroup(null);
  }, [avatarMenuOpen]);
  const avatarBtnRef = useRef<HTMLButtonElement>(null);
  const [avatarMenuPos, setAvatarMenuPos] = useState<{ top: number; right: number }>({ top: 56, right: 14 });
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(() => appUpdateService.getUpdateInfo());
  useEffect(() => appUpdateService.subscribe(setUpdateInfo), []);

  const mobileSearchOpen = useOverlayStore((s) => s.mobileSearchOpen);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { enrichedTasks, enrichedTracks, summary } = useSidebarTrackingData();

  const handleCloseSearch = useCallback(() => {
    setSearchQuery('');
    closeMobileSearch();
  }, []);

  const prevRouteRef = useRef(`${location.pathname}${location.search}`);
  useEffect(() => {
    const nextRoute = `${location.pathname}${location.search}`;
    if (prevRouteRef.current !== nextRoute) {
      prevRouteRef.current = nextRoute;
      if (mobileSearchOpen) {
        handleCloseSearch();
      }
    }
  }, [location.pathname, location.search, mobileSearchOpen, handleCloseSearch]);

  useEffect(() => {
    if (!mobileSearchOpen) return;
    const id = window.setTimeout(() => searchInputRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileSearchOpen, handleCloseSearch]);

  const mobileNavItems = React.useMemo(
    () => [
      { id: 'mobile-home', label: isEn ? 'Home' : 'Trang chủ', path: '/mobile-home' },
      { id: 'overview', label: isEn ? 'Overview' : 'Tổng quan', path: '/overview' },
      { id: 'inbox', label: 'Inbox', path: '/inbox' },
      { id: 'workflow', label: isEn ? 'Workflow' : 'Tiến độ', path: '/workflow' },
      { id: 'tasks', label: isEn ? 'All Tasks' : 'Công việc', path: '/tasks' },
      { id: 'projects', label: isEn ? 'Projects / Campaigns' : 'Dự án / Chiến dịch', path: '/projects' },
      { id: 'chat', label: 'Chat', path: '/chat' },
      { id: 'reports', label: isEn ? 'Reports' : 'Báo cáo', path: '/reports' },
      ...(isAdmin(profile) ? [{ id: 'org-chart', label: isEn ? 'Org Chart' : 'Sơ đồ tổ chức', path: '/org-chart' }] : []),
      { id: 'assets', label: isEn ? 'Assets' : 'Tài sản', path: '/assets' },
      { id: 'updates', label: isEn ? 'Updates' : 'Hoạt động', path: '/updates' },
    ],
    [isEn, profile]
  );

  const syncAvatarMenuPos = useCallback(() => {
    if (typeof window === 'undefined') return;
    const r = avatarBtnRef.current?.getBoundingClientRect();
    if (!r) return;
    const nextTop = Math.max(12, r.bottom + 8);
    const nextRight = Math.max(12, window.innerWidth - r.right);
    setAvatarMenuPos((prev) =>
      prev.top === nextTop && prev.right === nextRight ? prev : { top: nextTop, right: nextRight }
    );
  }, []);

  useEffect(() => {
    if (scrollHidden) {
      setAvatarMenuOpen(false);
    }
  }, [scrollHidden]);

  useEffect(() => {
    if (!avatarMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAvatarMenuOpen(false);
      }
    };
    const handleSync = () => {
      syncAvatarMenuPos();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleSync);
    window.addEventListener('scroll', handleSync, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleSync);
      window.removeEventListener('scroll', handleSync, true);
    };
  }, [avatarMenuOpen, syncAvatarMenuPos]);

  return (
    <>
      <header
        inert={scrollHidden}
        aria-hidden={scrollHidden}
        className={cn(
          'mobile-top-bar fixed top-0 inset-x-0 z-[90] xl:hidden w-full rounded-none bg-white/95 dark:bg-[#081326]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/90 pt-[calc(8px+env(safe-area-inset-top,0px))] pb-2 px-3.5 grid grid-cols-[1fr_auto] items-center gap-2 transition-[transform,opacity] duration-300 ease-out',
          scrollHidden && '-translate-y-full opacity-0 pointer-events-none'
        )}
      >
        {/* Left: Logo Phúc Sinh */}
        <button
          type="button"
          onClick={() => {
            setAvatarMenuOpen(false);
            navigate('/mobile-home');
          }}
          aria-label="PHUC SINH CONSUMERS"
          className="inline-grid place-items-center justify-self-start h-8 p-0 bg-transparent border-0 shadow-none cursor-pointer active:scale-95 transition-transform"
        >
          <PhucSinhLogoMotion variant="full" size="sidebar" animated={false} className="!h-[32px] !w-[106px]" />
        </button>

        {/* Right: Avatar nhân sự -> Bấm mở Avatar Popover */}
        <div className="relative">
          <button
            ref={avatarBtnRef}
            type="button"
            onClick={() => {
              const next = !avatarMenuOpen;
              if (next) syncAvatarMenuPos();
              setAvatarMenuOpen(next);
            }}
            aria-label={t('nav.profile')}
            aria-expanded={avatarMenuOpen}
            className="w-8 h-8 rounded-full ring-2 ring-[#002e6d]/20 dark:ring-sky-400/30 overflow-hidden cursor-pointer shadow-2xs grid place-items-center active:scale-95 transition-transform"
          >
            <Avatar
              name={profile?.name || 'Staff'}
              src={profile?.avatar_url || undefined}
              className="w-full h-full text-xs font-bold"
            />
          </button>
          {updateInfo && (
            <span
              aria-label={isEn ? 'New software update available' : 'Có bản cập nhật mới'}
              className="pointer-events-none absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"
            />
          )}
        </div>
      </header>

      {/* Avatar Popover Menu via createPortal */}
      {avatarMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="xl:hidden">
            <div
              className="fixed inset-0 z-[9998] bg-transparent"
              onClick={() => setAvatarMenuOpen(false)}
            />
            <div
              style={
                {
                  '--mtb-pop-top': `${avatarMenuPos.top}px`,
                  '--mtb-pop-right': `${avatarMenuPos.right}px`,
                } as React.CSSProperties
              }
              className="dropdown-liquid-glass fixed top-[var(--mtb-pop-top)] right-[var(--mtb-pop-right)] max-h-[calc(100dvh-80px)] overflow-y-auto custom-scrollbar z-[9999] w-64 max-w-[calc(100vw-24px)] p-2.5 rounded-[14px] bg-white dark:bg-[#0a192f] border border-gray-200/90 dark:border-slate-700 shadow-2xl grid grid-cols-1 gap-1.5 animate-in zoom-in-95 duration-150 pointer-events-auto"
            >
              {/* User Info Card */}
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 p-2 rounded-[8px] bg-slate-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-700/50">
                <Avatar
                  name={profile?.name || 'Staff'}
                  src={profile?.avatar_url || undefined}
                  className="w-9 h-9 rounded-full text-xs font-bold"
                />
                <div className="grid grid-cols-1 min-w-0">
                  <span className="font-bold text-xs text-gray-900 dark:text-white truncate">
                    {profile?.name || 'Staff'}
                  </span>
                  <span className="text-[10px] text-gray-400 truncate">
                    {profile?.email || profile?.role || 'User'}
                  </span>
                </div>
              </div>

              {activeSettingsGroup === null ? (
                <>
                  <div className="px-1.5 pt-0.5 pb-1 border-b border-gray-100 dark:border-slate-800 text-[11px] font-bold text-slate-900 dark:text-white">
                    {isEn ? 'Settings' : 'Cài đặt'}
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
                          {isEn ? 'New' : 'Mới'}
                        </span>
                      )}
                    </span>
                    <ChevronRight size={14} className="text-gray-400" />
                  </button>

                  <div className="border-t border-gray-100 dark:border-slate-800 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarMenuOpen(false);
                        useAuthStore.getState().signOut();
                      }}
                      className="w-full text-left p-2 rounded-[8px] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold text-rose-600 dark:text-rose-400 grid grid-cols-[auto_1fr] items-center gap-2 transition-colors cursor-pointer"
                    >
                      <LogOut size={15} />
                      <span>{isEn ? 'Sign out' : 'Đăng xuất'}</span>
                    </button>
                  </div>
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
                    <span>{isEn ? 'Notification Sound' : 'Âm báo'}</span>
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
                    <span>{isEn ? 'Appearance' : 'Giao diện'}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-[6px] bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold uppercase">
                      {theme === 'dark' ? (isEn ? 'Dark' : 'Tối') : isEn ? 'Light' : 'Sáng'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
                    className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                  >
                    <Globe size={15} className="text-emerald-500" />
                    <span>{isEn ? 'Language' : 'Ngôn ngữ'}</span>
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
                          ? isEn
                            ? 'Intro disabled'
                            : 'Đã tắt Intro'
                          : isEn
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
                      {isEn ? 'Glass Controls' : 'Thông số Kính'}
                    </span>
                    <button
                      type="button"
                      onClick={() => resetLiquidGlass()}
                      className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[10px] font-semibold text-slate-500 hover:text-[#002e6d] hover:bg-white dark:text-slate-400 dark:hover:text-sky-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={10} />
                      <span>{isEn ? 'Reset' : 'Mặc định'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[9px] bg-white/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70">
                    {(
                      [
                        { key: 'base', label: 'Default' },
                        { key: 'metal-blue', label: 'Liquid Metal Blue' },
                      ] as const
                    ).map((item) => {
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
                      <span>{isEn ? 'Ambient Light Angle' : 'Xoay ánh sáng nền'}</span>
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
                      <span>{isEn ? 'Blur' : 'Độ mờ'}</span>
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
                      <span>{isEn ? 'Saturation' : 'Độ bão hòa'}</span>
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
                      <span>{isEn ? 'Specular Rim' : 'Viền sáng'}</span>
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
                      <span>{isEn ? 'Rim Angle' : 'Xoay viền sáng'}</span>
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
                      <span>{isEn ? 'Rim Thickness' : 'Độ dày viền'}</span>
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
                      setAvatarMenuOpen(false);
                      navigate(cloudflareProfile ? '/home?action=edit-profile' : '/home?action=change-password');
                    }}
                    className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer"
                  >
                    {cloudflareProfile ? <User size={15} className="text-[#002e6d] dark:text-amber-400" /> : <KeyRound size={15} className="text-[#002e6d] dark:text-amber-400" />}
                    <span>{cloudflareProfile ? t('profile.editProfile') : isEn ? 'Change Password' : 'Đổi mật khẩu'}</span>
                    <ChevronRight size={14} className="text-gray-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAvatarMenuOpen(false);
                      navigate('/software-update');
                    }}
                    className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer"
                  >
                    <RefreshCw size={15} className="text-[#002e6d] dark:text-sky-400" />
                    <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                      <span className="truncate">Software Update</span>
                      {updateInfo && (
                        <span className="px-1.5 py-px rounded-full text-[9px] font-bold bg-rose-500/15 text-rose-600 border border-rose-300/80 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40 leading-tight">
                          {isEn ? 'New' : 'Mới'}
                        </span>
                      )}
                    </span>
                    <ChevronRight size={14} className="text-gray-400" />
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body
        )}

      {mobileSearchOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              onClick={handleCloseSearch}
              className="xl:hidden fixed inset-0 z-[9998] bg-slate-900/55 dark:bg-black/65"
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={isEn ? 'Universal Search' : 'Tìm kiếm nhanh'}
              className="xl:hidden fixed top-0 inset-x-0 z-[9999] bg-white dark:bg-[#0a192f] border-b border-slate-200 dark:border-slate-700/80 shadow-2xl pt-[calc(10px+env(safe-area-inset-top,0px))] px-3 pb-3 grid grid-cols-1 gap-2"
            >
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 h-11 rounded-[14px] bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
                <Search size={18} className="text-slate-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  autoFocus
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEn ? 'Search tasks, projects, people, assets...' : 'Tìm việc, dự án, nhân sự, tài sản...'}
                  className="w-full min-w-0 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                />
                <button
                  type="button"
                  onClick={searchQuery ? () => setSearchQuery('') : handleCloseSearch}
                  aria-label={searchQuery ? (isEn ? 'Clear search' : 'Xóa từ khóa') : (isEn ? 'Close search' : 'Đóng tìm kiếm')}
                  className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 h-7 rounded-[8px] text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                >
                  <X size={14} />
                  <span>{searchQuery ? (isEn ? 'Clear' : 'Xóa') : (isEn ? 'Close' : 'Đóng')}</span>
                </button>
              </div>
              {searchQuery.trim() && (
                <SidebarUniversalSearch
                  inline
                  query={searchQuery}
                  onClose={handleCloseSearch}
                  onClearQuery={() => setSearchQuery('')}
                  enrichedTasks={enrichedTasks}
                  enrichedTracks={enrichedTracks}
                  users={summary.users}
                  assets={[...summary.availableAssets, ...summary.busyAssets]}
                  navItems={mobileNavItems}
                />
              )}
            </div>
          </>,
          document.body
        )}
    </>
  );
};

export default MobileTopBar;
