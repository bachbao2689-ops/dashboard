import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  Pin,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  CheckSquare,
  Layers,
  Sparkles,
} from '../common/icons';
import { useTranslation } from '../../i18n/translations';
import { useAuthStore } from '../../store/authStore';
import { useRecentItemsStore } from '../../store/recentItemsStore';
import { useSidebarPinStore } from '../../store/sidebarPinStore';
import { useTasks } from '../../hooks/useTasks';
import { cn } from '../common/KpiCard';

export interface MobileHomeHubItem {
  id: string;
  title: string;
  type: 'project' | 'campaign' | 'task' | 'subtask';
  dept?: string;
  updatedAt?: string;
  isPinned?: boolean;
  url?: string;
}

export interface MobileHomeHubProps {
  onNavigateProfile?: () => void;
  onOpenSearch?: () => void;
  onCreateTask?: () => void;
  onCreateProject?: () => void;
  onOpenNotifications?: () => void;
  recentItems?: MobileHomeHubItem[];
  pinnedItems?: MobileHomeHubItem[];
}

export const MobileHomeHub: React.FC<MobileHomeHubProps> = ({
  onOpenSearch: _onOpenSearch,
  onCreateTask: _onCreateTask,
  onCreateProject: _onCreateProject,
  recentItems,
  pinnedItems
}) => {
  const { lang } = useTranslation();
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const isEn = lang === 'en';

  // Live Tasks and Pins (Feedback #2: real data per staff account)
  const { tasks = [] } = useTasks();
  const pinnedTaskIds = useSidebarPinStore((s) => s.pinnedIds);
  const pinnedEntities = useSidebarPinStore((s) => s.pinnedEntities);
  const storeRecents = useRecentItemsStore((s) => s.items);

  // States
  const [recentsOpen, setRecentsOpen] = useState(true);
  const [pinnedOpen, setPinnedOpen] = useState(true);

  // Desktop guard: Immediately redirect to desktop destination if viewport >= 1280
  useEffect(() => {
    const checkViewport = () => {
      if (typeof window !== 'undefined' && window.innerWidth >= 1280) {
        navigate('/home', { replace: true });
      }
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, [profile, navigate]);

  // Dynamic Recent Items: 100% real data from storeRecents (Feedback #2)
  const displayRecents: MobileHomeHubItem[] = (recentItems && recentItems.length > 0)
    ? recentItems.slice(0, 10)
    : storeRecents.slice(0, 10).map((r) => ({
        id: r.id,
        title: r.title,
        type: r.kind,
        dept: r.parentName,
        url: r.path,
      }));

  // Dynamic Pinned Items: 100% real data from pinnedTasks + pinnedEntities (Feedback #2)
  const realPinnedTasks: MobileHomeHubItem[] = pinnedTaskIds.map((taskId) => {
    const t = tasks.find((item) => String(item.id) === String(taskId));
    return t ? {
      id: String(t.id),
      title: t.title,
      type: 'task' as const,
      dept: t.department_id ? String(t.department_id) : undefined,
      url: `/tasks?task=${t.id}`,
      isPinned: true,
    } : null;
  }).filter(Boolean) as MobileHomeHubItem[];

  const realPinnedEntities: MobileHomeHubItem[] = pinnedEntities.map((e) => ({
    id: String(e.id),
    title: e.name,
    type: e.kind as 'project' | 'campaign',
    url: `/projects?${e.kind}=${e.id}`,
    isPinned: true,
  }));

  const displayPinned: MobileHomeHubItem[] = (pinnedItems && pinnedItems.length > 0)
    ? pinnedItems
    : [...realPinnedEntities, ...realPinnedTasks];

  const handleItemClick = (item: MobileHomeHubItem) => {
    if (item.url) {
      navigate(item.url);
      return;
    }
    if (item.type === 'project' || item.type === 'campaign') {
      navigate(`/projects?id=${item.id}`);
    } else {
      navigate(`/tasks?task=${item.id}`);
    }
  };

  const getItemIcon = (type: MobileHomeHubItem['type']) => {
    switch (type) {
      case 'project':
        return <FolderKanban size={15} className="text-blue-600 dark:text-sky-400" />;
      case 'campaign':
        return <Layers size={15} className="text-amber-600 dark:text-amber-400" />;
      case 'task':
        return <CheckSquare size={15} className="text-emerald-600 dark:text-emerald-400" />;
      case 'subtask':
        return <CheckSquare size={15} className="text-purple-600 dark:text-purple-400" />;
      default:
        return <Sparkles size={15} className="text-slate-500" />;
    }
  };

  const getItemTypeBadge = (type: MobileHomeHubItem['type']) => {
    switch (type) {
      case 'project':
        return isEn ? 'Project' : 'Dự án';
      case 'campaign':
        return isEn ? 'Campaign' : 'Chiến dịch';
      case 'task':
        return isEn ? 'Task' : 'Đầu việc';
      case 'subtask':
        return isEn ? 'Subtask' : 'Đầu việc con';
      default:
        return '';
    }
  };

  return (
    <div className="xl:hidden min-h-screen bg-transparent text-slate-800 dark:text-slate-100 pb-[calc(96px+env(safe-area-inset-bottom,0px))]">
      {/* BODY CONTENT (Recents & Favorites/Pins) */}
      <main className="px-3.5 pt-0 pb-4 space-y-4 max-w-lg mx-auto">
        {/* SECTION 1: Recents (Gần đây - 100% Real Tracking) */}
        <section className="space-y-2">
          <button
            type="button"
            onClick={() => setRecentsOpen(!recentsOpen)}
            className="w-full grid grid-cols-[auto_1fr_auto] items-center gap-2 px-3 py-2 rounded-[8px] bg-white dark:bg-[#0a192f] border border-gray-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#0f1e36] transition-colors cursor-pointer shadow-2xs"
          >
            <Clock size={15} className="text-[#002e6d] dark:text-sky-400 shrink-0" />
            <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 justify-start text-left">
              <span className="font-bold text-xs uppercase tracking-wider text-gray-700 dark:text-slate-200">
                {isEn ? 'Recents' : 'Gần đây'}
              </span>
              <span className="text-[11px] text-gray-400 font-medium">({displayRecents.length})</span>
            </div>
            <ChevronDown
              size={15}
              className={cn('text-gray-400 transition-transform duration-200', !recentsOpen && '-rotate-90')}
            />
          </button>

          {recentsOpen && (
            <div className="grid grid-cols-1 gap-2 pt-0.5">
              {displayRecents.length === 0 ? (
                <div className="p-4 text-center rounded-[8px] bg-white dark:bg-[#0a192f] border border-dashed border-gray-300 dark:border-slate-700 text-xs text-slate-400">
                  <Clock size={16} className="mx-auto mb-1 text-slate-400 opacity-60" />
                  <span>{isEn ? 'No recent items yet. Tasks or projects you open will appear here.' : 'Chưa có hoạt động gần đây. Các công việc hoặc dự án bạn xem sẽ xuất hiện tại đây.'}</span>
                </div>
              ) : (
                displayRecents.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleItemClick(item)}
                    className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 p-2.5 rounded-[8px] bg-white dark:bg-[#0a192f] border border-gray-200/80 dark:border-slate-800 shadow-2xs hover:border-[#002e6d]/40 dark:hover:border-sky-500/40 hover:bg-blue-50/20 dark:hover:bg-[#0f1e36] transition-all cursor-pointer active:scale-[0.99]"
                  >
                    <div className="w-8 h-8 rounded-[6px] bg-slate-100 dark:bg-slate-800/80 grid place-items-center shrink-0">
                      {getItemIcon(item.type)}
                    </div>

                    <div className="grid grid-cols-1 min-w-0 text-left">
                      <span className="font-semibold text-xs text-gray-900 dark:text-white truncate">
                        {item.title}
                      </span>
                      <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 mt-0.5">
                        <span className="px-1.5 py-0.2 rounded-[6px] text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {getItemTypeBadge(item.type)}
                        </span>
                        {item.dept && (
                          <span className="text-[10px] text-slate-400 truncate">
                            • {item.dept}
                          </span>
                        )}
                      </div>
                    </div>

                    <ChevronRight size={15} className="text-slate-400 shrink-0" />
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        {/* SECTION 2: Đã ghim (Favorites / Pins - 100% Real Tracking) */}
        <section className="space-y-2">
          <button
            type="button"
            onClick={() => setPinnedOpen(!pinnedOpen)}
            className="w-full grid grid-cols-[auto_1fr_auto] items-center gap-2 px-3 py-2 rounded-[8px] bg-white dark:bg-[#0a192f] border border-gray-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#0f1e36] transition-colors cursor-pointer shadow-2xs"
          >
            <Pin size={15} className="text-amber-500 fill-amber-500/30 shrink-0" />
            <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 justify-start text-left">
              <span className="font-bold text-xs uppercase tracking-wider text-gray-700 dark:text-slate-200">
                {isEn ? 'Favorites & Pins' : 'Đã ghim'}
              </span>
              <span className="text-[11px] text-gray-400 font-medium">({displayPinned.length})</span>
            </div>
            <ChevronDown
              size={15}
              className={cn('text-gray-400 transition-transform duration-200', !pinnedOpen && '-rotate-90')}
            />
          </button>

          {pinnedOpen && (
            <div className="grid grid-cols-1 gap-2 pt-0.5">
              {displayPinned.length === 0 ? (
                <div className="p-4 text-center rounded-[8px] bg-white dark:bg-[#0a192f] border border-dashed border-gray-300 dark:border-slate-700 text-xs text-slate-400">
                  <Pin size={16} className="mx-auto mb-1 text-slate-400 opacity-60" />
                  <span>{isEn ? 'No pinned items yet. Pin a task or project to access it quickly.' : 'Chưa có mục nào được ghim. Hãy ghim công việc hoặc dự án để truy cập nhanh.'}</span>
                </div>
              ) : (
                displayPinned.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleItemClick(item)}
                    className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 p-2.5 rounded-[8px] bg-white dark:bg-[#0a192f] border border-gray-200/80 dark:border-slate-800 shadow-2xs hover:border-amber-400/50 dark:hover:border-amber-500/40 hover:bg-amber-50/20 dark:hover:bg-[#0f1e36] transition-all cursor-pointer active:scale-[0.99]"
                  >
                    <div className="w-8 h-8 rounded-[6px] bg-amber-50 dark:bg-amber-950/40 grid place-items-center shrink-0">
                      <Pin size={14} className="text-amber-600 dark:text-amber-400 fill-amber-500/20" />
                    </div>

                    <div className="grid grid-cols-1 min-w-0 text-left">
                      <span className="font-semibold text-xs text-gray-900 dark:text-white truncate">
                        {item.title}
                      </span>
                      <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 mt-0.5">
                        <span className="px-1.5 py-0.2 rounded-[6px] text-[10px] font-semibold bg-amber-100/70 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                          {getItemTypeBadge(item.type)}
                        </span>
                        {item.dept && (
                          <span className="text-[10px] text-slate-400 truncate">
                            • {item.dept}
                          </span>
                        )}
                      </div>
                    </div>

                    <ChevronRight size={15} className="text-slate-400 shrink-0" />
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default MobileHomeHub;
