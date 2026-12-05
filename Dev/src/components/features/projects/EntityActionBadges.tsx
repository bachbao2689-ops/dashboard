import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Edit3, Settings, History, Lock, EyeOff, Trash2 } from '../../common/icons';
import { FilterPopover } from '../../common/filters/FilterPopover';
import { useTranslation } from '../../../i18n/translations';
import { getStatusLabel, getStatusBadgeVisual, getStatusTextClass } from '../../../utils/statusTheme';
import { priorityClass } from './projectPresentation';
import { TaskActivityLogPopover } from '../tasks/TaskActivityLogPopover';
import { StylizedPinIcon } from '../../common/StylizedPinIcon';
import { useSidebarPinStore } from '../../../store/sidebarPinStore';
import { useAuthStore } from '../../../store/authStore';
import { taskKey } from '../../../lib/taskTracking';
import { canCloseOrCancelTask, isRestrictedClosingStatus } from '../../../lib/roleScope';

export interface StatusOption {
  value: string;
  label: string;
  dotClass: string;
}

interface EntityActionBadgesProps {
  priority: string;
  status: string;
  onPriorityChange?: (newPriority: string) => unknown;
  onStatusChange?: (newStatus: string) => unknown;
  onEdit?: () => void;
  onHide?: () => void;
  onDelete?: () => void;
  canManage?: boolean;
  statusOptions?: StatusOption[];
  children?: React.ReactNode;
  entityType?: 'project' | 'campaign' | 'task' | 'project_subtask' | 'campaign_subtask' | string;
  entityId?: string | number | null;
  entityName?: string | null;
  workspaceId?: string;
  hideStatus?: boolean;
  allowClosingOverride?: boolean;
  qaOnly?: boolean;
}

export const EntityActionBadges: React.FC<EntityActionBadgesProps> = ({
  priority,
  status,
  onPriorityChange,
  onStatusChange,
  onEdit,
  onHide,
  onDelete,
  canManage = true,
  statusOptions: statusOptionsProp,
  children,
  entityType,
  entityId,
  entityName,
  workspaceId,
  hideStatus = false,
  allowClosingOverride = false,
  qaOnly = false,
}) => {
  const { lang, t } = useTranslation();
  const isEn = lang === 'en';

  const [priorityOpen, setPriorityOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const priorityAnchorRef = useRef<HTMLDivElement>(null);
  const priorityPanelRef = useRef<HTMLDivElement>(null);
  const statusAnchorRef = useRef<HTMLDivElement>(null);
  const statusPanelRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);

  const profile = useAuthStore(s => s.profile);
  const profileId = profile?.id;
  const canOperateClosing = canCloseOrCancelTask(profile, { isPhasePic: allowClosingOverride });
  const syncOwner = useSidebarPinStore(s => s.syncOwner);
  const pinnedIds = useSidebarPinStore(s => s.pinnedIds);
  const pinnedEntities = useSidebarPinStore(s => s.pinnedEntities);
  const togglePin = useSidebarPinStore(s => s.togglePin);
  const toggleEntityPin = useSidebarPinStore(s => s.toggleEntityPin);

  useEffect(() => {
    syncOwner(profileId);
  }, [profileId, syncOwner]);

  const isPinned = React.useMemo(() => {
    if (!entityId || !entityType) return false;
    if (entityType === 'project' || entityType === 'campaign') {
      return pinnedEntities.some(e => e.kind === entityType && String(e.id) === String(entityId));
    }
    const pk = taskKey(entityType, String(entityId));
    return Boolean(pk && pinnedIds.includes(String(pk)));
  }, [entityId, entityType, pinnedEntities, pinnedIds]);

  const handleTogglePin = () => {
    if (!entityId || !entityType) return;
    if (entityType === 'project' || entityType === 'campaign') {
      toggleEntityPin({ kind: entityType as any, id: String(entityId), name: entityName || String(entityId) }, profileId);
    } else {
      togglePin(taskKey(entityType, String(entityId)), profileId);
    }
  };

  const currentPriority = (priority || 'medium').toLowerCase();
  const currentStatus = (status || 'planning').toLowerCase();

  const priorityOptions = [
    { value: 'urgent', label: isEn ? 'Urgent' : 'Khẩn cấp', dotClass: 'bg-rose-500' },
    { value: 'high', label: isEn ? 'High' : 'Cao', dotClass: 'bg-red-500' },
    { value: 'medium', label: isEn ? 'Medium' : 'Trung bình', dotClass: 'bg-amber-500' },
    { value: 'low', label: isEn ? 'Low' : 'Thấp', dotClass: 'bg-slate-500' },
  ];

  const defaultStatusOptions: StatusOption[] = [
    { value: 'draft', label: isEn ? 'Draft / To-do' : 'Bản nháp', dotClass: 'bg-slate-400' },
    { value: 'planning', label: isEn ? 'Planning' : 'Lên kế hoạch', dotClass: 'bg-purple-500' },
    { value: 'active', label: isEn ? 'In Progress' : 'Đang thực hiện', dotClass: 'bg-sky-500' },
    { value: 'pending_approval', label: isEn ? 'Pending Approval' : 'Chờ duyệt', dotClass: 'bg-amber-500' },
    { value: 'on_hold', label: isEn ? 'On Hold' : 'Tạm dừng', dotClass: 'bg-amber-500' },
    { value: 'completed', label: isEn ? 'Completed' : 'Hoàn thành', dotClass: 'bg-emerald-500' },
  ];
  const statusOptions = statusOptionsProp || defaultStatusOptions;

  const currentPriorityOpt = priorityOptions.find((p) => p.value === currentPriority) || {
    value: currentPriority,
    label: t(`common.${currentPriority}` as any) || currentPriority,
    dotClass: 'bg-amber-500',
  };

  const currentStatusLabel = getStatusLabel(currentStatus, lang);
  const statusVisual = getStatusBadgeVisual(currentStatus);
  const isStatusLockedForStaff = !canOperateClosing && isRestrictedClosingStatus(currentStatus);
  const canChangeStatus = canManage && Boolean(onStatusChange) && !isStatusLockedForStaff;
  const restrictedTooltip = isEn
    ? 'Only Admin / Manager / Leader / Phase PIC can set Completed or Canceled'
    : 'Chỉ Admin / Manager / Leader / PIC Phase mới được thao tác trạng thái này';

  return (
    <div
      ref={containerRef}
      className="relative grid grid-cols-[1fr_auto] items-start sm:items-center gap-2 w-full"
    >
      <div className="grid grid-flow-row sm:grid-flow-col auto-cols-max items-start sm:items-center gap-1.5 sm:gap-2 min-w-0">
        <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 sm:gap-2">
      {/* 1. Priority Dropdown Button */}
      <div className="relative inline-block" ref={priorityAnchorRef}>
        <button
          type="button"
          disabled={!canManage || !onPriorityChange}
          onClick={() => {
            setStatusOpen(false);
            setSettingsOpen(false);
            setPriorityOpen((v) => !v);
          }}
          className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-semibold capitalize transition-all ${priorityClass(
            currentPriority,
          )} ${
            canManage && onPriorityChange
              ? 'cursor-pointer hover:shadow-xs hover:border-black/10 dark:hover:border-white/10'
              : 'cursor-default'
          }`}
          aria-expanded={priorityOpen}
          aria-haspopup="listbox"
          title={isEn ? 'Change priority' : 'Đổi mức ưu tiên'}
        >
          <span>{currentPriorityOpt.label}</span>
          {canManage && onPriorityChange && (
            <ChevronDown
              size={12}
              className={`transition-transform duration-200 ${priorityOpen ? 'rotate-180' : ''}`}
            />
          )}
        </button>

        {priorityOpen && (
          <FilterPopover
            anchorRef={priorityAnchorRef}
            panelRef={priorityPanelRef}
            align="left"
            onClose={() => setPriorityOpen(false)}
            className="w-36 p-1 grid gap-0.5"
            role="listbox"
          >
            {priorityOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setPriorityOpen(false);
                  if (opt.value !== currentPriority) {
                    onPriorityChange?.(opt.value);
                  }
                }}
                className={`w-full text-left px-3 py-1.5 rounded-[7px] text-xs font-medium border border-transparent grid grid-cols-[minmax(0,1fr)] items-center transition-colors ${
                  currentPriority === opt.value
                    ? 'bg-primary/10 text-primary dark:text-blue-300 dark:bg-blue-950/40 font-bold'
                    : 'text-gray-700 dark:text-gray-200 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30'
                }`}
              >
                <span className="truncate">{opt.label}</span>
              </button>
            ))}
          </FilterPopover>
        )}
      </div>

      {/* 2. Status Dropdown Button */}
      {!hideStatus && (
        <div className="relative inline-block" ref={statusAnchorRef}>
          <button
            type="button"
            disabled={!canChangeStatus}
            onClick={() => {
              if (!canChangeStatus) return;
              setPriorityOpen(false);
              setSettingsOpen(false);
              setStatusOpen((v) => !v);
            }}
            className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-semibold border transition-all ${statusVisual.badgeClass} ${
              canChangeStatus
                ? 'cursor-pointer hover:shadow-xs hover:border-black/10 dark:hover:border-white/10'
                : isStatusLockedForStaff
                ? 'cursor-not-allowed opacity-85'
                : 'cursor-default'
            }`}
            aria-expanded={statusOpen}
            aria-haspopup="listbox"
            title={isStatusLockedForStaff ? restrictedTooltip : (isEn ? 'Change status' : 'Đổi trạng thái')}
          >
            <span>{currentStatusLabel}</span>
            {canChangeStatus && (
              <ChevronDown
                size={12}
                className={`transition-transform duration-200 ${statusOpen ? 'rotate-180' : ''}`}
              />
            )}
          </button>

          {statusOpen && (
            <FilterPopover
              anchorRef={statusAnchorRef}
              panelRef={statusPanelRef}
              align="left"
              onClose={() => setStatusOpen(false)}
              className="w-44 p-1 grid gap-0.5"
              role="listbox"
            >
              {statusOptions.map((opt) => {
                const isSelected =
                  currentStatus === opt.value ||
                  (opt.value === 'draft' && (currentStatus === 'todo' || currentStatus === 'not_started' || currentStatus === 'chưa bắt đầu')) ||
                  (opt.value === 'active' && (currentStatus === 'in_progress' || currentStatus === 'doing')) ||
                  (opt.value === 'planning' && (currentStatus === 'planned' || currentStatus === 'backlog')) ||
                  (opt.value === 'pending_approval' && (currentStatus === 'in_qa' || currentStatus === 'in_review' || currentStatus === 'review' || currentStatus === 'pending-approval' || currentStatus === 'chờ duyệt')) ||
                  (opt.value === 'on_hold' && (currentStatus === 'paused' || currentStatus === 'on-hold')) ||
                  (opt.value === 'completed' && (currentStatus === 'done' || currentStatus === 'complete'));
                const isRestrictedOpt = qaOnly ? opt.value !== 'pending_approval' : (!canOperateClosing && isRestrictedClosingStatus(opt.value));
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isRestrictedOpt}
                    title={isRestrictedOpt ? restrictedTooltip : undefined}
                    onClick={() => {
                      if (isRestrictedOpt) return;
                      setStatusOpen(false);
                      if (!isSelected) {
                        onStatusChange?.(opt.value);
                      }
                    }}
                    className={`w-full text-left px-3 py-1.5 rounded-[7px] text-xs font-medium border border-transparent grid grid-cols-[1fr_auto] items-center gap-2 transition-colors ${
                      isRestrictedOpt
                        ? 'opacity-45 cursor-not-allowed text-gray-500 dark:text-slate-400'
                        : `cursor-pointer ${
                            isSelected
                              ? 'bg-primary/10 text-primary dark:text-blue-300 dark:bg-blue-950/40 font-bold'
                              : 'text-gray-700 dark:text-gray-200 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30'
                          }`
                    }`}
                  >
                    <span className={`truncate ${getStatusTextClass(opt.value)}`}>{opt.label}</span>
                    {isRestrictedOpt ? <Lock size={11} className="text-gray-400 justify-self-end" /> : <span className="w-3" />}
                  </button>
                );
              })}
            </FilterPopover>
          )}
        </div>
      )}
      </div>

      {/* Children (e.g. Department badge or SL badge) */}
      {children && (
        <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0 max-w-full">
          {children}
        </div>
      )}
    </div>

      {/* 2. Action Setting Button on the far right */}
      {((canManage && onEdit) || (entityType && entityId)) && (
        <div className="justify-self-end grid grid-flow-col auto-cols-max items-center gap-1.5">
          {/* Setting Button (Gear) - Borderless */}
          <div className="relative inline-block" ref={settingsRef}>
            <button
              type="button"
              onClick={() => {
                setPriorityOpen(false);
                setStatusOpen(false);
                setSettingsOpen(v => !v);
              }}
              className={`w-7 h-7 rounded-[6px] border border-transparent transition-colors grid place-items-center cursor-pointer ${
                settingsOpen
                  ? 'text-primary bg-primary/10'
                  : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800'
              }`}
              title={isEn ? 'Settings & options' : 'Cài đặt & Tùy chọn'}
              aria-label={isEn ? 'Settings & options' : 'Cài đặt & Tùy chọn'}
              aria-expanded={settingsOpen}
            >
              <Settings size={14} />
            </button>

            {settingsOpen && (
              <FilterPopover
                anchorRef={settingsRef}
                panelRef={settingsPanelRef}
                align="right"
                onClose={() => setSettingsOpen(false)}
                className="w-48 p-1 grid gap-0.5"
                role="menu"
              >
                {canManage && onEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onEdit();
                    }}
                    className="w-full text-left px-3 py-2 rounded-[7px] border border-transparent text-xs font-medium grid grid-flow-col auto-cols-max items-center gap-2 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors text-gray-700 dark:text-gray-200 cursor-pointer"
                  >
                    <Edit3 size={14} className="text-gray-500 dark:text-gray-400" />
                    <span>{isEn ? 'Edit details' : 'Chỉnh sửa'}</span>
                  </button>
                )}

                {entityType && entityId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      setIsLogOpen(true);
                    }}
                    className="w-full text-left px-3 py-2 rounded-[7px] border border-transparent text-xs font-medium grid grid-flow-col auto-cols-max items-center gap-2 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors text-gray-700 dark:text-gray-200 cursor-pointer"
                  >
                    <History size={14} className="text-gray-500 dark:text-gray-400" />
                    <span>{isEn ? 'Activity log' : 'Nhật ký hoạt động'}</span>
                  </button>
                )}

                {entityType && entityId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      handleTogglePin();
                    }}
                    className="w-full text-left px-3 py-2 rounded-[7px] border border-transparent text-xs font-medium grid grid-flow-col auto-cols-max items-center gap-2 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors text-gray-700 dark:text-gray-200 cursor-pointer"
                  >
                    <StylizedPinIcon size={14} pinned={isPinned} />
                    <span>
                      {isPinned
                        ? (isEn ? 'Unpin from Sidebar' : 'Bỏ ghim khỏi Sidebar')
                        : (isEn ? 'Pin to Sidebar' : 'Ghim lên Sidebar')}
                    </span>
                  </button>
                )}

                {canManage && onHide && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onHide();
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium grid grid-flow-col auto-cols-max items-center gap-2 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors text-amber-600 dark:text-amber-400 cursor-pointer"
                  >
                    <EyeOff size={14} />
                    <span>{t('common.hide')}</span>
                  </button>
                )}

                {canManage && onDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onDelete();
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium grid grid-flow-col auto-cols-max items-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors text-red-600 dark:text-red-400 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>{t('common.delete')}</span>
                  </button>
                )}
              </FilterPopover>
            )}

            {/* Standalone Activity Log Popover (detached from settingsOpen dropdown) */}
            {entityType && entityId && isLogOpen && (
              <TaskActivityLogPopover
                entityType={entityType}
                entityId={String(entityId)}
                workspaceId={workspaceId}
                isOpen={isLogOpen}
                onOpenChange={setIsLogOpen}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
