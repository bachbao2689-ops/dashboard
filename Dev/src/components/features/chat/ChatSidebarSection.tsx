import { channelChange, useChannels, useChatUnreadCounts, useDmLatest } from '../../../services/chatBackend';
import { ChannelIconGlyph, ChatChannelIconPickerContent } from './ChatChannelIconPicker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  Hash,
  Users,
  Lock,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Settings,
  Trash2,
  Volume2,
  VolumeX,
} from '../../common/icons';
import { Avatar } from '../../common/Avatar';
import { FilterPopover } from '../../common/filters/FilterPopover';
import { useAuthStore } from '../../../store/authStore';
import { isAdmin, isGlobalManager, isDepartmentLeader } from '../../../lib/roleScope';
import { useWorkspaceDirectory } from '../../../hooks/useWorkspaceData';
import { useTranslation } from '../../../i18n/translations';
import {
  CHAT_BUBBLE_SYNC_EVENT,
  markChatThreadRead,
  readBubbleMode,
  writeBubbleMode,
} from '../../../services/chatLocalStore';

export interface ChatChannelItem {
  id: string;
  name: string;
  description?: string;
  unread?: number;
  pinned?: boolean;
  notifyMuted?: boolean;
  muted?: boolean;
  creator?: number | null;
  is_private?: boolean;
  is_locked?: boolean;
  icon?: string | null;
}

export interface ChatDmPrefs {
  hiddenThrough?: string;
  pinned?: boolean;
  notifyMuted?: boolean;
  muted?: boolean;
}

export type ChannelGroupColor = 'violet' | 'blue' | 'cyan' | 'emerald' | 'amber' | 'rose';

export interface CustomChannelGroup {
  id: string;
  name: string;
  color: ChannelGroupColor;
  collapsed?: boolean;
}

const CHANNEL_GROUP_COLORS: Record<
  ChannelGroupColor,
  { icon: string; badge: string; dot: string; labelEn: string; labelVi: string }
> = {
  violet: {
    icon: 'text-violet-500',
    badge: 'bg-violet-100 dark:bg-violet-500/20 text-violet-600 dark:text-violet-400',
    dot: 'bg-violet-500',
    labelEn: 'Violet',
    labelVi: 'Tím',
  },
  blue: {
    icon: 'text-blue-500',
    badge: 'bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400',
    dot: 'bg-blue-500',
    labelEn: 'Blue',
    labelVi: 'Xanh dương',
  },
  cyan: {
    icon: 'text-cyan-500',
    badge: 'bg-cyan-100 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-400',
    dot: 'bg-cyan-500',
    labelEn: 'Cyan',
    labelVi: 'Xanh ngọc',
  },
  emerald: {
    icon: 'text-emerald-500',
    badge: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400',
    dot: 'bg-emerald-500',
    labelEn: 'Emerald',
    labelVi: 'Xanh lá',
  },
  amber: {
    icon: 'text-amber-500',
    badge: 'bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400',
    dot: 'bg-amber-500',
    labelEn: 'Amber',
    labelVi: 'Vàng cam',
  },
  rose: {
    icon: 'text-rose-500',
    badge: 'bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400',
    dot: 'bg-rose-500',
    labelEn: 'Rose',
    labelVi: 'Hồng đỏ',
  },
};

const CHANNEL_GROUP_COLOR_KEYS: ChannelGroupColor[] = ['violet', 'blue', 'cyan', 'emerald', 'amber', 'rose'];

const CHAT_DMS_STORAGE_KEY = 'kcoffee_chat_dms_v1';
const CHAT_DM_PREFS_STORAGE_KEY = 'kcoffee_chat_dm_prefs_v1';
const CHAT_CHANNEL_GROUPS_KEY = 'chat_channel_groups_v1';
const CHAT_CHANNEL_GROUP_MAP_KEY = 'chat_channel_group_map_v1';
const CHAT_DEFAULT_GROUP_COLOR_KEY = 'chat_channels_group_color_v1';

function prefKey(key: string) {
  return key + ':' + String(useAuthStore.getState().profile?.id ?? '');
}

export function useChatChannels(): ChatChannelItem[] {
  const rows = useChannels();
  const [,refresh] = useState(0);
  useEffect(() => {
    const changed = () => refresh(v=>v+1);
    window.addEventListener('kcoffee:chat-sync',changed);
    return () => window.removeEventListener('kcoffee:chat-sync',changed);
  },[]);
  let prefs: {id:string;pinned?:boolean;muted?:boolean;notifyMuted?:boolean}[] = [];
  try { prefs=JSON.parse(localStorage.getItem(prefKey('chat_channel_prefs')) || '[]'); } catch { /* Defaults */ }
  if (!Array.isArray(prefs)) prefs=[];
  const index = new Map(prefs.map((p,i)=>[p.id,{p,i}]));
  return rows.map(r=>({...index.get(r.id)?.p,...r})).sort((a,b)=>(index.get(a.id)?.i??Infinity)-(index.get(b.id)?.i??Infinity));
}
export function writeChatChannels(next: ChatChannelItem[]) {
  localStorage.setItem(prefKey('chat_channel_prefs'),JSON.stringify(next.map(({id,pinned,muted,notifyMuted})=>({id,pinned,muted,notifyMuted}))));
  window.dispatchEvent(new Event('kcoffee:chat-sync'));
}

export function readChatDmIds(selfId?: string | number | null): string[] {
  try {
    const raw = window.localStorage.getItem(prefKey(CHAT_DMS_STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {
    // ignore storage read errors
  }
  return selfId ? [String(selfId)] : [];
}

export function writeChatDmIds(next: string[]) {
  try {
    window.localStorage.setItem(prefKey(CHAT_DMS_STORAGE_KEY), JSON.stringify(next));
    window.dispatchEvent(new Event('kcoffee:chat-sync'));
  } catch {
    // ignore storage write errors
  }
}

function readDmPrefs(): Record<string, ChatDmPrefs> {
  try {
    const raw = window.localStorage.getItem(prefKey(CHAT_DM_PREFS_STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

function writeDmPrefs(next: Record<string, ChatDmPrefs>) {
  try {
    window.localStorage.setItem(prefKey(CHAT_DM_PREFS_STORAGE_KEY), JSON.stringify(next));
    window.dispatchEvent(new Event('kcoffee:chat-sync'));
  } catch {
    // ignore
  }
}

function readCustomChannelGroups(): CustomChannelGroup[] {
  try {
    const raw = window.localStorage.getItem(prefKey(CHAT_CHANNEL_GROUPS_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string');
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function writeCustomChannelGroups(next: CustomChannelGroup[]) {
  try {
    window.localStorage.setItem(prefKey(CHAT_CHANNEL_GROUPS_KEY), JSON.stringify(next));
  } catch {
    // ignore
  }
}

function readChannelGroupMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(prefKey(CHAT_CHANNEL_GROUP_MAP_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

export function assignChannelToGroup(channelId: string, groupId: string) {
  const next = { ...readChannelGroupMap(), [channelId]: groupId };
  writeChannelGroupMap(next);
  window.dispatchEvent(new Event('kcoffee:chat-sync'));
}

function writeChannelGroupMap(next: Record<string, string>) {
  try {
    window.localStorage.setItem(prefKey(CHAT_CHANNEL_GROUP_MAP_KEY), JSON.stringify(next));
  } catch {
    // ignore
  }
}

function readDefaultGroupColor(): ChannelGroupColor {
  try {
    const raw = window.localStorage.getItem(prefKey(CHAT_DEFAULT_GROUP_COLOR_KEY)) as ChannelGroupColor | null;
    if (raw && raw in CHANNEL_GROUP_COLORS) return raw;
  } catch {
    // ignore
  }
  return 'violet';
}

function writeDefaultGroupColor(color: ChannelGroupColor) {
  try {
    window.localStorage.setItem(prefKey(CHAT_DEFAULT_GROUP_COLOR_KEY), color);
  } catch {
    // ignore
  }
}

const POPOVER_ITEM_CLASS =
  'w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-slate-800 dark:text-slate-200 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors';

export const ChatSidebarSection: React.FC = () => {
  const { t, lang } = useTranslation();
  const isEn = lang === 'en';
  const navigate = useNavigate();
  const location = useLocation();
  const profile = useAuthStore((s) => s.profile);
  const { data: directoryData } = useWorkspaceDirectory();
  const canCreateChannel = isAdmin(profile) || isGlobalManager(profile) || isDepartmentLeader(profile);

  const channels = useChatChannels();
  const inbox = useDmLatest();
  const unreadCounts = useChatUnreadCounts();
  const [dmUserIds, setDmUserIds] = useState<string[]>(() => readChatDmIds(profile?.id));
  const [dmPrefs, setDmPrefs] = useState<Record<string, ChatDmPrefs>>(() => readDmPrefs());
  const [channelsOpen, setChannelsOpen] = useState(true);
  const [privateGroupsOpen, setPrivateGroupsOpen] = useState(true);
  const [dmsOpen, setDmsOpen] = useState(true);
  const [draggingChannelId, setDraggingChannelId] = useState<string | null>(null);
  const [dragOverChannelId, setDragOverChannelId] = useState<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);
  const [bubbleMode, setBubbleMode] = useState<boolean>(() => readBubbleMode());
  const [openMenu, setOpenMenu] = useState<
    null | 'settings' | 'channels_group' | 'channels_add' | { kind: 'custom_group'; groupId: string }
  >(null);
  const [renamingChannelId, setRenamingChannelId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [channelsGroupName, setChannelsGroupName] = useState<string>(() => {
    try {
      return window.localStorage.getItem(prefKey('chat_channels_group_name')) || '';
    } catch {
      return '';
    }
  });
  const [defaultGroupColor, setDefaultGroupColor] = useState<ChannelGroupColor>(() => readDefaultGroupColor());
  const [customGroups, setCustomGroups] = useState<CustomChannelGroup[]>(() => readCustomChannelGroups());
  const [channelGroupMap, setChannelGroupMap] = useState<Record<string, string>>(() => readChannelGroupMap());
  const [iconPickerChannelId, setIconPickerChannelId] = useState<string | null>(null);
  const [directIconPicker, setDirectIconPicker] = useState<{ channelId: string; icon?: string | null; isPrivate?: boolean } | null>(null);
  const directIconAnchorRef = useRef<HTMLDivElement | null>(null);
  const directIconPanelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const syncGroups = () => setChannelGroupMap(readChannelGroupMap());
    window.addEventListener('kcoffee:chat-sync', syncGroups);
    return () => window.removeEventListener('kcoffee:chat-sync', syncGroups);
  }, []);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupDraft, setNewGroupDraft] = useState('');
  const [renamingCustomGroupId, setRenamingCustomGroupId] = useState<string | null>(null);
  const [customGroupRenameDraft, setCustomGroupRenameDraft] = useState('');
  const [collapsedDmDepts, setCollapsedDmDepts] = useState<Record<string, boolean>>({});
  const [renamingGroup, setRenamingGroup] = useState(false);
  const [groupRenameDraft, setGroupRenameDraft] = useState('');
  const [itemMenu, setItemMenu] = useState<{
    kind: 'channel' | 'dm';
    id: string;
    anchorEl: HTMLElement;
  } | null>(null);
  const [chatSettings, setChatSettings] = useState({
    notifyNewMessage: true,
    enterToSend: true,
  });

  const settingsBtnRef = useRef<HTMLButtonElement>(null);
  const channelsGroupBtnRef = useRef<HTMLButtonElement>(null);
  const channelsAddBtnRef = useRef<HTMLButtonElement>(null);
  const customGroupMenuAnchorRef = useRef<HTMLDivElement | null>(null);
  const itemMenuAnchorRef = useRef<HTMLDivElement | null>(null);
  const popoverPanelRef = useRef<HTMLDivElement>(null);

  const commitRenameChannel = async (channelId: string) => {
    const clean = renameDraft.trim().toLowerCase().replace(/\s+/g, '-');
    setRenamingChannelId(null);
    if (!clean) return;
    const target = channels.find((c) => c.id === channelId);
    if (!target || target.name === clean) return;
    if (!await channelChange('rename',channelId,clean)) return;
    toast.success(isEn ? `Renamed channel to #${clean}` : `Đã đổi tên kênh thành #${clean}`);
  };

  useEffect(() => {
    const sync = () => {

      setDmUserIds(readChatDmIds(profile?.id));
      setDmPrefs(readDmPrefs());
    };
    sync();
    window.addEventListener('kcoffee:chat-sync', sync);
    const syncBubble = () => setBubbleMode(readBubbleMode());
    window.addEventListener(CHAT_BUBBLE_SYNC_EVENT, syncBubble);
    return () => {
      window.removeEventListener('kcoffee:chat-sync', sync);
      window.removeEventListener(CHAT_BUBBLE_SYNC_EVENT, syncBubble);
    };
  }, [profile?.id]);

  const peopleList = useMemo(() => {
    const base = directoryData?.users || [];
    if (profile?.id && !base.some((u: any) => String(u.id) === String(profile.id))) {
      return [
        {
          id: String(profile.id),
          name: profile.name || t('chat.youBadge'),
          avatar_url: profile.avatar_url || null,
        },
        ...base,
      ];
    }
    return base;
  }, [directoryData, profile, t]);

  const sortedChannels = useMemo(() => {
    return [...channels].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [channels]);

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const activeChannelId =
    searchParams.get('channel') ||
    (!searchParams.get('dm') && !searchParams.get('new') ? sortedChannels[0]?.id || 'ch-chung' : '');
  const activeDmId = searchParams.get('dm') || '';
  const activeNew = searchParams.get('new') || '';

  const validCustomGroupIds = useMemo(() => new Set(customGroups.map((g) => g.id)), [customGroups]);

  const publicChannels = useMemo(
    () => sortedChannels.filter((ch) => !ch.is_private),
    [sortedChannels]
  );

  const privateGroups = useMemo(
    () => sortedChannels.filter((ch) => Boolean(ch.is_private)),
    [sortedChannels]
  );

  const defaultGroupChannels = useMemo(() => {
    return publicChannels.filter((ch) => {
      const gid = channelGroupMap[ch.id];
      return !gid || !validCustomGroupIds.has(gid);
    });
  }, [publicChannels, channelGroupMap, validCustomGroupIds]);

  const customGroupChannelsMap = useMemo(() => {
    const map: Record<string, ChatChannelItem[]> = {};
    for (const g of customGroups) map[g.id] = [];
    for (const ch of publicChannels) {
      const gid = channelGroupMap[ch.id];
      if (gid && map[gid]) map[gid].push(ch);
    }
    return map;
  }, [publicChannels, customGroups, channelGroupMap]);

  const moveChannelToGroup = (sourceId: string, targetGroupId: string | null) => {
    if (!sourceId) return;
    const sourceCh = channels.find((c) => c.id === sourceId);
    if (!sourceCh || sourceCh.is_private) return;
    const nextMap = { ...channelGroupMap };
    if (targetGroupId) {
      nextMap[sourceId] = targetGroupId;
      if (customGroups.some((g) => g.id === targetGroupId && g.collapsed)) {
        const nextGroups = customGroups.map((g) => (g.id === targetGroupId ? { ...g, collapsed: false } : g));
        setCustomGroups(nextGroups);
        writeCustomChannelGroups(nextGroups);
      }
    } else {
      delete nextMap[sourceId];
    }
    setChannelGroupMap(nextMap);
    writeChannelGroupMap(nextMap);
  };

  const handleReorderChannel = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const sourceCh = channels.find((c) => c.id === sourceId);
    const targetCh = channels.find((c) => c.id === targetId);
    if (sourceCh && targetCh && !sourceCh.is_private && !targetCh.is_private) {
      const targetGroup = channelGroupMap[targetId];
      const sourceGroup = channelGroupMap[sourceId];
      if (targetGroup !== sourceGroup) {
        moveChannelToGroup(sourceId, targetGroup || null);
      }
    }
    const next = [...channels];
    const fromIdx = next.findIndex((c) => c.id === sourceId);
    const toIdx = next.findIndex((c) => c.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    writeChatChannels(next);
  };

  const sortedDmUserIds = useMemo(() => {
    const incoming = Object.entries(inbox)
      .filter(([key, items]) => items.length > 0 && items[0]?.id !== dmPrefs[key.slice(3)]?.hiddenThrough)
      .map(([key]) => key.slice(3));
    const pinned = Object.entries(dmPrefs)
      .filter(([, p]) => Boolean(p?.pinned))
      .map(([id]) => id);
    const allowed = new Set<string>([
      ...(profile?.id ? [String(profile.id)] : []),
      ...(activeDmId ? [activeDmId] : []),
      ...pinned,
      ...incoming,
    ]);
    const peopleOrder = new Map<string, number>(
      peopleList.map((p: any, idx: number) => [String(p.id), idx])
    );
    const selfId = profile?.id ? String(profile.id) : '';
    return Array.from(allowed).sort((a, b) => {
      const pinDiff = Number(Boolean(dmPrefs[b]?.pinned)) - Number(Boolean(dmPrefs[a]?.pinned));
      if (pinDiff !== 0) return pinDiff;
      const selfDiff = Number(b === selfId) - Number(a === selfId);
      if (selfDiff !== 0) return selfDiff;
      return (peopleOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (peopleOrder.get(b) ?? Number.MAX_SAFE_INTEGER);
    });
  }, [dmPrefs, inbox, peopleList, profile?.id, activeDmId]);

  const { sameDeptDmPeople, otherDeptDmGroups } = useMemo(() => {
    const selfDeptId = profile?.department_id ? String(profile.department_id) : null;
    const deptNameById = new Map<string, string>(
      (directoryData?.departments || []).map((d) => [String(d.id), d.name])
    );
    const sameDept: any[] = [];
    const otherMap = new Map<string, { deptId: string; deptName: string; people: any[] }>();

    for (const uid of sortedDmUserIds) {
      const person = peopleList.find((p: any) => String(p.id) === String(uid));
      if (!person) continue;
      const isSelf = profile?.id && String(person.id) === String(profile.id);
      const deptId = person.department_id ? String(person.department_id) : null;
      const deptName = person.department?.name || (deptId ? deptNameById.get(deptId) || '' : '');
      if (isSelf || !deptId || !deptName || (selfDeptId && deptId === selfDeptId)) {
        sameDept.push(person);
      } else {
        const existing = otherMap.get(deptId);
        if (existing) existing.people.push(person);
        else otherMap.set(deptId, { deptId, deptName, people: [person] });
      }
    }
    return {
      sameDeptDmPeople: sameDept,
      otherDeptDmGroups: Array.from(otherMap.values()),
    };
  }, [sortedDmUserIds, peopleList, profile?.id, profile?.department_id, directoryData?.departments]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('sidebar:pill-sync'));
    });
    return () => cancelAnimationFrame(id);
  }, [
    channelsOpen,
    dmsOpen,
    activeChannelId,
    activeDmId,
    activeNew,
    sortedChannels.length,
    sortedDmUserIds.length,
    customGroups.length,
    collapsedDmDepts,
  ]);

  const activeChannelMenuObj =
    itemMenu?.kind === 'channel' ? channels.find((c) => c.id === itemMenu.id) || null : null;
  const activeDmMenuPrefs = itemMenu?.kind === 'dm' ? dmPrefs[itemMenu.id] || {} : {};
  const defaultColorToken = CHANNEL_GROUP_COLORS[defaultGroupColor] || CHANNEL_GROUP_COLORS.violet;

  const commitNewCustomGroup = () => {
    const clean = newGroupDraft.trim();
    if (!clean) return;
    const nextGroup: CustomChannelGroup = {
      id: `grp-${Date.now().toString(36)}`,
      name: clean,
      color: 'blue',
      collapsed: false,
    };
    const next = [...customGroups, nextGroup];
    setCustomGroups(next);
    writeCustomChannelGroups(next);
    setNewGroupDraft('');
    setCreatingGroup(false);
    setOpenMenu(null);
    toast.success(isEn ? `Created group "${clean}"` : `Đã tạo nhóm "${clean}"`);
  };

  const renderChannelRow = (ch: ChatChannelItem) => {
    const isActive = activeChannelId === ch.id;
    const isRenaming = renamingChannelId === ch.id;
    const unreadCount = isActive ? 0 : (unreadCounts.byChannel[ch.id] || ch.unread || 0);
    return (
      <div
        key={ch.id}
        role="button"
        tabIndex={0}
        draggable={!isRenaming}
        onDragStart={(e) => {
          setDraggingChannelId(ch.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', ch.id);
        }}
        onDragOver={(e) => {
          if (!draggingChannelId || draggingChannelId === ch.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dragOverChannelId !== ch.id) setDragOverChannelId(ch.id);
        }}
        onDragLeave={() => {
          if (dragOverChannelId === ch.id) setDragOverChannelId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const sourceId = draggingChannelId || e.dataTransfer.getData('text/plain');
          handleReorderChannel(sourceId, ch.id);
          setDraggingChannelId(null);
          setDragOverChannelId(null);
        }}
        onDragEnd={() => {
          setDraggingChannelId(null);
          setDragOverChannelId(null);
          setDragOverGroupId(null);
        }}
        onClick={() => {
          if (!isRenaming) {
            markChatThreadRead(profile?.id, 'channel:' + ch.id);
            navigate(`/chat?channel=${encodeURIComponent(ch.id)}`);
          }
        }}
        onKeyDown={(e) => {
          if (isRenaming) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            markChatThreadRead(profile?.id, 'channel:' + ch.id);
            navigate(`/chat?channel=${encodeURIComponent(ch.id)}`);
          }
        }}
        className={`group/chatrow sidebar-link sb-root-row w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-300 cursor-pointer select-none border border-transparent ${
          isActive ? 'sidebar-link-active font-semibold' : 'sidebar-link-idle'
        } ${dragOverChannelId === ch.id && draggingChannelId !== ch.id ? '!border-t-2 !border-t-[#002e6d] dark:!border-t-sky-400' : ''} ${draggingChannelId === ch.id ? 'opacity-50' : ''}`}
      >
        <button
          type="button"
          onClick={(e) => {
            const canEditIcon =
              profile?.role === 'admin' ||
              (ch.creator != null && Number(ch.creator) === Number(profile?.id));
            if (!canEditIcon) return;
            e.stopPropagation();
            directIconAnchorRef.current = e.currentTarget as unknown as HTMLDivElement;
            setDirectIconPicker((cur) =>
              cur?.channelId === ch.id
                ? null
                : { channelId: ch.id, icon: ch.icon, isPrivate: ch.is_private }
            );
          }}
          title={
            profile?.role === 'admin' || (ch.creator != null && Number(ch.creator) === Number(profile?.id))
              ? isEn ? 'Click to change icon' : 'Bấm để đổi icon'
              : ch.name
          }
          className={`w-5 h-5 -ml-0.5 rounded-[5px] grid place-items-center shrink-0 transition-colors ${
            profile?.role === 'admin' || (ch.creator != null && Number(ch.creator) === Number(profile?.id))
              ? 'hover:bg-slate-200/70 dark:hover:bg-white/15 cursor-pointer'
              : 'cursor-inherit'
          }`}
        >
          <ChannelIconGlyph icon={ch.icon} isPrivate={ch.is_private} size={14} className="shrink-0 opacity-85" />
        </button>
        {isRenaming ? (
          <input
            type="text"
            autoFocus
            value={renameDraft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={() => commitRenameChannel(ch.id)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitRenameChannel(ch.id);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setRenamingChannelId(null);
              }
            }}
            className="w-full min-w-0 px-1.5 py-0.5 rounded-[5px] text-[12.5px] font-medium bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white border border-blue-400 outline-none"
          />
        ) : (
          <span className="truncate grid grid-flow-col auto-cols-max items-center gap-1.5">
            <span className="truncate">{ch.name}</span>
            {ch.is_locked && <Lock size={11} className="shrink-0 text-amber-500 dark:text-amber-400" />}
            {ch.pinned && <Pin size={11} className="shrink-0 opacity-75" />}
            {ch.muted && <VolumeX size={11} className="shrink-0 opacity-65" />}
            {ch.notifyMuted && !ch.muted && <BellOff size={11} className="shrink-0 opacity-65" />}
          </span>
        )}
        <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
          {unreadCount > 0 ? (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                ch.muted || ch.notifyMuted
                  ? 'bg-slate-400/80 dark:bg-slate-600 text-white'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {unreadCount}
            </span>
          ) : null}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              itemMenuAnchorRef.current = e.currentTarget as unknown as HTMLDivElement;
              setItemMenu((cur) =>
                cur?.kind === 'channel' && cur.id === ch.id
                  ? null
                  : { kind: 'channel', id: ch.id, anchorEl: e.currentTarget }
              );
            }}
            title={t('chat.channelOptions')}
            aria-label={t('chat.channelOptions')}
            className="w-5 h-5 rounded-[5px] grid place-items-center opacity-0 group-hover/chatrow:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          >
            <MoreHorizontal size={13} />
          </button>
        </div>
      </div>
    );
  };

  const renderDmRow = (person: any) => {
    const isSelf = profile?.id && String(person.id) === String(profile.id);
    const isActive = activeDmId === String(person.id);
    const prefs = dmPrefs[String(person.id)] || {};
    const dmUnread = !isSelf && !isActive ? (unreadCounts.byDm[String(person.id)] || 0) : 0;
    return (
      <div
        key={person.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          markChatThreadRead(profile?.id, 'dm:' + person.id);
          navigate(`/chat?dm=${encodeURIComponent(String(person.id))}`);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            markChatThreadRead(profile?.id, 'dm:' + person.id);
            navigate(`/chat?dm=${encodeURIComponent(String(person.id))}`);
          }
        }}
        className={`group/chatrow sidebar-link sb-root-row w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-300 cursor-pointer select-none border border-transparent ${
          isActive ? 'sidebar-link-active font-semibold' : 'sidebar-link-idle'
        }`}
      >
        <Avatar name={person.name} src={person.avatar_url || undefined} className="w-5 h-5 text-[9px] shrink-0" />
        <span className="truncate grid grid-flow-col auto-cols-max items-center gap-1.5">
          <span className="truncate">{person.name}</span>
          {prefs.pinned && <Pin size={11} className="shrink-0 opacity-75" />}
          {prefs.muted && <VolumeX size={11} className="shrink-0 opacity-65" />}
          {prefs.notifyMuted && !prefs.muted && <BellOff size={11} className="shrink-0 opacity-65" />}
        </span>
        <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
          {dmUnread > 0 ? (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                prefs.muted || prefs.notifyMuted
                  ? 'bg-slate-400/80 dark:bg-slate-600 text-white'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {dmUnread}
            </span>
          ) : null}
          {isSelf && (
            <span className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-semibold bg-slate-200/70 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 shrink-0 leading-none">
              {t('chat.youBadge')}
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              itemMenuAnchorRef.current = e.currentTarget as unknown as HTMLDivElement;
              setItemMenu((cur) =>
                cur?.kind === 'dm' && cur.id === String(person.id)
                  ? null
                  : { kind: 'dm', id: String(person.id), anchorEl: e.currentTarget }
              );
            }}
            title={t('chat.channelOptions')}
            aria-label={t('chat.channelOptions')}
            className="w-5 h-5 rounded-[5px] grid place-items-center opacity-0 group-hover/chatrow:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          >
            <MoreHorizontal size={13} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="sb-work-quick-section space-y-1">
      {/* Section Header */}
      <div className="sb-work-section-label grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
        <span className="truncate uppercase">{t('chat.title')}</span>
        <button
          type="button"
          onClick={() => navigate('/chat?new=group')}
          title={isEn ? 'Create group' : 'Tạo nhóm'}
          aria-label={isEn ? 'Create group' : 'Tạo nhóm'}
          className="sb-work-acc-add"
        >
          <Users size={13} />
        </button>
      </div>

      {/* Group: Channels */}
      <div
        onDragOver={(e) => {
          const ch = channels.find((c) => c.id === draggingChannelId);
          if (!ch || ch.is_private) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dragOverGroupId !== 'default') setDragOverGroupId('default');
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node) && dragOverGroupId === 'default') {
            setDragOverGroupId(null);
          }
        }}
        onDrop={(e) => {
          const sourceId = draggingChannelId || e.dataTransfer.getData('text/plain');
          const ch = channels.find((c) => c.id === sourceId);
          if (!ch || ch.is_private) return;
          e.preventDefault();
          moveChannelToGroup(sourceId, null);
          setDraggingChannelId(null);
          setDragOverChannelId(null);
          setDragOverGroupId(null);
        }}
        className={`sb-work-accordion rounded-lg transition-colors ${
          dragOverGroupId === 'default' ? 'ring-1 ring-[#002e6d]/60 dark:ring-sky-400/60 bg-blue-50/50 dark:bg-sky-500/10' : ''
        }`}
      >
        <div className="sb-work-acc-head group/head">
          {renamingGroup ? (
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 min-w-0 px-1 py-0.5">
              <Hash size={14} className="text-violet-500 shrink-0" />
              <input
                type="text"
                autoFocus
                value={groupRenameDraft}
                onChange={(e) => setGroupRenameDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = groupRenameDraft.trim();
                  try {
                    if (trimmed) window.localStorage.setItem(prefKey('chat_channels_group_name'), trimmed);
                    else window.localStorage.removeItem(prefKey('chat_channels_group_name'));
                  } catch { /* ignore */ }
                  setChannelsGroupName(trimmed);
                  setRenamingGroup(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const trimmed = groupRenameDraft.trim();
                    try {
                      if (trimmed) window.localStorage.setItem(prefKey('chat_channels_group_name'), trimmed);
                      else window.localStorage.removeItem(prefKey('chat_channels_group_name'));
                    } catch { /* ignore */ }
                    setChannelsGroupName(trimmed);
                    setRenamingGroup(false);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setRenamingGroup(false);
                  }
                }}
                className="w-full min-w-0 px-1.5 py-0.5 rounded-[5px] text-[12px] font-semibold bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white border border-blue-400 outline-none"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setChannelsOpen((prev) => !prev)}
              aria-expanded={channelsOpen}
              className="sb-work-acc-toggle"
            >
              <span className="sb-work-acc-chevron">
                {channelsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </span>
              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                <Hash size={14} className={`${defaultColorToken.icon} shrink-0`} />
                <span className="text-gray-800 dark:text-slate-100 normal-case tracking-normal text-[12.5px] font-bold truncate">
                  {channelsGroupName || t('chat.channels')}
                </span>
                <span className={`rounded-full ${defaultColorToken.badge} px-1.5 py-0.5 text-[10.5px] font-bold leading-none`}>
                  {defaultGroupChannels.length}
                </span>
              </span>
            </button>
          )}
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-0.5">
            <button
              ref={channelsGroupBtnRef}
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'channels_group' ? null : 'channels_group'))}
              title={t('chat.groupOptions')}
              aria-label={t('chat.groupOptions')}
              className="sb-work-acc-add opacity-0 group-hover/head:opacity-100 focus:opacity-100 transition-opacity"
            >
              <MoreHorizontal size={13} />
            </button>
            {canCreateChannel && (
              <button
                ref={channelsAddBtnRef}
                type="button"
                onClick={() => {
                  setCreatingGroup(false);
                  setNewGroupDraft('');
                  setOpenMenu((m) => (m === 'channels_add' ? null : 'channels_add'));
                }}
                title={t('chat.addChannel')}
                aria-label={t('chat.addChannel')}
                className="sb-work-acc-add"
              >
                <Plus size={13} />
              </button>
            )}
          </div>
        </div>

        {channelsOpen && (
          <div className="sb-work-acc-list space-y-0.5 pt-1">
            {defaultGroupChannels.map((ch) => renderChannelRow(ch))}


          </div>
        )}
      </div>

      {/* Custom Channel Groups */}
      {customGroups.map((group) => {
        const groupColor = CHANNEL_GROUP_COLORS[group.color] || CHANNEL_GROUP_COLORS.blue;
        const groupChannels = customGroupChannelsMap[group.id] || [];
        const isCollapsed = Boolean(group.collapsed);
        const isRenamingThisGroup = renamingCustomGroupId === group.id;
        return (
          <div
            key={group.id}
            onDragOver={(e) => {
              const ch = channels.find((c) => c.id === draggingChannelId);
              if (!ch || ch.is_private) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverGroupId !== group.id) setDragOverGroupId(group.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node) && dragOverGroupId === group.id) {
                setDragOverGroupId(null);
              }
            }}
            onDrop={(e) => {
              const sourceId = draggingChannelId || e.dataTransfer.getData('text/plain');
              const ch = channels.find((c) => c.id === sourceId);
              if (!ch || ch.is_private) return;
              e.preventDefault();
              moveChannelToGroup(sourceId, group.id);
              setDraggingChannelId(null);
              setDragOverChannelId(null);
              setDragOverGroupId(null);
            }}
            className={`sb-work-accordion rounded-lg transition-colors ${
              dragOverGroupId === group.id ? 'ring-1 ring-[#002e6d]/60 dark:ring-sky-400/60 bg-blue-50/50 dark:bg-sky-500/10' : ''
            }`}
          >
            <div className="sb-work-acc-head group/head">
              {isRenamingThisGroup ? (
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 min-w-0 px-1 py-0.5">
                  <Hash size={14} className={`${groupColor.icon} shrink-0`} />
                  <input
                    type="text"
                    autoFocus
                    value={customGroupRenameDraft}
                    onChange={(e) => setCustomGroupRenameDraft(e.target.value)}
                    onBlur={() => {
                      const clean = customGroupRenameDraft.trim();
                      if (clean) {
                        const next = customGroups.map((g) => (g.id === group.id ? { ...g, name: clean } : g));
                        setCustomGroups(next);
                        writeCustomChannelGroups(next);
                      }
                      setRenamingCustomGroupId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = customGroupRenameDraft.trim();
                        if (clean) {
                          const next = customGroups.map((g) => (g.id === group.id ? { ...g, name: clean } : g));
                          setCustomGroups(next);
                          writeCustomChannelGroups(next);
                        }
                        setRenamingCustomGroupId(null);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setRenamingCustomGroupId(null);
                      }
                    }}
                    className="w-full min-w-0 px-1.5 py-0.5 rounded-[5px] text-[12px] font-semibold bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white border border-blue-400 outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const next = customGroups.map((g) =>
                      g.id === group.id ? { ...g, collapsed: !g.collapsed } : g
                    );
                    setCustomGroups(next);
                    writeCustomChannelGroups(next);
                  }}
                  aria-expanded={!isCollapsed}
                  className="sb-work-acc-toggle"
                >
                  <span className="sb-work-acc-chevron">
                    {!isCollapsed ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </span>
                  <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                    <Hash size={14} className={`${groupColor.icon} shrink-0`} />
                    <span className="text-gray-800 dark:text-slate-100 normal-case tracking-normal text-[12.5px] font-bold truncate">
                      {group.name}
                    </span>
                    <span className={`rounded-full ${groupColor.badge} px-1.5 py-0.5 text-[10.5px] font-bold leading-none`}>
                      {groupChannels.length}
                    </span>
                  </span>
                </button>
              )}
              <div className="inline-grid grid-flow-col auto-cols-max items-center gap-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    customGroupMenuAnchorRef.current = e.currentTarget as unknown as HTMLDivElement;
                    setOpenMenu((m) =>
                      m && typeof m === 'object' && m.kind === 'custom_group' && m.groupId === group.id
                        ? null
                        : { kind: 'custom_group', groupId: group.id }
                    );
                  }}
                  title={t('chat.groupOptions')}
                  aria-label={t('chat.groupOptions')}
                  className="sb-work-acc-add opacity-0 group-hover/head:opacity-100 focus:opacity-100 transition-opacity"
                >
                  <MoreHorizontal size={13} />
                </button>
                {canCreateChannel && (
                  <button
                    type="button"
                    onClick={() => navigate(`/chat?new=channel&group=${encodeURIComponent(group.id)}`)}
                    title={t('chat.addChannel')}
                    aria-label={t('chat.addChannel')}
                    className="sb-work-acc-add"
                  >
                    <Plus size={13} />
                  </button>
                )}
              </div>
            </div>

            {!isCollapsed && (
              <div className="sb-work-acc-list space-y-0.5 pt-1">
                {groupChannels.length === 0 ? (
                  <p className="px-2.5 py-1 text-[11px] text-slate-400 dark:text-slate-500">
                    {isEn ? 'No channels in this group' : 'Chưa có kênh trong nhóm'}
                  </p>
                ) : (
                  groupChannels.map((ch) => renderChannelRow(ch))
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Group: Private Groups (separate from Channels) */}
      <div className="sb-work-accordion">
        <div className="sb-work-acc-head group/head">
          <button
            type="button"
            onClick={() => setPrivateGroupsOpen((prev) => !prev)}
            aria-expanded={privateGroupsOpen}
            className="sb-work-acc-toggle"
          >
            <span className="sb-work-acc-chevron">
              {privateGroupsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </span>
            <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
              <Users size={14} className="text-indigo-500 shrink-0" />
              <span className="text-gray-800 dark:text-slate-100 normal-case tracking-normal text-[12.5px] font-bold truncate">
                {isEn ? 'Private Groups' : 'Nhóm riêng'}
              </span>
              <span className="rounded-full bg-indigo-100 dark:bg-indigo-500/20 px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-600 dark:text-indigo-300 leading-none">
                {privateGroups.length}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/chat?new=group')}
            title={isEn ? 'Create group' : 'Tạo nhóm'}
            aria-label={isEn ? 'Create group' : 'Tạo nhóm'}
            className="sb-work-acc-add"
          >
            <Plus size={13} />
          </button>
        </div>

        {privateGroupsOpen && (
          <div className="sb-work-acc-list space-y-0.5 pt-1">
            {privateGroups.length === 0 ? (
              <p className="px-2.5 py-1 text-[11px] text-slate-400 dark:text-slate-500">
                {isEn ? 'No private groups yet' : 'Chưa có nhóm riêng'}
              </p>
            ) : (
              privateGroups.map((ch) => renderChannelRow(ch))
            )}
          </div>
        )}
      </div>

      <div className="sb-work-divider" role="separator" aria-hidden="true" />

      {/* Group: Direct Messages */}
      <div className="sb-work-accordion">
        <div className="sb-work-acc-head">
          <button
            type="button"
            onClick={() => setDmsOpen((prev) => !prev)}
            aria-expanded={dmsOpen}
            className="sb-work-acc-toggle"
          >
            <span className="sb-work-acc-chevron">
              {dmsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </span>
            <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
              <MessageSquare size={14} className="text-sky-500 shrink-0" />
              <span className="text-gray-800 dark:text-slate-100 normal-case tracking-normal text-[12.5px] font-bold truncate">
                {t('chat.directMessages')}
              </span>
              <span className="rounded-full bg-sky-100 dark:bg-sky-500/20 px-1.5 py-0.5 text-[10.5px] font-bold text-sky-600 dark:text-sky-400 leading-none">
                {sortedDmUserIds.length}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => writeBubbleMode(!bubbleMode)}
            aria-pressed={bubbleMode}
            title={bubbleMode ? t('chat.bubbleToggleOff') : t('chat.bubbleToggleOn')}
            aria-label={bubbleMode ? t('chat.bubbleToggleOff') : t('chat.bubbleToggleOn')}
            className={`sb-work-acc-add !w-6 !h-6 ${
              bubbleMode
                ? '!bg-[#002e6d] !text-white dark:!bg-sky-500/25 dark:!text-sky-200 border border-[#002e6d]/40 dark:border-sky-400/50 shadow-2xs'
                : ''
            }`}
          >
            <MessageCircle size={13} />
          </button>
        </div>

        {dmsOpen && (
          <div className="sb-work-acc-list space-y-0.5 pt-1">
            {sameDeptDmPeople.map((person) => renderDmRow(person))}

            {otherDeptDmGroups.map((dept) => {
              const isCollapsed = Boolean(collapsedDmDepts[dept.deptId]);
              const deptUnread = dept.people.reduce((sum, p) => {
                const isActive = activeDmId === String(p.id);
                return sum + (isActive ? 0 : (unreadCounts.byDm[String(p.id)] || 0));
              }, 0);
              return (
                <div key={dept.deptId} className="pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedDmDepts((prev) => ({
                        ...prev,
                        [dept.deptId]: !prev[dept.deptId],
                      }))
                    }
                    aria-expanded={!isCollapsed}
                    className="w-full text-left px-2 py-1 rounded-[7px] grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 text-[11.5px] font-bold text-[#002e6d] dark:text-sky-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <span className="truncate">{dept.deptName}</span>
                    <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
                      {deptUnread > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none bg-rose-500 text-white">
                          {deptUnread}
                        </span>
                      )}
                      <span className="rounded-full bg-slate-200/80 dark:bg-slate-700/70 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300 leading-none">
                        {dept.people.length}
                      </span>
                    </div>
                  </button>
                  {!isCollapsed && (
                    <div className="space-y-0.5 pl-1.5 pt-0.5">
                      {dept.people.map((person) => renderDmRow(person))}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => navigate('/chat?new=dm')}
              className={`sidebar-link sb-root-row w-full text-left grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-300 cursor-pointer select-none border border-transparent ${
                activeNew === 'dm' ? 'sidebar-link-active font-semibold' : 'sidebar-link-idle'
              }`}
            >
              <Plus size={14} className="shrink-0 opacity-75" />
              <span className="truncate">{t('chat.composeDm')}</span>
            </button>
          </div>
        )}
      </div>

      <div className="sb-work-divider" role="separator" aria-hidden="true" />

      {/* Footer: Chat settings */}
      <button
        ref={settingsBtnRef}
        type="button"
        onClick={() => setOpenMenu((m) => (m === 'settings' ? null : 'settings'))}
        title={t('chat.settings')}
        aria-label={t('chat.settings')}
        className="sidebar-link sb-root-row sidebar-link-idle w-full text-left grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-300 cursor-pointer select-none border border-transparent"
      >
        <Settings size={14} className="shrink-0 opacity-75" />
        <span className="truncate">{t('chat.settings')}</span>
      </button>

      {/* Popover: Channel / DM item options */}
      {itemMenu && (
        <FilterPopover
          anchorRef={itemMenuAnchorRef}
          panelRef={popoverPanelRef}
          onClose={() => setItemMenu(null)}
          align="right"
          className="w-48 p-1.5"
        >
          {itemMenu.kind === 'channel' && activeChannelMenuObj ? (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setRenameDraft(activeChannelMenuObj.name);
                  setRenamingChannelId(activeChannelMenuObj.id);
                  setItemMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                <Pencil size={13} />
                <span>{t('chat.rename')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = channels.map((c) =>
                    c.id === activeChannelMenuObj.id ? { ...c, pinned: !c.pinned } : c
                  );
                  writeChatChannels(next);
                  toast.success(
                    activeChannelMenuObj.pinned
                      ? isEn ? 'Channel unpinned.' : 'Đã bỏ ghim kênh.'
                      : isEn ? 'Channel pinned.' : 'Đã ghim kênh.'
                  );
                  setItemMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                <Pin size={13} />
                <span>{activeChannelMenuObj.pinned ? t('chat.unpin') : t('chat.pin')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = channels.map((c) =>
                    c.id === activeChannelMenuObj.id ? { ...c, notifyMuted: !c.notifyMuted } : c
                  );
                  writeChatChannels(next);
                  toast.success(
                    activeChannelMenuObj.notifyMuted
                      ? isEn ? 'Notifications enabled.' : 'Đã bật thông báo.'
                      : isEn ? 'Notifications muted.' : 'Đã tắt thông báo.'
                  );
                  setItemMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                {activeChannelMenuObj.notifyMuted ? <Bell size={13} /> : <BellOff size={13} />}
                <span>{activeChannelMenuObj.notifyMuted ? t('chat.unmuteNotify') : t('chat.muteNotify')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = channels.map((c) =>
                    c.id === activeChannelMenuObj.id ? { ...c, muted: !c.muted } : c
                  );
                  writeChatChannels(next);
                  toast.success(
                    activeChannelMenuObj.muted
                      ? isEn ? 'Channel unmuted.' : 'Đã bỏ mute kênh.'
                      : isEn ? 'Channel muted.' : 'Đã mute kênh.'
                  );
                  setItemMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                {activeChannelMenuObj.muted ? <Volume2 size={13} /> : <VolumeX size={13} />}
                <span>{activeChannelMenuObj.muted ? t('chat.unmute') : t('chat.mute')}</span>
              </button>
              {(profile?.role === 'admin' || (activeChannelMenuObj.creator != null && Number(activeChannelMenuObj.creator) === Number(profile?.id))) && (
                <div className="pt-1 mt-1 border-t border-slate-200/70 dark:border-slate-700/60">
                  <button
                    type="button"
                    onClick={() =>
                      setIconPickerChannelId((cur) =>
                        cur === activeChannelMenuObj.id ? null : activeChannelMenuObj.id
                      )
                    }
                    className={POPOVER_ITEM_CLASS}
                  >
                    <ChannelIconGlyph icon={activeChannelMenuObj.icon} isPrivate={activeChannelMenuObj.is_private} size={13} />
                    <span>{isEn ? 'Change icon' : 'Đổi icon'}</span>
                  </button>
                  {iconPickerChannelId === activeChannelMenuObj.id && (
                    <div className="mt-1 p-1.5 rounded-[8px] border border-slate-200/80 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/90">
                      <ChatChannelIconPickerContent
                        isEn={isEn}
                        value={activeChannelMenuObj.icon}
                        onSelect={async (nextIcon) => {
                          const ok = await channelChange('set_icon', activeChannelMenuObj.id, undefined, undefined, { icon: nextIcon });
                          if (ok) {
                            toast.success(isEn ? 'Channel icon updated' : 'Đã đổi icon kênh');
                          }
                          setIconPickerChannelId(null);
                          setItemMenu(null);
                        }}
                      />
                    </div>
                  )}
                </div>
              )}
              {customGroups.length > 0 && (
                <div className="pt-1 mt-1 border-t border-slate-200/70 dark:border-slate-700/60 space-y-0.5">
                  <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {isEn ? 'Move to group' : 'Chuyển sang nhóm'}
                  </p>
                  {channelGroupMap[activeChannelMenuObj.id] && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...channelGroupMap };
                        delete next[activeChannelMenuObj.id];
                        setChannelGroupMap(next);
                        writeChannelGroupMap(next);
                        toast.success(isEn ? 'Moved to # Channels' : 'Đã chuyển về # Channels');
                        setItemMenu(null);
                      }}
                      className={POPOVER_ITEM_CLASS}
                    >
                      <Hash size={13} className={defaultColorToken.icon} />
                      <span className="truncate">{channelsGroupName || t('chat.channels')}</span>
                    </button>
                  )}
                  {customGroups
                    .filter((g) => channelGroupMap[activeChannelMenuObj.id] !== g.id)
                    .map((g) => {
                      const gColor = CHANNEL_GROUP_COLORS[g.color] || CHANNEL_GROUP_COLORS.blue;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            const next = { ...channelGroupMap, [activeChannelMenuObj.id]: g.id };
                            setChannelGroupMap(next);
                            writeChannelGroupMap(next);
                            toast.success(isEn ? `Moved to "${g.name}"` : `Đã chuyển sang "${g.name}"`);
                            setItemMenu(null);
                          }}
                          className={POPOVER_ITEM_CLASS}
                        >
                          <Hash size={13} className={gColor.icon} />
                          <span className="truncate">{g.name}</span>
                        </button>
                      );
                    })}
                </div>
              )}
              <button
                type="button"
                onClick={async () => {
                  if (!await channelChange('delete',activeChannelMenuObj.id)) return;
                  const next = channels.filter((c) => c.id !== activeChannelMenuObj.id);
                  writeChatChannels(next);
                  if (activeChannelId === activeChannelMenuObj.id) {
                    if (next[0]) navigate(`/chat?channel=${encodeURIComponent(next[0].id)}`);
                    else navigate('/chat?new=channel');
                  }
                  toast.success(
                    isEn
                      ? `Deleted channel #${activeChannelMenuObj.name}.`
                      : `Đã xóa kênh #${activeChannelMenuObj.name}.`
                  );
                  setItemMenu(null);
                }}
                className="w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-rose-600 dark:text-rose-400 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer border border-transparent hover:bg-rose-500/10 hover:border-rose-400/30 transition-colors"
              >
                <Trash2 size={13} />
                <span>{t('chat.delete')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  const nextPrefs = {
                    ...dmPrefs,
                    [itemMenu.id]: { ...activeDmMenuPrefs, pinned: !activeDmMenuPrefs.pinned },
                  };
                  setDmPrefs(nextPrefs);
                  writeDmPrefs(nextPrefs);
                  toast.success(
                    activeDmMenuPrefs.pinned
                      ? isEn ? 'Unpinned.' : 'Đã bỏ ghim.'
                      : isEn ? 'Pinned to top.' : 'Đã ghim lên đầu.'
                  );
                  setItemMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                <Pin size={13} />
                <span>{activeDmMenuPrefs.pinned ? t('chat.unpin') : t('chat.pin')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextPrefs = {
                    ...dmPrefs,
                    [itemMenu.id]: { ...activeDmMenuPrefs, notifyMuted: !activeDmMenuPrefs.notifyMuted },
                  };
                  setDmPrefs(nextPrefs);
                  writeDmPrefs(nextPrefs);
                  toast.success(
                    activeDmMenuPrefs.notifyMuted
                      ? isEn ? 'Notifications enabled.' : 'Đã bật thông báo.'
                      : isEn ? 'Notifications muted.' : 'Đã tắt thông báo.'
                  );
                  setItemMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                {activeDmMenuPrefs.notifyMuted ? <Bell size={13} /> : <BellOff size={13} />}
                <span>{activeDmMenuPrefs.notifyMuted ? t('chat.unmuteNotify') : t('chat.muteNotify')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextPrefs = {
                    ...dmPrefs,
                    [itemMenu.id]: { ...activeDmMenuPrefs, muted: !activeDmMenuPrefs.muted },
                  };
                  setDmPrefs(nextPrefs);
                  writeDmPrefs(nextPrefs);
                  toast.success(
                    activeDmMenuPrefs.muted
                      ? isEn ? 'Unmuted conversation.' : 'Đã bỏ mute cuộc trò chuyện.'
                      : isEn ? 'Muted conversation.' : 'Đã mute cuộc trò chuyện.'
                  );
                  setItemMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                {activeDmMenuPrefs.muted ? <Volume2 size={13} /> : <VolumeX size={13} />}
                <span>{activeDmMenuPrefs.muted ? t('chat.unmute') : t('chat.mute')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextIds = dmUserIds.filter((id) => id !== itemMenu.id);
                  writeDmPrefs({...dmPrefs,[itemMenu.id]:{...dmPrefs[itemMenu.id],hiddenThrough:inbox['dm:'+itemMenu.id]?.[0]?.id}});
                  setDmUserIds(nextIds);
                  writeChatDmIds(nextIds);
                  if (activeDmId === itemMenu.id) {
                    if (sortedChannels[0]) navigate(`/chat?channel=${encodeURIComponent(sortedChannels[0].id)}`);
                    else navigate('/chat?new=dm');
                  }
                  toast.success(isEn ? 'Deleted conversation.' : 'Đã xóa cuộc trò chuyện.');
                  setItemMenu(null);
                }}
                className="w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-rose-600 dark:text-rose-400 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer border border-transparent hover:bg-rose-500/10 hover:border-rose-400/30 transition-colors"
              >
                <Trash2 size={13} />
                <span>{t('chat.delete')}</span>
              </button>
            </div>
          )}
        </FilterPopover>
      )}

      {/* Popover: Channel group options */}
      {openMenu === 'channels_group' && (
        <FilterPopover
          anchorRef={channelsGroupBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => setOpenMenu(null)}
          align="right"
          className="w-52 p-1.5"
        >
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setGroupRenameDraft(channelsGroupName || t('chat.channels'));
                setRenamingGroup(true);
                setOpenMenu(null);
              }}
              className={POPOVER_ITEM_CLASS}
            >
              <Pencil size={13} />
              <span>{isEn ? 'Rename group' : 'Đổi tên nhóm'}</span>
            </button>
            {activeChannelId && (() => {
              const activeCh = channels.find((c) => c.id === activeChannelId);
              if (!activeCh) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    setRenameDraft(activeCh.name);
                    setRenamingChannelId(activeCh.id);
                    setOpenMenu(null);
                  }}
                  className={POPOVER_ITEM_CLASS}
                >
                  <Pencil size={13} />
                  <span>{isEn ? 'Rename current channel' : 'Đổi tên kênh đang mở'}</span>
                </button>
              );
            })()}
            {canCreateChannel && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  navigate('/chat?new=channel');
                }}
                className={POPOVER_ITEM_CLASS}
              >
                <Plus size={13} />
                <span>{t('chat.addChannel')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const sorted = [...channels].sort((a, b) =>
                  a.name.localeCompare(b.name, isEn ? 'en' : 'vi')
                );
                writeChatChannels(sorted);
                toast.success(isEn ? 'Sorted channels A–Z.' : 'Đã sắp xếp kênh theo tên (A–Z).');
                setOpenMenu(null);
              }}
              className={POPOVER_ITEM_CLASS}
            >
              <Hash size={13} />
              <span>{t('chat.sortAz')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const sorted = [...channels].sort(
                  (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
                );
                writeChatChannels(sorted);
                toast.success(isEn ? 'Pinned channels moved first.' : 'Đã ưu tiên kênh đã ghim.');
                setOpenMenu(null);
              }}
              className={POPOVER_ITEM_CLASS}
            >
              <Pin size={13} />
              <span>{t('chat.sortPinned')}</span>
            </button>
            <div className="pt-1.5 mt-1 border-t border-slate-200/70 dark:border-slate-700/60 px-2 pb-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                {isEn ? 'Custom color' : 'Custom màu'}
              </p>
              <div className="grid grid-cols-6 gap-1.5">
                {CHANNEL_GROUP_COLOR_KEYS.map((colorKey) => {
                  const token = CHANNEL_GROUP_COLORS[colorKey];
                  const selected = defaultGroupColor === colorKey;
                  return (
                    <button
                      key={colorKey}
                      type="button"
                      onClick={() => {
                        setDefaultGroupColor(colorKey);
                        writeDefaultGroupColor(colorKey);
                      }}
                      title={isEn ? token.labelEn : token.labelVi}
                      aria-label={isEn ? token.labelEn : token.labelVi}
                      className={`w-6 h-6 rounded-full grid place-items-center cursor-pointer transition-transform hover:scale-110 ${token.dot} ${
                        selected ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : ''
                      }`}
                    >
                      {selected && <Check size={11} className="text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </FilterPopover>
      )}

      {/* Popover: Add channel or group (+) */}
      {openMenu === 'channels_add' && (
        <FilterPopover
          anchorRef={channelsAddBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => {
            setCreatingGroup(false);
            setOpenMenu(null);
          }}
          align="right"
          className="w-56 p-1.5"
        >
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                navigate('/chat?new=channel');
              }}
              className={POPOVER_ITEM_CLASS}
            >
              <Plus size={13} />
              <span>{t('chat.addChannel')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingGroup(true);
                setNewGroupDraft('');
              }}
              className={POPOVER_ITEM_CLASS}
            >
              <Hash size={13} />
              <span>{isEn ? 'Add new group' : 'Tạo nhóm mới'}</span>
            </button>
            {creatingGroup && (
              <div className="pt-1.5 mt-1 border-t border-slate-200/70 dark:border-slate-700/60 px-1 pb-0.5 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5 items-center">
                <input
                  type="text"
                  autoFocus
                  value={newGroupDraft}
                  onChange={(e) => setNewGroupDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitNewCustomGroup();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setCreatingGroup(false);
                    }
                  }}
                  placeholder={isEn ? 'Group name...' : 'Tên nhóm mới...'}
                  className="w-full min-w-0 px-2 py-1 rounded-[7px] text-xs bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 focus:border-blue-400 outline-none"
                />
                <button
                  type="button"
                  onClick={commitNewCustomGroup}
                  disabled={!newGroupDraft.trim()}
                  className="px-2 py-1 rounded-[7px] text-xs font-semibold bg-[#002e6d] text-white dark:bg-sky-500 disabled:opacity-45 cursor-pointer"
                >
                  {isEn ? 'Add' : 'Tạo'}
                </button>
              </div>
            )}
          </div>
        </FilterPopover>
      )}

      {/* Popover: Custom group options */}
      {openMenu && typeof openMenu === 'object' && openMenu.kind === 'custom_group' && (() => {
        const targetGroup = customGroups.find((g) => g.id === openMenu.groupId);
        if (!targetGroup) return null;
        return (
          <FilterPopover
            anchorRef={customGroupMenuAnchorRef}
            panelRef={popoverPanelRef}
            onClose={() => setOpenMenu(null)}
            align="right"
            className="w-52 p-1.5"
          >
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setCustomGroupRenameDraft(targetGroup.name);
                  setRenamingCustomGroupId(targetGroup.id);
                  setOpenMenu(null);
                }}
                className={POPOVER_ITEM_CLASS}
              >
                <Pencil size={13} />
                <span>{isEn ? 'Rename group' : 'Đổi tên nhóm'}</span>
              </button>
              <div className="pt-1.5 mt-1 border-t border-slate-200/70 dark:border-slate-700/60 px-2 pb-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                  {isEn ? 'Custom color' : 'Custom màu'}
                </p>
                <div className="grid grid-cols-6 gap-1.5">
                  {CHANNEL_GROUP_COLOR_KEYS.map((colorKey) => {
                    const token = CHANNEL_GROUP_COLORS[colorKey];
                    const selected = targetGroup.color === colorKey;
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        onClick={() => {
                          const next = customGroups.map((g) =>
                            g.id === targetGroup.id ? { ...g, color: colorKey } : g
                          );
                          setCustomGroups(next);
                          writeCustomChannelGroups(next);
                        }}
                        title={isEn ? token.labelEn : token.labelVi}
                        aria-label={isEn ? token.labelEn : token.labelVi}
                        className={`w-6 h-6 rounded-full grid place-items-center cursor-pointer transition-transform hover:scale-110 ${token.dot} ${
                          selected ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : ''
                        }`}
                      >
                        {selected && <Check size={11} className="text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextGroups = customGroups.filter((g) => g.id !== targetGroup.id);
                  const nextMap = { ...channelGroupMap };
                  for (const [chId, gid] of Object.entries(nextMap)) {
                    if (gid === targetGroup.id) delete nextMap[chId];
                  }
                  setCustomGroups(nextGroups);
                  writeCustomChannelGroups(nextGroups);
                  setChannelGroupMap(nextMap);
                  writeChannelGroupMap(nextMap);
                  toast.success(isEn ? `Deleted group "${targetGroup.name}"` : `Đã xóa nhóm "${targetGroup.name}"`);
                  setOpenMenu(null);
                }}
                className="w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-rose-600 dark:text-rose-400 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer border border-transparent hover:bg-rose-500/10 hover:border-rose-400/30 transition-colors"
              >
                <Trash2 size={13} />
                <span>{isEn ? 'Delete group' : 'Xóa nhóm'}</span>
              </button>
            </div>
          </FilterPopover>
        );
      })()}

      {/* Popover: Chat settings */}
      {openMenu === 'settings' && (
        <FilterPopover
          anchorRef={settingsBtnRef as unknown as React.RefObject<HTMLDivElement | null>}
          panelRef={popoverPanelRef}
          onClose={() => setOpenMenu(null)}
          align="left"
          className="w-60 p-2.5"
        >
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
              {t('chat.settingsTitle')}
            </p>
            <button
              type="button"
              onClick={() => {
                setChatSettings((s) => ({ ...s, notifyNewMessage: !s.notifyNewMessage }));
                toast.success(isEn ? 'Updated notification setting.' : 'Đã cập nhật cài đặt thông báo.');
              }}
              className="w-full px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-slate-800 dark:text-slate-200 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 cursor-pointer border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors"
            >
              <span>{isEn ? 'New message notifications' : 'Thông báo tin nhắn mới'}</span>
              {chatSettings.notifyNewMessage && <Check size={14} className="text-primary" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setChatSettings((s) => ({ ...s, enterToSend: !s.enterToSend }));
                window.dispatchEvent(
                  new CustomEvent('kcoffee:chat-enter-to-send', { detail: !chatSettings.enterToSend })
                );
              }}
              className="w-full px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-slate-800 dark:text-slate-200 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 cursor-pointer border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors"
            >
              <span>{isEn ? 'Press Enter to send' : 'Nhấn Enter để gửi'}</span>
              {chatSettings.enterToSend && <Check size={14} className="text-primary" />}
            </button>
          </div>
        </FilterPopover>
      )}
      {directIconPicker && (
        <FilterPopover
          anchorRef={directIconAnchorRef}
          panelRef={directIconPanelRef}
          onClose={() => setDirectIconPicker(null)}
          align="left"
          className="w-auto max-w-[92vw] p-1"
        >
          <ChatChannelIconPickerContent
            isEn={isEn}
            value={directIconPicker.icon}
            onSelect={async (nextIcon) => {
              const ok = await channelChange('set_icon', directIconPicker.channelId, undefined, undefined, { icon: nextIcon });
              if (ok) {
                toast.success(isEn ? 'Channel icon updated' : 'Đã đổi icon kênh');
              }
              setDirectIconPicker(null);
            }}
          />
        </FilterPopover>
      )}
    </div>
  );
};
