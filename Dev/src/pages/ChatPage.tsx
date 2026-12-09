import {
  channelChange,
  chatWrite,
  useChannelMembers,
  useChatMediaLog,
  useChatThread,
  useChatUnreadCounts,
  useDmLatest,
} from '../services/chatBackend';
import { extractChatFilesAndLinks } from '../lib/chatMediaTracker';
import { ChatChannelCreateModal } from '../components/features/chat/ChatChannelCreateModal';
import { ChannelIconGlyph, ChatChannelIconPickerContent } from '../components/features/chat/ChatChannelIconPicker';
import { ChatRoomInfoPanel } from '../components/features/chat/ChatRoomInfoPanel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Bold,
  ChevronDown,
  Clock,
  Code,
  Code2,
  Copy,
  Edit3,
  FileText,
  Hash,
  Users,
  Lock,
  Italic,
  Link2,
  List,
  ListOrdered,
  Check,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pin,
  Plus,
  Quote,
  Reply,
  Search,
  Send,
  Smile,
  Strikethrough,
  Trash2,
  Underline,
  X,
} from '../components/common/icons';
import { Avatar } from '../components/common/Avatar';
import { FilterPopover } from '../components/common/filters/FilterPopover';
import { ConfirmDeleteModal } from '../components/common/ConfirmDeleteModal';
import { CalendarRangeSurface } from '../components/common/filters/CalendarRangeSurface';
import { StaffProfilePopover, type StaffProfilePopoverUser } from '../components/common/StaffProfilePopover';
import { SmartCommentInput, type SmartCommentActiveFormats, type SmartCommentComposerApi } from '../components/features/comments/SmartCommentInput';
import { COMMENT_COLOR_MAP, RichCommentBody } from '../components/features/comments/RichCommentBody';
import { useAuthStore } from '../store/authStore';
import { isAdmin, isGlobalManager, isDepartmentLeader } from '../lib/roleScope';
import { useWorkspaceDirectory } from '../hooks/useWorkspaceData';
import { useTranslation } from '../i18n/translations';
import {
  useChatChannels,
  readChatDmIds,
  writeChatChannels,
  writeChatDmIds,
  assignChannelToGroup,
} from '../components/features/chat/ChatSidebarSection';
import {

  markChatThreadRead,
  type PostCategory,
} from '../services/chatLocalStore';
import { EmojiPickerPopover } from '../components/common/EmojiPickerPopover';

type PostCategoryKey = 'announcement' | 'update' | 'idea' | 'discussion';

const CATEGORY_TO_STORE: Record<PostCategoryKey, PostCategory> = {
  announcement: 'Thông báo',
  update: 'Cập nhật',
  idea: 'Ý tưởng',
  discussion: 'Thảo luận',
};

type PostTrackColorKey = 'amber' | 'sky' | 'blue' | 'emerald' | 'violet' | 'rose' | 'slate';

interface PostCategoryStyle {
  color: PostTrackColorKey;
  icon: string;
}

const POST_TRACK_COLOR_MAP: Record<PostTrackColorKey, { hex: string; borderRgba: string; glowRgba: string; gradientCss: string; textClass: string; badgeBg: string }> = {
  amber: { hex: '#f59e0b', borderRgba: 'rgba(245, 158, 11, 0.48)', glowRgba: 'rgba(245, 158, 11, 0.14)', gradientCss: 'linear-gradient(135deg, rgba(245, 158, 11, 0.11) 0%, rgba(251, 191, 36, 0.03) 55%, transparent 100%)', textClass: 'text-amber-600 dark:text-amber-400', badgeBg: 'bg-amber-500/12' },
  sky: { hex: '#0ea5e9', borderRgba: 'rgba(14, 165, 233, 0.48)', glowRgba: 'rgba(14, 165, 233, 0.14)', gradientCss: 'linear-gradient(135deg, rgba(14, 165, 233, 0.11) 0%, rgba(56, 189, 248, 0.03) 55%, transparent 100%)', textClass: 'text-sky-600 dark:text-sky-400', badgeBg: 'bg-sky-500/12' },
  blue: { hex: '#2563eb', borderRgba: 'rgba(37, 99, 235, 0.48)', glowRgba: 'rgba(37, 99, 235, 0.14)', gradientCss: 'linear-gradient(135deg, rgba(37, 99, 235, 0.11) 0%, rgba(96, 165, 250, 0.03) 55%, transparent 100%)', textClass: 'text-blue-600 dark:text-blue-400', badgeBg: 'bg-blue-500/12' },
  emerald: { hex: '#10b981', borderRgba: 'rgba(16, 185, 129, 0.48)', glowRgba: 'rgba(16, 185, 129, 0.14)', gradientCss: 'linear-gradient(135deg, rgba(16, 185, 129, 0.11) 0%, rgba(52, 211, 153, 0.03) 55%, transparent 100%)', textClass: 'text-emerald-600 dark:text-emerald-400', badgeBg: 'bg-emerald-500/12' },
  violet: { hex: '#8b5cf6', borderRgba: 'rgba(139, 92, 246, 0.48)', glowRgba: 'rgba(139, 92, 246, 0.14)', gradientCss: 'linear-gradient(135deg, rgba(139, 92, 246, 0.11) 0%, rgba(167, 139, 250, 0.03) 55%, transparent 100%)', textClass: 'text-violet-600 dark:text-violet-400', badgeBg: 'bg-violet-500/12' },
  rose: { hex: '#f43f5e', borderRgba: 'rgba(244, 63, 94, 0.48)', glowRgba: 'rgba(244, 63, 94, 0.14)', gradientCss: 'linear-gradient(135deg, rgba(244, 63, 94, 0.11) 0%, rgba(251, 113, 133, 0.03) 55%, transparent 100%)', textClass: 'text-rose-600 dark:text-rose-400', badgeBg: 'bg-rose-500/12' },
  slate: { hex: '#64748b', borderRgba: 'rgba(100, 116, 139, 0.48)', glowRgba: 'rgba(100, 116, 139, 0.14)', gradientCss: 'linear-gradient(135deg, rgba(100, 116, 139, 0.11) 0%, rgba(148, 163, 184, 0.03) 55%, transparent 100%)', textClass: 'text-slate-600 dark:text-slate-300', badgeBg: 'bg-slate-500/12' },
};

const DEFAULT_POST_CATEGORY_STYLES: Record<PostCategoryKey, PostCategoryStyle> = {
  announcement: { color: 'amber', icon: 'megaphone' },
  update: { color: 'sky', icon: 'sparkles' },
  idea: { color: 'violet', icon: 'flame' },
  discussion: { color: 'emerald', icon: 'message-square' },
};

const STORE_TO_CATEGORY_KEY: Record<string, PostCategoryKey> = {
  'Thông báo': 'announcement',
  'Cập nhật': 'update',
  'Ý tưởng': 'idea',
  'Thảo luận': 'discussion',
};

function readPostCategoryStyles(userId?: string | number | null): Record<PostCategoryKey, PostCategoryStyle> {
  try {
    const key = userId ? `kcoffee_chat_post_cat_prefs_v1:${userId}` : 'kcoffee_chat_post_cat_prefs_v1';
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        announcement: { ...DEFAULT_POST_CATEGORY_STYLES.announcement, ...(parsed?.announcement || {}) },
        update: { ...DEFAULT_POST_CATEGORY_STYLES.update, ...(parsed?.update || {}) },
        idea: { ...DEFAULT_POST_CATEGORY_STYLES.idea, ...(parsed?.idea || {}) },
        discussion: { ...DEFAULT_POST_CATEGORY_STYLES.discussion, ...(parsed?.discussion || {}) },
      };
    }
  } catch {}
  return { ...DEFAULT_POST_CATEGORY_STYLES };
}

function writePostCategoryStyles(userId: string | number | null | undefined, next: Record<PostCategoryKey, PostCategoryStyle>) {
  try {
    const key = userId ? `kcoffee_chat_post_cat_prefs_v1:${userId}` : 'kcoffee_chat_post_cat_prefs_v1';
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {}
}

const QUICK_GIFS = [
  { id: 'gif-ok', label: '👍 OK', tag: 'OK' },
  { id: 'gif-coffee', label: '☕ K COFFEE', tag: 'Coffee' },
  { id: 'gif-done', label: '🎉 Done!', tag: 'Celebrate' },
  { id: 'gif-fighting', label: '💪 Team!', tag: 'Energy' },
];

const ITEM_HOVER_CLASS =
  'border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors';

function formatTimeShort(iso: string, lang: string): string {
  try {
    return new Date(iso).toLocaleTimeString(lang === 'en' ? 'en-US' : 'vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}


const CHAT_COMPOSER_WIDTH_KEY = 'kcoffee_chat_composer_width_v1';
function clampComposerWidth(w: number, maxW = 3200) {
  return Math.max(460, Math.min(Math.round(w), Math.max(520, Math.round(maxW))));
}
function readComposerWidth(userId?: string | number | null) {
  if (typeof window === 'undefined') return 920;
  try {
    const key = userId ? `${CHAT_COMPOSER_WIDTH_KEY}:${userId}` : CHAT_COMPOSER_WIDTH_KEY;
    const raw = Number(window.localStorage.getItem(key));
    if (Number.isFinite(raw) && raw > 0) return clampComposerWidth(raw);
  } catch {}
  return 920;
}
function writeComposerWidth(userId: string | number | null | undefined, width: number) {
  if (typeof window === 'undefined') return;
  try {
    const key = userId ? `${CHAT_COMPOSER_WIDTH_KEY}:${userId}` : CHAT_COMPOSER_WIDTH_KEY;
    window.localStorage.setItem(key, String(width));
  } catch {}
}

export const ChatPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const isEn = lang === 'en';
  const location = useLocation();
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const { data: directoryData, loading: usersLoading } = useWorkspaceDirectory();
  const users = useMemo(() => directoryData?.users || [], [directoryData]);

  const channels = useChatChannels();
  const [composerMode, setComposerMode] = useState<'message' | 'post'>('message');
  const [postTitle, setPostTitle] = useState('');
  const [postCategory, setPostCategory] = useState<PostCategoryKey>('announcement');
  const [postCategoryStyles, setPostCategoryStyles] = useState<Record<PostCategoryKey, PostCategoryStyle>>(() =>
    readPostCategoryStyles(profile?.id)
  );
  const [postCatMenuOpen, setPostCatMenuOpen] = useState(false);
  const [editingCatIconKey, setEditingCatIconKey] = useState<PostCategoryKey | null>(null);
  const postCatBtnRef = useRef<HTMLButtonElement>(null);
  const postCatPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setPostCategoryStyles(readPostCategoryStyles(profile?.id));
  }, [profile?.id]);
  const updatePostCategoryStyle = (key: PostCategoryKey, patch: Partial<PostCategoryStyle>) => {
    setPostCategoryStyles((prev) => {
      const next = { ...prev, [key]: { ...prev[key], ...patch } };
      writePostCategoryStyles(profile?.id, next);
      return next;
    });
  };
  const [draft, setDraft] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgDraft, setEditingMsgDraft] = useState('');
  const [dmSearch, setDmSearch] = useState('');
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduleHour, setScheduleHour] = useState(() =>
    String((new Date().getHours() + 1) % 24).padStart(2, '0')
  );
  const [scheduleMinute, setScheduleMinute] = useState('00');

  // Thread Panel state
  const [activeThreadMsgId, setActiveThreadMsgId] = useState<string | null>(null);
  const [threadDraft, setThreadDraft] = useState('');
  const [alsoSendOutside, setAlsoSendOutside] = useState(false);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [editingReplyDraft, setEditingReplyDraft] = useState('');
  const [threadWidth, setThreadWidth] = useState(380);
  const [threadResizing, setThreadResizing] = useState(false);
  const [composerWidth, setComposerWidth] = useState<number>(() => readComposerWidth(profile?.id));
  const [isResizingComposer, setIsResizingComposer] = useState(false);
  const composerContainerRef = useRef<HTMLDivElement | null>(null);
  const composerResizeRef = useRef<{ active: boolean; dir: 'e' | 'w'; startX: number; origW: number }>({
    active: false,
    dir: 'e',
    startX: 0,
    origW: 920,
  });

  useEffect(() => {
    setComposerWidth(readComposerWidth(profile?.id));
  }, [profile?.id]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const cr = composerResizeRef.current;
      if (!cr.active) return;
      const dx = e.clientX - cr.startX;
      const maxW = composerContainerRef.current ? Math.max(520, composerContainerRef.current.clientWidth - 32) : 3200;
      const delta = cr.dir === 'e' ? dx * 2 : -dx * 2;
      setComposerWidth(clampComposerWidth(cr.origW + delta, maxW));
    };
    const onUp = () => {
      const cr = composerResizeRef.current;
      if (!cr.active) return;
      cr.active = false;
      setIsResizingComposer(false);
      setComposerWidth((cur) => {
        writeComposerWidth(profile?.id, cur);
        return cur;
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

  const startComposerResize = (dir: 'e' | 'w', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizingComposer(true);
    const actualW = composerContainerRef.current
      ? Math.min(composerWidth, Math.max(460, composerContainerRef.current.clientWidth - 32))
      : composerWidth;
    composerResizeRef.current = { active: true, dir, startX: e.clientX, origW: actualW };
  };
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!threadResizing) return;
    const onMove = (e: MouseEvent) => {
      setThreadWidth(Math.max(300, Math.min(window.innerWidth - e.clientX, 680)));
    };
    const onUp = () => setThreadResizing(false);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
  }, [threadResizing]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const jumpToMessage = (targetId: string) => {
    const el = document.querySelector(`[data-msg-id="${CSS.escape(targetId)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(targetId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === targetId ? null : cur));
    }, 2400);
  };


  const [openMenu, setOpenMenu] = useState<
    | null
    | 'channel_options'
    | 'dm_options'
    | 'slash'
    | 'gif'
    | 'people'
    | 'schedule'
  >(null);
  const [replyingTo, setReplyingTo] = useState<{ id: string; authorName: string; body: string } | null>(null);
  const [showFormatBar, setShowFormatBar] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [mobileListTab, setMobileListTab] = useState<'all' | 'unread' | 'channels' | 'dms'>('all');
  const [mobileListSearchOpen, setMobileListSearchOpen] = useState(false);
  const [mobileListSearchQuery, setMobileListSearchQuery] = useState('');
  const mobileTabSurfaceRef = useRef<HTMLDivElement>(null);
  const [mobileTabPill, setMobileTabPill] = useState<{ x: number; width: number; height: number; visible: boolean }>({
    x: 0,
    width: 0,
    height: 0,
    visible: false,
  });
  const unreadCounts = useChatUnreadCounts();
  const dmLatest = useDmLatest();
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const colorBtnRef = useRef<HTMLButtonElement>(null);
  const linkBtnRef = useRef<HTMLButtonElement>(null);
  const linkPanelRef = useRef<HTMLDivElement>(null);
  const [linkMenuOpen, setLinkMenuOpen] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('');
  const [linkLabelDraft, setLinkLabelDraft] = useState('');
  const [activeFormats, setActiveFormats] = useState<SmartCommentActiveFormats>({});
  const colorPanelRef = useRef<HTMLDivElement>(null);
  const [hasComposerContent, setHasComposerContent] = useState(false);
  const [staffPopover, setStaffPopover] = useState<{
    user: StaffProfilePopoverUser;
    anchorEl: HTMLElement;
  } | null>(null);
  const staffPopoverAnchorRef = useRef<HTMLElement | null>(null);
  staffPopoverAnchorRef.current = staffPopover?.anchorEl || null;
  const [emojiPicker, setEmojiPicker] = useState<null | {
    kind: 'composer' | 'thread' | 'msg_react' | 'reply_react';
    msgId?: string;
    replyId?: string;
    anchorEl: HTMLElement;
    align?: 'left' | 'right';
  }>(null);
  const emojiAnchorRef = useRef<HTMLElement | null>(null);
  emojiAnchorRef.current = emojiPicker?.anchorEl || null;

  const channelOptionsBtnRef = useRef<HTMLButtonElement>(null);
  const dmOptionsBtnRef = useRef<HTMLButtonElement>(null);
  const slashBtnRef = useRef<HTMLButtonElement>(null);
  const gifBtnRef = useRef<HTMLButtonElement>(null);
  const peopleBtnRef = useRef<HTMLButtonElement>(null);
  const scheduleBtnRef = useRef<HTMLButtonElement>(null);
  const popoverPanelRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const composerApiRef = useRef<SmartCommentComposerApi | null>(null);
  const threadComposerApiRef = useRef<SmartCommentComposerApi | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'msg' | 'reply'; id: string; parentId?: string; anchorEl?: HTMLElement | null } | null>(null);
  const threadInputRef = useRef<HTMLTextAreaElement>(null);
  const feedScrollRef = useRef<HTMLDivElement>(null);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const pendingScrollToBottomRef = useRef(false);
  const pendingThreadScrollRef = useRef(false);
  const [mobileComposerFocused, setMobileComposerFocused] = useState(false);
  const [infoPanelTab, setInfoPanelTab] = useState<'members' | 'media' | null>(null);
  const [createModalState, setCreateModalState] = useState<null | {
    mode: 'channel' | 'group';
    initialMemberIds?: number[];
    initialTitle?: string;
    targetGroupId?: string;
  }>(null);
  const [headerIconPickerOpen, setHeaderIconPickerOpen] = useState(false);
  const headerIconBtnRef = useRef<HTMLButtonElement>(null);
  const headerIconPanelRef = useRef<HTMLDivElement>(null);
  const [pinnedMenuOpen, setPinnedMenuOpen] = useState(false);
  const pinnedBarBtnRef = useRef<HTMLButtonElement>(null);
  const pinnedMenuPanelRef = useRef<HTMLDivElement>(null);

  const postCategories: { key: PostCategoryKey; label: string }[] = useMemo(
    () => [
      { key: 'announcement', label: t('chat.catAnnouncement') },
      { key: 'update', label: t('chat.catUpdate') },
      { key: 'idea', label: t('chat.catIdea') },
      { key: 'discussion', label: t('chat.catDiscussion') },
    ],
    [t]
  );

  const slashCommands = useMemo(
    () => [
      { cmd: '/message', label: t('chat.modeMessage'), action: 'mode_message' as const },
      { cmd: '/post', label: t('chat.modePost'), action: 'mode_post' as const },
      { cmd: '/schedule', label: t('chat.scheduleSend'), action: 'schedule' as const },
    ],
    [t]
  );

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const canCreateChannel = isAdmin(profile) || isGlobalManager(profile) || isDepartmentLeader(profile);

  const activeTarget = useMemo(() => {
    const newParam = searchParams.get('new');
    if (newParam === 'dm') return { type: 'new_dm' as const };
    if (newParam === 'channel') return { type: 'new_channel' as const };
    if (newParam === 'group') return { type: 'new_group' as const };
    const dmParam = searchParams.get('dm');
    if (dmParam) return { type: 'dm' as const, userId: dmParam };
    const chParam = searchParams.get('channel');
    if (chParam) return { type: 'channel' as const, id: chParam };
    return { type: 'channel' as const, id: channels[0]?.id || 'ch-chung' };
  }, [searchParams, channels]);

  const activeThreadKey = useMemo(() => {
    if (activeTarget.type === 'channel') return `channel:${activeTarget.id}`;
    if (activeTarget.type === 'dm') return `dm:${activeTarget.userId}`;
    return '';
  }, [activeTarget]);

  const [draftMessageId,setDraftMessageId] = useState(() => crypto.randomUUID());
  const sending = useRef(false);
  useEffect(() => {
    setDraftMessageId(crypto.randomUUID());
    setDraft('');
  }, [activeThreadKey, profile?.id]);

  // Reset open thread when switching channel/DM
  useEffect(() => {
    setActiveThreadMsgId(null);
    setInfoPanelTab(null);
    setPinnedMenuOpen(false);
    setThreadDraft('');
    setHighlightedMsgId(null);
  }, [activeThreadKey]);

  const targetGroupParam = searchParams.get('group') || undefined;
  const prefillMembersParam = searchParams.get('members') || '';
  const prefillTitleParam = searchParams.get('title') || undefined;
  const prefillMemberIds = useMemo(
    () =>
      prefillMembersParam
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isFinite(n) && n > 0),
    [prefillMembersParam]
  );

  const peopleList = useMemo(() => {
    const base = users || [];
    if (profile?.id && !base.some((u: any) => String(u.id) === String(profile.id))) {
      return [
        {
          id: String(profile.id),
          name: profile.name || t('chat.youBadge'),
          avatar_url: profile.avatar_url || null,
          email: profile.email || '',
        },
        ...base,
      ];
    }
    return base;
  }, [users, profile, t]);

  const filteredPeopleForDm = useMemo(() => {
    const q = dmSearch.trim().toLowerCase();
    if (!q) return peopleList;
    return peopleList.filter(
      (p: any) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q)
    );
  }, [peopleList, dmSearch]);

  const activeChannel =
    activeTarget.type === 'channel'
      ? channels.find((c) => c.id === activeTarget.id) || null
      : null;

  const activeDmPerson =
    activeTarget.type === 'dm'
      ? peopleList.find((p: any) => String(p.id) === String(activeTarget.userId)) || null
      : null;

  const {messages: activeMessages, older, loadOlder} = useChatThread(activeThreadKey);
  const channelMembers = useChannelMembers(activeChannel?.id ?? null, Boolean(activeChannel));
  const mediaTarget = useMemo(() => {
    if (activeChannel) return { type: 'channel' as const, id: activeChannel.id };
    if (activeDmPerson) return { type: 'dm' as const, id: String(activeDmPerson.id) };
    return null;
  }, [activeChannel, activeDmPerson]);
  const mediaLog = useChatMediaLog(mediaTarget, infoPanelTab === 'media');
  const pinnedMessages = useMemo(
    () => activeMessages.filter((m) => Boolean(m.pinned)),
    [activeMessages]
  );
  const trackedMedia = useMemo(
    () => extractChatFilesAndLinks([...mediaLog.items, ...activeMessages]),
    [mediaLog.items, activeMessages]
  );

  const normalizedPeople = useMemo(
    () =>
      peopleList
        .map((u: any) => ({
          id: Number(u.id),
          name: String(u.name || 'Thành viên'),
          avatar_url: u.avatar_url || null,
          department_name: u.departments?.name || u.department?.name || u.department_name || null,
        }))
        .filter((u) => Number.isFinite(u.id) && u.id > 0),
    [peopleList]
  );

  const isCurrentChannelHost = useMemo(() => {
    if (!activeChannel || !profile?.id) return false;
    const myId = Number(profile.id);
    if (String(profile.role || '').toLowerCase() === 'admin') return true;
    if (activeChannel.creator != null && Number(activeChannel.creator) === myId) return true;
    return channelMembers.some((m) => Number(m.user_id) === myId && m.role === 'host');
  }, [activeChannel, profile, channelMembers]);

  const isCurrentChannelLockedForMe = Boolean(activeChannel?.is_locked && !isCurrentChannelHost);

  const roomMembersList = useMemo(() => {
    const byId = new Map(normalizedPeople.map((p) => [p.id, p]));
    if (activeChannel) {
      const hostIds = new Set<number>();
      if (activeChannel.creator != null) hostIds.add(Number(activeChannel.creator));
      for (const m of channelMembers) {
        if (m.role === 'host') hostIds.add(Number(m.user_id));
      }
      if (activeChannel.is_private) {
        const ids = new Set<number>(channelMembers.map((m) => Number(m.user_id)));
        if (activeChannel.creator != null) ids.add(Number(activeChannel.creator));
        return Array.from(ids)
          .map((uid) => {
            const p = byId.get(uid);
            return {
              id: uid,
              name: p?.name || `User #${uid}`,
              avatar_url: p?.avatar_url || null,
              department_name: p?.department_name || null,
              role: (hostIds.has(uid) ? 'host' : 'member') as 'host' | 'member',
            };
          })
          .sort((a, b) => (a.role === 'host' ? -1 : 1) - (b.role === 'host' ? -1 : 1) || a.name.localeCompare(b.name));
      }
      // Public channel: show explicit hosts first, then all workspace members
      return normalizedPeople
        .map((p) => ({
          ...p,
          role: (hostIds.has(p.id) ? 'host' : 'member') as 'host' | 'member',
        }))
        .sort((a, b) => (a.role === 'host' ? -1 : 1) - (b.role === 'host' ? -1 : 1) || a.name.localeCompare(b.name));
    }
    if (activeDmPerson) {
      const result: Array<{ id: number; name: string; avatar_url?: string | null; department_name?: string | null; role: 'host' | 'member' }> = [];
      const myId = Number(profile?.id);
      if (myId) {
        const me = byId.get(myId);
        result.push({
          id: myId,
          name: me?.name || profile?.name || t('chat.youBadge'),
          avatar_url: me?.avatar_url || profile?.avatar_url || null,
          department_name: me?.department_name || null,
          role: 'member',
        });
      }
      const peerId = Number(activeDmPerson.id);
      if (peerId && peerId !== myId) {
        const peer = byId.get(peerId);
        result.push({
          id: peerId,
          name: peer?.name || activeDmPerson.name,
          avatar_url: peer?.avatar_url || activeDmPerson.avatar_url || null,
          department_name: peer?.department_name || null,
          role: 'member',
        });
      }
      return result;
    }
    return [];
  }, [activeChannel, activeDmPerson, channelMembers, normalizedPeople, profile, t]);

  const openInfoPanel = (tab: 'members' | 'media') => {
    setActiveThreadMsgId(null);
    setInfoPanelTab((cur) => (cur === tab ? null : tab));
  };

  const handleToggleChannelLock = async () => {
    if (!activeChannel || !isCurrentChannelHost) return;
    const nextLocked = !activeChannel.is_locked;
    const ok = await channelChange('toggle_lock', activeChannel.id, undefined, undefined, { isLocked: nextLocked });
    if (ok) {
      toast.success(
        nextLocked
          ? isEn ? 'Channel locked — only host can post' : 'Đã khóa phòng — chỉ chủ phòng mới được gửi tin'
          : isEn ? 'Channel unlocked' : 'Đã mở khóa phòng'
      );
    }
  };

  const handleAddChannelMembers = async (memberIds: number[]) => {
    if (!activeChannel || memberIds.length === 0) return;
    const ok = await channelChange('add_members', activeChannel.id, undefined, undefined, { memberIds });
    if (ok) {
      toast.success(isEn ? `Added ${memberIds.length} member(s)` : `Đã thêm ${memberIds.length} thành viên`);
    }
  };

  const handleRemoveChannelMember = async (userId: number) => {
    if (!activeChannel) return;
    const ok = await channelChange('remove_member', activeChannel.id, undefined, undefined, { memberIds: [userId] });
    if (ok) {
      toast.success(isEn ? 'Member removed' : 'Đã gỡ thành viên khỏi phòng');
    }
  };

  const handleCreateGroupFromDm = () => {
    if (!activeDmPerson) return;
    const peerId = Number(activeDmPerson.id);
    const params = new URLSearchParams({ new: 'group' });
    if (Number.isFinite(peerId) && peerId > 0) params.set('members', String(peerId));
    params.set('title', isEn ? `Group with ${activeDmPerson.name}` : `Nhóm cùng ${activeDmPerson.name}`);
    setInfoPanelTab(null);
    navigate(`/chat?${params.toString()}`);
  };
  useEffect(() => {
    setReplyingTo(null);
    pendingScrollToBottomRef.current = true;
  }, [activeThreadKey]);
  useEffect(() => {
    if (!pendingScrollToBottomRef.current) return;
    const id = window.requestAnimationFrame(() => {
      const el = feedScrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      pendingScrollToBottomRef.current = false;
    });
    return () => window.cancelAnimationFrame(id);
  }, [activeThreadKey, activeMessages.length]);
  useEffect(() => {
    if (!profile?.id || !activeThreadKey) return;
    const latestAt = activeMessages.length > 0 ? activeMessages[activeMessages.length - 1]?.createdAt : undefined;
    markChatThreadRead(profile.id, activeThreadKey, latestAt && latestAt > new Date().toISOString() ? latestAt : new Date().toISOString());
  }, [profile?.id, activeThreadKey, activeMessages.length]);
  const activeThreadParentMsg = useMemo(
    () => (activeThreadMsgId ? activeMessages.find((m) => m.id === activeThreadMsgId) || null : null),
    [activeMessages, activeThreadMsgId]
  );
  useEffect(() => {
    if (!pendingThreadScrollRef.current) return;
    const id = window.requestAnimationFrame(() => {
      const el = threadScrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      pendingThreadScrollRef.current = false;
    });
    return () => window.cancelAnimationFrame(id);
  }, [activeThreadParentMsg?.id, activeThreadParentMsg?.replies?.length]);

  const isCreateView = activeTarget.type === 'new_channel' || activeTarget.type === 'new_group';
  const hasValidRecipient = !isCreateView && activeTarget.type !== 'new_dm' && Boolean(activeChannel || activeDmPerson);

  const openDirectMessage = (userId: string) => {
    const currentDms = readChatDmIds(profile?.id);
    if (!currentDms.includes(userId)) {
      writeChatDmIds([...currentDms, userId]);
    }
    setComposerMode('message');
    setOpenMenu(null);
    navigate(`/chat?dm=${encodeURIComponent(userId)}`);
    window.setTimeout(() => composerInputRef.current?.focus(), 0);
  };

  useEffect(() => {
    if (activeTarget.type === 'new_channel' && profile && !canCreateChannel) {
      navigate('/chat', { replace: true });
    }
  }, [activeTarget.type, profile, canCreateChannel, navigate]);

  const sendMessage = async (scheduledTime?: string, submittedBody?: string) => {
    if (!hasValidRecipient) {
      toast.error(isEn ? 'Select a recipient to send.' : 'Chọn người nhận để gửi tin nhắn.');
      return;
    }
    const finalText = (submittedBody ?? draft).trim();
    if (!finalText) return;

    const isPost = activeTarget.type === 'channel' && composerMode === 'post';
    if (sending.current) return;
    sending.current = true;
    const sent = await chatWrite('send', {
      id: draftMessageId, body: finalText,
      channel: activeTarget.type === 'channel' ? activeTarget.id : null,
      peer: activeTarget.type === 'dm' ? activeTarget.userId : null,
      mode: isPost ? 'post' : 'message',
      postTitle: isPost ? postTitle.trim() || t('chat.modePost') : null,
      postCategory: isPost ? CATEGORY_TO_STORE[postCategory] : null,
      scheduledFor: scheduledTime ? new Date(scheduledTime).toISOString() : null,
      replyTo: !isPost ? replyingTo : null,
    });
    sending.current = false;
    if (!sent) { setDraft(previous=>previous || finalText); return; }
    setDraftMessageId(crypto.randomUUID());
    setReplyingTo(null);
    pendingScrollToBottomRef.current = true;
    window.requestAnimationFrame(() => {
      const el = feedScrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
    if (scheduledTime) setDraft('');
    if (isPost) setPostTitle('');
    if (scheduledTime) {
      toast.success(`${t('chat.scheduled')} · ${scheduledTime.replace('T', ' ')}`);
    } else {
      toast.success(
        isPost
          ? isEn ? 'Post published.' : 'Đã đăng bài.'
          : isEn ? 'Message sent.' : 'Đã gửi tin nhắn.'
      );
    }
  };

  const sendThreadReply = async (submittedBody?: string) => {
    const body = (submittedBody ?? threadDraft).trim();
    if (!activeThreadParentMsg || !body) return;
    if (!await chatWrite('reply', {id: activeThreadParentMsg.id, body, outside: alsoSendOutside})) {
      setThreadDraft(previous=>previous || body);
      return;
    }
    pendingThreadScrollRef.current = true;
    window.requestAnimationFrame(() => {
      const el = threadScrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
  };
  const toggleReplyReaction = (id: string, replyId: string, emoji: string) => chatWrite('react',{id,replyId,emoji});
  const toggleReaction = (id: string, emoji: string) => chatWrite('react',{id,emoji});
  const togglePinMessage = (id: string) => chatWrite('pin',{id});
  const commitEditReply = async (id: string, replyId: string) => {
    if (await chatWrite('edit',{id,replyId,body:editingReplyDraft})) setEditingReplyId(null);
  };
  const commitEditMessage = async (id: string) => {
    if (await chatWrite('edit',{id,body:editingMsgDraft})) setEditingMsgId(null);
  };
  const deleteReply = (id: string, replyId: string) => chatWrite('delete',{id,replyId});
  const deleteMessage = async (id: string) => {
    if (await chatWrite('delete',{id}) && activeThreadMsgId === id) setActiveThreadMsgId(null);
  };

  const handleVoiceInput = () => {
    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      toast(
        isEn ? 'Browser does not support voice input.' : 'Trình duyệt chưa hỗ trợ nhập bằng giọng nói.',
        { icon: '🎙️' }
      );
      return;
    }
    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = isEn ? 'en-US' : 'vi-VN';
      recognition.interimResults = false;
      recognition.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          composerApiRef.current?.insertText(transcript + ' ');
          composerInputRef.current?.focus();
        }
      };
      recognition.onerror = () => {
        toast.error(isEn ? 'Could not recognize speech.' : 'Không thể nhận diện giọng nói. Thử lại.');
      };
      recognition.start();
      toast(isEn ? 'Listening...' : 'Đang nghe giọng nói...', { icon: '🎙️' });
    } catch {
      toast.error(isEn ? 'Unable to start microphone.' : 'Không thể bật micro.');
    }
  };

  const handleSlashAction = (action: (typeof slashCommands)[number]['action']) => {
    setOpenMenu(null);
    if (action === 'mode_message') {
      setComposerMode('message');
      composerInputRef.current?.focus();
    } else if (action === 'mode_post') {
      if (activeTarget.type === 'channel') setComposerMode('post');
      composerInputRef.current?.focus();
    } else if (action === 'schedule') {
      setOpenMenu('schedule');
    }
  };

  const formatScheduledTime = (raw: string) => {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw.replace("T", " ");
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${hh}:${mm} ${dd}/${mo}/${yyyy}`;
  };

  const getCategoryLabel = (cat?: PostCategory | PostCategoryKey) => {
    if (!cat) return t('chat.catAnnouncement');
    const byKey = postCategories.find((c) => c.key === cat);
    if (byKey) return byKey.label;
    const matchedKey = (Object.keys(CATEGORY_TO_STORE) as PostCategoryKey[]).find(
      (k) => CATEGORY_TO_STORE[k] === cat
    );
    return matchedKey
      ? postCategories.find((c) => c.key === matchedKey)?.label || cat
      : cat;
  };

  const isMobileChatHub =
    !searchParams.get('channel') &&
    !searchParams.get('dm') &&
    !searchParams.get('new');

  useEffect(() => {
    const surface = mobileTabSurfaceRef.current;
    if (!surface || !isMobileChatHub || mobileListSearchOpen) return;
    const activeEl = surface.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;
    setMobileTabPill({
      x: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
      visible: true,
    });
  }, [mobileListTab, isMobileChatHub, mobileListSearchOpen, lang]);

  const mobileSearchLower = mobileListSearchQuery.trim().toLowerCase();
  const mobileFilteredChannels = useMemo(() => {
    return channels.filter((ch) => {
      const unread = unreadCounts.byChannel[ch.id] || 0;
      if (mobileListTab === 'dms') return false;
      if (mobileListTab === 'unread' && unread <= 0) return false;
      if (!mobileSearchLower) return true;
      return `${ch.name} ${ch.description || ''}`.toLowerCase().includes(mobileSearchLower);
    });
  }, [channels, unreadCounts.byChannel, mobileListTab, mobileSearchLower]);

  const mobileFilteredDms = useMemo(() => {
    const list = peopleList.filter((p: any) => {
      const unread = unreadCounts.byDm[String(p.id)] || 0;
      if (mobileListTab === 'channels') return false;
      if (mobileListTab === 'unread' && unread <= 0) return false;
      if (!mobileSearchLower) return true;
      return `${p.name || ''} ${p.department_name || ''} ${p.email || ''}`.toLowerCase().includes(mobileSearchLower);
    });
    return [...list].sort((a: any, b: any) => {
      const aUnread = unreadCounts.byDm[String(a.id)] || 0;
      const bUnread = unreadCounts.byDm[String(b.id)] || 0;
      if (aUnread !== bUnread) return bUnread - aUnread;
      const aTime = dmLatest[`dm:${a.id}`]?.[0]?.createdAt ? new Date(dmLatest[`dm:${a.id}`][0].createdAt).getTime() : 0;
      const bTime = dmLatest[`dm:${b.id}`]?.[0]?.createdAt ? new Date(dmLatest[`dm:${b.id}`][0].createdAt).getTime() : 0;
      if (aTime !== bTime) return bTime - aTime;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [peopleList, unreadCounts.byDm, dmLatest, mobileListTab, mobileSearchLower]);

  return (
    <div
      style={
        activeThreadParentMsg || infoPanelTab
          ? ({ '--thread-width': `${threadWidth}px` } as React.CSSProperties)
          : undefined
      }
      className={`${
        isMobileChatHub ? 'h-[calc(100dvh-136px)] xl:h-full' : 'h-full'
      } min-h-0 grid min-w-0 overflow-hidden overscroll-x-none max-xl:touch-pan-y ${
        activeThreadParentMsg || infoPanelTab
          ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_var(--thread-width)]'
          : 'grid-cols-1'
      }`}
    >
      {/* Bước 1 (Mobile-only): Danh sách Kênh & User (DMs) */}
      {isMobileChatHub && (
        <div className="grid xl:hidden grid-rows-[auto_minmax(0,1fr)] min-h-0 min-w-0 overflow-hidden">
          {/* Header Bước 1: 4 Tabs trượt + Search / Tạo kênh */}
          <div className="px-1 pb-2.5 border-b border-slate-200/70 dark:border-slate-800/80 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            {!mobileListSearchOpen ? (
              <>
                <div
                  ref={mobileTabSurfaceRef}
                  className="relative inline-grid grid-flow-col auto-cols-max items-center gap-0.5 justify-self-start overflow-x-auto max-w-full [scrollbar-width:none]"
                >
                  <div
                    aria-hidden="true"
                    className="sb-sliding-active-pill"
                    style={{
                      transform: `translate3d(${mobileTabPill.x}px, 0, 0)`,
                      width: `${mobileTabPill.width}px`,
                      height: `${mobileTabPill.height}px`,
                      opacity: mobileTabPill.visible ? 1 : 0,
                      top: '0px',
                      left: '0px',
                    }}
                  />
                  {(
                    [
                      { key: 'all', label: isEn ? 'All' : 'Tất cả' },
                      { key: 'unread', label: isEn ? 'Unread' : 'Chưa đọc' },
                      { key: 'channels', label: isEn ? 'Channels' : 'Kênh' },
                      { key: 'dms', label: isEn ? 'DMs' : 'Nhắn riêng' },
                    ] as const
                  ).map((item) => {
                    const active = mobileListTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        onClick={() => setMobileListTab(item.key)}
                        className={`relative z-10 px-2.5 py-1.5 rounded-[8px] text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'text-[#002e6d] dark:text-[#85df7d]'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
                  <button
                    type="button"
                    onClick={() => navigate(canCreateChannel ? '/chat?new=channel' : '/chat?new=group')}
                    aria-label={isEn ? 'Create channel / group' : 'Tạo kênh / nhóm'}
                    title={isEn ? 'Create channel / group' : 'Tạo kênh / nhóm'}
                    className="w-9 h-9 grid place-items-center bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  >
                    <Plus size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileListSearchOpen(true)}
                    aria-label={isEn ? 'Search' : 'Tìm kiếm'}
                    className="w-9 h-9 grid place-items-center bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  >
                    <Search size={20} />
                  </button>
                </div>
              </>
            ) : (
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 h-9 px-3 rounded-full bg-white/95 dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700 animate-in fade-in slide-in-from-right-4 duration-200 col-span-full">
                <Search size={15} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={mobileListSearchQuery}
                  onChange={(e) => setMobileListSearchQuery(e.target.value)}
                  placeholder={isEn ? 'Search channels or people...' : 'Tìm kênh hoặc nhân sự...'}
                  aria-label={isEn ? 'Search' : 'Tìm kiếm'}
                  className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none border-none focus:ring-0 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    setMobileListSearchQuery('');
                    setMobileListSearchOpen(false);
                  }}
                  aria-label={isEn ? 'Close search' : 'Đóng tìm kiếm'}
                  className="w-7 h-7 rounded-full grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </div>

          {/* Danh sách cuộn Channels & DMs */}
          <div className="min-h-0 overflow-y-auto custom-scrollbar divide-y divide-slate-100 dark:divide-slate-800/70">
            {mobileFilteredChannels.length === 0 && mobileFilteredDms.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                {isEn ? 'No channels or messages found.' : 'Không có kênh hoặc cuộc trò chuyện nào.'}
              </div>
            ) : (
              <>
                {mobileFilteredChannels.map((ch) => {
                  const chUnread = unreadCounts.byChannel[ch.id] || 0;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => navigate(`/chat?channel=${encodeURIComponent(ch.id)}`)}
                      className="w-full text-left px-2 py-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <span className="w-10 h-10 rounded-[12px] bg-blue-500/10 text-[#002e6d] dark:text-sky-400 grid place-items-center shrink-0">
                        <Hash size={18} />
                      </span>
                      <div className="min-w-0 grid gap-0.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          # {ch.name}
                        </span>
                        {ch.description && (
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {ch.description}
                          </span>
                        )}
                      </div>
                      {chUnread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold grid place-items-center shrink-0 tabular-nums">
                          {chUnread > 99 ? '99+' : chUnread}
                        </span>
                      )}
                    </button>
                  );
                })}

                {mobileFilteredDms.map((p: any) => {
                  const dmUnread = unreadCounts.byDm[String(p.id)] || 0;
                  const latestMsg = dmLatest[`dm:${p.id}`]?.[0];
                  const isMe = Boolean(profile?.id && String(p.id) === String(profile.id));
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => navigate(`/chat?dm=${encodeURIComponent(String(p.id))}`)}
                      className="w-full text-left px-2 py-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <Avatar name={p.name} src={p.avatar_url || undefined} className="w-10 h-10 text-xs shrink-0" />
                      <div className="min-w-0 grid gap-0.5">
                        <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0 max-w-full">
                          <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {p.name}
                          </span>
                          {isMe && (
                            <span className="px-1.5 py-px rounded-[5px] text-[9.5px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              {t('chat.youBadge')}
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {latestMsg?.body ? latestMsg.body : p.department_name || ''}
                        </span>
                      </div>
                      <div className="grid justify-items-end gap-1 shrink-0">
                        {latestMsg?.createdAt && (
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {formatTimeShort(latestMsg.createdAt, lang)}
                          </span>
                        )}
                        {dmUnread > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold grid place-items-center tabular-nums">
                            {dmUnread > 99 ? '99+' : dmUnread}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Chat Column (Bước 2 trên Mobile, luôn hiện trên Desktop) */}
      <div
        className={`grid-rows-[auto_minmax(0,1fr)_auto] min-h-0 min-w-0 overflow-hidden ${
          isMobileChatHub
            ? 'hidden xl:grid'
            : activeThreadParentMsg
            ? 'hidden xl:grid'
            : 'grid'
        }`}
      >
        {/* Case 1: Compose Direct Message */}
        {activeTarget.type === 'new_dm' && (
          <>
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/70 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('chat.composeDmTitle')}
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('chat.composeDmSub')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/chat')}
                className={`px-2.5 py-1 rounded-[7px] text-xs font-medium text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
              >
                {t('common.close')}
              </button>
            </div>

            <div className="row-span-2 p-4 space-y-3 overflow-y-auto custom-scrollbar min-h-0">
              <div className="relative max-w-xl">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={dmSearch}
                  onChange={(e) => setDmSearch(e.target.value)}
                  placeholder={t('chat.searchMember')}
                  autoFocus
                  className="w-full pl-9 pr-3 py-2 rounded-[8px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-sm text-slate-900 dark:text-white outline-none focus:border-primary"
                />
              </div>

              {usersLoading ? (
                <p className="text-xs text-slate-400 py-4">{t('common.loading')}</p>
              ) : filteredPeopleForDm.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">{t('common.noData')}</p>
              ) : (
                <div className="max-w-xl space-y-1">
                  {filteredPeopleForDm.map((person: any) => {
                    const isSelf = profile?.id && String(person.id) === String(profile.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => openDirectMessage(String(person.id))}
                        className={`w-full text-left px-3 py-2 rounded-[8px] grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 cursor-pointer ${ITEM_HOVER_CLASS}`}
                      >
                        <Avatar name={person.name} src={person.avatar_url || undefined} className="w-7 h-7 text-xs" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {person.name}
                          </p>
                          {person.departments?.name && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {person.departments.name}
                            </p>
                          )}
                        </div>
                        {isSelf && (
                          <span className="px-2 py-0.5 rounded-[5px] text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            {t('chat.youBadge')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* Case 2: Create New Channel / Private Group (Inline directly in main Chat area) */}
        {isCreateView && (
          <>
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/70 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-slate-900 dark:text-white">
                  {activeTarget.type === 'new_group' || !canCreateChannel
                    ? isEn ? 'Create Private Group' : 'Tạo nhóm chat riêng'
                    : isEn ? 'Create Channel / Group' : 'Tạo kênh / nhóm mới'}
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {targetGroupParam
                    ? isEn ? 'New room will be placed in the selected group' : 'Kênh mới sẽ nằm trực tiếp trong nhóm kênh bạn vừa chọn'
                    : isEn ? 'Choose type, icon, host-only lock & members' : 'Chọn loại phòng, icon, chế độ khóa hoặc thành viên'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/chat')}
                className={`px-2.5 py-1 rounded-[7px] text-xs font-medium text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
              >
                {t('common.close')}
              </button>
            </div>

            <div className="row-span-2 min-h-0 overflow-hidden p-4 sm:p-5 grid">
              <ChatChannelCreateModal
                open
                inline
                onClose={() => navigate('/chat', { replace: true })}
                isEn={isEn}
                canCreatePublicChannel={canCreateChannel}
                people={normalizedPeople}
                currentUserId={profile?.id ? Number(profile.id) : null}
                initialMode={activeTarget.type === 'new_group' ? 'group' : 'channel'}
                initialMemberIds={prefillMemberIds}
                initialTitle={prefillTitleParam}
                onSubmit={async ({ name, description, isPrivate, isLocked, memberIds, icon }) => {
                  const clean = name.trim();
                  if (!clean) return false;
                  const slug = clean
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '');
                  const id = `${isPrivate ? 'grp' : 'ch'}-${slug || 'room'}-${Date.now().toString(36).slice(-4)}`;
                  const ok = await channelChange('create', id, clean, description.trim() || undefined, {
                    isPrivate,
                    isLocked,
                    memberIds,
                    icon,
                  });
                  if (!ok) return false;
                  if (targetGroupParam) {
                    assignChannelToGroup(id, targetGroupParam);
                  }
                  toast.success(
                    isPrivate
                      ? isEn ? `Created group "${clean}"` : `Đã tạo nhóm "${clean}"`
                      : isEn ? `Created channel #${clean}` : `Đã tạo kênh #${clean}`
                  );
                  navigate(`/chat?channel=${encodeURIComponent(id)}`, { replace: true });
                  return true;
                }}
              />
            </div>
          </>
        )}

        {/* Case 3: Active Channel or DM Conversation */}
        {hasValidRecipient && (
          <>
            <div className="min-w-0">
            {/* Conversation Header */}
            <div className="px-3 xl:px-4 py-2.5 xl:py-3 border-b border-slate-200/80 dark:border-slate-700/70 grid grid-cols-[auto_minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/chat')}
                aria-label={isEn ? 'Back to chats' : 'Quay lại danh sách chat'}
                title={isEn ? 'Back' : 'Quay lại'}
                className="xl:hidden w-8 h-8 rounded-full grid place-items-center bg-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft size={18} />
              </button>
              {activeChannel ? (
                <div className="min-w-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                  <button
                    ref={headerIconBtnRef}
                    type="button"
                    disabled={!isCurrentChannelHost}
                    onClick={() => isCurrentChannelHost && setHeaderIconPickerOpen((v) => !v)}
                    title={isCurrentChannelHost ? (isEn ? 'Change room icon' : 'Đổi icon phòng') : activeChannel.name}
                    className={`w-7 h-7 rounded-[7px] grid place-items-center shrink-0 transition-colors ${
                      isCurrentChannelHost ? 'hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <ChannelIconGlyph icon={activeChannel.icon} isPrivate={activeChannel.is_private} size={17} className="text-primary shrink-0" />
                  </button>
                  <div className="min-w-0">
                    <div className="grid grid-cols-[minmax(0,auto)_auto] justify-start items-center gap-1.5 min-w-0">
                      <h1 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {activeChannel.name}
                      </h1>
                      {activeChannel.is_locked && (
                        <span
                          title={isEn ? 'Locked — only host can post' : 'Đang khóa — chỉ chủ phòng được nhắn'}
                          className="inline-grid grid-flow-col auto-cols-max items-center gap-1 w-fit whitespace-nowrap justify-self-start px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/50"
                        >
                          <Lock size={10} />
                          <span>{isEn ? 'Host only' : 'Chỉ Host'}</span>
                        </span>
                      )}
                    </div>
                    {activeChannel.description && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {activeChannel.description}
                      </p>
                    )}
                  </div>
                </div>
              ) : activeDmPerson ? (
                <div className="min-w-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5">
                  <Avatar name={activeDmPerson.name} src={activeDmPerson.avatar_url || undefined} className="w-7 h-7 text-xs" />
                  <div className="min-w-0">
                    <h1 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {activeDmPerson.name}
                      {profile?.id && String(activeDmPerson.id) === String(profile.id) && (
                        <span className="ml-2 px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                          {t('chat.youBadge')}
                        </span>
                      )}
                    </h1>
                  </div>
                </div>
              ) : (
                <div className="min-w-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                  <MessageSquare size={16} className="text-primary shrink-0" />
                  <h1 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {t('chat.title')}
                  </h1>
                </div>
              )}

              <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
                {hasValidRecipient && (
                  <>
                    <button
                      type="button"
                      onClick={() => openInfoPanel('members')}
                      title={isEn ? 'Members & Add people' : 'Thành viên & Thêm người'}
                      aria-label={isEn ? 'Members & Add people' : 'Thành viên & Thêm người'}
                      className={`h-8 px-2 rounded-[8px] inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-semibold cursor-pointer transition-colors ${
                        infoPanelTab === 'members'
                          ? 'bg-blue-50 text-primary dark:bg-sky-400/15 dark:text-sky-300'
                          : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                      }`}
                    >
                      <Users size={15} />
                      <span>{roomMembersList.length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openInfoPanel('media')}
                      title={isEn ? 'Files & Links' : 'Tệp & Liên kết'}
                      aria-label={isEn ? 'Files & Links' : 'Tệp & Liên kết'}
                      className={`w-8 h-8 rounded-[8px] grid place-items-center cursor-pointer transition-colors ${
                        infoPanelTab === 'media'
                          ? 'bg-blue-50 text-primary dark:bg-sky-400/15 dark:text-sky-300'
                          : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                      }`}
                    >
                      <Link2 size={15} />
                    </button>
                  </>
                )}
                {activeChannel ? (
                  <button
                    ref={channelOptionsBtnRef}
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'channel_options' ? null : 'channel_options'))}
                    title={t('chat.channelOptions')}
                    aria-label={t('chat.channelOptions')}
                    className={`w-8 h-8 rounded-[8px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                ) : (
                  <button
                    ref={dmOptionsBtnRef}
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'dm_options' ? null : 'dm_options'))}
                    title={t('chat.channelOptions')}
                    aria-label={t('chat.channelOptions')}
                    className={`w-8 h-8 rounded-[8px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Pinned Messages Bar (follows scroll under header) */}
            {pinnedMessages.length > 0 && (() => {
              const firstPin = pinnedMessages[0];
              const extraCount = pinnedMessages.length - 1;
              const previewText = (firstPin.postTitle ? `${firstPin.postTitle} — ` : '') + (firstPin.body || '').replace(/!\[[^\]]*\]\([^)]+\)/g, '[Ảnh]').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
              return (
                <div className="px-3 xl:px-4 py-1.5 border-b border-slate-200/80 dark:border-slate-700/70 bg-amber-50/75 dark:bg-slate-800/75">
                  <button
                    ref={pinnedBarBtnRef}
                    type="button"
                    onClick={() => {
                      if (pinnedMessages.length === 1) {
                        jumpToMessage(firstPin.id);
                      } else {
                        setPinnedMenuOpen((v) => !v);
                      }
                    }}
                    className="w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 cursor-pointer group"
                  >
                    <Pin size={13} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="min-w-0 truncate text-xs text-slate-700 dark:text-slate-200 group-hover:text-[#002e6d] dark:group-hover:text-sky-300 transition-colors">
                      <span className="font-bold mr-1.5">{firstPin.authorName}:</span>
                      <span>{previewText}</span>
                    </span>
                    <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
                      {extraCount > 0 && (
                        <span className="inline-grid place-items-center w-fit whitespace-nowrap justify-self-start px-1.5 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300 border border-amber-500/25">
                          +{extraCount}
                        </span>
                      )}
                      {extraCount > 0 && (
                        <ChevronDown size={13} className="text-slate-400 dark:text-slate-500" />
                      )}
                    </span>
                  </button>
                </div>
              );
            })()}
            </div>

            {/* Messages / Posts Feed (bottom-anchored so latest chat sits right above composer) */}
            <div ref={feedScrollRef} className="overflow-y-auto overflow-x-hidden overscroll-x-none max-xl:touch-pan-y custom-scrollbar px-3 xl:px-4 py-2 min-h-0 min-w-0">
              <div style={{ maxWidth: `${composerWidth}px` }} className="w-full min-w-0 mx-auto min-h-full grid">
              {activeMessages.length === 0 ? (
                <div className="h-full grid place-items-center text-center py-8">
                  <div className="space-y-1.5 max-w-sm">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {activeChannel
                        ? t('chat.welcomeChannel', { name: activeChannel.name })
                        : activeDmPerson
                        ? t('chat.startDm', { name: activeDmPerson.name })
                        : t('chat.title')}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {activeChannel ? t('chat.welcomeChannelSub') : t('chat.startDmSub')}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="min-h-full min-w-0 w-full pt-5 grid content-end gap-1.5">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 py-1.5">
                    <div className="h-px bg-slate-200/80 dark:bg-slate-700/60" />
                    <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      {t('chat.today')}
                    </span>
                    <div className="h-px bg-slate-200/80 dark:bg-slate-700/60" />
                  </div>

                  {older && (
                    <button
                      type="button"
                      onClick={() => void loadOlder()}
                      className="mx-auto px-3 py-1 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/70 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 transition-colors cursor-pointer"
                    >
                      {isEn ? 'Earlier messages' : 'Tin nhắn trước'}
                    </button>
                  )}
                  {activeMessages.map((msg) => {
                    const isMine = String(msg.authorId) === String(profile?.id || 'me');
                    const isEditing = editingMsgId === msg.id;
                    const reactionEntries = Object.entries(msg.reactions || {}).filter(
                      ([, reactors]) => Array.isArray(reactors) && reactors.length > 0
                    );
                    const replies = msg.replies || [];
                    const isThreadOpen = activeThreadMsgId === msg.id;

                    return (
                      <div
                        key={msg.id}
                        data-msg-id={msg.id}
                        className={`relative min-w-0 w-full max-w-full px-0 py-1.5 rounded-[10px] transition-colors grid items-end gap-2 xl:gap-2.5 ${
                          isMine
                            ? 'grid-cols-[minmax(0,1fr)_auto] justify-items-end'
                            : 'grid-cols-[auto_minmax(0,1fr)] justify-items-start'
                        } ${
                          isThreadOpen ? 'bg-blue-50/60 dark:bg-sky-400/10' : ''
                        }`}
                      >
                        {!isMine && (
                          <Avatar name={msg.authorName} src={msg.authorAvatar || undefined} className="w-7 h-7 text-[10px] mb-1 shrink-0" />
                        )}

                        <div className={`min-w-0 max-w-[84%] xl:max-w-[78%] space-y-1 ${isMine ? 'justify-items-end grid' : 'justify-items-start grid'}`}>
                          <div className="relative group/bubble max-w-full w-fit">
                            {/* Hover Floating Action Bar */}
                            <div
                              data-hover-bar="true"
                              onMouseDown={(e) => e.preventDefault()}
                              className={`opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto group-focus-within/bubble:opacity-100 group-focus-within/bubble:pointer-events-auto transition-opacity absolute -top-4 z-10 rounded-[9px] dropdown-liquid-glass shadow-md px-1 py-0.5 grid grid-flow-col auto-cols-max items-center gap-0.5 ${
                                isMine ? 'right-1' : 'left-1'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingTo({ id: msg.id, authorName: msg.authorName, body: msg.body });
                                  window.setTimeout(() => composerInputRef.current?.focus(), 0);
                                }}
                                title={isEn ? 'Reply' : 'Trả lời tin nhắn'}
                                aria-label={isEn ? 'Reply' : 'Trả lời tin nhắn'}
                                className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                              >
                                <Reply size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveThreadMsgId(msg.id);
                                  window.setTimeout(() => threadInputRef.current?.focus(), 0);
                                }}
                                title={t('chat.replyInThread')}
                                aria-label={t('chat.replyInThread')}
                                className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                              >
                                <MessageSquare size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => togglePinMessage(msg.id)}
                                title={msg.pinned ? t('chat.unpin') : t('chat.pin')}
                                aria-label={msg.pinned ? t('chat.unpin') : t('chat.pin')}
                                className={`w-6 h-6 rounded-[6px] grid place-items-center hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer ${
                                  msg.pinned ? 'text-amber-500' : 'text-slate-500 dark:text-slate-300'
                                }`}
                              >
                                <Pin size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(msg.body);
                                  toast.success(t('chat.copied'));
                                }}
                                title={t('chat.copy')}
                                aria-label={t('chat.copy')}
                                className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                              >
                                <Copy size={13} />
                              </button>
                              {isMine && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMsgDraft(msg.body);
                                      setEditingMsgId(msg.id);
                                    }}
                                    title={t('chat.edit')}
                                    aria-label={t('chat.edit')}
                                    className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => setDeleteTarget({ kind: 'msg', id: msg.id, anchorEl: e.currentTarget })}
                                    title={t('chat.delete')}
                                    aria-label={t('chat.delete')}
                                    className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </>
                              )}
                            </div>

                            {(() => {
                              const catKey = msg.postCategory ? (STORE_TO_CATEGORY_KEY[msg.postCategory] || 'announcement') : 'announcement';
                              const catStyle = postCategoryStyles[catKey] || DEFAULT_POST_CATEGORY_STYLES.announcement;
                              const colorToken = POST_TRACK_COLOR_MAP[catStyle.color] || POST_TRACK_COLOR_MAP.amber;
                              return (
                            <div
                            data-highlighted={highlightedMsgId === msg.id ? 'true' : undefined}
                            style={
                              msg.mode === 'post'
                                ? {
                                    borderColor: colorToken.borderRgba,
                                    backgroundImage: colorToken.gradientCss,
                                    boxShadow: `0 0 0 1px ${colorToken.glowRgba}, 0 2px 10px -2px ${colorToken.glowRgba}`,
                                  }
                                : undefined
                            }
                            className={`rounded-2xl px-3.5 py-2.5 text-sm shadow-sm transition-all duration-300 ${
                              msg.mode === 'post'
                                ? 'bg-white dark:bg-slate-900/80 text-slate-900 dark:text-white border'
                                : isMine
                                ? 'rounded-br-md chat-bubble-mine'
                                : 'rounded-bl-md chat-bubble-other'
                            }`}
                          >
                            <div className="grid grid-flow-col auto-cols-max items-center gap-2 mb-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const matched =
                                    peopleList.find(
                                      (p: any) =>
                                        (msg.authorId && String(p.id) === String(msg.authorId)) ||
                                        p.name === msg.authorName
                                    ) || {
                                      id: msg.authorId || msg.id,
                                      name: msg.authorName,
                                      avatar_url: msg.authorAvatar || null,
                                    };
                                  setStaffPopover({ user: matched, anchorEl: e.currentTarget });
                                }}
                                className={`text-[11px] font-extrabold tracking-tight hover:underline cursor-pointer ${
                                  msg.mode === 'post'
                                    ? 'text-slate-900 dark:text-white'
                                    : isMine
                                    ? 'text-[#002e6d] dark:text-sky-200'
                                    : 'text-gray-900 dark:text-white'
                                }`}
                              >
                                {msg.authorName}
                              </button>
                              {msg.mode === 'post' && (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {t('chat.madeNewPost')}
                                </span>
                              )}
                              <span
                                className={`text-[10px] ${
                                  msg.mode === 'post'
                                    ? 'text-slate-400 dark:text-slate-500'
                                    : isMine
                                    ? 'text-slate-500 dark:text-sky-200/75'
                                    : 'text-gray-400 dark:text-slate-400'
                                }`}
                              >
                                {formatTimeShort(msg.createdAt, lang)}
                              </span>
                              {msg.editedAt && (
                                <span className={`text-[10px] ${isMine && msg.mode !== 'post' ? 'text-slate-500 dark:text-sky-200/75' : 'text-slate-400'}`}>
                                  · {t('chat.edited')}
                                </span>
                              )}
                              {msg.pinned && (
                                <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                  {t('chat.pinnedBadge')}
                                </span>
                              )}
                              {msg.scheduledFor && (
                                <span
                                  className={`px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold ${
                                    isMine && msg.mode !== 'post'
                                      ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-sky-400/20 dark:text-sky-200'
                                      : 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                                  }`}
                                >
                                  {t('chat.scheduled')} · {formatScheduledTime(msg.scheduledFor)}
                                </span>
                              )}
                            </div>

                            {msg.replyTo && (
                              <button
                                type="button"
                                onClick={() => jumpToMessage(msg.replyTo!.id)}
                                className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-[8px] border-l-2 grid gap-0.5 cursor-pointer transition-colors ${
                                  isMine && msg.mode !== 'post'
                                    ? 'border-[#002e6d] dark:border-sky-300/90 bg-[#002e6d]/[0.07] hover:bg-[#002e6d]/[0.11] dark:bg-white/15 dark:hover:bg-white/22 text-slate-700 dark:text-white'
                                    : 'border-[#002e6d] dark:border-sky-400 bg-slate-900/[0.06] hover:bg-slate-900/[0.1] dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                <span
                                  className={`text-[10.5px] font-bold truncate ${
                                    isMine && msg.mode !== 'post' ? 'text-[#002e6d] dark:text-sky-200' : 'text-primary dark:text-sky-300'
                                  }`}
                                >
                                  {msg.replyTo.authorName}
                                </span>
                                <span
                                  className={`text-[11px] truncate ${
                                    isMine && msg.mode !== 'post' ? 'text-slate-600 dark:text-blue-100/90' : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {msg.replyTo.body}
                                </span>
                              </button>
                            )}

                            {isEditing ? (
                              <div className="space-y-1.5 pt-1">
                                <textarea
                                  rows={2}
                                  autoFocus
                                  value={editingMsgDraft}
                                  onChange={(e) => setEditingMsgDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      commitEditMessage(msg.id);
                                    } else if (e.key === 'Escape') {
                                      setEditingMsgId(null);
                                    }
                                  }}
                                  className="w-full min-w-[220px] p-2 rounded-[8px] border border-blue-400 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white outline-none"
                                />
                                <div className="grid grid-flow-col auto-cols-max justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingMsgId(null)}
                                    className="px-2 py-1 rounded-[6px] text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                                  >
                                    {t('common.cancel')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => commitEditMessage(msg.id)}
                                    className="px-2.5 py-1 rounded-[6px] text-xs font-semibold bg-blue-600 text-white cursor-pointer"
                                  >
                                    {t('common.save')}
                                  </button>
                                </div>
                              </div>
                            ) : msg.mode === 'post' ? (
                              <div className="space-y-2 pt-0.5">
                                {(() => {
                                  const catKey = msg.postCategory ? (STORE_TO_CATEGORY_KEY[msg.postCategory] || 'announcement') : 'announcement';
                                  const catStyle = postCategoryStyles[catKey] || DEFAULT_POST_CATEGORY_STYLES.announcement;
                                  const colorToken = POST_TRACK_COLOR_MAP[catStyle.color] || POST_TRACK_COLOR_MAP.amber;
                                  return (
                                    <div style={{ borderColor: colorToken.borderRgba }} className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 w-fit whitespace-nowrap justify-self-start px-2 py-0.5 rounded-full border text-[11px] font-semibold ${colorToken.badgeBg} ${colorToken.textClass}`}>
                                      <ChannelIconGlyph icon={catStyle.icon} size={12} />
                                      <span>{getCategoryLabel(msg.postCategory)}</span>
                                    </div>
                                  );
                                })()}
                                {msg.postTitle && (
                                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                    {msg.postTitle}
                                  </h3>
                                )}
                                <RichCommentBody body={msg.body} />
                              </div>
                            ) : (
                              <RichCommentBody body={msg.body} isMineBubble={isMine} />
                            )}
                          </div>
                              );
                            })()}
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={(e) => {
                              e.stopPropagation();
                              const anchorEl = e.currentTarget;
                              setEmojiPicker((cur) =>
                                cur?.kind === 'msg_react' && cur.msgId === msg.id
                                  ? null
                                  : { kind: 'msg_react', msgId: msg.id, anchorEl, align: isMine ? 'left' : 'right' }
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
                          </div>

                          {/* Reactions + Thread Replies Pill */}
                          {(reactionEntries.length > 0 || replies.length > 0) && (
                            <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 pt-0.5">
                              {reactionEntries.map(([emoji, reactors]) => {
                                const reacted = reactors.includes(String(profile?.id || 'me'));
                                const reactorNames = reactors
                                  .map((rid) => {
                                    const found = peopleList.find((p: any) => String(p.id) === String(rid));
                                    return found?.name || (rid === 'me' ? profile?.name || t('chat.youBadge') : String(rid));
                                  })
                                  .join(', ');
                                return (
                                  <div key={emoji} className="relative group/react">
                                    <div className="hidden group-hover/react:block group-focus-within/react:block absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 pointer-events-none z-40 dropdown-liquid-glass px-2.5 py-1.5 rounded-[8px] shadow-lg text-[11px] font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                      {emoji} {reactorNames}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleReaction(msg.id, emoji)}
                                      className={`px-2 py-0.5 rounded-[6px] text-xs grid grid-flow-col auto-cols-max items-center gap-1 border transition-colors cursor-pointer ${
                                        reacted
                                          ? 'bg-blue-100/80 border-blue-300 text-primary dark:bg-sky-400/20 dark:border-sky-400/40 dark:text-sky-200'
                                          : 'bg-slate-100/80 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="text-[11px] font-semibold">{reactors.length}</span>
                                    </button>
                                  </div>
                                );
                              })}
                              {replies.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveThreadMsgId(msg.id);
                                    window.setTimeout(() => threadInputRef.current?.focus(), 0);
                                  }}
                                  className={`px-2.5 py-0.5 rounded-[6px] text-xs font-semibold text-primary dark:text-sky-300 bg-blue-50/80 dark:bg-sky-400/10 border border-blue-200/80 dark:border-sky-400/30 grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer ${ITEM_HOVER_CLASS}`}
                                >
                                  <MessageSquare size={12} />
                                  <span>
                                    {replies.length === 1
                                      ? t('chat.oneReply')
                                      : t('chat.repliesCount', { count: replies.length })}
                                  </span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {isMine && (
                          <Avatar name={msg.authorName} src={msg.authorAvatar || undefined} className="w-7 h-7 text-[10px] mb-1 shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </div>

            {/* Composer (locked at bottom with clean breathing room) */}
            {(() => {
              if (isCurrentChannelLockedForMe) {
                return (
                  <div ref={composerContainerRef} className="px-3 xl:px-4 py-3 border-t border-slate-200/80 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-900/60">
                    <div className="max-w-2xl mx-auto grid grid-cols-[auto_minmax(0,1fr)] items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <Lock size={14} className="text-amber-500 dark:text-amber-400 shrink-0" />
                      <span className="font-medium">
                        {isEn
                          ? 'This room is locked — only the host can send messages.'
                          : 'Phòng này đang khóa — chỉ chủ phòng (Host) mới được gửi tin nhắn.'}
                      </span>
                    </div>
                  </div>
                );
              }
              const isMobileComposerExpanded =
                mobileComposerFocused ||
                hasComposerContent ||
                Boolean(replyingTo) ||
                showFormatBar ||
                openMenu !== null ||
                emojiPicker?.kind === 'composer' ||
                composerMode === 'post';
              return (
            <div ref={composerContainerRef} className="px-0 xl:px-4 pb-0 pt-0 xl:pt-1">
              <div style={{ maxWidth: `${composerWidth}px` }} className="w-full mx-auto space-y-1.5">
              {activeTarget.type === 'channel' && (
                <div className={`${isMobileComposerExpanded ? 'grid' : 'hidden xl:grid'} grid-flow-col auto-cols-max items-center gap-1`}>
                  <button
                    type="button"
                    onClick={() => setComposerMode('message')}
                    className={`px-2.5 py-1 rounded-[6px] text-xs font-semibold grid grid-flow-col auto-cols-max items-center gap-1.5 transition-colors cursor-pointer ${
                      composerMode === 'message'
                        ? 'bg-blue-50 dark:bg-sky-400/15 text-primary dark:text-sky-300'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <MessageSquare size={12} />
                    <span>{t('chat.modeMessage')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('post')}
                    className={`px-2.5 py-1 rounded-[6px] text-xs font-semibold grid grid-flow-col auto-cols-max items-center gap-1.5 transition-colors cursor-pointer ${
                      composerMode === 'post'
                        ? 'bg-blue-50 dark:bg-sky-400/15 text-primary dark:text-sky-300'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <FileText size={12} />
                    <span>{t('chat.modePost')}</span>
                  </button>
                </div>
              )}

              <div
                onFocusCapture={() => setMobileComposerFocused(true)}
                onBlurCapture={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setMobileComposerFocused(false);
                  }
                }}
                className="chat-composer-bezel-outer chat-mobile-sheet relative"
              >
                <div
                  onPointerDown={(e) => startComposerResize('w', e)}
                  title={isEn ? 'Drag to resize width' : 'Kéo để đổi chiều rộng khung chat'}
                  className="hidden xl:block absolute left-0 inset-y-3 w-2 -translate-x-1/2 cursor-ew-resize z-20"
                />
                <div
                  onPointerDown={(e) => startComposerResize('e', e)}
                  title={isEn ? 'Drag to resize width' : 'Kéo để đổi chiều rộng khung chat'}
                  className="hidden xl:block absolute right-0 inset-y-3 w-2 translate-x-1/2 cursor-ew-resize z-20"
                />
                {isResizingComposer && (
                  <div className="pointer-events-none absolute -top-7 right-2 z-30 rounded-md bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-white shadow-md">
                    {composerWidth}px
                  </div>
                )}
                <div
                  className={`chat-composer-bezel-inner transition-colors grid gap-1.5 ${
                    isMobileComposerExpanded
                      ? 'xl:p-2.5 max-xl:px-3.5 max-xl:pt-2 max-xl:pb-[calc(10px+env(safe-area-inset-bottom,0px))]'
                      : 'xl:p-2.5 max-xl:px-3.5 max-xl:pt-3 max-xl:pb-[calc(12px+env(safe-area-inset-bottom,0px))]'
                  }`}
                >
                {isMobileComposerExpanded && (
                  <button
                    type="button"
                    onClick={() => {
                      composerInputRef.current?.blur();
                      setMobileComposerFocused(false);
                    }}
                    aria-label={isEn ? 'Collapse composer' : 'Thu gọn khung nhập'}
                    className="xl:hidden w-9 h-1 rounded-full bg-slate-300 dark:bg-white/25 justify-self-center cursor-pointer mb-0.5"
                  />
                )}
                {showFormatBar && (
                  <div className="grid grid-flow-col auto-cols-max items-center gap-0.5 px-1 pb-1.5 border-b border-slate-100 dark:border-slate-800 overflow-x-auto scrollbar-none">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('bold')}
                      title={isEn ? 'Bold' : 'In đậm'}
                      aria-label={isEn ? 'Bold' : 'In đậm'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center cursor-pointer ${activeFormats.bold ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300' : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`}`}
                    >
                      <Bold size={13} />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('italic')}
                      title={isEn ? 'Italic' : 'In nghiêng'}
                      aria-label={isEn ? 'Italic' : 'In nghiêng'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center cursor-pointer ${activeFormats.italic ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300' : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`}`}
                    >
                      <Italic size={13} />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('underline')}
                      title={isEn ? 'Underline' : 'Gạch chân'}
                      aria-label={isEn ? 'Underline' : 'Gạch chân'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center cursor-pointer ${activeFormats.underline ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300' : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`}`}
                    >
                      <Underline size={13} />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('strike')}
                      title={isEn ? 'Strikethrough' : 'Gạch ngang'}
                      aria-label={isEn ? 'Strikethrough' : 'Gạch ngang'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center cursor-pointer ${activeFormats.strike ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300' : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`}`}
                    >
                      <Strikethrough size={13} />
                    </button>
                    <button
                      ref={colorBtnRef}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setColorMenuOpen((v) => !v)}
                      title={isEn ? 'Text color' : 'Màu chữ'}
                      aria-label={isEn ? 'Text color' : 'Màu chữ'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center cursor-pointer ${
                        colorMenuOpen || activeFormats.color
                          ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300'
                          : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                      }`}
                    >
                      <span className="text-[12px] font-extrabold leading-none border-b-2 border-[#002e6d] dark:border-sky-400">
                        A
                      </span>
                    </button>
                    <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />
                    <button
                      ref={linkBtnRef}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setLinkUrlDraft('');
                        setLinkLabelDraft('');
                        setLinkMenuOpen((v) => !v);
                      }}
                      title={isEn ? 'Link' : 'Chèn liên kết'}
                      aria-label={isEn ? 'Link' : 'Chèn liên kết'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center cursor-pointer ${
                        linkMenuOpen || activeFormats.link
                          ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300'
                          : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                      }`}
                    >
                      <Link2 size={13} />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('ordered')}
                      title={isEn ? 'Ordered list' : 'Danh sách số'}
                      aria-label={isEn ? 'Ordered list' : 'Danh sách số'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <ListOrdered size={13} />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('bullet')}
                      title={isEn ? 'Bulleted list' : 'Danh sách dấu chấm'}
                      aria-label={isEn ? 'Bulleted list' : 'Danh sách dấu chấm'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <List size={13} />
                    </button>
                    <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('quote')}
                      title={isEn ? 'Blockquote' : 'Trích dẫn'}
                      aria-label={isEn ? 'Blockquote' : 'Trích dẫn'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <Quote size={13} />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('code')}
                      title={isEn ? 'Code' : 'Mã nội tuyến'}
                      aria-label={isEn ? 'Code' : 'Mã nội tuyến'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center cursor-pointer ${activeFormats.code ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300' : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`}`}
                    >
                      <Code size={13} />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => composerApiRef.current?.applyFormat('codeblock')}
                      title={isEn ? 'Code block' : 'Khối mã'}
                      aria-label={isEn ? 'Code block' : 'Khối mã'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <Code2 size={13} />
                    </button>
                  </div>
                )}
                {activeTarget.type === 'channel' && composerMode === 'post' && (
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-1 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                    {(() => {
                      const activeStyle = postCategoryStyles[postCategory] || DEFAULT_POST_CATEGORY_STYLES.announcement;
                      const activeColor = POST_TRACK_COLOR_MAP[activeStyle.color] || POST_TRACK_COLOR_MAP.amber;
                      const activeLabel = postCategories.find((c) => c.key === postCategory)?.label || '';
                      return (
                        <button
                          ref={postCatBtnRef}
                          type="button"
                          onClick={() => {
                            setEditingCatIconKey(null);
                            setPostCatMenuOpen((v) => !v);
                          }}
                          style={{ borderColor: activeColor.borderRgba, backgroundImage: activeColor.gradientCss }}
                          className={`px-2.5 py-1 rounded-[7px] text-xs font-semibold bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 border inline-grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-colors`}
                        >
                          <ChannelIconGlyph icon={activeStyle.icon} size={13} className={activeColor.textClass} />
                          <span>{activeLabel}</span>
                          <ChevronDown size={12} className="text-slate-400" />
                        </button>
                      );
                    })()}
                    <input
                      type="text"
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                      placeholder={t('chat.postTitlePlaceholder')}
                      className="w-full min-w-0 bg-transparent text-sm font-bold text-slate-900 dark:text-white outline-none placeholder:text-slate-400"
                    />
                  </div>
                )}

                {replyingTo && (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5 rounded-[8px] border-l-2 border-primary bg-blue-50/70 dark:bg-sky-500/10">
                    <span className="text-xs text-slate-700 dark:text-slate-200 truncate">
                      <span className="font-semibold text-primary dark:text-sky-300">
                        {isEn ? `Replying to ${replyingTo.authorName}: ` : `Đang trả lời ${replyingTo.authorName}: `}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{replyingTo.body}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      title={t('common.cancel')}
                      aria-label={t('common.cancel')}
                      className="w-5 h-5 rounded-[5px] grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}

                <div className={!isMobileComposerExpanded ? 'max-xl:grid max-xl:grid-cols-[auto_minmax(0,1fr)] max-xl:items-center max-xl:gap-2' : ''}>
                  {!isMobileComposerExpanded && (
                    <button
                      type="button"
                      onClick={() => setOpenMenu('slash')}
                      title={t('chat.slashMenu')}
                      aria-label={t('chat.slashMenu')}
                      className="xl:hidden w-9 h-9 rounded-full grid place-items-center bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                    >
                      <Plus size={16} />
                    </button>
                  )}
                  <SmartCommentInput
                    key={String(profile?.id) + activeThreadKey}
                    chatMessageId={draftMessageId}
                    inputRef={composerInputRef}
                    value={draft}
                    onChange={(val) => {
                      setDraft(val);
                      if (val.endsWith('/')) {
                        setOpenMenu('slash');
                      }
                    }}
                    onSubmit={(finalBody) => sendMessage(undefined, finalBody)}
                    people={peopleList}
                    placeholder={composerMode === 'post' ? t('chat.postPlaceholder') : t('chat.msgPlaceholder')}
                    hideRightActions
                    embeddedBare
                    composerApiRef={composerApiRef}
                    onCanSendChange={setHasComposerContent}
                    onActiveFormatsChange={setActiveFormats}
                  />
                </div>

                <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-1 ${!isMobileComposerExpanded ? 'max-xl:hidden' : ''}`}>
                  <div className="grid grid-flow-col auto-cols-max items-center gap-1 overflow-x-auto scrollbar-none">
                    <button
                      ref={slashBtnRef}
                      type="button"
                      onClick={() => setOpenMenu((m) => (m === 'slash' ? null : 'slash'))}
                      title={t('chat.slashMenu')}
                      aria-label={t('chat.slashMenu')}
                      className={`w-7 h-7 max-xl:w-8 max-xl:h-8 rounded-[6px] max-xl:rounded-full grid place-items-center text-slate-500 dark:text-slate-400 max-xl:bg-slate-200/80 max-xl:dark:bg-white/10 max-xl:text-slate-700 max-xl:dark:text-slate-200 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowFormatBar((v) => !v)}
                      aria-pressed={showFormatBar}
                      title={isEn ? 'Formatting' : 'Định dạng văn bản'}
                      aria-label={isEn ? 'Formatting' : 'Định dạng văn bản'}
                      className={`px-1.5 h-7 rounded-[6px] grid place-items-center text-[11.5px] font-bold cursor-pointer transition-colors ${
                        showFormatBar
                          ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300'
                          : `text-slate-500 dark:text-slate-400 ${ITEM_HOVER_CLASS}`
                      }`}
                    >
                      Aa
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const anchorEl = e.currentTarget;
                        setEmojiPicker((cur) =>
                          cur?.kind === 'composer' ? null : { kind: 'composer', anchorEl, align: 'left' }
                        );
                      }}
                      title={t('chat.addEmoji')}
                      aria-label={t('chat.addEmoji')}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <Smile size={14} />
                    </button>
                    <button
                      ref={gifBtnRef}
                      type="button"
                      onClick={() => setOpenMenu((m) => (m === 'gif' ? null : 'gif'))}
                      title={t('chat.addGif')}
                      aria-label={t('chat.addGif')}
                      className={`px-1.5 h-7 rounded-[6px] grid place-items-center text-[10px] font-extrabold text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      GIF
                    </button>
                    <button
                      ref={peopleBtnRef}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        composerApiRef.current?.openAt();
                      }}
                      title={t('chat.mentionPerson')}
                      aria-label={t('chat.mentionPerson')}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-[12.5px] font-bold text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      @
                    </button>
                    <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
                    <button
                      type="button"
                      onClick={() => composerApiRef.current?.triggerAttach()}
                      title={isEn ? 'Attach file' : 'Đính kèm tệp'}
                      aria-label={isEn ? 'Attach file' : 'Đính kèm tệp'}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <Paperclip size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={handleVoiceInput}
                      title={t('chat.recordVoice')}
                      aria-label={t('chat.recordVoice')}
                      className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
                    >
                      <Mic size={14} />
                    </button>
                  </div>

                  {/* Mobile: light borderless Send button */}
                  <div className="xl:hidden inline-grid grid-flow-col auto-cols-max items-center gap-2">
                    <div className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
                    <button
                      type="button"
                      disabled={!hasComposerContent}
                      onClick={() => composerApiRef.current?.submit()}
                      title={isEn ? 'Send message' : 'Gửi tin nhắn'}
                      aria-label={isEn ? 'Send message' : 'Gửi tin nhắn'}
                      className={`w-8 h-8 rounded-full grid place-items-center transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        hasComposerContent
                          ? 'text-[#002e6d] dark:text-sky-400'
                          : 'text-slate-400 dark:text-slate-500 opacity-60'
                      }`}
                    >
                      <Send size={16} />
                    </button>
                  </div>

                  {/* Desktop: Send + Schedule split box */}
                  <div className="hidden xl:inline-grid grid-flow-col auto-cols-max items-center rounded-[8px] overflow-hidden border border-slate-200/80 dark:border-slate-700/80">
                    <button
                      type="button"
                      disabled={!hasComposerContent}
                      onClick={() => composerApiRef.current?.submit()}
                      title={isEn ? 'Send message' : 'Gửi tin nhắn'}
                      aria-label={isEn ? 'Send message' : 'Gửi tin nhắn'}
                      className={`h-7 px-2.5 grid place-items-center transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        hasComposerContent
                          ? 'bg-[#002e6d] text-white hover:bg-[#003b8a] dark:bg-sky-500 dark:hover:bg-sky-400'
                          : 'bg-slate-100/80 text-slate-400 dark:bg-slate-800/80 dark:text-slate-500 opacity-60'
                      }`}
                    >
                      <Send size={13} />
                    </button>
                    <div
                      className={`w-px h-7 ${
                        hasComposerContent ? 'bg-white/25 dark:bg-slate-900/25' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                    <button
                      ref={scheduleBtnRef}
                      type="button"
                      disabled={!hasComposerContent}
                      onClick={() => setOpenMenu((m) => (m === 'schedule' ? null : 'schedule'))}
                      title={t('chat.scheduleSend')}
                      aria-label={t('chat.scheduleSend')}
                      className={`h-7 px-1.5 grid place-items-center transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        hasComposerContent
                          ? 'bg-[#002e6d] text-white hover:bg-[#003b8a] dark:bg-sky-500 dark:hover:bg-sky-400'
                          : 'bg-slate-100/80 text-slate-400 dark:bg-slate-800/80 dark:text-slate-500 opacity-60'
                      }`}
                    >
                      <ChevronDown size={13} />
                    </button>
                  </div>
                </div>
                </div>
              </div>
              </div>
            </div>
              );
            })()}
          </>
        )}
      </div>

      {/* Right Thread Panel (Style chuẩn UX/UI .md Dashboard + hover chỉnh sửa/xóa/reaction giống chat ngoài + kéo cạnh trái để scale) */}
      {activeThreadParentMsg && (
        <aside
          aria-label={t('chat.threadTitle', { name: activeThreadParentMsg.authorName })}
          className="relative glass-panel border-l border-slate-200/80 dark:border-slate-700/70 shadow-2xl grid grid-rows-[auto_minmax(0,1fr)_auto] min-h-0 min-w-0 overflow-hidden"
        >
          {/* Left-edge Resize Handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={isEn ? 'Resize thread panel' : 'Kéo chỉnh độ rộng Thread'}
            onMouseDown={(e) => {
              e.preventDefault();
              setThreadResizing(true);
            }}
            className="hidden xl:block absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-primary/30 active:bg-primary/50 transition-colors z-20"
          />
          {/* Thread Header */}
          <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/70 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {t('chat.threadTitle', { name: activeThreadParentMsg.authorName })}
            </h2>
            <button
              type="button"
              onClick={() => setActiveThreadMsgId(null)}
              title={t('common.close')}
              aria-label={t('common.close')}
              className={`w-7 h-7 rounded-[7px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer ${ITEM_HOVER_CLASS}`}
            >
              <X size={15} />
            </button>
          </div>

          {/* Thread Body: Parent Message + Replies */}
          <div ref={threadScrollRef} className="overflow-y-auto custom-scrollbar p-4 space-y-4 min-h-0">
            {/* Parent Message */}
            <div className="rounded-[10px] border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/75 dark:bg-slate-800/45 p-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5">
              <Avatar
                name={activeThreadParentMsg.authorName}
                src={activeThreadParentMsg.authorAvatar || undefined}
                className="w-8 h-8 text-xs mt-0.5"
              />
              <div className="min-w-0 space-y-1">
                <div className="grid grid-flow-col auto-cols-max items-center gap-2">
                  <span className="text-[13px] font-bold text-slate-900 dark:text-white">
                    {activeThreadParentMsg.authorName}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {formatTimeShort(activeThreadParentMsg.createdAt, lang)}
                  </span>
                </div>
                {activeThreadParentMsg.postTitle && (
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeThreadParentMsg.postTitle}
                  </p>
                )}
                <div className="text-sm text-slate-800 dark:text-slate-200">
                  <RichCommentBody body={activeThreadParentMsg.body} />
                </div>
              </div>
            </div>

            {/* Divider */}
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5">
              <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                {(activeThreadParentMsg.replies || []).length > 0
                  ? (activeThreadParentMsg.replies || []).length === 1
                    ? t('chat.oneReply')
                    : t('chat.repliesCount', { count: (activeThreadParentMsg.replies || []).length })
                  : t('chat.threadNoReplies')}
              </span>
              <div className="h-px bg-slate-200/80 dark:bg-slate-700/70" />
            </div>

            {/* Thread Replies (với hover toolbar + bubble cá nhân bên phải) */}
            {(activeThreadParentMsg.replies || []).length > 0 && (
              <div className="pt-5 space-y-3">
                {(activeThreadParentMsg.replies || []).map((rep) => {
                  const isMineRep = String(rep.authorId) === String(profile?.id || 'me');
                  const isEditingRep = editingReplyId === rep.id;
                  const repReactions = Object.entries(rep.reactions || {}).filter(
                    ([, reactors]) => Array.isArray(reactors) && reactors.length > 0
                  );

                  return (
                    <div
                      key={rep.id}
                      className={`relative py-1 rounded-[10px] grid items-end gap-2 ${
                        isMineRep
                          ? 'grid-cols-[minmax(0,1fr)_auto] justify-items-end'
                          : 'grid-cols-[auto_minmax(0,1fr)] justify-items-start'
                      }`}
                    >
                      {!isMineRep && (
                        <Avatar
                          name={rep.authorName}
                          src={rep.authorAvatar || undefined}
                          className="w-6 h-6 text-[9px] mb-1 shrink-0"
                        />
                      )}

                      <div className={`min-w-0 max-w-[85%] space-y-1 ${isMineRep ? 'justify-items-end grid' : 'justify-items-start grid'}`}>
                        <div className="relative group/bubble max-w-full w-fit">
                          {/* Hover Floating Action Bar cho reply trong Thread */}
                          <div
                            data-hover-bar="true"
                            onMouseDown={(e) => e.preventDefault()}
                            className={`opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto transition-opacity absolute -top-4 z-10 rounded-[9px] dropdown-liquid-glass shadow-md px-1 py-0.5 grid grid-flow-col auto-cols-max items-center gap-0.5 ${
                              isMineRep ? 'right-1' : 'left-1'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(rep.body);
                                toast.success(t('chat.copied'));
                              }}
                              title={t('chat.copy')}
                              aria-label={t('chat.copy')}
                              className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                            >
                              <Copy size={12} />
                            </button>
                            {isMineRep && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingReplyDraft(rep.body);
                                    setEditingReplyId(rep.id);
                                  }}
                                  title={t('chat.edit')}
                                  aria-label={t('chat.edit')}
                                  className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-300 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 cursor-pointer"
                                >
                                  <Edit3 size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => setDeleteTarget({ kind: 'reply', id: rep.id, parentId: activeThreadParentMsg.id, anchorEl: e.currentTarget })}
                                  title={t('chat.delete')}
                                  aria-label={t('chat.delete')}
                                  className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            )}
                          </div>

                          <div
                          className={`rounded-2xl px-3 py-2 text-sm shadow-sm ${
                            isMineRep
                              ? 'rounded-br-md chat-bubble-mine'
                              : 'rounded-bl-md chat-bubble-other'
                          }`}
                        >
                          <div className="grid grid-flow-col auto-cols-max items-center gap-2 mb-0.5">
                            <span className={`text-[11px] font-extrabold ${isMineRep ? 'text-[#002e6d] dark:text-sky-200' : 'text-slate-900 dark:text-white'}`}>
                              {rep.authorName}
                            </span>
                            <span className={`text-[10px] ${isMineRep ? 'text-slate-500 dark:text-sky-200/75' : 'text-slate-400 dark:text-slate-500'}`}>
                              {formatTimeShort(rep.createdAt, lang)}
                            </span>
                            {rep.editedAt && (
                              <span className={`text-[10px] ${isMineRep ? 'text-slate-500 dark:text-sky-200/75' : 'text-slate-400'}`}>
                                · {t('chat.edited')}
                              </span>
                            )}
                          </div>

                          {isEditingRep ? (
                            <div className="space-y-1.5 pt-1">
                              <textarea
                                rows={2}
                                autoFocus
                                value={editingReplyDraft}
                                onChange={(e) => setEditingReplyDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    commitEditReply(activeThreadParentMsg.id, rep.id);
                                  } else if (e.key === 'Escape') {
                                    setEditingReplyId(null);
                                  }
                                }}
                                className="w-full min-w-[180px] p-1.5 rounded-[8px] border border-blue-400 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none"
                              />
                              <div className="grid grid-flow-col auto-cols-max justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingReplyId(null)}
                                  className="px-2 py-0.5 rounded-[5px] text-[11px] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                                >
                                  {t('common.cancel')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => commitEditReply(activeThreadParentMsg.id, rep.id)}
                                  className="px-2 py-0.5 rounded-[5px] text-[11px] font-semibold bg-blue-600 text-white cursor-pointer"
                                >
                                  {t('common.save')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <RichCommentBody body={rep.body} isMineBubble={isMineRep} />
                          )}
                        </div>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            const anchorEl = e.currentTarget;
                            setEmojiPicker((cur) =>
                              cur?.kind === 'reply_react' && cur.replyId === rep.id
                                ? null
                                : { kind: 'reply_react', replyId: rep.id, anchorEl, align: isMineRep ? 'left' : 'right' }
                            );
                          }}
                          title={t('chat.addEmoji')}
                          aria-label={t('chat.addEmoji')}
                          className={`absolute -bottom-2 z-20 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-600/80 shadow-sm hover:scale-110 grid place-items-center text-slate-500 hover:text-[#002e6d] dark:text-slate-300 dark:hover:text-sky-300 opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto focus-visible:opacity-100 transition-all cursor-pointer ${
                            isMineRep ? '-left-2' : '-right-2'
                          }`}
                        >
                          <Smile size={13} />
                        </button>
                        </div>

                        {repReactions.length > 0 && (
                          <div className="grid grid-flow-col auto-cols-max items-center gap-1">
                            {repReactions.map(([emoji, reactors]) => {
                              const reacted = reactors.includes(String(profile?.id || 'me'));
                              const reactorNames = reactors
                                .map((rid) => {
                                  const found = peopleList.find((p: any) => String(p.id) === String(rid));
                                  return found?.name || (rid === 'me' ? profile?.name || t('chat.youBadge') : String(rid));
                                })
                                .join(', ');
                              return (
                                <div key={emoji} className="relative group/react">
                                  <div className="hidden group-hover/react:block group-focus-within/react:block absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 pointer-events-none z-40 dropdown-liquid-glass px-2.5 py-1.5 rounded-[8px] shadow-lg text-[11px] font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                    {emoji} {reactorNames}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => toggleReplyReaction(activeThreadParentMsg.id, rep.id, emoji)}
                                    className={`px-1.5 py-0.5 rounded-[6px] text-[11px] grid grid-flow-col auto-cols-max items-center gap-1 border cursor-pointer ${
                                      reacted
                                        ? 'bg-blue-100/80 border-blue-300 text-primary dark:bg-sky-400/20 dark:border-sky-400/40 dark:text-sky-200'
                                        : 'bg-slate-100/80 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <span>{emoji}</span>
                                    <span className="font-semibold">{reactors.length}</span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {isMineRep && (
                        <Avatar
                          name={rep.authorName}
                          src={rep.authorAvatar || undefined}
                          className="w-6 h-6 text-[9px] mb-1 shrink-0"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Thread Composer (locked at bottom with clean breathing room) */}
          {isCurrentChannelLockedForMe ? (
            <div className="px-3 py-3 border-t border-slate-200/80 dark:border-slate-700/70 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Lock size={13} className="text-amber-500 dark:text-amber-400 shrink-0" />
              <span>{isEn ? 'Room is locked — only host can reply.' : 'Phòng đang khóa — chỉ chủ phòng mới được trả lời.'}</span>
            </div>
          ) : (
          <div className="px-3 pb-4 pt-2 border-t border-slate-200/80 dark:border-slate-700/70 space-y-1.5">
            <div className="chat-composer-bezel-outer">
              <div className="chat-composer-bezel-inner p-2 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-1.5">
                <SmartCommentInput
                  key={activeThreadParentMsg.id}
                  chatMessageId={activeThreadParentMsg.id}
                  inputRef={threadInputRef}
                  value={threadDraft}
                  onChange={setThreadDraft}
                  composerApiRef={threadComposerApiRef}
                  onSubmit={(finalBody) => sendThreadReply(finalBody)}
                  people={peopleList}
                  placeholder={t('chat.threadPlaceholder')}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const anchorEl = e.currentTarget;
                    setEmojiPicker((cur) =>
                      cur?.kind === 'thread' ? null : { kind: 'thread', anchorEl, align: 'right' }
                    );
                  }}
                  title={t('chat.addEmoji')}
                  aria-label={t('chat.addEmoji')}
                  className={`w-7 h-7 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 cursor-pointer shrink-0 ${ITEM_HOVER_CLASS}`}
                >
                  <Smile size={14} />
                </button>
              </div>
            </div>
            <label className="grid grid-flow-col auto-cols-max items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={alsoSendOutside}
                onChange={(e) => setAlsoSendOutside(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              <span>{t('chat.alsoSendOutside')}</span>
            </label>
          </div>
          )}
        </aside>
      )}

      {infoPanelTab && !activeThreadParentMsg && hasValidRecipient && (
        <ChatRoomInfoPanel
          isEn={isEn}
          targetType={activeChannel ? 'channel' : 'dm'}
          roomName={activeChannel ? activeChannel.name : activeDmPerson?.name || ''}
          roomDescription={activeChannel?.description}
          isPrivate={Boolean(activeChannel?.is_private)}
          isLocked={Boolean(activeChannel?.is_locked)}
          isHost={isCurrentChannelHost}
          creatorId={activeChannel?.creator ?? null}
          currentUserId={profile?.id ? Number(profile.id) : null}
          members={roomMembersList}
          allPeople={normalizedPeople}
          files={trackedMedia.files}
          links={trackedMedia.links}
          mediaLoading={mediaLog.loading}
          initialTab={infoPanelTab}
          onClose={() => setInfoPanelTab(null)}
          onToggleLock={activeChannel && isCurrentChannelHost ? handleToggleChannelLock : undefined}
          onAddMembers={activeChannel ? handleAddChannelMembers : undefined}
          onRemoveMember={activeChannel ? handleRemoveChannelMember : undefined}
          onCreateGroupFromDm={activeDmPerson ? handleCreateGroupFromDm : undefined}
          onJumpToMessage={(messageId) => {
            setInfoPanelTab(null);
            window.setTimeout(() => jumpToMessage(messageId), 80);
          }}
        />
      )}

      {headerIconPickerOpen && activeChannel && isCurrentChannelHost && (
        <FilterPopover
          anchorRef={headerIconBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={headerIconPanelRef}
          onClose={() => setHeaderIconPickerOpen(false)}
          align="left"
          className="p-2.5"
        >
          <ChatChannelIconPickerContent
            isEn={isEn}
            value={activeChannel.icon}
            onSelect={async (nextIcon) => {
              const ok = await channelChange('set_icon', activeChannel.id, undefined, undefined, { icon: nextIcon });
              if (ok) {
                toast.success(isEn ? 'Room icon updated' : 'Đã đổi icon phòng');
              }
              setHeaderIconPickerOpen(false);
            }}
          />
        </FilterPopover>
      )}

      {pinnedMenuOpen && pinnedMessages.length > 1 && (
        <FilterPopover
          anchorRef={pinnedBarBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={pinnedMenuPanelRef}
          onClose={() => setPinnedMenuOpen(false)}
          align="left"
          className="w-[min(420px,92vw)] p-2"
        >
          <div className="grid gap-1.5">
            <div className="px-2 py-1 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 border-b border-slate-200/70 dark:border-slate-700/70">
              <Pin size={12} className="text-amber-500 shrink-0" />
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                {isEn ? `Pinned messages (${pinnedMessages.length})` : `Tin nhắn đã ghim (${pinnedMessages.length})`}
              </span>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 custom-scrollbar">
              {pinnedMessages.map((pm) => {
                const line = (pm.postTitle ? `${pm.postTitle} — ` : '') + (pm.body || '').replace(/!\[[^\]]*\]\([^)]+\)/g, '[Ảnh]').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => {
                      setPinnedMenuOpen(false);
                      jumpToMessage(pm.id);
                    }}
                    className={`w-full text-left px-2 py-2 rounded-[7px] grid gap-0.5 cursor-pointer ${ITEM_HOVER_CLASS}`}
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                      <span className="text-[11px] font-bold text-[#002e6d] dark:text-sky-300 truncate">
                        {pm.authorName}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatTimeShort(pm.createdAt, lang)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2">
                      {line}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </FilterPopover>
      )}

      {postCatMenuOpen && (
        <FilterPopover
          anchorRef={postCatBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={postCatPanelRef}
          onClose={() => {
            setPostCatMenuOpen(false);
            setEditingCatIconKey(null);
          }}
          align="left"
          className="w-72 p-2"
        >
          <div className="grid gap-1.5">
            <p className="px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              {isEn ? 'Post type & custom track border' : 'Loại bài đăng · Custom màu & icon'}
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {postCategories.map((cat) => {
                const st = postCategoryStyles[cat.key] || DEFAULT_POST_CATEGORY_STYLES[cat.key];
                const tok = POST_TRACK_COLOR_MAP[st.color] || POST_TRACK_COLOR_MAP.amber;
                const isSelected = postCategory === cat.key;
                const isPickingIcon = editingCatIconKey === cat.key;
                return (
                  <div key={cat.key} className="py-1.5 grid gap-1.5">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPostCategory(cat.key);
                          setPostCatMenuOpen(false);
                        }}
                        style={
                          isSelected
                            ? { borderColor: tok.borderRgba, backgroundImage: tok.gradientCss }
                            : undefined
                        }
                        className={`w-full text-left px-2 py-1 rounded-[7px] text-xs font-semibold border grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'text-slate-900 dark:text-white'
                            : 'border-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <ChannelIconGlyph icon={st.icon} size={13} className={tok.textClass} />
                        <span className="truncate">{cat.label}</span>
                        {isSelected && <Check size={12} className="text-[#002e6d] dark:text-sky-300" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingCatIconKey((cur) => (cur === cat.key ? null : cat.key))}
                        title={isEn ? 'Change icon' : 'Đổi icon'}
                        className={`w-7 h-7 rounded-[6px] border border-slate-200 dark:border-slate-700 grid place-items-center cursor-pointer ${
                          isPickingIcon ? 'bg-[#002e6d] text-white border-[#002e6d]' : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <ChannelIconGlyph icon={st.icon} size={13} />
                      </button>
                    </div>

                    {/* Color swatches */}
                    <div className="px-2 grid grid-flow-col auto-cols-max items-center gap-1.5">
                      {(Object.keys(POST_TRACK_COLOR_MAP) as PostTrackColorKey[]).map((ck) => {
                        const hex = POST_TRACK_COLOR_MAP[ck].hex;
                        const activeColor = st.color === ck;
                        return (
                          <button
                            key={ck}
                            type="button"
                            onClick={() => updatePostCategoryStyle(cat.key, { color: ck })}
                            aria-label={ck}
                            style={{ backgroundColor: hex }}
                            className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                              activeColor ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white scale-110' : 'opacity-75 hover:opacity-100'
                            }`}
                          />
                        );
                      })}
                    </div>

                    {isPickingIcon && (
                      <div className="rounded-[8px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                        <ChatChannelIconPickerContent
                          isEn={isEn}
                          value={st.icon}
                          onSelect={(nextIcon) => {
                            updatePostCategoryStyle(cat.key, {
                              icon: nextIcon || DEFAULT_POST_CATEGORY_STYLES[cat.key].icon,
                            });
                            setEditingCatIconKey(null);
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </FilterPopover>
      )}

      {/* Popover: Channel options */}
      {openMenu === 'channel_options' && (
        <FilterPopover
          anchorRef={channelOptionsBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => setOpenMenu(null)}
          align="right"
          className="w-52 p-1.5"
        >
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                if (activeChannel) {
                  const nextList = channels.map((c) =>
                    c.id === activeChannel.id ? { ...c, muted: !c.muted } : c
                  );
                  writeChatChannels(nextList);
                  toast.success(activeChannel.muted ? t('chat.unmute') : t('chat.mute'));
                }
                setOpenMenu(null);
              }}
              className={`w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer ${ITEM_HOVER_CLASS}`}
            >
              {activeChannel?.muted ? t('chat.unmute') : t('chat.mute')}
            </button>
            {activeChannel && isCurrentChannelHost && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  void handleToggleChannelLock();
                }}
                className={`w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-slate-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer ${ITEM_HOVER_CLASS}`}
              >
                <Lock size={13} className="text-amber-500 shrink-0" />
                <span>
                  {activeChannel.is_locked
                    ? isEn ? 'Unlock room' : 'Mở khóa phòng'
                    : isEn ? 'Lock room (Host only)' : 'Khóa phòng (Chỉ Host)'}
                </span>
              </button>
            )}
          </div>
        </FilterPopover>
      )}

      {/* Popover: DM options */}
      {openMenu === 'dm_options' && (
        <FilterPopover
          anchorRef={dmOptionsBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => setOpenMenu(null)}
          align="right"
          className="w-52 p-1.5"
        >
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                const dmId = activeDmPerson ? String(activeDmPerson.id) : '';
                if (dmId) {
                  try {
                    const key = profile?.id ? `kcoffee_chat_dm_prefs_v1:${profile.id}` : 'kcoffee_chat_dm_prefs_v1';
                    const raw = window.localStorage.getItem(key);
                    const map = raw ? JSON.parse(raw) : {};
                    const cur = map[dmId] || {};
                    const nextMuted = !cur.notifyMuted;
                    map[dmId] = { ...cur, notifyMuted: nextMuted };
                    window.localStorage.setItem(key, JSON.stringify(map));
                    window.dispatchEvent(new Event('kcoffee:chat-sync'));
                    toast.success(nextMuted ? t('chat.muteNotify') : (isEn ? 'Notifications unmuted' : 'Đã bật lại thông báo'));
                  } catch {
                    toast.success(t('chat.muteNotify'));
                  }
                }
                setOpenMenu(null);
              }}
              className={`w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer ${ITEM_HOVER_CLASS}`}
            >
              {(() => {
                const dmId = activeDmPerson ? String(activeDmPerson.id) : '';
                if (!dmId) return t('chat.muteNotify');
                try {
                  const key = profile?.id ? `kcoffee_chat_dm_prefs_v1:${profile.id}` : 'kcoffee_chat_dm_prefs_v1';
                  const map = JSON.parse(window.localStorage.getItem(key) || '{}');
                  if (map[dmId]?.notifyMuted) return isEn ? 'Unmute notifications' : 'Bật lại thông báo';
                } catch {}
                return t('chat.muteNotify');
              })()}
            </button>
          </div>
        </FilterPopover>
      )}

      {/* Popover: Slash menu (/) */}
      {openMenu === 'slash' && (
        <FilterPopover
          anchorRef={slashBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => setOpenMenu(null)}
          align="left"
          className="w-64 p-1.5"
        >
          <div className="space-y-0.5">
            {slashCommands.map((item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => handleSlashAction(item.action)}
                className={`w-full text-left px-2.5 py-2 rounded-[8px] text-xs grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer ${ITEM_HOVER_CLASS}`}
              >
                <span className="font-mono font-bold text-primary">{item.cmd}</span>
                <span className="text-slate-600 dark:text-slate-300 truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </FilterPopover>
      )}

      {/* Popover: Shared Full Emoji Picker */}
      {emojiPicker && (
        <EmojiPickerPopover
          anchorRef={emojiAnchorRef}
          align={emojiPicker.align || 'left'}
          onClose={() => setEmojiPicker(null)}
          onSelect={(emoji) => {
            if (emojiPicker.kind === 'composer') {
              composerApiRef.current?.insertText(emoji);
              window.setTimeout(() => composerInputRef.current?.focus(), 0);
            } else if (emojiPicker.kind === 'thread') {
              if (threadComposerApiRef.current) {
                threadComposerApiRef.current.insertText(emoji);
              } else {
                setThreadDraft((prev) => `${prev}${emoji}`);
              }
              window.setTimeout(() => threadInputRef.current?.focus(), 0);
            } else if (emojiPicker.kind === 'msg_react' && emojiPicker.msgId) {
              toggleReaction(emojiPicker.msgId, emoji);
            } else if (emojiPicker.kind === 'reply_react' && emojiPicker.replyId && activeThreadParentMsg) {
              toggleReplyReaction(activeThreadParentMsg.id, emojiPicker.replyId, emoji);
            }
          }}
        />
      )}

      {/* Popover: GIF */}
      {openMenu === 'gif' && (
        <FilterPopover
          anchorRef={gifBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => setOpenMenu(null)}
          align="left"
          className="w-60 p-1.5"
        >
          <div className="space-y-1">
            {QUICK_GIFS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  composerApiRef.current?.insertText(`[GIF: ${g.label}] `);
                  setOpenMenu(null);
                  composerInputRef.current?.focus();
                }}
                className={`w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-slate-800 dark:text-slate-200 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 cursor-pointer ${ITEM_HOVER_CLASS}`}
              >
                <span>{g.label}</span>
                <span className="text-[10px] font-semibold text-slate-400">{g.tag}</span>
              </button>
            ))}
          </div>
        </FilterPopover>
      )}

      {/* Popover: Schedule send */}
      {openMenu === 'schedule' && (
        <FilterPopover
          anchorRef={scheduleBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => setOpenMenu(null)}
          align="right"
          className="p-0 overflow-hidden"
        >
          <div className="grid">
            <div className="px-3 pt-2.5 pb-2 border-b border-slate-200/70 dark:border-slate-700/60 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-white">
                <Clock size={14} className="text-primary" />
                <span>{t('chat.scheduleSend')}</span>
              </div>
              <div className="grid grid-flow-col auto-cols-max items-center gap-1">
                <select
                  value={scheduleHour}
                  onChange={(e) => setScheduleHour(e.target.value)}
                  aria-label={isEn ? 'Hour' : 'Giờ'}
                  className="px-1.5 py-1 rounded-[6px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-primary cursor-pointer"
                >
                  {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
                <span className="text-xs font-bold text-slate-400">:</span>
                <select
                  value={scheduleMinute}
                  onChange={(e) => setScheduleMinute(e.target.value)}
                  aria-label={isEn ? 'Minute' : 'Phút'}
                  className="px-1.5 py-1 rounded-[6px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-primary cursor-pointer"
                >
                  {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <CalendarRangeSurface
              calendarFilter="custom"
              customStartDate={scheduleDate}
              customEndDate={scheduleDate}
              presets={[]}
              allowApplyWithoutCustom={true}
              clearLabel={t('common.cancel')}
              onSelectPreset={() => {}}
              onSelectCustomRange={(s, e) => {
                const chosen = e || s || scheduleDate || new Date().toISOString().slice(0, 10);
                const isoLocal = `${chosen}T${scheduleHour}:${scheduleMinute}`;
                const targetTs = new Date(isoLocal).getTime();
                if (Number.isNaN(targetTs) || targetTs <= Date.now()) {
                  toast.error(isEn ? 'Please select a future time to schedule.' : 'Vui lòng chọn thời điểm trong tương lai để hẹn giờ gửi.');
                  return;
                }
                if (!draft.trim() && !postTitle.trim()) {
                  toast.error(isEn ? 'Please enter a message before scheduling.' : 'Vui lòng nhập nội dung trước khi hẹn giờ gửi.');
                  return;
                }
                setScheduleDate(chosen);
                void sendMessage(isoLocal);
              }}
              onClear={() => setOpenMenu(null)}
              onClose={() => setOpenMenu(null)}
            />
          </div>
        </FilterPopover>
      )}

      {/* Popover: Text color swatches */}
      {colorMenuOpen && (
        <FilterPopover
          anchorRef={colorBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={colorPanelRef}
          onClose={() => setColorMenuOpen(false)}
          align="left"
          className="p-2"
        >
          <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
            {(
              [
                { key: 'blue', labelEn: 'Blue', labelVi: 'Xanh dương' },
                { key: 'emerald', labelEn: 'Emerald', labelVi: 'Xanh lá' },
                { key: 'amber', labelEn: 'Amber', labelVi: 'Vàng cam' },
                { key: 'rose', labelEn: 'Rose', labelVi: 'Đỏ hồng' },
                { key: 'violet', labelEn: 'Violet', labelVi: 'Tím' },
                { key: 'cyan', labelEn: 'Cyan', labelVi: 'Xanh ngọc' },
              ] as const
            ).map(({ key: colorKey, labelEn, labelVi }) => {
              const info = COMMENT_COLOR_MAP[colorKey];
              if (!info) return null;
              return (
                <button
                  key={colorKey}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    composerApiRef.current?.applyColor(colorKey);
                    setColorMenuOpen(false);
                  }}
                  title={isEn ? labelEn : labelVi}
                  aria-label={isEn ? labelEn : labelVi}
                  className="w-5 h-5 rounded-full border border-slate-300/60 dark:border-white/25 transition-transform hover:scale-115 cursor-pointer"
                  style={{ backgroundColor: info.hex }}
                />
              );
            })}
          </div>
        </FilterPopover>
      )}

      {/* Popover: Insert Link */}
      {linkMenuOpen && (
        <FilterPopover
          anchorRef={linkBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={linkPanelRef}
          onClose={() => setLinkMenuOpen(false)}
          align="left"
          className="w-72 p-2.5"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const url = linkUrlDraft.trim();
              if (!url) return;
              composerApiRef.current?.applyLink(url, linkLabelDraft.trim() || undefined);
              setLinkMenuOpen(false);
              setLinkUrlDraft('');
              setLinkLabelDraft('');
            }}
            className="grid gap-2"
          >
            <input
              type="text"
              autoFocus
              value={linkUrlDraft}
              onChange={(e) => setLinkUrlDraft(e.target.value)}
              placeholder="https://..."
              className="w-full px-2.5 py-1.5 rounded-[8px] border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-xs text-slate-900 dark:text-white outline-none focus:border-primary"
            />
            <input
              type="text"
              value={linkLabelDraft}
              onChange={(e) => setLinkLabelDraft(e.target.value)}
              placeholder={isEn ? 'Display text (optional)' : 'Tên hiển thị (tuỳ chọn)'}
              className="w-full px-2.5 py-1.5 rounded-[8px] border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-xs text-slate-900 dark:text-white outline-none focus:border-primary"
            />
            <div className="grid grid-flow-col auto-cols-max justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setLinkMenuOpen(false)}
                className="px-2.5 py-1 rounded-[7px] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={!linkUrlDraft.trim()}
                className="px-2.5 py-1 rounded-[7px] text-xs font-semibold bg-[#002e6d] text-white hover:bg-[#002150] disabled:opacity-45 cursor-pointer"
              >
                {isEn ? 'Insert' : 'Gắn link'}
              </button>
            </div>
          </form>
        </FilterPopover>
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title={isEn ? 'Delete message' : 'Xóa tin nhắn'}
        message={
          isEn
            ? 'Are you sure you want to delete this message?'
            : 'Bạn có chắc muốn xóa tin nhắn này không?'
        }
        anchorEl={deleteTarget?.anchorEl}
        onConfirm={async () => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (!target) return;
          if (target.kind === 'msg') {
            await deleteMessage(target.id);
          } else if (target.parentId) {
            await deleteReply(target.parentId, target.id);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ChatChannelCreateModal
        open={Boolean(createModalState)}
        onClose={() => {
          setCreateModalState(null);
          if (activeTarget.type === 'new_channel' || activeTarget.type === 'new_group') {
            navigate('/chat', { replace: true });
          }
        }}
        isEn={isEn}
        canCreatePublicChannel={canCreateChannel}
        people={normalizedPeople}
        currentUserId={profile?.id ? Number(profile.id) : null}
        initialMode={createModalState?.mode || 'group'}
        initialMemberIds={createModalState?.initialMemberIds}
        initialTitle={createModalState?.initialTitle}
        onSubmit={async ({ name, description, isPrivate, isLocked, memberIds, icon }) => {
          const clean = name.trim();
          if (!clean) return false;
          const slug = clean
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          const id = `${isPrivate ? 'grp' : 'ch'}-${slug || 'room'}-${Date.now().toString(36).slice(-4)}`;
          const ok = await channelChange('create', id, clean, description.trim() || undefined, {
            isPrivate,
            isLocked,
            memberIds,
            icon,
          });
          if (!ok) return false;
          if (createModalState?.targetGroupId) {
            assignChannelToGroup(id, createModalState.targetGroupId);
          }
          toast.success(
            isPrivate
              ? isEn ? `Created group "${clean}"` : `Đã tạo nhóm "${clean}"`
              : isEn ? `Created channel #${clean}` : `Đã tạo kênh #${clean}`
          );
          setCreateModalState(null);
          navigate(`/chat?channel=${encodeURIComponent(id)}`, { replace: true });
          return true;
        }}
      />

      {/* Popover: Staff Profile */}
      {staffPopover && (
        <StaffProfilePopover
          anchorRef={staffPopoverAnchorRef}
          user={staffPopover.user}
          onClose={() => setStaffPopover(null)}
          onMessage={(u) => {
            openDirectMessage(String(u.id));
            setStaffPopover(null);
          }}
        />
      )}
    </div>
  );
};
