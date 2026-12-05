import React, { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AtSign, MessageSquare } from './icons';
import { Avatar } from './Avatar';
import { FilterPopover } from './filters/FilterPopover';
import { useAuthStore } from '../../store/authStore';
import { useTranslation } from '../../i18n/translations';
import { readChatDmIds, writeChatDmIds } from '../features/chat/ChatSidebarSection';

export interface StaffProfilePopoverUser {
  id: string | number;
  name: string;
  avatar_url?: string | null;
  job_title?: string | null;
  role?: string | null;
  department?: { name?: string } | null;
}

export interface StaffProfilePopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  user: StaffProfilePopoverUser;
  onClose: () => void;
  align?: 'left' | 'right';
  onMessage?: (user: StaffProfilePopoverUser) => void;
  onMention?: (user: StaffProfilePopoverUser) => void;
}

export const StaffProfilePopover: React.FC<StaffProfilePopoverProps> = ({
  anchorRef,
  user,
  onClose,
  align = 'left',
  onMessage,
  onMention,
}) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const navigate = useNavigate();
  const location = useLocation();
  const profile = useAuthStore((s) => s.profile);
  const panelRef = useRef<HTMLDivElement>(null);

  const isSelf = Boolean(profile?.id && String(profile.id) === String(user.id));
  const subtitle = user.job_title || user.department?.name || user.role || 'Staff';

  const handleMessage = () => {
    if (onMessage) {
      onMessage(user);
      onClose();
      return;
    }
    const uid = String(user.id);
    const current = readChatDmIds(profile?.id);
    if (!current.includes(uid)) {
      writeChatDmIds([...current, uid]);
    }
    navigate(`/chat?dm=${encodeURIComponent(uid)}`);
    onClose();
  };

  const handleMention = () => {
    if (onMention) {
      onMention(user);
      onClose();
      return;
    }
    window.dispatchEvent(
      new CustomEvent('kcoffee:chat-insert-mention', { detail: { name: user.name } })
    );
    if (!location.pathname.startsWith('/chat')) {
      void navigator.clipboard?.writeText(`@${user.name}`);
      toast.success(isEn ? `Copied @${user.name}` : `Đã sao chép @${user.name}`);
    }
    onClose();
  };

  return (
    <FilterPopover
      anchorRef={anchorRef as unknown as React.RefObject<HTMLDivElement | null>}
      panelRef={panelRef}
      onClose={onClose}
      align={align}
      className="w-[min(280px,calc(100vw-24px))] p-3"
    >
      <div className="grid gap-2">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <Avatar
            name={user.name}
            src={user.avatar_url || undefined}
            className="w-14 h-14 rounded-[12px] text-lg shrink-0"
          />
          <div className="min-w-0">
            <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
              {user.name}
              {isSelf && (
                <span className="ml-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  ({isEn ? 'you' : 'bạn'})
                </span>
              )}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
          <button
            type="button"
            onClick={handleMessage}
            className="px-2.5 py-1.5 rounded-[8px] text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 hover:bg-blue-50/80 hover:border-blue-300/80 dark:hover:bg-sky-500/15 dark:hover:border-sky-400/40 grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <MessageSquare size={13} />
            <span>{isEn ? 'Message' : 'Nhắn tin'}</span>
          </button>
          <button
            type="button"
            onClick={handleMention}
            className="px-2.5 py-1.5 rounded-[8px] text-xs font-semibold bg-[#002e6d] text-white hover:bg-[#003b8a] dark:bg-sky-500 dark:hover:bg-sky-400 grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <AtSign size={13} />
            <span>{isEn ? 'Mention' : 'Nhắc đến'}</span>
          </button>
        </div>
      </div>
    </FilterPopover>
  );
};
