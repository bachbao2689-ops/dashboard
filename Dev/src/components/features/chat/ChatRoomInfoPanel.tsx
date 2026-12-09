import React, { useMemo, useState } from 'react';
import { Avatar } from '../../common/Avatar';
import type { TrackedChatFile, TrackedChatLink } from '../../../lib/chatMediaTracker';
import {
  Check,
  ExternalLink,
  FileText,
  Link2,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from '../../common/icons';

export interface ChatRoomInfoPanelProps {
  isEn: boolean;
  targetType: 'channel' | 'dm';
  roomName: string;
  roomDescription?: string;
  isPrivate?: boolean;
  isLocked?: boolean;
  isHost: boolean;
  creatorId?: number | null;
  currentUserId?: number | null;
  members: Array<{ id: number; name: string; avatar_url?: string | null; department_name?: string | null; role: 'host' | 'member' }>;
  allPeople: Array<{ id: number; name: string; avatar_url?: string | null; department_name?: string | null }>;
  files: TrackedChatFile[];
  links: TrackedChatLink[];
  mediaLoading?: boolean;
  initialTab?: 'members' | 'media';
  onClose: () => void;
  onToggleLock?: () => Promise<void>;
  onAddMembers?: (memberIds: number[]) => Promise<void>;
  onRemoveMember?: (userId: number) => Promise<void>;
  onCreateGroupFromDm?: () => void;
  onJumpToMessage?: (messageId: string) => void;
}

export const ChatRoomInfoPanel: React.FC<ChatRoomInfoPanelProps> = ({
  isEn,
  targetType,
  roomName,
  roomDescription,
  isPrivate,
  isLocked,
  isHost,
  creatorId,
  currentUserId,
  members,
  allPeople,
  files,
  links,
  mediaLoading = false,
  initialTab = 'members',
  onClose,
  onToggleLock,
  onAddMembers,
  onRemoveMember,
  onCreateGroupFromDm,
  onJumpToMessage,
}) => {
  const [activeTab, setActiveTab] = useState<'members' | 'media'>(initialTab);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [pendingAddIds, setPendingAddIds] = useState<number[]>([]);
  const [busyAction, setBusyAction] = useState(false);

  const [mediaQuery, setMediaQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'files' | 'links'>('all');

  const memberIdSet = useMemo(() => new Set(members.map((m) => Number(m.id))), [members]);

  const availableToAdd = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    return allPeople
      .filter((p) => !memberIdSet.has(Number(p.id)))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.department_name || '').toLowerCase().includes(q)
        );
      });
  }, [allPeople, memberIdSet, addQuery]);

  const filteredFiles = useMemo(() => {
    if (mediaFilter === 'links') return [];
    const q = mediaQuery.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.authorName.toLowerCase().includes(q) ||
        f.url.toLowerCase().includes(q)
    );
  }, [files, mediaFilter, mediaQuery]);

  const filteredLinks = useMemo(() => {
    if (mediaFilter === 'files') return [];
    const q = mediaQuery.trim().toLowerCase();
    if (!q) return links;
    return links.filter(
      (l) =>
        l.title.toLowerCase().includes(q) ||
        l.domain.toLowerCase().includes(q) ||
        l.url.toLowerCase().includes(q) ||
        l.authorName.toLowerCase().includes(q)
    );
  }, [links, mediaFilter, mediaQuery]);

  const handleConfirmAdd = async () => {
    if (!onAddMembers || pendingAddIds.length === 0 || busyAction) return;
    setBusyAction(true);
    try {
      await onAddMembers(pendingAddIds);
      setPendingAddIds([]);
      setAddQuery('');
      setAddOpen(false);
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleLock = async () => {
    if (!onToggleLock || busyAction) return;
    setBusyAction(true);
    try {
      await onToggleLock();
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="h-full min-h-0 grid grid-rows-[auto_auto_minmax(0,1fr)] bg-white/95 dark:bg-slate-900/75 xl:border-l border-slate-200/80 dark:border-slate-700/80">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-slate-200/80 dark:border-slate-800 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0 grid gap-0.5">
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {isEn ? 'Room Info' : 'Thông tin phòng chat'}
            </h2>
            {isPrivate && (
              <span className="inline-grid place-items-center w-fit whitespace-nowrap justify-self-start px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/50">
                {isEn ? 'Private' : 'Nhóm riêng'}
              </span>
            )}
          </div>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">{roomName}</p>
          {roomDescription && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{roomDescription}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close' : 'Đóng'}
          className="min-h-[34px] min-w-[34px] grid place-items-center rounded-[8px] text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X size={17} />
        </button>
      </div>

      {/* 2 Main Tabs */}
      <div className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-800">
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[8px] bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`py-1.5 px-2 rounded-[7px] text-xs font-bold grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'members'
                ? 'bg-white dark:bg-[#0a192f] text-[#002e6d] dark:text-sky-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users size={13} />
            <span>{isEn ? 'Members' : 'Thành viên'}</span>
            <span className="text-[10.5px] opacity-75">({members.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('media')}
            className={`py-1.5 px-2 rounded-[7px] text-xs font-bold grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'media'
                ? 'bg-white dark:bg-[#0a192f] text-[#002e6d] dark:text-sky-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Paperclip size={13} />
            <span>{isEn ? 'Files & Links' : 'Tệp & Liên kết'}</span>
            <span className="text-[10.5px] opacity-75">({files.length + links.length})</span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="min-h-0 overflow-y-auto custom-scrollbar p-3 grid content-start gap-2">
        {activeTab === 'members' ? (
          <>
            {targetType === 'channel' && isHost && onToggleLock && (
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(isLocked)}
                disabled={busyAction}
                onClick={() => void handleToggleLock()}
                className="w-full text-left px-2.5 py-2 rounded-[8px] border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 cursor-pointer disabled:opacity-60"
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
            )}

            {targetType === 'dm' && onCreateGroupFromDm && (
              <button
                type="button"
                onClick={onCreateGroupFromDm}
                className="w-full py-2 px-3 rounded-[8px] bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-500 dark:hover:bg-sky-400 text-white text-xs font-bold grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>{isEn ? 'Add Members (Create Group)' : 'Thêm thành viên (Tạo nhóm)'}</span>
              </button>
            )}

            {targetType === 'channel' && isHost && onAddMembers && (
              <div className="grid gap-2">
                <button
                  type="button"
                  onClick={() => setAddOpen((prev) => !prev)}
                  className="w-full py-1.5 px-3 rounded-[8px] border border-[#002e6d]/25 dark:border-sky-400/40 bg-blue-50/70 dark:bg-sky-500/15 text-[#002e6d] dark:text-sky-300 hover:bg-blue-100/70 dark:hover:bg-sky-500/25 text-xs font-bold grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                  <span>{isEn ? 'Add Members' : 'Thêm thành viên'}</span>
                </button>

                {addOpen && (
                  <div className="rounded-[9px] border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 overflow-hidden">
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 border-b border-slate-100 dark:border-slate-800 px-2.5 py-1.5">
                      <Search size={13} className="text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={addQuery}
                        onChange={(e) => setAddQuery(e.target.value)}
                        placeholder={isEn ? 'Search people to add...' : 'Tìm nhân sự để thêm...'}
                        className="w-full min-w-0 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                      />
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-40 overflow-y-auto custom-scrollbar">
                      {availableToAdd.length === 0 ? (
                        <p className="py-3 text-center text-xs text-slate-400">
                          {isEn ? 'No available people to add' : 'Không còn nhân sự khả dụng'}
                        </p>
                      ) : (
                        availableToAdd.map((p) => {
                          const checked = pendingAddIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                setPendingAddIds((prev) =>
                                  prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                )
                              }
                              className={`w-full text-left px-2.5 py-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 transition-colors cursor-pointer ${
                                checked
                                  ? 'bg-blue-50/70 dark:bg-sky-500/20'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                              }`}
                            >
                              <Avatar name={p.name} src={p.avatar_url || undefined} className="w-6 h-6 text-[9px]" />
                              <span className="min-w-0 truncate text-xs font-semibold text-slate-900 dark:text-white">
                                {p.name}
                                {p.department_name && (
                                  <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                                    {' '}· {p.department_name}
                                  </span>
                                )}
                              </span>
                              <span
                                className={`w-4 h-4 rounded-[5px] grid place-items-center border ${
                                  checked
                                    ? 'bg-[#002e6d] border-[#002e6d] text-white dark:bg-sky-500 dark:border-sky-500'
                                    : 'border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {checked && <Check size={10} strokeWidth={3} />}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                    <div className="grid grid-flow-col auto-cols-max items-center justify-end gap-1.5 px-2.5 py-1.5 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setAddOpen(false);
                          setPendingAddIds([]);
                        }}
                        className="px-2.5 py-1 rounded-[7px] text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isEn ? 'Cancel' : 'Hủy'}
                      </button>
                      <button
                        type="button"
                        disabled={pendingAddIds.length === 0 || busyAction}
                        onClick={() => void handleConfirmAdd()}
                        className="px-3 py-1 rounded-[7px] text-[11px] font-bold text-white bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-500 dark:hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
                      >
                        {isEn ? `Add (${pendingAddIds.length})` : `Thêm (${pendingAddIds.length})`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Members List (single flat bordered divide-y) */}
            <div className="rounded-[9px] border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900/60 divide-y divide-slate-100 dark:divide-slate-800/70 overflow-hidden">
              {members.map((m) => {
                const canRemove =
                  targetType === 'channel' &&
                  isHost &&
                  Boolean(onRemoveMember) &&
                  (creatorId == null || Number(m.id) !== Number(creatorId)) &&
                  (currentUserId == null || Number(m.id) !== Number(currentUserId));
                return (
                  <div
                    key={m.id}
                    className="px-2.5 py-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2"
                  >
                    <Avatar name={m.name} src={m.avatar_url || undefined} className="w-7 h-7 text-[10px] font-bold" />
                    <div className="min-w-0 grid">
                      <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{m.name}</span>
                        {m.role === 'host' && (
                          <span className="inline-grid place-items-center w-fit whitespace-nowrap justify-self-start px-1.5 py-px rounded-full text-[9.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/50">
                            Host
                          </span>
                        )}
                      </div>
                      {m.department_name && (
                        <span className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                          {m.department_name}
                        </span>
                      )}
                    </div>
                    {canRemove && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void onRemoveMember?.(m.id)}
                        title={isEn ? 'Remove member' : 'Gỡ khỏi phòng'}
                        aria-label={isEn ? 'Remove member' : 'Gỡ khỏi phòng'}
                        className="w-7 h-7 rounded-[7px] grid place-items-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {/* Search & Sub-tabs */}
            <div className="grid gap-1.5">
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-2.5 h-8 rounded-[8px] border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900/80">
                <Search size={13} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={mediaQuery}
                  onChange={(e) => setMediaQuery(e.target.value)}
                  placeholder={isEn ? 'Search files, links, sender...' : 'Tìm tên tệp, domain, người gửi...'}
                  className="w-full min-w-0 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-[8px] bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
                {(
                  [
                    { key: 'all', label: isEn ? 'All' : 'Tất cả' },
                    { key: 'files', label: isEn ? 'Files & Images' : 'Tệp & Ảnh' },
                    { key: 'links', label: isEn ? 'Links' : 'Liên kết' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.key}
                    type="button"
                    onClick={() => setMediaFilter(sub.key)}
                    className={`py-1 px-2 rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer truncate ${
                      mediaFilter === sub.key
                        ? 'bg-white dark:bg-[#0a192f] text-[#002e6d] dark:text-sky-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {mediaLoading ? (
              <div className="py-6 text-center text-xs text-slate-400 animate-pulse">
                {isEn ? 'Loading files & links...' : 'Đang tải tệp & liên kết...'}
              </div>
            ) : filteredFiles.length === 0 && filteredLinks.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {isEn ? 'No files or links shared yet' : 'Chưa có tệp hoặc liên kết nào được chia sẻ'}
              </div>
            ) : (
              <div className="grid gap-2.5">
                {filteredFiles.length > 0 && (
                  <div className="grid gap-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {isEn ? `Files & Images (${filteredFiles.length})` : `Tệp & Ảnh (${filteredFiles.length})`}
                    </span>
                    <div className="rounded-[9px] border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900/60 divide-y divide-slate-100 dark:divide-slate-800/70 overflow-hidden">
                      {filteredFiles.map((file) => (
                        <div
                          key={file.id}
                          className="px-2.5 py-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2"
                        >
                          {file.isImage ? (
                            <img
                              src={file.url}
                              alt={file.name}
                              className="w-8 h-8 rounded-[6px] object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-[6px] bg-blue-500/12 text-[#002e6d] dark:text-sky-400 grid place-items-center shrink-0">
                              <FileText size={15} />
                            </span>
                          )}
                          <div className="min-w-0 grid">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {file.name}
                            </span>
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                              {file.authorName} · {file.createdAt}
                            </span>
                          </div>
                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-0.5 shrink-0">
                            <a
                              href={file.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={isEn ? 'Open file' : 'Mở tệp'}
                              aria-label={isEn ? 'Open file' : 'Mở tệp'}
                              className="w-7 h-7 rounded-[7px] grid place-items-center text-slate-500 hover:text-[#002e6d] hover:bg-slate-100 dark:text-slate-400 dark:hover:text-sky-300 dark:hover:bg-slate-800 transition-colors"
                            >
                              <ExternalLink size={13} />
                            </a>
                            {onJumpToMessage && (
                              <button
                                type="button"
                                onClick={() => onJumpToMessage(file.messageId)}
                                title={isEn ? 'Jump to message' : 'Nhảy tới tin nhắn'}
                                aria-label={isEn ? 'Jump to message' : 'Nhảy tới tin nhắn'}
                                className="w-7 h-7 rounded-[7px] grid place-items-center text-slate-500 hover:text-[#002e6d] hover:bg-slate-100 dark:text-slate-400 dark:hover:text-sky-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <MessageSquare size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {filteredLinks.length > 0 && (
                  <div className="grid gap-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {isEn ? `Links (${filteredLinks.length})` : `Liên kết (${filteredLinks.length})`}
                    </span>
                    <div className="rounded-[9px] border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900/60 divide-y divide-slate-100 dark:divide-slate-800/70 overflow-hidden">
                      {filteredLinks.map((link) => (
                        <div
                          key={link.id}
                          className="px-2.5 py-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2"
                        >
                          <span className="w-8 h-8 rounded-[6px] bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 grid place-items-center shrink-0">
                            <Link2 size={14} />
                          </span>
                          <div className="min-w-0 grid">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {link.domain}
                            </span>
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                              {link.url}
                            </span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                              {link.authorName} · {link.createdAt}
                            </span>
                          </div>
                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-0.5 shrink-0">
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={isEn ? 'Open link' : 'Mở liên kết'}
                              aria-label={isEn ? 'Open link' : 'Mở liên kết'}
                              className="w-7 h-7 rounded-[7px] grid place-items-center text-slate-500 hover:text-[#002e6d] hover:bg-slate-100 dark:text-slate-400 dark:hover:text-sky-300 dark:hover:bg-slate-800 transition-colors"
                            >
                              <ExternalLink size={13} />
                            </a>
                            {onJumpToMessage && (
                              <button
                                type="button"
                                onClick={() => onJumpToMessage(link.messageId)}
                                title={isEn ? 'Jump to message' : 'Nhảy tới tin nhắn'}
                                aria-label={isEn ? 'Jump to message' : 'Nhảy tới tin nhắn'}
                                className="w-7 h-7 rounded-[7px] grid place-items-center text-slate-500 hover:text-[#002e6d] hover:bg-slate-100 dark:text-slate-400 dark:hover:text-sky-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <MessageSquare size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
