import { chatWrite, useChatThread, useChatUnreadCounts, useDmLatest } from '../../../services/chatBackend';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  LayoutGrid,
  MessageSquare,
  Minus,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  X,
} from '../../common/icons';
import toast from 'react-hot-toast';
import { Avatar } from '../../common/Avatar';
import { ConfirmDeleteModal } from '../../common/ConfirmDeleteModal';
import { EmojiPickerPopover } from '../../common/EmojiPickerPopover';
import { RichCommentBody } from '../comments/RichCommentBody';
import { SmartCommentInput, type SmartCommentComposerApi } from '../comments/SmartCommentInput';
import { useAuthStore } from '../../../store/authStore';
import { useWorkspaceDirectory } from '../../../hooks/useWorkspaceData';
import { useTranslation } from '../../../i18n/translations';
import {
  CHAT_BUBBLE_SYNC_EVENT,
  closeMiniDm,
  markChatThreadRead,
  openMiniDm,
  readBubbleMode,
  readBubblePosition,
  readOpenMiniDms,
  readPrivacyBlur,
  writeBubbleMode,
  writeBubblePosition,
  writePrivacyBlur,
} from '../../../services/chatLocalStore';

const ITEM_HOVER_CLASS =
  'border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors';

const UI_MODE_KEY = 'kcoffee_chat_dock_ui_v1';

type DockUiMode = 'card' | 'bubble';

function readDockUiMode(): DockUiMode {
  try {
    return window.localStorage.getItem(UI_MODE_KEY) === 'bubble' ? 'bubble' : 'card';
  } catch {
    return 'card';
  }
}

function writeDockUiMode(mode: DockUiMode) {
  try {
    window.localStorage.setItem(UI_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

function clampDockPos(x: number, y: number, uiMode: DockUiMode): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const dockWidth = uiMode === 'bubble' ? 60 : Math.min(340, Math.max(240, window.innerWidth - 24));
  const maxX = Math.max(12, window.innerWidth - dockWidth - 12);
  const maxY = Math.max(12, window.innerHeight - 76);
  return {
    x: Math.max(12, Math.min(x, maxX)),
    y: Math.max(12, Math.min(y, maxY)),
  };
}

function formatPreviewText(raw: string): string {
  return raw.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
}


const MINI_SIZE_STORAGE_PREFIX = 'kcoffee_chat_dock_size_v1';
const DEFAULT_MINI_SIZE = { width: 340, height: 390 };

function clampMiniSize(width: number, height: number) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  return {
    width: Math.max(300, Math.min(Math.round(width), Math.min(720, vw - 24))),
    height: Math.max(320, Math.min(Math.round(height), Math.min(720, vh - 24))),
  };
}

function readMiniPopupSize(userId?: string | number | null) {
  if (typeof window === 'undefined') return DEFAULT_MINI_SIZE;
  try {
    const key = userId ? `${MINI_SIZE_STORAGE_PREFIX}:${userId}` : MINI_SIZE_STORAGE_PREFIX;
    const raw = window.localStorage.getItem(key);
    if (!raw) return DEFAULT_MINI_SIZE;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.width === 'number' && typeof parsed?.height === 'number') {
      return clampMiniSize(parsed.width, parsed.height);
    }
  } catch {}
  return DEFAULT_MINI_SIZE;
}

function writeMiniPopupSize(userId: string | number | null | undefined, size: { width: number; height: number }) {
  if (typeof window === 'undefined') return;
  try {
    const key = userId ? `${MINI_SIZE_STORAGE_PREFIX}:${userId}` : MINI_SIZE_STORAGE_PREFIX;
    window.localStorage.setItem(key, JSON.stringify(size));
  } catch {}
}

export const FloatingChatDock: React.FC = () => {
  const { t, lang } = useTranslation();
  const profile = useAuthStore((s) => s.profile);
  const { data: directoryData } = useWorkspaceDirectory(Boolean(profile));

  const [bubbleMode, setBubbleMode] = useState<boolean>(() => readBubbleMode());
  const [uiMode, setUiMode] = useState<DockUiMode>(() => readDockUiMode());
  const messagesMap = useDmLatest(bubbleMode);
  const unreadCounts = useChatUnreadCounts(bubbleMode);
  const [privacyBlur, setPrivacyBlur] = useState<boolean>(() => readPrivacyBlur());
  const [stackExpanded, setStackExpanded] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hoveredBubbleId, setHoveredBubbleId] = useState<string | null>(null);
  const [activeMiniDmId, setActiveMiniDmId] = useState<string | null>(() => {
    const existing = readOpenMiniDms();
    return existing.length > 0 ? existing[existing.length - 1] : null;
  });
  const [popupClosing, setPopupClosing] = useState<boolean>(false);
  const sendingTo = useRef(new Set<string>());
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    const mode = readDockUiMode();
    const saved = readBubblePosition();
    if (saved) return clampDockPos(saved.x, saved.y, mode);
    const defaultX = typeof window !== 'undefined' ? Math.max(12, window.innerWidth - (mode === 'bubble' ? 84 : 360)) : 72;
    const defaultY = typeof window !== 'undefined' ? Math.max(12, window.innerHeight - 84) : 600;
    return clampDockPos(defaultX, defaultY, mode);
  });

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const didDragRef = useRef(false);
  const dockRootRef = useRef<HTMLDivElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const pendingScrollRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const [popupSize, setPopupSize] = useState<{ width: number; height: number }>(() => readMiniPopupSize(profile?.id));
  const [isResizing, setIsResizing] = useState(false);
  const miniComposerApiRef = useRef<SmartCommentComposerApi | null>(null);
  const [miniCanSend, setMiniCanSend] = useState(false);
  const [miniReplyingTo, setMiniReplyingTo] = useState<{ id: string; authorName: string; body: string } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgDraft, setEditingMsgDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; anchorEl?: HTMLElement | null } | null>(null);
  const [miniMsgEmojiPicker, setMiniMsgEmojiPicker] = useState<{ msgId: string; anchorEl: HTMLElement; align: 'left' | 'right' } | null>(null);
  const miniMsgEmojiAnchorRef = useRef<HTMLElement | null>(null);
  miniMsgEmojiAnchorRef.current = miniMsgEmojiPicker?.anchorEl || null;
  const [miniDraftNonce, setMiniDraftNonce] = useState(0);
  const miniDraftMsgId = useMemo(() => crypto.randomUUID(), [activeMiniDmId, miniDraftNonce]);
  const resizeStateRef = useRef<{
    active: boolean;
    dir: 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    origW: number;
    origH: number;
    origPosX: number;
    origPosY: number;
  }>({ active: false, dir: 'nw', startX: 0, startY: 0, origW: 340, origH: 390, origPosX: 0, origPosY: 0 });
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPopupSize(readMiniPopupSize(profile?.id));
  }, [profile?.id]);

  useEffect(() => {
    setHighlightedMsgId(null);
    setMiniReplyingTo(null);
    setEditingMsgId(null);
    setEditingMsgDraft('');
    setMiniMsgEmojiPicker(null);
  }, [activeMiniDmId]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const rs = resizeStateRef.current;
      if (!rs.active) return;
      const dx = e.clientX - rs.startX;
      const dy = e.clientY - rs.startY;
      let nextW = rs.origW;
      let nextH = rs.origH;
      let nextX = rs.origPosX;

      if (rs.dir.includes('e')) nextW = rs.origW + dx;
      if (rs.dir.includes('w')) {
        nextW = rs.origW - dx;
      }
      if (rs.dir.includes('n')) nextH = rs.origH - dy;
      if (rs.dir.includes('s')) nextH = rs.origH + dy;

      const clamped = clampMiniSize(nextW, nextH);
      if (rs.dir.includes('w')) {
        nextX = Math.max(12, Math.min(window.innerWidth - 72, rs.origPosX + (rs.origW - clamped.width)));
      } else {
        const vw = window.innerWidth;
        if (nextX + clamped.width > vw - 12) {
          nextX = Math.max(12, vw - 12 - clamped.width);
        }
      }

      setPopupSize(clamped);
      setPos((prev) => ({ ...prev, x: nextX }));
    };

    const onUp = () => {
      const rs = resizeStateRef.current;
      if (!rs.active) return;
      rs.active = false;
      setIsResizing(false);
      setPopupSize((cur) => {
        writeMiniPopupSize(profile?.id, cur);
        return cur;
      });
      setPos((cur) => {
        const clampedPos = clampDockPos(cur.x, cur.y, readDockUiMode());
        writeBubblePosition(clampedPos);
        return clampedPos;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [profile?.id]);

  useEffect(() => {
    if (!stackExpanded || activeMiniDmId) return;
    const onOutside = (e: PointerEvent) => {
      if (dockRootRef.current && !dockRootRef.current.contains(e.target as Node)) {
        setStackExpanded(false);
        setSearchOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('pointerdown', onOutside, true);
    return () => document.removeEventListener('pointerdown', onOutside, true);
  }, [stackExpanded, activeMiniDmId]);

  const prevOpenDmsRef = useRef<string[]>(readOpenMiniDms());
  useEffect(() => {
    const syncBubble = () => {
      setBubbleMode(readBubbleMode());
      const nextDms = readOpenMiniDms();
      const prevDms = prevOpenDmsRef.current;
      prevOpenDmsRef.current = nextDms;
      setPrivacyBlur(readPrivacyBlur());
      const dmsChanged =
        nextDms.length !== prevDms.length ||
        nextDms.some((id, idx) => id !== prevDms[idx]);
      if (dmsChanged) {
        setActiveMiniDmId((cur) => (cur && nextDms.includes(cur) ? cur : nextDms[nextDms.length - 1] ?? null));
      } else {
        setActiveMiniDmId((cur) => (cur && !nextDms.includes(cur) ? null : cur));
      }
    };
    window.addEventListener(CHAT_BUBBLE_SYNC_EVENT, syncBubble);
    return () => {
      window.removeEventListener(CHAT_BUBBLE_SYNC_EVENT, syncBubble);
    };
  }, []);

  useEffect(() => {
    const onResize = () => setPos((prev) => clampDockPos(prev.x, prev.y, uiMode));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [uiMode]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragStateRef.current.moved = true;
        didDragRef.current = true;
      }
      if (dragStateRef.current.moved) {
        setPos(clampDockPos(dragStateRef.current.origX + dx, dragStateRef.current.origY + dy, uiMode));
      }
    };
    const onUp = () => {
      if (!dragStateRef.current.active) return;
      const wasMoved = dragStateRef.current.moved;
      dragStateRef.current.active = false;
      if (wasMoved) {
        setPos((cur) => {
          writeBubblePosition(cur);
          return cur;
        });
      }
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 60);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [uiMode]);

  const [miniEmojiAnchor, setMiniEmojiAnchor] = useState<HTMLElement | null>(null);
  const miniEmojiAnchorRef = useRef<HTMLElement | null>(null);
  miniEmojiAnchorRef.current = miniEmojiAnchor;

  const allActivePeople = useMemo(() => {
    const users = directoryData?.users || [];
    const active = users.filter((u) => u.is_active !== false);
    const others = active.filter((u) => !profile?.id || String(u.id) !== String(profile.id));
    const self = active.find((u) => profile?.id && String(u.id) === String(profile.id));
    return self ? [...others, self] : others;
  }, [directoryData?.users, profile?.id]);

  // Only show people who actually have messages, sorted by most recent message timestamp (no 5-person cap)
  const messagedPeople = useMemo(() => {
    return allActivePeople
      .filter((u) => (messagesMap[`dm:${u.id}`] || []).length > 0)
      .sort((a, b) => {
        const aMsgs = messagesMap[`dm:${a.id}`] || [];
        const bMsgs = messagesMap[`dm:${b.id}`] || [];
        const aLast = aMsgs.length > 0 ? Date.parse(aMsgs[aMsgs.length - 1].createdAt) || 0 : 0;
        const bLast = bMsgs.length > 0 ? Date.parse(bMsgs[bMsgs.length - 1].createdAt) || 0 : 0;
        return bLast - aLast;
      });
  }, [allActivePeople, messagesMap]);

  const boardPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (searchOpen && q) {
      return allActivePeople
        .filter((u) => (u.name || '').toLowerCase().includes(q))
        .sort((a, b) => {
          const aMsgs = messagesMap[`dm:${a.id}`] || [];
          const bMsgs = messagesMap[`dm:${b.id}`] || [];
          const aLast = aMsgs.length > 0 ? Date.parse(aMsgs[aMsgs.length - 1].createdAt) || 0 : 0;
          const bLast = bMsgs.length > 0 ? Date.parse(bMsgs[bMsgs.length - 1].createdAt) || 0 : 0;
          return bLast - aLast;
        });
    }
    return messagedPeople;
  }, [searchOpen, searchQuery, allActivePeople, messagedPeople, messagesMap]);

  const splitPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = q
      ? allActivePeople.filter((u) => (u.name || '').toLowerCase().includes(q))
      : allActivePeople;
    return [...base].sort((a, b) => {
      const aMsgs = messagesMap[`dm:${a.id}`] || [];
      const bMsgs = messagesMap[`dm:${b.id}`] || [];
      const aLast = aMsgs.length > 0 ? Date.parse(aMsgs[aMsgs.length - 1].createdAt) || 0 : 0;
      const bLast = bMsgs.length > 0 ? Date.parse(bMsgs[bMsgs.length - 1].createdAt) || 0 : 0;
      if (aLast !== bLast) return bLast - aLast;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [allActivePeople, messagesMap, searchQuery]);

  const activePerson = useMemo(() => {
    if (activeMiniDmId) {
      return (
        allActivePeople.find((p) => String(p.id) === activeMiniDmId) || {
          id: activeMiniDmId,
          name:
            activeMiniDmId === String(profile?.id)
              ? profile?.name || t('chat.youBadge')
              : `User #${activeMiniDmId}`,
          avatar_url: activeMiniDmId === String(profile?.id) ? profile?.avatar_url : null,
        }
      );
    }
    return (
      messagedPeople[0] ||
      allActivePeople[0] || {
        id: String(profile?.id || 'me'),
        name: profile?.name || t('chat.youBadge'),
        avatar_url: profile?.avatar_url || null,
      }
    );
  }, [activeMiniDmId, messagedPeople, allActivePeople, profile?.avatar_url, profile?.id, profile?.name, t]);

  const activeThreadMessages = useChatThread(bubbleMode && activeMiniDmId ? 'dm:'+activeMiniDmId : '').messages;

  useEffect(() => {
    if (!activeMiniDmId || !profile?.id) return;
    markChatThreadRead(profile.id, `dm:${activeMiniDmId}`);
  }, [activeMiniDmId, activeThreadMessages.length, profile?.id]);

  useEffect(() => {
    if (!activeMiniDmId || !bodyScrollRef.current) return;
    const smooth = pendingScrollRef.current;
    pendingScrollRef.current = false;
    window.requestAnimationFrame(() => {
      const el = bodyScrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    });
  }, [activeMiniDmId, activeThreadMessages.length]);

  if (!bubbleMode || !profile) return null;

  const startResize = (dir: 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    resizeStateRef.current = {
      active: true,
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origW: popupSize.width,
      origH: popupSize.height,
      origPosX: pos.x,
      origPosY: pos.y,
    };
  };


  const toggleMiniReaction = async (msgId: string, emoji: string) => {
    await chatWrite('react', { id: msgId, emoji });
  };

  const commitMiniEdit = async (msgId: string) => {
    const trimmed = editingMsgDraft.trim();
    if (!trimmed) return;
    if (await chatWrite('edit', { id: msgId, body: trimmed })) {
      setEditingMsgId(null);
      setEditingMsgDraft('');
    }
  };

  const deleteMiniMessage = async (msgId: string) => {
    if (await chatWrite('delete', { id: msgId })) {
      toast.success(lang === 'en' ? 'Message deleted' : 'Đã xóa tin nhắn');
    }
  };

  const jumpToMiniMessage = (targetId: string) => {
    const container = bodyScrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-mini-msg-id="${CSS.escape(targetId)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(targetId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === targetId ? null : cur));
    }, 2400);
  };

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(lang === 'en' ? 'en-US' : 'vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });

  const startDrag = (e: React.PointerEvent, allowButtons = false) => {
    if (!allowButtons && (e.target as HTMLElement).closest('button, input')) return;
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const switchUiMode = (nextMode: DockUiMode, expandAfter = false) => {
    setUiMode(nextMode);
    writeDockUiMode(nextMode);
    setStackExpanded(expandAfter);
    setSearchOpen(false);
    setSearchQuery('');
    setPos((prev) => {
      const clamped = clampDockPos(prev.x, prev.y, nextMode);
      writeBubblePosition(clamped);
      return clamped;
    });
  };

  const handleClosePopupWithAnimation = (expandStackAfter: boolean, removeFromOpenDms?: string) => {
    if (popupClosing) return;
    setPopupClosing(true);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      if (removeFromOpenDms) {
        closeMiniDm(removeFromOpenDms);
      }
      setActiveMiniDmId(null);
      setPopupClosing(false);
      setStackExpanded(expandStackAfter);
    }, 240);
  };

  const handleSendMini = async (targetUserId: string, submittedBody?: string) => {
    const text = (submittedBody ?? drafts[targetUserId] ?? '').trim();
    if (!text || sendingTo.current.has(targetUserId)) return;
    sendingTo.current.add(targetUserId);
    try {
      const args: Record<string, unknown> = { id: miniDraftMsgId, peer: targetUserId, body: text };
      if (miniReplyingTo) args.replyTo = miniReplyingTo;
      if (await chatWrite('send', args)) {
        if (profile?.id) markChatThreadRead(profile.id, `dm:${targetUserId}`);
        setDrafts((prev) => ({ ...prev, [targetUserId]: '' }));
        setMiniReplyingTo(null);
        setMiniDraftNonce((n) => n + 1);
        pendingScrollRef.current = true;
        window.requestAnimationFrame(() => {
          const el = bodyScrollRef.current;
          if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        });
      }
    } finally {
      sendingTo.current.delete(targetUserId);
    }
  };

  const activeLatestMsg = messagesMap[`dm:${String(activePerson.id)}`]?.slice(-1)[0];
  const headerSubtitle = activeLatestMsg?.body
    ? formatPreviewText(activeLatestMsg.body)
    : t('chat.directMessages');

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const openBelow = pos.y < 380;
  const availableSpace = openBelow ? Math.max(240, viewportH - pos.y - 16) : Math.max(240, pos.y + 40);
  const popupHeight = Math.min(popupSize.height, Math.max(320, availableSpace));
  const popupWidth = popupSize.width;
  const stackMaxHeight = Math.min(popupSize.height, Math.max(300, availableSpace));
  const popupShiftX = Math.max(12 - pos.x, Math.min(0, viewportW - 12 - pos.x - popupWidth));

  const isCollapsed = !stackExpanded && !activeMiniDmId;
  const isBubbleUi = uiMode === 'bubble';
  const isSplitPane = popupWidth >= 520;
  const dockWidthClass =
    isBubbleUi && !activeMiniDmId
      ? 'w-auto'
      : isCollapsed
      ? 'w-[270px] max-w-[calc(100vw-24px)]'
      : 'w-[var(--dock-popup-w,340px)] max-w-[calc(100vw-24px)]';

  const renderSplitStaffSidebar = () => (
    <aside className="border-r border-slate-200/80 dark:border-slate-700/70 grid grid-rows-[auto_minmax(0,1fr)] min-h-0 overflow-hidden bg-white/35 dark:bg-slate-900/35">
      <div className="px-2.5 py-2 border-b border-slate-200/80 dark:border-slate-700/70 grid gap-1.5">
        <div
          onPointerDown={startDrag}
          title={t('chat.bubbleDragHint')}
          className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 cursor-grab active:cursor-grabbing"
        >
          <MessageSquare size={12} className="text-[#002e6d] dark:text-sky-400 shrink-0" />
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
            {t('chat.directMessages')}
          </span>
        </div>
        <div className="relative">
          <Search
            size={12}
            className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('chat.searchMember')}
            className="w-full h-7 pl-7 pr-2 rounded-[7px] border border-slate-200/90 dark:border-slate-700/80 bg-white/85 dark:bg-[#071325]/85 text-[11px] text-slate-900 dark:text-white outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="h-full min-h-0 overflow-y-auto custom-scrollbar p-1.5 grid content-start gap-1">
        {splitPeople.length === 0 ? (
          <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center py-6 px-2">
            {t('chat.bubbleQuickPick')}
          </p>
        ) : (
          splitPeople.map((person) => {
            const pId = String(person.id);
            const isActive = activeMiniDmId === pId;
            const lastMsg = messagesMap[`dm:${pId}`]?.slice(-1)[0];
            const dmUnread = isActive ? 0 : (unreadCounts.byDm[pId] || 0);
            const preview = lastMsg?.body
              ? formatPreviewText(lastMsg.body)
              : t('chat.bubbleSendPlaceholder', { name: person.name });
            return (
              <button
                key={pId}
                type="button"
                onClick={() => {
                  openMiniDm(pId);
                  markChatThreadRead(profile?.id, `dm:${pId}`);
                  setPopupClosing(false);
                  setActiveMiniDmId(pId);
                  setStackExpanded(false);
                }}
                className={`w-full text-left rounded-[9px] px-2 py-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#002e6d]/12 dark:bg-sky-500/20 ring-1 ring-inset ring-[#002e6d]/25 dark:ring-sky-400/35'
                    : ITEM_HOVER_CLASS
                }`}
              >
                <Avatar
                  name={person.name}
                  src={person.avatar_url || undefined}
                  className="w-7 h-7 text-[10px]"
                />
                <div className="min-w-0">
                  <p
                    className={`text-[11.5px] font-bold truncate ${
                      isActive
                        ? 'text-[#002e6d] dark:text-sky-200'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {person.name}
                  </p>
                  <p
                    className={`text-[10.5px] text-slate-500 dark:text-slate-400 no-crop-blur truncate transition-[filter] duration-150 ${
                      privacyBlur && lastMsg ? 'blur-[4px] select-none' : ''
                    }`}
                  >
                    {preview}
                  </p>
                </div>
                {(lastMsg?.createdAt || dmUnread > 0) && (
                  <div className="grid justify-items-end gap-0.5 shrink-0">
                    {lastMsg?.createdAt && (
                      <span className="text-[9.5px] font-medium text-slate-400 dark:text-slate-500">
                        {formatTime(lastMsg.createdAt)}
                      </span>
                    )}
                    {dmUnread > 0 && (
                      <span className="min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold grid place-items-center leading-none">
                        {dmUnread > 99 ? '99+' : dmUnread}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );

  const dockContent = (
    <div
      ref={dockRootRef}
      style={{ '--dock-x': `${pos.x}px`, '--dock-y': `${pos.y}px`, '--dock-popup-w': `${popupWidth}px` } as React.CSSProperties}
      className={`fixed left-[var(--dock-x)] top-[var(--dock-y)] z-[65] ${dockWidthClass} select-none`}
    >
      <div className="relative w-full">
        {/* A. Mini Chat Popup (when opened; Minus collapses directly down to collapsed pill/avatar) */}
        {activeMiniDmId && (
          <div
            style={{ '--dock-popup-w': `${popupWidth}px`, left: `${popupShiftX}px` } as React.CSSProperties}
            className={`absolute z-10 w-[var(--dock-popup-w)] max-w-[calc(100vw-24px)] ${
              openBelow ? 'top-0' : 'bottom-0'
            }`}
          >
            <div
              key="mini-dm-popup"
              data-open-below={openBelow ? 'true' : 'false'}
              data-closing={popupClosing ? 'true' : 'false'}
              style={{ '--dock-popup-h': `${popupHeight}px` } as React.CSSProperties}
              className={`chat-dock-popup-in popup-liquid-glass relative h-[var(--dock-popup-h)] rounded-[14px] shadow-2xl grid overflow-hidden ${
                isSplitPane ? 'grid-cols-[220px_minmax(0,1fr)]' : 'grid-cols-1 grid-rows-[minmax(0,1fr)]'
              }`}
            >
              {/* Resize handles (edges & corners so user can scale freely) */}
              <div onPointerDown={(e) => startResize('n', e)} className="absolute top-0 inset-x-3 h-1.5 cursor-ns-resize z-20" />
              <div onPointerDown={(e) => startResize('s', e)} className="absolute bottom-0 inset-x-3 h-1.5 cursor-ns-resize z-20" />
              <div onPointerDown={(e) => startResize('w', e)} className="absolute left-0 inset-y-3 w-1.5 cursor-ew-resize z-20" />
              <div onPointerDown={(e) => startResize('e', e)} className="absolute right-0 inset-y-3 w-1.5 cursor-ew-resize z-20" />
              <div onPointerDown={(e) => startResize('nw', e)} className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-30" />
              <div onPointerDown={(e) => startResize('ne', e)} className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-30" />
              <div onPointerDown={(e) => startResize('sw', e)} className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-30" />
              <div onPointerDown={(e) => startResize('se', e)} className="absolute bottom-0 right-0 w-3 h-3 cursor-nwse-resize z-30" />

              {isResizing && (
                <div className="pointer-events-none absolute bottom-2 right-2 z-40 rounded-md bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-white shadow-md">
                  {popupWidth} × {popupHeight}px
                </div>
              )}

              {isSplitPane && renderSplitStaffSidebar()}

              <div className="grid grid-rows-[auto_minmax(0,1fr)_auto] min-w-0 min-h-0 overflow-hidden">
              {/* Draggable Header */}
              <div
                onPointerDown={startDrag}
                title={t('chat.bubbleDragHint')}
                className={`px-2.5 py-2.5 border-b border-slate-200/80 dark:border-slate-700/70 grid items-center gap-1.5 cursor-grab active:cursor-grabbing ${
                  isSplitPane
                    ? 'grid-cols-[auto_minmax(0,1fr)_auto]'
                    : 'grid-cols-[auto_auto_minmax(0,1fr)_auto]'
                }`}
              >
                {!isSplitPane && (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeMiniDmId) closeMiniDm(activeMiniDmId);
                      setActiveMiniDmId(null);
                      setStackExpanded(true);
                    }}
                    title={lang === 'en' ? 'Back to people' : 'Quay lại chọn nhân sự'}
                    aria-label={lang === 'en' ? 'Back to people' : 'Quay lại chọn nhân sự'}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <ChevronLeft size={14} />
                  </button>
                )}
                <Avatar
                  name={activePerson.name}
                  src={activePerson.avatar_url || undefined}
                  className="w-7 h-7 text-[10px]"
                />
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {activePerson.name}
                </span>
                <div className="grid grid-flow-col auto-cols-max items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !privacyBlur;
                      setPrivacyBlur(next);
                      writePrivacyBlur(next);
                    }}
                    title={privacyBlur ? t('chat.bubblePrivacyOff') : t('chat.bubblePrivacyOn')}
                    aria-label={privacyBlur ? t('chat.bubblePrivacyOff') : t('chat.bubblePrivacyOn')}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center cursor-pointer ${
                      privacyBlur
                        ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300'
                        : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                    }`}
                  >
                    {privacyBlur ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleClosePopupWithAnimation(false)}
                    title={t('chat.bubbleMinimize')}
                    aria-label={t('chat.bubbleMinimize')}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <Minus size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleClosePopupWithAnimation(false, activeMiniDmId)}
                    title={t('chat.bubbleCloseAll')}
                    aria-label={t('chat.bubbleCloseAll')}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div
                ref={bodyScrollRef}
                className="min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-3 py-2.5 bg-slate-50/45 dark:bg-slate-950/25"
              >
                <div className="min-h-full grid content-end gap-2 pt-4">
                  {activeThreadMessages.length === 0 ? (
                    <p className="text-[11.5px] text-slate-400 dark:text-slate-500 text-center py-8">
                      {t('chat.bubbleSendPlaceholder', { name: activePerson.name })}
                    </p>
                  ) : (
                    activeThreadMessages.map((msg) => {
                      const isMine = String(msg.authorId) === String(profile.id);
                      const isEditing = editingMsgId === msg.id;
                      const reactionEntries = Object.entries(msg.reactions || {}).filter(
                        ([, reactors]) => Array.isArray(reactors) && reactors.length > 0
                      );
                      return (
                        <div
                          key={msg.id}
                          data-mini-msg-id={msg.id}
                          className={`chat-dock-msg-in grid ${isMine ? 'justify-items-end' : 'justify-items-start'}`}
                        >
                          <div className={`relative group/bubble max-w-[85%] min-w-0 grid ${isMine ? 'justify-items-end' : 'justify-items-start'}`}>
                            {!isEditing && (
                              <div
                                data-hover-bar="true"
                                onMouseDown={(e) => e.preventDefault()}
                                className={`opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto transition-opacity absolute -top-4 z-20 rounded-[8px] dropdown-liquid-glass shadow-md px-1 py-0.5 grid grid-flow-col auto-cols-max items-center gap-0.5 ${
                                  isMine ? 'right-0' : 'left-0'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMiniReplyingTo({ id: msg.id, authorName: msg.authorName, body: msg.body });
                                    miniComposerApiRef.current?.focus();
                                  }}
                                  title={lang === 'en' ? 'Reply' : 'Trả lời'}
                                  aria-label={lang === 'en' ? 'Reply' : 'Trả lời'}
                                  className="w-5 h-5 rounded-[5px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                                >
                                  <Reply size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(msg.body);
                                      toast.success(lang === 'en' ? 'Copied' : 'Đã sao chép');
                                    } catch {}
                                  }}
                                  title={lang === 'en' ? 'Copy' : 'Sao chép'}
                                  aria-label={lang === 'en' ? 'Copy' : 'Sao chép'}
                                  className="w-5 h-5 rounded-[5px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                                >
                                  <Copy size={11} />
                                </button>
                                {isMine && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMsgId(msg.id);
                                        setEditingMsgDraft(msg.body);
                                      }}
                                      title={lang === 'en' ? 'Edit' : 'Chỉnh sửa'}
                                      aria-label={lang === 'en' ? 'Edit' : 'Chỉnh sửa'}
                                      className="w-5 h-5 rounded-[5px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                                    >
                                      <Edit3 size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => setDeleteTarget({ id: msg.id, anchorEl: e.currentTarget })}
                                      title={lang === 'en' ? 'Delete' : 'Xóa'}
                                      aria-label={lang === 'en' ? 'Delete' : 'Xóa'}
                                      className="w-5 h-5 rounded-[5px] grid place-items-center text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  </>
                                )}
                              </div>
                            )}

                            <div className="relative w-full min-w-0">
                            <div
                              data-highlighted={highlightedMsgId === msg.id ? 'true' : undefined}
                              className={`w-full min-w-0 rounded-[12px] px-2.5 py-1.5 text-xs ${
                                isMine
                                  ? 'rounded-br-sm chat-bubble-mine'
                                  : 'rounded-bl-sm chat-bubble-other'
                              }`}
                            >
                              {isEditing ? (
                                <div className="space-y-1.5">
                                  <textarea
                                    rows={2}
                                    autoFocus
                                    value={editingMsgDraft}
                                    onChange={(e) => setEditingMsgDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                        e.preventDefault();
                                        void commitMiniEdit(msg.id);
                                      } else if (e.key === 'Escape') {
                                        setEditingMsgId(null);
                                      }
                                    }}
                                    className="w-full min-w-[180px] rounded-[7px] px-2 py-1 text-xs bg-white/90 text-slate-900 dark:bg-slate-900/90 dark:text-white border border-slate-300 dark:border-slate-600 outline-none"
                                  />
                                  <div className="grid grid-flow-col auto-cols-max justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingMsgId(null)}
                                      className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                                    >
                                      {t('common.cancel')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void commitMiniEdit(msg.id)}
                                      className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                                    >
                                      {t('common.save')}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  className={`transition-[filter] duration-150 ${
                                    privacyBlur ? 'blur-[5px] select-none hover:blur-0' : ''
                                  }`}
                                >
                                  {msg.replyTo && (
                                    <button
                                      type="button"
                                      onClick={() => jumpToMiniMessage(msg.replyTo!.id)}
                                      className={`w-full min-w-0 text-left mb-1 px-2 py-1 rounded-[7px] border-l-2 grid gap-0.5 cursor-pointer transition-colors ${
                                        isMine
                                          ? 'border-[#002e6d] dark:border-sky-300/90 bg-[#002e6d]/[0.07] hover:bg-[#002e6d]/[0.11] dark:bg-white/15 dark:hover:bg-white/22 text-slate-700 dark:text-white'
                                          : 'border-[#002e6d] dark:border-sky-400 bg-slate-900/[0.06] hover:bg-slate-900/[0.1] dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200'
                                      }`}
                                    >
                                      <span
                                        className={`text-[10px] font-bold truncate ${
                                          isMine ? 'text-[#002e6d] dark:text-sky-200' : 'text-primary dark:text-sky-300'
                                        }`}
                                      >
                                        {msg.replyTo.authorName}
                                      </span>
                                      <span
                                        className={`text-[10.5px] truncate ${
                                          isMine ? 'text-slate-600 dark:text-blue-100/90' : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {msg.replyTo.body}
                                      </span>
                                    </button>
                                  )}
                                  <RichCommentBody body={msg.body} isMineBubble={isMine} />
                                </div>
                              )}
                              <div className={`grid grid-flow-col auto-cols-max items-center gap-1.5 mt-0.5 ${isMine ? 'justify-end' : 'justify-start'}`}>
                                <span
                                  className={`text-[9.5px] ${
                                    isMine ? 'text-slate-500 dark:text-sky-200/75' : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  {formatTime(msg.createdAt)}
                                </span>
                                {msg.editedAt && (
                                  <span
                                    className={`text-[9px] italic ${
                                      isMine ? 'text-slate-500/80 dark:text-sky-200/65' : 'text-slate-400 dark:text-slate-500'
                                    }`}
                                  >
                                    ({lang === 'en' ? 'edited' : 'đã sửa'})
                                  </span>
                                )}
                              </div>
                            </div>
                            {!isEditing && (
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const anchorEl = e.currentTarget;
                                  setMiniMsgEmojiPicker((cur) =>
                                    cur?.msgId === msg.id ? null : { msgId: msg.id, anchorEl, align: isMine ? 'left' : 'right' }
                                  );
                                }}
                                title={t('chat.addEmoji')}
                                aria-label={t('chat.addEmoji')}
                                className={`absolute -bottom-2 z-20 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-600/80 shadow-sm hover:scale-110 grid place-items-center text-slate-500 hover:text-[#002e6d] dark:text-slate-300 dark:hover:text-sky-300 opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto focus-visible:opacity-100 transition-all cursor-pointer ${
                                  isMine ? '-left-2' : '-right-2'
                                }`}
                              >
                                <Smile size={13} />
                              </button>
                            )}
                            </div>

                            {reactionEntries.length > 0 && (
                              <div className="grid grid-flow-col auto-cols-max items-center gap-1 mt-1">
                                {reactionEntries.map(([emoji, reactors]) => {
                                  const reacted = profile?.id ? reactors.some((uid) => String(uid) === String(profile.id)) : false;
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => void toggleMiniReaction(msg.id, emoji)}
                                      title={reactors.map((uid) => allActivePeople.find((u) => String(u.id) === String(uid))?.name || String(uid)).join(', ')}
                                      className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-medium grid grid-flow-col auto-cols-max items-center gap-1 border transition-colors cursor-pointer ${
                                        reacted
                                          ? 'bg-[#002e6d]/12 border-[#002e6d]/35 text-[#002e6d] dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-200'
                                          : 'bg-white/75 border-slate-200/80 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-200'
                                      }`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="text-[10px] font-bold">{reactors.length}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Footer (Emoji moved next to Send, aligned evenly, plus Reply banner when replying) */}
              <div className="border-t border-slate-200/80 dark:border-slate-700/70">
                {miniReplyingTo && (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-1 border-b border-slate-200/70 dark:border-slate-700/60 bg-blue-50/70 dark:bg-sky-500/10">
                    <span className="text-[11px] text-slate-700 dark:text-slate-200 truncate">
                      <span className="font-semibold text-primary dark:text-sky-300">
                        {lang === 'en' ? `Replying to ${miniReplyingTo.authorName}: ` : `Trả lời ${miniReplyingTo.authorName}: `}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{miniReplyingTo.body}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setMiniReplyingTo(null)}
                      title={t('common.cancel')}
                      aria-label={t('common.cancel')}
                      className="w-5 h-5 rounded-[5px] grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 p-2">
                  <div className="min-w-0 max-h-24 overflow-y-auto custom-scrollbar py-0.5">
                    <SmartCommentInput
                      key={`mini:${activeMiniDmId}`}
                      chatMessageId={miniDraftMsgId}
                      value={drafts[activeMiniDmId] || ''}
                      onChange={(val) =>
                        setDrafts((prev) => ({ ...prev, [activeMiniDmId]: val }))
                      }
                      onSubmit={(finalBody) => handleSendMini(activeMiniDmId, finalBody)}
                      people={allActivePeople}
                      placeholder={t('chat.bubbleSendPlaceholder', { name: activePerson.name })}
                      hideRightActions
                      embeddedBare
                      composerApiRef={miniComposerApiRef}
                      onCanSendChange={setMiniCanSend}
                    />
                  </div>
                  <div className="grid grid-flow-col auto-cols-max items-center gap-1 self-end">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const anchorEl = e.currentTarget;
                        setMiniEmojiAnchor((cur) => (cur ? null : anchorEl));
                      }}
                      title={t('chat.addEmoji')}
                      aria-label={t('chat.addEmoji')}
                      className="w-8 h-8 rounded-[8px] grid place-items-center text-slate-500 dark:text-slate-400 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer transition-colors"
                    >
                      <Smile size={15} />
                    </button>
                    <button
                      type="button"
                      disabled={!miniCanSend && !(drafts[activeMiniDmId] || '').trim()}
                      onClick={() => miniComposerApiRef.current?.submit()}
                      aria-label={t('chat.modeMessage')}
                      className="w-8 h-8 rounded-[8px] bg-[#002e6d] text-white grid place-items-center hover:bg-[#002150] disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <Send size={13} />
                    </button>
                  </div>
                </div>
              </div>
              </div>
              {miniMsgEmojiPicker && (
                <EmojiPickerPopover
                  anchorRef={miniMsgEmojiAnchorRef}
                  align={miniMsgEmojiPicker.align}
                  onClose={() => setMiniMsgEmojiPicker(null)}
                  onSelect={(emoji) => {
                    void toggleMiniReaction(miniMsgEmojiPicker.msgId, emoji);
                    setMiniMsgEmojiPicker(null);
                  }}
                />
              )}
              {miniEmojiAnchor && (
                <EmojiPickerPopover
                  anchorRef={miniEmojiAnchorRef}
                  align="right"
                  onClose={() => setMiniEmojiAnchor(null)}
                  onSelect={(emoji) => {
                    if (miniComposerApiRef.current) {
                      miniComposerApiRef.current.insertText(emoji);
                    } else {
                      setDrafts((prev) => ({
                        ...prev,
                        [activeMiniDmId]: `${prev[activeMiniDmId] || ''}${emoji}`,
                      }));
                    }
                  }}
                />
              )}
            </div>
          </div>
        )}

        {/* B1. Card UI Mode — Unified 1-Board (only messaged people + Search toggle) */}
        {!activeMiniDmId && !isBubbleUi && (
          <div
            data-expanded={stackExpanded ? 'true' : 'false'}
            data-open-below={openBelow ? 'true' : 'false'}
            aria-hidden={!stackExpanded}
            style={{ '--dock-popup-w': `${popupWidth}px`, left: `${popupShiftX}px` } as React.CSSProperties}
            className={`chat-dock-stack absolute w-[var(--dock-popup-w)] max-w-[calc(100vw-24px)] z-10 ${
              openBelow ? 'top-0' : 'bottom-0'
            }`}
          >
            <div
              style={{ '--dock-stack-h': `${stackMaxHeight}px` } as React.CSSProperties}
              className={`popup-liquid-glass relative h-[var(--dock-stack-h)] rounded-[14px] shadow-2xl grid overflow-hidden ${
                isSplitPane
                  ? 'grid-cols-[220px_minmax(0,1fr)]'
                  : searchOpen
                    ? 'grid-rows-[auto_auto_minmax(0,1fr)]'
                    : 'grid-rows-[auto_minmax(0,1fr)]'
              }`}
            >
              <div onPointerDown={(e) => startResize('n', e)} className="absolute top-0 inset-x-3 h-1.5 cursor-ns-resize z-20" />
              <div onPointerDown={(e) => startResize('s', e)} className="absolute bottom-0 inset-x-3 h-1.5 cursor-ns-resize z-20" />
              <div onPointerDown={(e) => startResize('w', e)} className="absolute left-0 inset-y-3 w-1.5 cursor-ew-resize z-20" />
              <div onPointerDown={(e) => startResize('e', e)} className="absolute right-0 inset-y-3 w-1.5 cursor-ew-resize z-20" />
              <div onPointerDown={(e) => startResize('nw', e)} className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-30" />
              <div onPointerDown={(e) => startResize('ne', e)} className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-30" />
              <div onPointerDown={(e) => startResize('sw', e)} className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-30" />
              <div onPointerDown={(e) => startResize('se', e)} className="absolute bottom-0 right-0 w-3 h-3 cursor-nwse-resize z-30" />
              {isResizing && (
                <div className="pointer-events-none absolute bottom-2 right-2 z-40 rounded-md bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-white shadow-md">
                  {popupWidth} × {stackMaxHeight}px
                </div>
              )}

              {isSplitPane ? (
                <>
                  {renderSplitStaffSidebar()}
                  <div className="grid grid-rows-[auto_minmax(0,1fr)] min-w-0 min-h-0 overflow-hidden">
                    <div
                      onPointerDown={startDrag}
                      title={t('chat.bubbleDragHint')}
                      className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-700/70 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 cursor-grab active:cursor-grabbing"
                    >
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                        {lang === 'en' ? 'Quick Chat' : 'Nhắn tin nhanh'}
                      </span>
                      <div className="grid grid-flow-col auto-cols-max items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = !privacyBlur;
                            setPrivacyBlur(next);
                            writePrivacyBlur(next);
                          }}
                          title={privacyBlur ? t('chat.bubblePrivacyOff') : t('chat.bubblePrivacyOn')}
                          aria-label={privacyBlur ? t('chat.bubblePrivacyOff') : t('chat.bubblePrivacyOn')}
                          className={`w-6 h-6 rounded-[6px] grid place-items-center cursor-pointer ${
                            privacyBlur
                              ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300'
                              : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                          }`}
                        >
                          {privacyBlur ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStackExpanded(false);
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          title={t('chat.bubbleMinimize')}
                          aria-label={t('chat.bubbleMinimize')}
                          className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                        >
                          <Minus size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => writeBubbleMode(false)}
                          title={t('chat.bubbleToggleOff')}
                          aria-label={t('chat.bubbleToggleOff')}
                          className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="grid place-items-center p-6 text-center">
                      <div className="grid justify-items-center gap-2 max-w-[240px]">
                        <div className="w-10 h-10 rounded-full bg-[#002e6d]/10 dark:bg-sky-500/15 text-[#002e6d] dark:text-sky-300 grid place-items-center">
                          <MessageSquare size={18} />
                        </div>
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {lang === 'en'
                            ? 'Select a person on the left to start chatting'
                            : 'Chọn một nhân sự bên trái để nhắn tin nhanh'}
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
              <div
                onPointerDown={startDrag}
                title={t('chat.bubbleDragHint')}
                className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-700/70 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 cursor-grab active:cursor-grabbing"
              >
                <MessageSquare size={13} className="text-[#002e6d] dark:text-sky-400" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
                  {t('chat.directMessages')}
                </span>
                <div className="grid grid-flow-col auto-cols-max items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen((prev) => !prev);
                      setSearchQuery('');
                    }}
                    title={t('chat.searchMember')}
                    aria-label={t('chat.searchMember')}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center cursor-pointer ${
                      searchOpen
                        ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300'
                        : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                    }`}
                  >
                    <Search size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !privacyBlur;
                      setPrivacyBlur(next);
                      writePrivacyBlur(next);
                    }}
                    title={privacyBlur ? t('chat.bubblePrivacyOff') : t('chat.bubblePrivacyOn')}
                    aria-label={privacyBlur ? t('chat.bubblePrivacyOff') : t('chat.bubblePrivacyOn')}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center cursor-pointer ${
                      privacyBlur
                        ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-300'
                        : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                    }`}
                  >
                    {privacyBlur ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStackExpanded(false);
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    title={t('chat.bubbleMinimize')}
                    aria-label={t('chat.bubbleMinimize')}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <Minus size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => writeBubbleMode(false)}
                    title={t('chat.bubbleToggleOff')}
                    aria-label={t('chat.bubbleToggleOff')}
                    className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              {searchOpen && (
                <div className="px-2.5 pt-2 pb-1">
                  <div className="relative">
                    <Search
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('chat.searchMember')}
                      autoFocus
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-[8px] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-[#071325] text-xs text-slate-900 dark:text-white outline-none focus:border-primary"
                    />
                  </div>
                </div>
              )}

              <div className="h-full min-h-0 overflow-y-auto custom-scrollbar p-1.5 grid content-start gap-1">
                {boardPeople.length === 0 ? (
                  <p className="text-[11.5px] text-slate-400 dark:text-slate-500 text-center py-6 px-3">
                    {t('chat.bubbleQuickPick')}
                  </p>
                ) : (
                  boardPeople.map((person, idx) => {
                    const pId = String(person.id);
                    const lastMsg = messagesMap[`dm:${pId}`]?.slice(-1)[0];
                    const dmUnread = activeMiniDmId === pId ? 0 : (unreadCounts.byDm[pId] || 0);
                    const preview = lastMsg?.body
                      ? formatPreviewText(lastMsg.body)
                      : t('chat.bubbleSendPlaceholder', { name: person.name });
                    const fromBottom = boardPeople.length - 1 - idx;
                    return (
                      <button
                        key={pId}
                        type="button"
                        tabIndex={stackExpanded ? 0 : -1}
                        style={
                          {
                            '--stack-from-bottom': fromBottom,
                            '--stack-from-top': idx,
                          } as React.CSSProperties
                        }
                        onClick={() => {
                          openMiniDm(pId);
                          markChatThreadRead(profile?.id, `dm:${pId}`);
                          setPopupClosing(false);
                          setActiveMiniDmId(pId);
                          setStackExpanded(false);
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className={`chat-dock-stack-card w-full text-left rounded-[10px] px-2.5 py-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 cursor-pointer ${ITEM_HOVER_CLASS}`}
                      >
                        <Avatar
                          name={person.name}
                          src={person.avatar_url || undefined}
                          className="w-8 h-8 text-xs"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {person.name}
                          </p>
                          <p
                            className={`text-[11px] text-slate-500 dark:text-slate-400 no-crop-blur truncate transition-[filter] duration-150 ${
                              privacyBlur && lastMsg ? 'blur-[4px] select-none' : ''
                            }`}
                          >
                            {preview}
                          </p>
                        </div>
                        {(lastMsg?.createdAt || dmUnread > 0) && (
                          <div className="grid justify-items-end gap-1 shrink-0">
                            {lastMsg?.createdAt && (
                              <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                                {formatTime(lastMsg.createdAt)}
                              </span>
                            )}
                            {dmUnread > 0 && (
                              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-bold grid place-items-center leading-none">
                                {dmUnread > 99 ? '99+' : dmUnread}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* B2. Bubble UI Mode — Vertical Avatar Capsule when clicked */}
        {!activeMiniDmId && isBubbleUi && (
          <div
            data-expanded={stackExpanded ? 'true' : 'false'}
            data-open-below={openBelow ? 'true' : 'false'}
            aria-hidden={!stackExpanded}
            className={`chat-dock-stack absolute left-0 z-10 ${
              openBelow ? 'top-0' : 'bottom-0'
            }`}
          >
            <div
              onPointerDown={(e) => startDrag(e, true)}
              className="popup-liquid-glass rounded-full p-1.5 shadow-2xl grid gap-1.5 justify-items-center overflow-visible cursor-grab active:cursor-grabbing"
            >
              {(messagedPeople.length > 0 ? messagedPeople.slice(0, 5) : [activePerson]).map((person, idx, arr) => {
                const pId = String(person.id);
                const fromBottom = arr.length - 1 - idx;
                return (
                  <div
                    key={pId}
                    style={
                      {
                        '--stack-from-bottom': fromBottom,
                        '--stack-from-top': idx,
                      } as React.CSSProperties
                    }
                    className="chat-dock-stack-card relative"
                    onMouseEnter={() => setHoveredBubbleId(pId)}
                    onMouseLeave={() => setHoveredBubbleId((cur) => (cur === pId ? null : cur))}
                  >
                    {hoveredBubbleId === pId && (
                      <span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-2 px-2 py-0.5 rounded-[6px] text-[11px] font-semibold whitespace-nowrap bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-md z-30">
                        {person.name}
                      </span>
                    )}
                    <button
                      type="button"
                      tabIndex={stackExpanded ? 0 : -1}
                      onClick={() => {
                        if (didDragRef.current) return;
                        openMiniDm(pId);
                        setPopupClosing(false);
                        setActiveMiniDmId(pId);
                        setStackExpanded(false);
                      }}
                      aria-label={person.name}
                      className="rounded-full ring-2 ring-white/80 dark:ring-slate-800/90 hover:scale-105 transition-transform cursor-pointer block"
                    >
                      <Avatar
                        name={person.name}
                        src={person.avatar_url || undefined}
                        className="w-10 h-10 text-xs"
                      />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                tabIndex={stackExpanded ? 0 : -1}
                onClick={() => switchUiMode('card', true)}
                title={t('chat.directMessages')}
                aria-label={t('chat.directMessages')}
                className="w-10 h-10 rounded-full bg-slate-200/80 dark:bg-slate-700/80 text-slate-700 dark:text-slate-100 grid place-items-center hover:bg-blue-100 dark:hover:bg-sky-500/30 transition-colors cursor-pointer"
              >
                <Edit3 size={15} />
              </button>
            </div>
          </div>
        )}

        {/* C. Collapsed State — either Stacked Card Pill (no Eye icon; has UI-switch icon) OR Single Round Avatar */}
        {!isBubbleUi ? (
          <div
            className={`chat-dock-depth-layer ${
              isCollapsed
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
            }`}
          >
            {messagedPeople.length > 1 && (
              <div
                onClick={() => {
                  if (didDragRef.current) return;
                  setStackExpanded(true);
                }}
                className="grid cursor-pointer"
              >
                {messagedPeople.length > 2 && (
                  <div className="mx-5 -mb-2 h-3 rounded-t-[12px] popup-liquid-glass border-b-0 opacity-50 scale-[0.95] origin-bottom pointer-events-none" />
                )}
                <div className="mx-2.5 -mb-2 h-3 rounded-t-[12px] popup-liquid-glass border-b-0 opacity-80 scale-[0.98] origin-bottom pointer-events-none" />
              </div>
            )}

            <div
              onPointerDown={startDrag}
              onClick={(e) => {
                if (didDragRef.current) return;
                if ((e.target as HTMLElement).closest('button, input')) return;
                setStackExpanded(true);
              }}
              title={t('chat.bubbleDragHint')}
              className="relative popup-liquid-glass rounded-[14px] px-2.5 py-1.5 shadow-xl grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 cursor-grab active:cursor-grabbing"
            >
              <Avatar
                name={activePerson.name}
                src={activePerson.avatar_url || undefined}
                className="w-8 h-8 text-xs"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {activePerson.name}
                </p>
                <p
                  className={`text-[11px] text-slate-500 dark:text-slate-400 truncate transition-[filter] duration-150 ${
                    privacyBlur && activeLatestMsg ? 'blur-[4px] select-none' : ''
                  }`}
                >
                  {headerSubtitle}
                </p>
              </div>
              <div className="grid grid-flow-col auto-cols-max items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => switchUiMode('bubble', false)}
                  title={t('chat.bubbleModeActive')}
                  aria-label={t('chat.bubbleModeActive')}
                  className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setStackExpanded(true)}
                  title={t('chat.bubbleMinimize')}
                  aria-label={t('chat.bubbleMinimize')}
                  className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                >
                  <Minus size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => writeBubbleMode(false)}
                  title={t('chat.bubbleToggleOff')}
                  aria-label={t('chat.bubbleToggleOff')}
                  className={`w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`chat-dock-depth-layer relative group/bubble ${
              isCollapsed
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
            }`}
          >
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                writeBubbleMode(false);
              }}
              title={t('chat.bubbleToggleOff')}
              aria-label={t('chat.bubbleToggleOff')}
              className="absolute -top-1 -left-1 z-20 w-5 h-5 rounded-full bg-slate-900/90 dark:bg-slate-100/95 text-white dark:text-slate-900 border border-white/60 dark:border-slate-700/40 shadow-md grid place-items-center opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto transition-opacity cursor-pointer hover:scale-110"
            >
              <X size={11} />
            </button>
            <button
              type="button"
              onPointerDown={(e) => startDrag(e, true)}
              onClick={() => {
                if (didDragRef.current) return;
                setStackExpanded(true);
              }}
              title={activePerson.name}
              aria-label={activePerson.name}
              className="relative w-12 h-12 rounded-full popup-liquid-glass p-0.5 shadow-2xl grid place-items-center cursor-grab active:cursor-grabbing hover:scale-105 transition-transform"
            >
              <Avatar
                name={activePerson.name}
                src={activePerson.avatar_url || undefined}
                className="w-10 h-10 text-xs"
              />
              {messagedPeople.length > 1 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold grid place-items-center leading-none shadow-sm">
                  {messagedPeople.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                switchUiMode('card', false);
              }}
              title={(lang === 'en' ? 'Switch to Card UI' : 'Chuyển sang giao diện thẻ')}
              aria-label={(lang === 'en' ? 'Switch to Card UI' : 'Chuyển sang giao diện thẻ')}
              className="absolute -bottom-1 -right-1 z-20 w-5 h-5 rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/85 dark:border-slate-600/80 shadow-md grid place-items-center opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto transition-opacity cursor-pointer hover:scale-110"
            >
              <ChevronRight size={11} />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(
        <>
          {dockContent}
          <ConfirmDeleteModal
            isOpen={Boolean(deleteTarget)}
            title={lang === 'en' ? 'Delete message' : 'Xóa tin nhắn'}
            message={
              lang === 'en'
                ? 'Are you sure you want to delete this message?'
                : 'Bạn có chắc muốn xóa tin nhắn này không?'
            }
            anchorEl={deleteTarget?.anchorEl}
            onConfirm={async () => {
              const target = deleteTarget;
              setDeleteTarget(null);
              if (target) await deleteMiniMessage(target.id);
            }}
            onCancel={() => setDeleteTarget(null)}
          />
        </>,
        document.body
      )
    : null;
};
