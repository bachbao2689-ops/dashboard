import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Lock } from './icons';
import { StatusBadge } from './StatusBadge';
import { useTranslation } from '../../i18n/translations';
import { useAuthStore } from '../../store/authStore';
import { canCloseOrCancelTask, isRestrictedClosingStatus } from '../../lib/roleScope';
import { getStatusTextClass } from '../../utils/statusTheme';

export interface QuickStatusOption {
  value: string;
  label: string;
  dotColor: string;
}

export interface QuickStatusDropdownProps {
  currentStatus: string;
  options?: QuickStatusOption[];
  onSelect: (nextStatus: string) => void | Promise<void>;
  disabled?: boolean;
  allowClosingOverride?: boolean;
  className?: string;
  title?: string;
}

export const QuickStatusDropdown: React.FC<QuickStatusDropdownProps> = ({
  currentStatus,
  options,
  onSelect,
  disabled = false,
  allowClosingOverride = false,
  className = '',
  title,
}) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const profile = useAuthStore((s) => s.profile);
  const canOperateClosing = canCloseOrCancelTask(profile, { isPhasePic: allowClosingOverride });
  const isLockedForStaff = !canOperateClosing && isRestrictedClosingStatus(currentStatus);
  const isTriggerDisabled = disabled || isLockedForStaff;
  const restrictedTooltip = isEn
    ? 'Only Admin / Manager / Leader / Phase PIC can set Completed or Canceled'
    : 'Chỉ Admin / Manager / Leader / PIC Phase mới được thao tác trạng thái này';

  const defaultOptions: QuickStatusOption[] = [
    { value: 'planning', label: isEn ? 'Planning' : 'Lên kế hoạch', dotColor: 'bg-purple-500' },
    { value: 'in_progress', label: isEn ? 'In Progress' : 'Đang thực hiện', dotColor: 'bg-sky-500' },
    { value: 'pending_approval', label: isEn ? 'Pending Approval' : 'Chờ duyệt', dotColor: 'bg-amber-500' },
    { value: 'completed', label: isEn ? 'Completed' : 'Hoàn thành', dotColor: 'bg-emerald-500' },
    { value: 'on_hold', label: isEn ? 'On Hold' : 'Tạm dừng', dotColor: 'bg-amber-500' },
  ];

  const activeOptions = options && options.length > 0 ? options : defaultOptions;

  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeAbove: boolean }>({
    top: 0,
    left: 0,
    placeAbove: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 165;
    let left = rect.left;
    if (left + menuWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - menuWidth - 12);
    }
    if (left < 12) left = 12;

    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < 220 && rect.top > 180;
    const top = placeAbove ? rect.top - 6 : rect.bottom + 6;
    setCoords({ top, left, placeAbove });
  }, []);

  const handleToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isTriggerDisabled) return;
    if (!isOpen) {
      updatePosition();
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const onScrollOrResize = () => {
      updatePosition();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={isTriggerDisabled}
        onClick={handleToggle}
        className={`group/status inline-grid grid-flow-col auto-cols-max items-center gap-1 max-xl:scale-90 max-xl:origin-right cursor-pointer transition-opacity select-none ${
          isLockedForStaff ? 'cursor-not-allowed opacity-85' : disabled ? 'cursor-default opacity-85' : 'hover:opacity-85'
        } ${className}`}
        title={isLockedForStaff ? restrictedTooltip : (title || (isEn ? 'Click to change status' : 'Bấm để đổi trạng thái'))}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <StatusBadge status={currentStatus} />
        {!isTriggerDisabled && (
          <ChevronDown
            size={12}
            className={`text-gray-400 group-hover/status:text-gray-600 dark:group-hover/status:text-gray-200 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isOpen ? 'rotate-180 text-primary' : ''
            }`}
          />
        )}
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={dropdownRef}
            data-filter-popover="true"
            data-anchored-popover="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              transform: coords.placeAbove ? 'translateY(-100%)' : 'none',
              zIndex: 9999,
            }}
            className="dropdown-liquid-glass w-[168px] rounded-[12px] p-1 z-[9999]"
            role="listbox"
          >
            <div className="grid gap-0.5">
              {activeOptions.map((opt) => {
                const normCurrent = (currentStatus || '').toLowerCase().trim().replace(/[ _]+/g, '-');
                const normOpt = opt.value.toLowerCase().trim().replace(/[ _]+/g, '-');
                const isActive =
                  normCurrent === normOpt ||
                  (normOpt === 'pending-approval' && ['pending-approval', 'in-qa', 'in-review', 'review', 'chờ-duyệt'].includes(normCurrent)) ||
                  (normOpt === 'in-progress' && ['in-progress', 'active', 'doing', 'đang-làm', 'đang-thực-hiện'].includes(normCurrent)) ||
                  (normOpt === 'draft' && ['draft', 'todo', 'to-do', 'chưa-bắt-đầu'].includes(normCurrent)) ||
                  (normOpt === 'on-hold' && ['on-hold', 'paused', 'holding', 'tạm-dừng'].includes(normCurrent)) ||
                  (normOpt === 'completed' && ['completed', 'done', 'complete', 'hoàn-thành'].includes(normCurrent));
                const isRestrictedOpt = !canOperateClosing && isRestrictedClosingStatus(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isRestrictedOpt}
                    title={isRestrictedOpt ? restrictedTooltip : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (isRestrictedOpt) return;
                      setIsOpen(false);
                      if (!isActive) {
                        void onSelect(opt.value);
                      }
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-[7px] text-xs font-semibold border border-transparent grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 transition-colors text-left ${
                      isRestrictedOpt
                        ? 'opacity-45 cursor-not-allowed text-gray-500 dark:text-slate-400'
                        : `cursor-pointer ${
                            isActive
                              ? 'bg-primary/10 text-primary dark:text-blue-300 dark:bg-blue-950/40 font-bold'
                              : 'text-gray-700 dark:text-gray-200 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30'
                          }`
                    }`}
                    role="option"
                    aria-selected={isActive}
                  >
                    <span className={`truncate ${getStatusTextClass(opt.value)}`}>{opt.label}</span>
                    {isRestrictedOpt ? (
                      <Lock size={11} className="text-gray-400 justify-self-end" />
                    ) : isActive ? (
                      <Check size={12} className="text-primary shrink-0" />
                    ) : (
                      <span className="w-3" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
