import {ActionButton} from '../../../common/ActionButton';
import { SlidingToolbarGroup } from '../../../common/SlidingToolbarGroup';
import React from 'react';
import {useMobileReadOnly} from '../../../../hooks/useMobileReadOnly';
import { Plus, X, ListTodo } from '../../../common/icons';
import { useTranslation } from '../../../../i18n/translations';
import {
  StatusFilterDropdown,
  PicFilterDropdown,
  DateFilterDropdown,
  PriorityFilterDropdown,
  GroupByDropdown,
  DepartmentFilterDropdown,
  type FilterPerson
} from '../../../common/filters';

interface TaskListToolbarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusChange: (value: string) => void;
  assigneeFilter: string;
  onAssigneeChange: (value: string) => void;
  departmentFilter: string;
  onDepartmentChange: (deptId: string) => void;
  departments: Array<{ id: string | number; name: string }>;
  calendarFilter: string;
  customStartDate: string;
  customEndDate: string;
  onSelectCalendarPreset: (preset: string) => void;
  onApplyCustomDateRange: (start: string, end: string) => void;
  onClearDateRange: () => void;
  priorityFilter: string;
  onPriorityChange: (value: string) => void;
  groupBy: string;
  onGroupChange: (value: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  people: FilterPerson[];
  currentUserId?: string | number;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  activeDropdown: string | null;
  setActiveDropdown: (dropdown: string | null) => void;
  onCreate: () => void;
  canCreateTask: boolean;
  isDepartmentDisabled?: boolean;
}

export const TaskListToolbar: React.FC<TaskListToolbarProps> = ({
  searchTerm: _searchTerm,
  onSearchChange: _onSearchChange,
  statusFilter,
  onStatusChange,
  assigneeFilter,
  onAssigneeChange,
  departmentFilter,
  onDepartmentChange,
  departments,
  isDepartmentDisabled = false,
  calendarFilter,
  customStartDate,
  customEndDate,
  onSelectCalendarPreset,
  onApplyCustomDateRange,
  onClearDateRange,
  priorityFilter,
  onPriorityChange,
  groupBy,
  onGroupChange,
  hasActiveFilters,
  onResetFilters,
  people,
  currentUserId,
  currentUserName,
  currentUserAvatar,
  activeDropdown,
  setActiveDropdown,
  onCreate,
  canCreateTask
}) => {
  const { t, lang } = useTranslation();
  const readOnly=useMobileReadOnly();
  const isEn = lang === 'en';

  const statusOptions = [
    { key: 'open', label: isEn ? 'Incomplete' : 'Chưa hoàn thành', dot: 'bg-blue-500' },
    { key: 'all', label: isEn ? 'All Statuses' : 'Tất cả trạng thái', dot: 'bg-gray-400' },
    { key: 'todo', label: isEn ? 'To Do' : 'Cần làm', dot: 'bg-slate-400' },
    { key: 'in_progress', label: isEn ? 'In Progress' : 'Đang làm', dot: 'bg-sky-400' },
    { key: 'review', label: isEn ? 'In Review' : 'Đang duyệt', dot: 'bg-amber-400' },
    { key: 'done', label: isEn ? 'Done' : 'Hoàn thành', dot: 'bg-emerald-500' },
    { key: 'cancelled', label: isEn ? 'Cancelled' : 'Đã hủy', dot: 'bg-gray-400' },
    { key: 'overdue', label: isEn ? 'Overdue' : 'Quá hạn', dot: 'bg-rose-500' }
  ];

  return (
    <div className="grid grid-cols-1 gap-2.5 pb-3 mb-3 border-b border-gray-200/70 dark:border-slate-800/80 w-full">
      {/* Row 1: Icon + All Tasks left, + Create Task right */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-h-[36px] min-w-0">
        <div className="grid grid-flow-col auto-cols-max items-center gap-2.5 min-w-0">
          <ListTodo className="w-6 h-6 text-[#002e6d] dark:text-sky-400" />
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white leading-none whitespace-nowrap">
            {t('tasks.title')}
          </h1>
        </div>

        {/* Add New Task Button */}
        {canCreateTask && !readOnly && (
          <ActionButton icon={<Plus className="w-4 h-4" />}
            type="button"
            onClick={onCreate}
            className="btn-add-new !inline-grid grid-flow-col auto-cols-max place-content-center place-items-center text-center h-[32px] !py-0 !px-3.5 !rounded-[8px] text-[12px] font-semibold transition-all shadow-sm cursor-pointer text-white leading-none shrink-0"
          >
            <span>{t('tasks.createBtn')}</span>
          </ActionButton>
        )}
      </div>

      {/* Row 2: Filter Icons Flush Left (compact ~10% smaller) */}
      <div className="tl-compact-filters grid grid-flow-col auto-cols-max items-center justify-start gap-1.5 max-w-full min-w-0 overflow-x-auto no-scrollbar">
        <SlidingToolbarGroup
          className="mobile-actions-row !p-0 !m-0 inline-grid grid-flow-col auto-cols-max items-center justify-start gap-1.5 overflow-x-auto max-w-full min-w-0 no-scrollbar"
          showHoverPill={true}
          showActivePill={false}
        >
        {/* 2. Status Filter */}
        <StatusFilterDropdown
          value={statusFilter}
          onChange={onStatusChange}
          options={statusOptions}
          allKey="open"
          isOpen={activeDropdown === 'status'}
          onToggle={() => setActiveDropdown(activeDropdown === 'status' ? null : 'status')}
          onClose={() => setActiveDropdown(null)}
        />

                {/* Department Filter */}
        <DepartmentFilterDropdown
          value={departmentFilter}
          onChange={onDepartmentChange}
          departments={departments}
          disabled={isDepartmentDisabled}
          isOpen={activeDropdown === 'department'}
          onToggle={() => setActiveDropdown(activeDropdown === 'department' ? null : 'department')}
          onClose={() => setActiveDropdown(null)}
        />

        {/* 3. PIC / Assignee Filter */}
        <PicFilterDropdown
          value={assigneeFilter}
          onChange={onAssigneeChange}
          people={people}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          currentUserAvatar={currentUserAvatar}
          isOpen={activeDropdown === 'pic'}
          onToggle={() => setActiveDropdown(activeDropdown === 'pic' ? null : 'pic')}
          onClose={() => setActiveDropdown(null)}
        />

        {/* 4. Calendar Filter (Custom inline calendar) */}
        <DateFilterDropdown
          calendarFilter={calendarFilter}
          customStartDate={customStartDate}
          customEndDate={customEndDate}
          onSelectPreset={onSelectCalendarPreset}
          onApplyCustomRange={onApplyCustomDateRange}
          onClear={onClearDateRange}
          isOpen={activeDropdown === 'calendar'}
          onToggle={() => setActiveDropdown(activeDropdown === 'calendar' ? null : 'calendar')}
          onClose={() => setActiveDropdown(null)}
        />

        {/* 5. Priority Filter */}
        <PriorityFilterDropdown
          value={priorityFilter}
          onChange={onPriorityChange}
          isOpen={activeDropdown === 'priority'}
          onToggle={() => setActiveDropdown(activeDropdown === 'priority' ? null : 'priority')}
          onClose={() => setActiveDropdown(null)}
        />

        {/* 6. Group By */}
        <GroupByDropdown
          value={groupBy}
          onChange={onGroupChange}
          isOpen={activeDropdown === 'group'}
          onToggle={() => setActiveDropdown(activeDropdown === 'group' ? null : 'group')}
          onClose={() => setActiveDropdown(null)}
        />

        {/* 7. Clear Filters Button */}
        {hasActiveFilters && (
          <ActionButton icon={<X size={12} />}
            type="button"
            onClick={onResetFilters}
            title={t('projects.clearFilters')}
            className="h-9 px-2.5 rounded-[8px] border border-red-200 dark:border-red-900/50 bg-red-50/60 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 text-xs font-semibold inline-grid grid-flow-col auto-cols-max items-center gap-1 transition-all shadow-2xs cursor-pointer z-10"
          >
            <span className="hidden sm:inline">{t('projects.clearFilters')}</span>
          </ActionButton>
        )}
      </SlidingToolbarGroup>
      </div>
    </div>
  );
};
