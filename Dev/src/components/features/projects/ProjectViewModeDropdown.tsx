import React from 'react';
import { List, LayoutGrid } from '../../common/icons';
import { useTranslation } from '../../../i18n/translations';
import { ActionButton } from '../../common/ActionButton';

export interface ProjectViewModeDropdownProps {
  viewMode: 'list' | 'board';
  onChange: (mode: 'list' | 'board') => void;
  isOpen?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
  compact?: boolean;
  align?: 'left' | 'right';
}

export const ProjectViewModeDropdown: React.FC<ProjectViewModeDropdownProps> = ({
  viewMode,
  onChange,
  compact = false,
}) => {
  const { lang } = useTranslation();

  const isBoard = viewMode === 'board';
  const nextMode = isBoard ? 'list' : 'board';
  // Đang ở List: icon LayoutGrid (chuyển sang dạng Bảng); Đang ở Board: icon List (chuyển sang dạng Danh sách)
  const ToggleIcon = isBoard ? List : LayoutGrid;
  const label = isBoard
    ? (lang === 'en' ? 'Board' : 'Bảng')
    : (lang === 'en' ? 'List' : 'Danh sách');
  const tooltip = isBoard
    ? (lang === 'en' ? 'Switch to List view' : 'Chuyển sang dạng Danh sách')
    : (lang === 'en' ? 'Switch to Board view' : 'Chuyển sang dạng Bảng');

  return (
    <div className="mobile-filter-control relative inline-grid text-left">
      <ActionButton
        type="button"
        icon={<ToggleIcon size={compact ? 13 : 14} />}
        onClick={(e) => {
          e.stopPropagation();
          onChange(nextMode);
        }}
        title={tooltip}
        aria-label={tooltip}
        className={`filter-dropdown-trigger ${compact ? 'h-7 px-2.5 rounded-[7px] text-[11px]' : 'h-9 px-3 rounded-[8px] text-xs'} border border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60 transition-all cursor-pointer`}
      >
        <span>{label}</span>
      </ActionButton>
    </div>
  );
};

