import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useUiStore } from '../../store/uiStore';
import { useAuthStore, assertOwnAuthAccount } from '../../store/authStore';
import { useTranslation } from '../../i18n/translations';
import { useSidebarTrackingData } from '../../hooks/useSidebarTrackingData';
import { useNotificationCenter } from '../../hooks/useNotificationCenter';
import { useActivityContextLookup } from '../../hooks/useActivityContextLookup';
import { formatNotificationDetail } from '../../lib/activityDetailFormatter';
import { entityLink } from '../../lib/taskTracking';
import { markNotificationsRead, type NotificationItem } from '../../store/notificationStore';
import { supabase } from '../../services/supabase';
import { appUpdateService, type UpdateInfo } from '../../services/appUpdateService';
import { canSubmitAssetRequest, canViewTeamManagement, isAssetApprover } from '../../lib/roleScope';
import { PhucSinhLogoMotion } from '../common/PhucSinhLogoMotion';
import { CropModal } from '../common/CropModal';
import { SidebarUniversalSearch } from './SidebarUniversalSearch';
import { buildSidebarGroups } from './sidebarDrillTree';
import { PushNotificationSettings } from '../features/notifications/PushNotificationSettings';
import {
  NotificationIcon,
  NotificationDetailMeta,
  TONES,
  toneOf,
  toneStyle,
  PicText,
  formatNotificationTimestamp,
} from '../features/notifications/notificationVisual';
import {
  PanelLeft,
  Search,
  X,
  Sun,
  Moon,
  Bell,
  BellOff,
  Check,
  Sparkles,
  RefreshCw,
  Pencil,
  KeyRound,
  Globe,
  LogOut,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  SlidersHorizontal,
  User,
  Rows3,
  RotateCcw,
} from '../common/icons';

const WORK_ROUTES = ['/home', '/inbox', '/workflow', '/tasks', '/projects', '/overview'];

export const TopGlobalBar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const isSidebarCollapsed = useUiStore((s) => s.isSidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((s) => s.toggleSidebarCollapsed);
  const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const setLang = useUiStore((s) => s.setLang);
  const notificationsMuted = useUiStore((s) => s.notificationsMuted);
  const toggleNotificationsMuted = useUiStore((s) => s.toggleNotificationsMuted);
  const liquidGlass = useUiStore((s) => s.liquidGlass);
  const setLiquidGlass = useUiStore((s) => s.setLiquidGlass);
  const resetLiquidGlass = useUiStore((s) => s.resetLiquidGlass);
  const introDisabled = useUiStore((s) => s.introDisabled);
  const toggleIntroDisabled = useUiStore((s) => s.toggleIntroDisabled);
  const { t, lang } = useTranslation();
  const cloudflareProfile = import.meta.env.VITE_DASHBOARD_UNUSED_DRAFT_ACTIVATION === 'true';

  const [showSettings, setShowSettings] = useState(false);
  const [activeSettingsGroup, setActiveSettingsGroup] = useState<null | 'system' | 'liquid' | 'personal'>(null);
  useEffect(() => {
    if (!showSettings) setActiveSettingsGroup(null);
  }, [showSettings]);
  const settingsBtnRef = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  const isWorkRoute = WORK_ROUTES.some((route) => location.pathname.startsWith(route));

  const { enrichedTasks, enrichedTracks, summary, togglePin } = useSidebarTrackingData();
  const { items: notifications, unread } = useNotificationCenter();

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [showNotifs, setShowNotifs] = useState(false);
  const [notifExpanded, setNotifExpanded] = useState(false);
  const [notifDensity, setNotifDensity] = useState<'compact' | 'detailed'>(() => {
    try {
      const saved = localStorage.getItem('kcoffee.notif_popover.density');
      return saved === 'compact' ? 'compact' : 'detailed';
    } catch {
      return 'detailed';
    }
  });
  const [markingRead, setMarkingRead] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('kcoffee.notif_popover.density', notifDensity);
    } catch {
      // ignore storage errors
    }
  }, [notifDensity]);

  useEffect(() => {
    if (!showNotifs) setNotifExpanded(false);
  }, [showNotifs]);
  const notifRef = useRef<HTMLDivElement>(null);
  const notifPanelRef = useRef<HTMLDivElement>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(() => appUpdateService.getUpdateInfo());

  const notifLookupTargets = useMemo(
    () =>
      notifications.slice(0, 20).map((n: NotificationItem) => ({
        entity_type: n.entity_type,
        entity_id: n.entity_id,
        parent_kind: typeof n.metadata?.parent_kind === 'string' ? n.metadata.parent_kind : undefined,
        parent_id: typeof n.metadata?.parent_id === 'string' ? n.metadata.parent_id : undefined,
      })),
    [notifications]
  );
  const notifLookups = useActivityContextLookup(notifLookupTargets, {
    enabled: showNotifs && notifications.length > 0,
    includeActivityLogs: true,
  });

  useEffect(() => {
    return appUpdateService.subscribe(setUpdateInfo);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for Top Bar search
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (window.innerWidth < 1280) return;
        event.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      }
    };
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Close search dropdown on outside click
  useEffect(() => {
    if (!isSearchOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        const portal = document.querySelector('[data-universal-search-portal="true"]');
        if (portal && portal.contains(target)) return;
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isSearchOpen]);

  // Close notifications popover on outside click / Escape
  useEffect(() => {
    if (!showNotifs) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        notifRef.current &&
        !notifRef.current.contains(target) &&
        !notifPanelRef.current?.contains(target)
      ) {
        setShowNotifs(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowNotifs(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showNotifs]);

  useEffect(() => {
    if (!showSettings) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        settingsBtnRef.current &&
        !settingsBtnRef.current.contains(target) &&
        !settingsPanelRef.current?.contains(target)
      ) {
        setShowSettings(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSettings(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showSettings]);

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(lang === 'en' ? 'Please select an image file' : 'Vui lòng chọn file ảnh');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(lang === 'en' ? 'Image must be under 5MB' : 'Ảnh tối đa 5MB');
      return;
    }
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      setCropImageSrc(reader.result?.toString() || null);
      setShowSettings(false);
    });
    reader.readAsDataURL(file);
    if (avatarFileInputRef.current) avatarFileInputRef.current.value = '';
  };

  const handleCropSubmit = async (croppedBlob: Blob) => {
    const user = useAuthStore.getState().user;
    if (!user) return;
    setCropImageSrc(null);
    setIsUploadingAvatar(true);
    try {
      assertOwnAuthAccount();
      const path = `${user.id}/${Date.now()}.jpg`;
      const file = new File([croppedBlob], 'avatar.jpg', { type: 'image/jpeg' });
      const { error } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: 'image/jpeg' });
      if (error) throw error;
      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      await useAuthStore.getState().updateUserMetadata({ avatar_url: data.publicUrl });
      toast.success(lang === 'en' ? 'Avatar updated successfully' : 'Đã cập nhật ảnh đại diện');
    } catch (error: any) {
      toast.error(error.message || (lang === 'en' ? 'Failed to upload avatar' : 'Không thể tải ảnh lên.'));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const staffName = (profile?.name || 'Nhân viên').trim();
  const staffInitials =
    staffName
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'NV';

  const staffPositionLabel = useMemo(() => {
    const dbRole = (profile?.role || 'member').toLowerCase();
    const roleLabel =
      dbRole === 'admin'
        ? 'Admin'
        : dbRole === 'manager'
        ? 'Manager'
        : dbRole === 'leader'
        ? 'Team Leader'
        : 'Nhân viên';
    const jobTitle = (profile?.job_title || profile?.employment_level || roleLabel).trim();
    const dept = (profile?.department_name || '').trim();
    const hasValidDept =
      Boolean(dept) &&
      dept !== 'Chưa phân team' &&
      dept !== 'Unassigned team' &&
      !jobTitle.toLowerCase().includes(dept.toLowerCase());
    return hasValidDept ? `${jobTitle} · ${dept}` : jobTitle;
  }, [profile]);

  const navItems = useMemo(() => {
    const role = profile?.role || 'member';
    const groups = buildSidebarGroups({
      t,
      role,
      isLeader: canViewTeamManagement(profile),
      canManageBorrow: isAssetApprover(profile),
      canBorrow: canSubmitAssetRequest(profile),
      enrichedTasks,
      enrichedTracks,
      summary,
      togglePin,
      includeProfileInTree: false,
    });
    const list: Array<{ id: string; label: string; icon: React.ReactNode; path: string }> = [];
    const seenPaths = new Set<string>();
    groups.forEach((g) => {
      const rootNode = g.nodes[g.rootNodeId];
      rootNode?.items.forEach((it) => {
        if (it.path && !seenPaths.has(it.path)) {
          seenPaths.add(it.path);
          list.push({ id: it.id, label: it.label, icon: it.icon, path: it.path });
        }
      });
    });
    list.push({
      id: 'software-update',
      label: 'Software Update',
      icon: <RefreshCw size={15} />,
      path: '/software-update',
    });
    return list;
  }, [t, profile, enrichedTasks, enrichedTracks, summary, togglePin]);

  const markAllNotificationsRead = async () => {
    if (markingRead || !unread) return;
    setMarkingRead(true);
    try {
      await markNotificationsRead();
    } catch {
      toast.error('Chưa đánh dấu đã đọc được. Vui lòng thử lại.');
    } finally {
      setMarkingRead(false);
    }
  };

  const openNotification = async (notification: NotificationItem) => {
    void markNotificationsRead([notification.id]).catch(() =>
      toast.error('Chưa đồng bộ trạng thái đã đọc.')
    );
    setShowNotifs(false);
    const href = entityLink(
      notification.entity_type,
      notification.entity_id,
      notification.metadata
    );
    if (href) navigate(href);
  };

  const handleToggleWorkSidebar = () => {
    if (isWorkRoute) {
      toggleSidebarCollapsed();
    } else {
      setSidebarCollapsed(false);
      navigate('/workflow');
    }
  };

  return (
    <header className="top-global-bar hidden xl:grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 h-[56px] px-4 z-30 relative">
      {/* Left Cluster: Work Sidebar Toggle + PS Logo */}
      <div className="grid grid-flow-col auto-cols-max items-center gap-4">
        <button
          type="button"
          onClick={handleToggleWorkSidebar}
          aria-expanded={isWorkRoute && !isSidebarCollapsed}
          title={
            isWorkRoute && !isSidebarCollapsed
              ? lang === 'en'
                ? 'Collapse Work sidebar'
                : 'Thu gọn thanh Work'
              : lang === 'en'
              ? 'Expand Work sidebar'
              : 'Mở rộng thanh Work'
          }
          aria-label={
            isWorkRoute && !isSidebarCollapsed
              ? lang === 'en'
                ? 'Collapse Work sidebar'
                : 'Thu gọn thanh Work'
              : lang === 'en'
              ? 'Expand Work sidebar'
              : 'Mở rộng thanh Work'
          }
          className="w-8 h-8 rounded-[9px] grid place-items-center text-slate-600 hover:text-[#002e6d] dark:text-slate-300 dark:hover:text-white hover:bg-blue-50/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <PanelLeft size={18} strokeWidth={2.1} />
        </button>

        <NavLink
          to="/"
          className="top-global-bar-logo grid place-items-center min-w-0 py-1 group"
          title="Phuc Sinh Consumers"
        >
          <PhucSinhLogoMotion variant="full" size="sidebar" animated={false} />
        </NavLink>
      </div>

      {/* Center Cluster: Universal Search */}
      <div className="justify-self-center w-full max-w-[460px] min-w-0">
        <div className="relative w-full" ref={searchContainerRef}>
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsSearchOpen(false);
              } else if (e.key === 'Enter' && !isSearchOpen && searchQuery.trim()) {
                navigate(`/tasks?search=${encodeURIComponent(searchQuery.trim())}`);
              }
            }}
            placeholder={
              lang === 'en'
                ? 'Search projects, tasks, members...'
                : 'Tìm kiếm dự án, công việc, nhân sự...'
            }
            className="w-full h-8 pl-8 pr-14 text-xs rounded-[10px] bg-white/75 dark:bg-slate-900/65 text-gray-900 dark:text-white border border-slate-200/90 dark:border-slate-700/80 focus:outline-none focus:border-blue-500/70 dark:focus:border-blue-400/70 shadow-2xs transition-colors"
          />
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setIsSearchOpen(false);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              aria-label={lang === 'en' ? 'Clear search' : 'Xóa tìm kiếm'}
            >
              <X size={13} />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-[5px] text-[10px] font-bold bg-slate-100/90 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700/80 leading-none">
              ⌘K
            </kbd>
          )}
        </div>

        {isSearchOpen && Boolean(searchQuery.trim()) && (
          <SidebarUniversalSearch
            query={searchQuery}
            onClose={() => setIsSearchOpen(false)}
            onClearQuery={() => {
              setSearchQuery('');
              setIsSearchOpen(false);
            }}
            anchorRef={searchContainerRef}
            anchorPosition="bottom"
            enrichedTasks={enrichedTasks}
            enrichedTracks={enrichedTracks}
            users={summary.users}
            assets={[...(summary.availableAssets || []), ...(summary.busyAssets || [])]}
            navItems={navItems}
          />
        )}
      </div>

      {/* Right Cluster: Theme + Language + Notifications */}
      <div className="grid grid-flow-col auto-cols-max items-center gap-2">
        <button
          type="button"
          onClick={() => toggleTheme()}
          title={
            theme === 'dark'
              ? lang === 'en'
                ? 'Switch to Light mode'
                : 'Chuyển sang chế độ Sáng'
              : lang === 'en'
              ? 'Switch to Dark mode'
              : 'Chuyển sang chế độ Tối'
          }
          aria-label={
            theme === 'dark'
              ? lang === 'en'
                ? 'Switch to Light mode'
                : 'Chuyển sang chế độ Sáng'
              : lang === 'en'
              ? 'Switch to Dark mode'
              : 'Chuyển sang chế độ Tối'
          }
          className="w-8 h-8 rounded-[9px] bg-white/75 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 grid place-items-center text-[#002e6d] dark:text-amber-400 hover:bg-blue-50/80 dark:hover:bg-slate-700/80 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Moon size={15} strokeWidth={2.1} /> : <Sun size={15} strokeWidth={2.1} />}
        </button>

        <button
          type="button"
          onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
          title={lang === 'vi' ? 'Chuyển sang Tiếng Anh' : 'Switch to Vietnamese'}
          className="h-8 px-2.5 rounded-[9px] bg-white/75 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-[#002e6d] dark:text-slate-200 font-extrabold text-[11px] hover:bg-blue-50/80 dark:hover:bg-slate-700/80 transition-colors cursor-pointer"
        >
          {lang === 'vi' ? 'VIE' : 'ENG'}
        </button>

        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setShowSettings(false);
              setShowNotifs((prev) => !prev);
            }}
            title={lang === 'en' ? 'Notifications' : 'Thông báo'}
            aria-label={lang === 'en' ? 'Notifications' : 'Thông báo'}
            aria-expanded={showNotifs}
            className={`w-8 h-8 rounded-[9px] border grid place-items-center transition-colors relative cursor-pointer ${
              showNotifs
                ? 'bg-blue-50 border-blue-300 text-[#002e6d] dark:bg-slate-800 dark:border-blue-500/40 dark:text-blue-300'
                : 'bg-white/75 border-slate-200/80 text-slate-600 hover:text-[#002e6d] hover:bg-blue-50/80 dark:bg-slate-800/80 dark:border-slate-700/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-700/80'
            }`}
          >
            <span className={!notificationsMuted && unread > 0 ? 'notif-bell' : undefined}>
              {notificationsMuted ? <BellOff size={15} className="text-slate-400" /> : <Bell size={15} />}
            </span>
            {(unread > 0 || Boolean(updateInfo)) && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-extrabold grid place-items-center ring-2 ring-white dark:ring-slate-900 leading-none">
                {unread > 99 ? '99+' : unread || '!'}
              </span>
            )}
          </button>
        </div>

        {/* Profile Avatar (Rightmost) */}
        <button
          ref={settingsBtnRef}
          type="button"
          onClick={() => {
            setShowNotifs(false);
            setShowSettings((prev) => !prev);
          }}
          aria-expanded={showSettings}
          title={`${staffName} · ${lang === 'en' ? 'Account & Settings' : 'Tài khoản & Cài đặt'}`}
          aria-label={`${staffName} · ${lang === 'en' ? 'Account & Settings' : 'Tài khoản & Cài đặt'}`}
          className="relative grid place-items-center shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002e6d] dark:focus-visible:ring-sky-400 ml-0.5"
        >
          <div className="relative">
            <div className="h-8 w-8 rounded-full overflow-hidden grid place-items-center bg-gradient-to-br from-blue-600 to-indigo-600 dark:from-emerald-500 dark:to-teal-600 text-white font-bold text-[11px] shadow-xs ring-2 ring-white/80 dark:ring-slate-800/80 shrink-0">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt={staffName} className="w-full h-full object-cover" />
              ) : (
                <span>{staffInitials}</span>
              )}
            </div>
            <span
              aria-hidden="true"
              className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
            />
            {updateInfo && (
              <span
                aria-label={lang === 'en' ? 'New software update available' : 'Có bản cập nhật mới'}
                className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"
              />
            )}
          </div>
        </button>
      </div>

      {/* Portal: Notification Popover */}
      {showNotifs &&
        createPortal(
          <div
            ref={notifPanelRef}
            style={(() => {
              const r = notifRef.current?.getBoundingClientRect();
              return r
                ? {
                    top: r.bottom + 8,
                    right: Math.max(12, window.innerWidth - r.right),
                  }
                : { top: 60, right: 16 };
            })()}
            className={`dropdown-liquid-glass fixed w-[min(360px,calc(100vw-24px))] rounded-[12px] z-[9999] overflow-hidden grid grid-rows-[auto_minmax(0,1fr)_auto] transition-[max-height] duration-300 ease-out animate-in fade-in zoom-in-95 duration-150 ${
              notifExpanded ? 'max-h-[calc(100dvh-84px)]' : 'max-h-[480px]'
            }`}
          >
            <div className="px-4 py-3 border-b border-gray-100 dark:border-slate-700/80 font-semibold text-gray-800 dark:text-gray-100 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <span className="text-xs font-semibold truncate">
                {lang === 'en' ? 'Notifications' : 'Thông báo'}
                {unread > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary dark:bg-blue-500/20 dark:text-blue-300">
                    {unread}
                  </span>
                )}
              </span>
              <div className="grid grid-flow-col auto-cols-max items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setNotifDensity((prev) => (prev === 'compact' ? 'detailed' : 'compact'))
                  }
                  title={
                    lang === 'en'
                      ? notifDensity === 'compact'
                        ? 'Switch to Detailed view'
                        : 'Switch to Compact view'
                      : notifDensity === 'compact'
                        ? 'Chuyển sang chế độ Chi tiết'
                        : 'Chuyển sang chế độ Thu gọn'
                  }
                  className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-semibold bg-slate-100/90 hover:bg-blue-50 text-slate-600 hover:text-[#002e6d] dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/70 transition-colors cursor-pointer"
                >
                  <Rows3 size={12} />
                  <span>
                    {lang === 'en'
                      ? notifDensity === 'compact'
                        ? 'View: Compact'
                        : 'View: Detailed'
                      : notifDensity === 'compact'
                        ? 'Hiển thị: Thu gọn'
                        : 'Hiển thị: Chi tiết'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={markingRead || !unread}
                  title={lang === 'en' ? 'Mark all as read' : 'Đã đọc tất cả'}
                  aria-label={lang === 'en' ? 'Mark all as read' : 'Đã đọc tất cả'}
                  className="p-1.5 rounded-[6px] text-primary hover:bg-primary/10 dark:text-blue-400 dark:hover:bg-slate-700/60 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                  onClick={() => void markAllNotificationsRead()}
                >
                  <Check size={16} strokeWidth={2.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNotifs(false)}
                  title={lang === 'en' ? 'Close' : 'Đóng'}
                  aria-label={lang === 'en' ? 'Close' : 'Đóng'}
                  className="p-1.5 rounded-[6px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <div
              className={`overflow-y-auto transition-[max-height] duration-300 ease-out ${
                notifExpanded ? 'max-h-[calc(100dvh-190px)]' : 'max-h-[380px]'
              }`}
            >
              <PushNotificationSettings hideWhenEnabled />
              {updateInfo && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setShowNotifs(false);
                    navigate('/software-update');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setShowNotifs(false);
                      navigate('/software-update');
                    }
                  }}
                  className="m-3 p-3 rounded-[8px] bg-gradient-to-r from-blue-500/12 via-cyan-500/10 to-emerald-500/10 border border-blue-500/30 grid grid-cols-[auto_1fr_auto] items-center gap-2.5 cursor-pointer hover:border-blue-500/60 transition-all shadow-xs"
                >
                  <span className="w-8 h-8 rounded-[8px] bg-blue-500/20 text-blue-600 dark:text-cyan-400 grid place-items-center shrink-0">
                    <Sparkles size={16} className="animate-pulse" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                      {updateInfo.title || (lang === 'en' ? 'New update available' : 'Có bản cập nhật mới')}
                    </p>
                    <p className="text-[11px] text-gray-500 dark:text-slate-400 truncate">
                      {lang === 'en' ? 'Open Software Update to install' : 'Mở Software Update để cập nhật'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowNotifs(false);
                      navigate('/software-update');
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white rounded-[6px] shrink-0 shadow-xs inline-grid grid-flow-col auto-cols-max items-center gap-1 transition-colors cursor-pointer"
                  >
                    <RefreshCw size={11} />
                    <span>{lang === 'en' ? 'Open' : 'Xem'}</span>
                  </button>
                </div>
              )}
              {notifications.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">
                  {lang === 'en' ? 'No notifications yet.' : 'Chưa có thông báo.'}
                </p>
              ) : (
                notifications.map((notification: NotificationItem) => {
                  const detail = formatNotificationDetail(notification, notifLookups, lang);
                  const isCompact = notifDensity === 'compact';
                  return (
                    <div
                      key={notification.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => void openNotification(notification)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void openNotification(notification);
                      }}
                      style={toneStyle(notification)}
                      className={`notif-row group grid grid-cols-[auto_minmax(0,1fr)_auto] w-full cursor-pointer items-start transition-colors hover:bg-gray-50 dark:hover:bg-slate-700/50 ${
                        isCompact ? 'gap-2.5 px-3.5 py-2' : 'gap-3 px-4 py-3'
                      } text-left`}
                    >
                      <div className={isCompact ? 'scale-90 origin-top-left' : ''}>
                        <NotificationIcon
                          dim={notification.is_read}
                          message={notification.message}
                          metadata={notification.metadata}
                        />
                      </div>
                      <span className="min-w-0">
                        <span className="grid grid-flow-col auto-cols-max items-center justify-start gap-2 max-w-full">
                          <b className="truncate text-xs font-semibold text-gray-900 dark:text-gray-100">
                            {detail.smartTitle}
                          </b>
                          {!isCompact && (
                            <span className="notif-chip rounded-full px-1.5 py-px text-[10px] font-semibold">
                              {TONES[toneOf(notification)].label}
                            </span>
                          )}
                        </span>
                        <span
                          className={`notif-msg mt-0.5 block text-xs leading-4 ${
                            isCompact ? 'truncate' : ''
                          }`}
                        >
                          <PicText message={notification.message} metadata={notification.metadata} />
                        </span>
                        {!isCompact && <NotificationDetailMeta detail={detail} />}
                        <time
                          className={`${isCompact ? 'mt-0.5' : 'mt-1'} block text-[10px] text-gray-400 dark:text-slate-500`}
                          dateTime={notification.created_at}
                        >
                          {formatNotificationTimestamp(notification.created_at, lang)}
                        </time>
                      </span>
                      {!notification.is_read && (
                        <button
                          type="button"
                          aria-label={lang === 'en' ? 'Mark as read' : 'Đánh dấu đã đọc'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void markNotificationsRead([notification.id]).catch(() =>
                              toast.error('Chưa đồng bộ trạng thái đã đọc.')
                            );
                          }}
                          className="notif-x notif-x-static"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <div className="border-t border-gray-100 dark:border-slate-700/80 px-3 py-2 bg-slate-50/70 dark:bg-slate-900/40">
              <button
                type="button"
                onClick={() => setNotifExpanded((prev) => !prev)}
                className="w-full inline-grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 py-1 rounded-[7px] text-xs font-semibold text-[#002e6d] dark:text-sky-300 hover:bg-blue-50/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                <span>
                  {notifExpanded
                    ? lang === 'en'
                      ? 'Show less'
                      : 'Thu gọn'
                    : lang === 'en'
                      ? 'See more'
                      : 'Xem thêm'}
                </span>
                {notifExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Portal: User Profile Actions Popup */}
      {showSettings &&
        createPortal(
          <div
            ref={settingsPanelRef}
            style={(() => {
              const baseStyle: React.CSSProperties = {
                maxHeight: 'calc(100vh - 72px)',
                overflowY: 'auto',
              };
              const r = settingsBtnRef.current?.getBoundingClientRect();
              if (!r) return { ...baseStyle, top: 64, right: 16 };
              return {
                ...baseStyle,
                top: r.bottom + 8,
                left: Math.min(r.right - 240, window.innerWidth - 252),
              };
            })()}
            className="dropdown-liquid-glass fixed z-[9999] w-[240px] p-2 rounded-[12px] bg-white dark:bg-[#0a192f] border border-gray-200 dark:border-slate-700 shadow-2xl animate-in fade-in zoom-in-95 duration-150 grid grid-cols-1 gap-1 pointer-events-auto"
          >
            {/* Header User Info */}
            <div className="grid grid-cols-[auto_1fr] items-center gap-2.5 p-2 rounded-[8px] bg-slate-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-700/50">
              <button
                type="button"
                onClick={() => avatarFileInputRef.current?.click()}
                disabled={isUploadingAvatar}
                title={lang === 'en' ? 'Click to change avatar' : 'Bấm để đổi ảnh đại diện'}
                aria-label={lang === 'en' ? 'Click to change avatar' : 'Bấm để đổi ảnh đại diện'}
                className="relative group/avt h-9 w-9 shrink-0 rounded-full grid place-items-center cursor-pointer disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002e6d] dark:focus-visible:ring-sky-400"
              >
                <div className="h-9 w-9 rounded-full overflow-hidden grid place-items-center bg-gradient-to-br from-blue-600 to-indigo-600 dark:from-emerald-500 dark:to-teal-600 text-white font-bold text-xs shadow-xs ring-2 ring-white/80 dark:ring-slate-800/80">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt={staffName} className="w-full h-full object-cover" />
                  ) : (
                    <span>{staffInitials}</span>
                  )}
                </div>
                <div
                  className={`absolute inset-0 rounded-full bg-black/45 transition-opacity grid place-items-center ${
                    isUploadingAvatar
                      ? 'opacity-100'
                      : 'opacity-0 group-hover/avt:opacity-100 group-focus-visible/avt:opacity-100'
                  }`}
                >
                  {isUploadingAvatar ? (
                    <div className="h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Pencil size={13} className="text-white" />
                  )}
                </div>
                {!isUploadingAvatar && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 shadow-xs grid place-items-center text-[#002e6d] dark:text-sky-400"
                  >
                    <Pencil size={9} strokeWidth={2.2} />
                  </span>
                )}
              </button>
              <div className="grid grid-cols-1 min-w-0">
                <span className="font-bold text-xs text-[#002e6d] dark:text-white truncate">{staffName}</span>
                <span className="text-[10px] text-gray-400 truncate">
                  {profile?.email || staffPositionLabel || 'User'}
                </span>
              </div>
            </div>

            {activeSettingsGroup === null ? (
              <>
                <div className="px-1.5 pt-0.5 pb-1 border-b border-gray-100 dark:border-slate-800 text-[11px] font-bold text-slate-900 dark:text-white">
                  {lang === 'en' ? 'Settings' : 'Cài đặt'}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup('system')}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <SlidersHorizontal size={15} className="text-[#002e6d] dark:text-sky-400" />
                  <span>System</span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup('liquid')}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  <Sparkles size={15} className="text-sky-500 dark:text-cyan-400" />
                  <span>Liquid Glass</span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup('personal')}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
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

                <div className="border-t border-gray-100 dark:border-slate-800 pt-1 mt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettings(false);
                      useAuthStore.getState().signOut();
                    }}
                    className="w-full text-left p-2 rounded-[8px] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold text-rose-600 dark:text-rose-400 grid grid-cols-[auto_1fr] items-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut size={15} />
                    <span>{lang === 'en' ? 'Sign out' : 'Đăng xuất'}</span>
                  </button>
                </div>
              </>
            ) : activeSettingsGroup === 'system' ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup(null)}
                  className="w-full text-left px-1.5 pb-1.5 border-b border-gray-100 dark:border-slate-800 grid grid-cols-[auto_1fr] items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white hover:text-[#002e6d] dark:hover:text-sky-300 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>System</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={!notificationsMuted}
                  onClick={() => toggleNotificationsMuted()}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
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
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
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
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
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
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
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
                  className="w-full text-left px-1.5 pb-1.5 border-b border-gray-100 dark:border-slate-800 grid grid-cols-[auto_1fr] items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white hover:text-[#002e6d] dark:hover:text-sky-300 cursor-pointer"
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

                {/* 1. Opacity */}
                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Opacity' : 'Độ trong / Đục'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {Math.round(liquidGlass.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={96}
                    step={1}
                    value={Math.round(liquidGlass.opacity * 100)}
                    onChange={(e) => setLiquidGlass({ opacity: Number(e.target.value) / 100 })}
                    className="w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                {/* 2. Blur Amount */}
                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Blur Amount' : 'Độ mờ kính'}</span>
                    <span className="tabular-nums text-[10.5px] font-bold text-[#002e6d] dark:text-sky-300">
                      {liquidGlass.blur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={1}
                    value={liquidGlass.blur}
                    onChange={(e) => setLiquidGlass({ blur: Number(e.target.value) })}
                    className="w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                {/* 3. Saturation */}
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
                    value={liquidGlass.saturation}
                    onChange={(e) => setLiquidGlass({ saturation: Number(e.target.value) })}
                    className="w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>

                {/* 4. Specular Rim */}
                <label className="grid gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                    <span>{lang === 'en' ? 'Specular Rim' : 'Viền kính sáng'}</span>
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
                    className="w-full accent-[#002e6d] dark:accent-sky-400 cursor-pointer h-1.5"
                  />
                </label>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSettingsGroup(null)}
                  className="w-full text-left px-1.5 pb-1.5 border-b border-gray-100 dark:border-slate-800 grid grid-cols-[auto_1fr] items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white hover:text-[#002e6d] dark:hover:text-sky-300 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Personal</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowSettings(false);
                    navigate(cloudflareProfile ? '/home?action=edit-profile' : '/home?action=change-password');
                  }}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                >
                  {cloudflareProfile ? <User size={15} className="text-[#002e6d] dark:text-amber-400" /> : <KeyRound size={15} className="text-[#002e6d] dark:text-amber-400" />}
                  <span>{cloudflareProfile ? t('profile.editProfile') : lang === 'en' ? 'Change Password' : 'Đổi mật khẩu'}</span>
                  <ChevronRight size={14} className="text-gray-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowSettings(false);
                    navigate('/software-update');
                  }}
                  className="w-full text-left p-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-[#0f1e36] text-xs font-semibold text-gray-800 dark:text-slate-200 grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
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

      <input
        ref={avatarFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAvatarChange}
      />

      {cropImageSrc && (
        <CropModal
          imageSrc={cropImageSrc}
          onClose={() => setCropImageSrc(null)}
          onCropComplete={handleCropSubmit}
        />
      )}
    </header>
  );
};
