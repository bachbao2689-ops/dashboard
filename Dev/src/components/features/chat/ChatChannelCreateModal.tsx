import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../common/Modal';
import { Avatar } from '../../common/Avatar';
import { Check, Hash, Lock, Search, Users } from '../../common/icons';
import { ChannelIconGlyph, ChatChannelIconPickerContent } from './ChatChannelIconPicker';

export interface ChatCreateModalProps {
  open: boolean;
  inline?: boolean;
  onClose: () => void;
  isEn: boolean;
  canCreatePublicChannel: boolean;
  people: Array<{ id: number; name: string; avatar_url?: string | null; department_name?: string | null }>;
  currentUserId?: number | null;
  initialMode?: 'channel' | 'group';
  initialMemberIds?: number[];
  initialTitle?: string;
  onSubmit: (payload: {
    name: string;
    description: string;
    isPrivate: boolean;
    isLocked: boolean;
    icon?: string | null;
    memberIds: number[];
  }) => Promise<boolean>;
}

export const ChatChannelCreateModal: React.FC<ChatCreateModalProps> = ({
  open,
  inline = false,
  onClose,
  isEn,
  canCreatePublicChannel,
  people,
  currentUserId,
  initialMode,
  initialMemberIds,
  initialTitle,
  onSubmit,
}) => {
  const [mode, setMode] = useState<'channel' | 'group'>(
    canCreatePublicChannel ? (initialMode || 'channel') : 'group'
  );
  const [name, setName] = useState(initialTitle || '');
  const [description, setDescription] = useState('');
  const [isLocked, setIsLocked] = useState(false);
  const [icon, setIcon] = useState<string | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>(initialMemberIds || []);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(canCreatePublicChannel ? (initialMode || 'channel') : 'group');
    setName(initialTitle || '');
    setDescription('');
    setIsLocked(false);
    setIcon(null);
    setIconPickerOpen(false);
    setMemberQuery('');
    setSelectedIds(
      (initialMemberIds || []).filter((id) => currentUserId == null || Number(id) !== Number(currentUserId))
    );
    setSubmitting(false);
  }, [open, initialMode, initialMemberIds, initialTitle, canCreatePublicChannel, currentUserId]);

  const selectablePeople = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return people
      .filter((p) => currentUserId == null || Number(p.id) !== Number(currentUserId))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.department_name || '').toLowerCase().includes(q)
        );
      });
  }, [people, currentUserId, memberQuery]);

  const toggleMember = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || submitting) return;
    setSubmitting(true);
    try {
      const ok = await onSubmit({
        name: trimmedName,
        description: description.trim(),
        isPrivate: mode === 'group' || !canCreatePublicChannel,
        isLocked,
        icon,
        memberIds: mode === 'group' ? selectedIds : [],
      });
      if (ok) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    mode === 'group'
      ? isEn
        ? 'Create Private Group'
        : 'Tạo nhóm chat riêng'
      : isEn
        ? 'Create Public Channel'
        : 'Tạo kênh công khai';

  const formNode = (
      <form onSubmit={(e) => void handleSubmit(e)} className={inline ? `h-full min-h-0 grid gap-3 max-w-2xl w-full ${(mode === 'group' || selectedIds.length > 0) ? 'grid-rows-[auto_auto_auto_minmax(0,1fr)_auto]' : 'content-start'}` : "p-4 grid gap-2.5"}>
        {/* Type Switcher */}
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[8px] bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70">
          <button
            type="button"
            disabled={!canCreatePublicChannel}
            onClick={() => canCreatePublicChannel && setMode('channel')}
            className={`py-1.5 px-2.5 rounded-[7px] text-xs font-bold grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors ${
              !canCreatePublicChannel
                ? 'opacity-45 cursor-not-allowed text-slate-400 dark:text-slate-500'
                : mode === 'channel'
                  ? 'bg-white dark:bg-[#0a192f] text-[#002e6d] dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer'
            }`}
          >
            <Hash size={13} />
            <span>{isEn ? 'Public Channel' : 'Kênh công khai'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('group')}
            className={`py-1.5 px-2.5 rounded-[7px] text-xs font-bold grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'group'
                ? 'bg-white dark:bg-[#0a192f] text-[#002e6d] dark:text-sky-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users size={13} />
            <span>{isEn ? 'Private Group' : 'Nhóm riêng'}</span>
          </button>
        </div>

        {/* Name & Description */}
        <div className="grid gap-2">
          <div className="grid gap-1 relative">
            <span className="text-[11.5px] font-bold text-slate-700 dark:text-slate-200">
              {mode === 'group'
                ? isEn
                  ? 'Group Name *'
                  : 'Tên nhóm *'
                : isEn
                  ? 'Channel Name *'
                  : 'Tên kênh *'}
            </span>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
              <button
                type="button"
                onClick={() => setIconPickerOpen((prev) => !prev)}
                aria-expanded={iconPickerOpen}
                title={isEn ? 'Choose icon' : 'Chọn icon'}
                aria-label={isEn ? 'Choose icon' : 'Chọn icon'}
                className="w-8 h-8 rounded-[8px] border border-slate-200/90 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-[#002e6d]/40 dark:hover:border-sky-400/50 text-[#002e6d] dark:text-sky-300 grid place-items-center transition-colors cursor-pointer shrink-0"
              >
                <ChannelIconGlyph
                  icon={icon}
                  isPrivate={mode === 'group' || !canCreatePublicChannel}
                  size={15}
                />
              </button>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  mode === 'group'
                    ? isEn
                      ? 'e.g. Design & Marketing Sync'
                      : 'VD: Nhóm Thiết kế & Marketing'
                    : isEn
                      ? 'e.g. brand-announcements'
                      : 'VD: thong-bao-chung'
                }
                className="w-full px-2.5 py-1.5 rounded-[8px] border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900/80 text-[13px] text-slate-900 dark:text-white outline-none focus:border-[#002e6d] dark:focus:border-sky-400"
              />
            </div>
            {iconPickerOpen && (
              <div className="absolute left-0 top-full mt-1 z-30 rounded-[10px] border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-[#0a192f] shadow-xl">
                <ChatChannelIconPickerContent
                  value={icon}
                  isEn={isEn}
                  onSelect={(nextIcon) => {
                    setIcon(nextIcon);
                    setIconPickerOpen(false);
                  }}
                />
              </div>
            )}
          </div>

          <label className="grid gap-1">
            <span className="text-[11.5px] font-semibold text-slate-600 dark:text-slate-300">
              {isEn ? 'Description (optional)' : 'Mô tả (tùy chọn)'}
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isEn ? 'What is this room for?' : 'Mục đích trao đổi của kênh/nhóm...'}
              className="w-full px-2.5 py-1.5 rounded-[8px] border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900/80 text-[13px] text-slate-900 dark:text-white outline-none focus:border-[#002e6d] dark:focus:border-sky-400"
            />
          </label>
        </div>

        {/* Host-only Lock Switch (compact 1-line) */}
        <button
          type="button"
          role="switch"
          aria-checked={isLocked}
          onClick={() => setIsLocked((prev) => !prev)}
          className="w-full text-left px-2.5 py-2 rounded-[8px] border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 cursor-pointer"
        >
          <Lock size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
            {isEn ? 'Lock room — Host only can send' : 'Khóa phòng — chỉ Host được nhắn tin'}
          </span>
          <span
            aria-hidden="true"
            className={`w-9 h-5 rounded-full grid items-center transition-colors shrink-0 ${
              isLocked ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                isLocked ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>

        {/* Member Picker (single flat bordered list) */}
        {(mode === 'group' || selectedIds.length > 0) && (
          <div className={inline ? "grid grid-rows-[auto_minmax(0,1fr)] gap-1.5 min-h-0 h-full" : "grid gap-1.5"}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <span className="text-[11.5px] font-bold text-slate-700 dark:text-slate-200">
                {isEn ? 'Select Members' : 'Chọn thành viên'}
              </span>
              <span className="inline-grid place-items-center w-fit justify-self-start whitespace-nowrap px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300">
                {isEn ? `${selectedIds.length} selected` : `Đã chọn ${selectedIds.length} thành viên`}
              </span>
            </div>

            <div className={`rounded-[9px] border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/70 overflow-hidden ${inline ? 'grid grid-rows-[auto_minmax(0,1fr)] min-h-0 h-full' : ''}`}>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 border-b border-slate-100 dark:border-slate-800 px-2.5 py-1.5">
                <Search size={13} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  placeholder={isEn ? 'Search by name or department...' : 'Tìm nhanh theo tên hoặc phòng ban...'}
                  className="w-full min-w-0 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                />
              </div>

              <div className={`divide-y divide-slate-100 dark:divide-slate-800/70 overflow-y-auto custom-scrollbar ${inline ? 'min-h-0' : 'max-h-48'}`}>
                {selectablePeople.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-400">
                    {isEn ? 'No matching members' : 'Không tìm thấy nhân sự phù hợp'}
                  </p>
                ) : (
                  selectablePeople.map((person) => {
                    const checked = selectedIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => toggleMember(person.id)}
                        className={`w-full text-left px-2.5 py-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer ${
                          checked
                            ? 'bg-blue-50/70 dark:bg-sky-500/15'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <Avatar name={person.name} src={person.avatar_url || undefined} className="w-6 h-6 text-[9.5px]" />
                        <span className="min-w-0 truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {person.name}
                          {person.department_name && (
                            <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                              {' '}· {person.department_name}
                            </span>
                          )}
                        </span>
                        <span
                          className={`w-4 h-4 rounded-[5px] grid place-items-center border transition-colors shrink-0 ${
                            checked
                              ? 'bg-[#002e6d] border-[#002e6d] text-white dark:bg-sky-500 dark:border-sky-500'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                          }`}
                        >
                          {checked && <Check size={11} strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 grid grid-flow-col auto-cols-max items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-[8px] text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isEn ? 'Cancel' : 'Hủy'}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || submitting}
            className="px-3.5 py-1.5 rounded-[8px] text-xs font-bold text-white bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-500 dark:hover:bg-sky-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting
              ? isEn
                ? 'Creating...'
                : 'Đang tạo...'
              : isEn
                ? 'Create'
                : 'Tạo'}
          </button>
        </div>
      </form>
  );

  if (inline) {
    return open ? formNode : null;
  }

  return (
    <Modal isOpen={open} onClose={onClose} title={modalTitle} variant="dialog">
      {formNode}
    </Modal>
  );
};
