import { QuickStatusDropdown } from '../../common/QuickStatusDropdown';
import { EntityNoteCell, getCachedNote } from './EntityNoteCell';
import { getKnownServerEpoch } from '../../../lib/workspaceEpoch';
import { workspaceScope } from '../../../services/workspaceResources';
import { useNotificationStore } from '../../../store/notificationStore';

const CAMPAIGN_PANEL_CACHE_KEY = 'kcoffee_ws_cache_v1:campaign_panel';
let campaignPanelMemCache: { scope: string; epoch: number | null; payload: any } | null = null;
function readCampaignPanelCache(scope: string, epoch: number | null) {
  if (campaignPanelMemCache && campaignPanelMemCache.scope === scope && ((epoch !== null && campaignPanelMemCache.epoch === epoch) || (epoch === null && campaignPanelMemCache.epoch === null))) return campaignPanelMemCache.payload;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(CAMPAIGN_PANEL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.scope === scope && epoch !== null && parsed.epoch === epoch && parsed.payload) {
      campaignPanelMemCache = parsed;
      return parsed.payload;
    }
  } catch {}
  return null;
}
function writeCampaignPanelCache(scope: string, epoch: number | null, payload: any) {
  const entry = { scope, epoch, payload };
  campaignPanelMemCache = entry;
  try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(CAMPAIGN_PANEL_CACHE_KEY, JSON.stringify(entry)); } catch {}
}
import React, { useEffect, useMemo, useState, useRef } from 'react';
import { useWorkspaceRealtime } from '../../../hooks/useWorkspaceRealtime';
import {workspaceChangeRelevant} from '../../../lib/workspaceInvalidation';
import { useResizableColumns } from '../../../hooks/useResizableColumns';
import { Avatar } from '../../common/Avatar';
import { ChevronDown, ChevronRight, Megaphone, Trash2, ListTodo, Plus, X, Eye, Pencil, Check, FileText } from '../../common/icons';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover, InlinePriorityPopover } from '../../common/QuickEditPopovers';
import { saveParentPicAndSubRoles } from '../../../services/parentRoles';
import { workAssignmentPeople } from '../../../lib/workAccessScope';
import { ConfirmDeleteModal } from '../../common/ConfirmDeleteModal';
import { ConfirmHideModal } from '../../common/ConfirmHideModal';
import { captureAnchorRect, type AnchorRectSnapshot } from '../../../lib/anchoredPopoverPosition';
import toast from 'react-hot-toast';
import { supabase } from '../../../services/supabase';
import { useAuthStore } from '../../../store/authStore';
import { useTranslation } from '../../../i18n/translations';
import { isGlobalManager, isAdmin, isDepartmentLeader } from '../../../lib/roleScope';
import { useWorkspaceDirectory } from '../../../hooks/useWorkspaceData';
import {isTaskDone} from '../../../lib/taskTracking';
import { EntityInfoPopover } from './EntityInfoPopover';
import { CommentPreviewPopover } from '../../common/CommentPreviewPopover';
import { getCampaignPriority, setCachedCampaignPriority, priorityClass } from './projectPresentation';
import { displayDate, type HubTrack } from '../../../lib/workflowHub';

export interface CampaignFilters {
  searchTerm: string;
  status: string;
  picId: string;
  calendar: string;
  customStartDate?: string;
  customEndDate?: string;
  priority: string;
  departmentId?: string;
}

export const checkDateMatch = (
  startDateStr: string | null | undefined,
  dueDateStr: string | null | undefined,
  filter: string,
  customStart?: string,
  customEnd?: string,
  isCompleted?: boolean
): boolean => {
  if (filter === 'all' && !customStart && !customEnd) return true;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ONE_DAY = 24 * 60 * 60 * 1000;

  const start = startDateStr ? new Date(startDateStr).setHours(0, 0, 0, 0) : null;
  const due = dueDateStr ? new Date(dueDateStr).setHours(0, 0, 0, 0) : null;

  if (filter === 'ongoing') {
    if (isCompleted) return false;
    if (start && start > today) return false;
    if (due && due < today) return false;
    return true;
  }

  if (filter === 'due_soon') {
    if (isCompleted || !due) return false;
    const diff = (due - today) / ONE_DAY;
    return diff >= 0 && diff <= 7;
  }

  if (filter === 'overdue') {
    if (isCompleted || !due) return false;
    return due < today;
  }

  if (filter === 'this_week') {
    const day = now.getDay();
    const diffToMon = (day === 0 ? -6 : 1) - day;
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon).setHours(0, 0, 0, 0);
    const sun = mon + 6 * ONE_DAY;
    const itemStart = start || due;
    const itemEnd = due || start;
    if (!itemStart && !itemEnd) return false;
    return itemStart! <= sun && itemEnd! >= mon;
  }

  if (filter === 'this_month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).setHours(0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).setHours(23, 59, 59, 999);
    const itemStart = start || due;
    const itemEnd = due || start;
    if (!itemStart && !itemEnd) return false;
    return itemStart! <= endOfMonth && itemEnd! >= startOfMonth;
  }

  if (filter === 'custom' || customStart || customEnd) {
    const cs = customStart ? new Date(customStart).setHours(0, 0, 0, 0) : null;
    const ce = customEnd ? new Date(customEnd).setHours(23, 59, 59, 999) : null;
    const itemStart = start || due;
    const itemEnd = due || start;
    if (!itemStart && !itemEnd) return false;
    if (cs && itemEnd! < cs) return false;
    if (ce && itemStart! > ce) return false;
    return true;
  }

  return true;
};

const strictFormatVN = (dateStr?: string | null) => {
  if (!dateStr) return '—';
  const ymd = dateStr.split('T')[0];
  const parts = ymd.split('-');
  if (parts.length === 3) return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  return displayDate(dateStr);
};
const formatDate = strictFormatVN;
const campaignPriority = getCampaignPriority;

const getDueStatusLabel = (endDateStr?: string | null, status?: string | null, isEn?: boolean) => {
  if (!endDateStr) return null;
  const isDone = ['done', 'complete', 'completed'].includes((status || '').toLowerCase());
  if (isDone) {
    return (
      <span className="text-[10px] px-1.5 py-0.5 rounded-[6px] font-bold whitespace-nowrap text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30">
        {isEn ? 'Completed' : 'Hoàn thành'}
      </span>
    );
  }
  const parts = endDateStr.split('T')[0].split('-').map(Number);
  if (parts.length !== 3) return null;
  const end = new Date(parts[0], parts[1] - 1, parts[2]);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  
  const color = diffDays > 3
    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30'
    : diffDays >= 0
    ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30'
    : 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30';
  const label = diffDays < 0
    ? (isEn ? `${Math.abs(diffDays)}d overdue` : `Trễ ${Math.abs(diffDays)} ngày`)
    : diffDays === 0
    ? (isEn ? 'Due today' : 'Hôm nay')
    : (isEn ? `${diffDays}d left` : `${diffDays} ngày`);
  
  return <span className={`text-[10px] px-1.5 py-0.5 rounded-[6px] font-bold whitespace-nowrap ${color}`}>{label}</span>;
};

export const CampaignPanel: React.FC<{ 
  onSelect?: (campaign: any) => void;
  filters?: CampaignFilters;
  rootCampaignIds?: ReadonlySet<string>;
  workflowTracks?: HubTrack[];
  people?: any[];
  onOpenSubtask?: (subtask: any) => void;
  panelOpen?: boolean;
  detailPanelWidth?: number;
}> = ({ onSelect, filters, rootCampaignIds, workflowTracks, people: propPeople, onOpenSubtask, panelOpen = false, detailPanelWidth = 500 }) => {
  const { t, lang } = useTranslation();
  const { tableRef: campaignTableRef, widths: campaignColWidths, startResize: startCampaignColResize } = useResizableColumns({
    tableKey: 'campaigns_table_v2',
    initialWidths: [300, 170, 250, 120, 150, 220],
    minWidth: 95,
  });
  const profile = useAuthStore(s => s.profile);
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [inlineTaskParentId, setInlineTaskParentId] = useState<string | null>(null);
  const [inlineTaskDraft, setInlineTaskDraft] = useState('');
  const [inlineChecklistSubtaskId, setInlineChecklistSubtaskId] = useState<string | null>(null);
  const [inlineChecklistDraft, setInlineChecklistDraft] = useState('');
  const directory = useWorkspaceDirectory();
  const departments = useMemo(() => directory.data?.departments || [], [directory.data]);
  const rawDeptId = profile?.department_id ? String(profile.department_id) : null;
  const resolvedDeptId = useMemo(() => {
    if (rawDeptId) return rawDeptId;
    if (profile?.department_name && departments.length) {
      const match = departments.find(d => d.name.trim().toLowerCase() === profile.department_name?.trim().toLowerCase());
      if (match?.id) return String(match.id);
    }
    return null;
  }, [rawDeptId, profile?.department_name, departments]);
  const isManager = isGlobalManager(profile) || isAdmin(profile);
  const isLeader = isDepartmentLeader(profile);
  const isStaff = !isManager && !isLeader;
    const userIsRestricted = isStaff && Boolean(resolvedDeptId || profile?.department_name);

  const filterCampaignSubtasksForUser = React.useCallback((items: any[], camp: any) => {
    if (isManager || isLeader) return items;
    const myId = profile?.id != null ? Number(profile.id) : null;
    if (!myId) return items;
    const isPrimaryLeadOrCreator = Boolean(
      (camp?.lead_id && Number(camp.lead_id) === myId) ||
      (camp?.creator?.id && Number(camp.creator.id) === myId)
    );
    if (isPrimaryLeadOrCreator) return items;
    return items.filter(st => {
      if (st.assignee_id != null && Number(st.assignee_id) === myId) return true;
      if (st.created_by != null && Number(st.created_by) === myId) return true;
      return false;
    });
  }, [isManager, isLeader, profile?.id]);
  const canManage = (campaign: {id: string; created_by?: number | null}) => Boolean(profile && (campaign.created_by === profile.id || rootCampaignIds?.has(campaign.id)));
  const canHideOrDelete = Boolean(isManager || isLeader);
  const [expanded, setExpanded] = useState(true);
  const [campaignToDelete, setCampaignToDelete] = useState<any>(null);
  const [deletingIds, setDeletingIds] = useState<string[]>([]);
  const [campaignToHide, setCampaignToHide] = useState<any>(null);
  const [confirmAnchor, setConfirmAnchor] = useState<{ el: HTMLElement | null; rect: AnchorRectSnapshot | null } | null>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [subtaskMap, setSubtaskMap] = useState<Record<string, any[]>>({});
  const [hasComments, setHasComments] = useState<Record<string, boolean>>({});
  const [hasUnread, setHasUnread] = useState<Record<string, boolean>>({});
  const [people, setPeople] = useState<any[]>(propPeople || []);
  const request = useRef(0);

  // Tree View States (Campaign -> Subtask -> Đầu việc / Checklist)
  const [expandedCampaigns, setExpandedCampaigns] = useState<Record<string, boolean>>({});
  const [expandedSubtasks, setExpandedSubtasks] = useState<Record<string, boolean>>({});
  const [openNoteEntityIds, setOpenNoteEntityIds] = useState<Record<string, boolean>>({});
  const [quickEditCell, setQuickEditCell] = useState<{
    id: string;
    field: 'name' | 'owner' | 'dates' | 'priority';
    anchorEl: HTMLElement | null;
  } | null>(null);
  const quickEditAnchorRef = useRef<HTMLElement | null>(null);
  quickEditAnchorRef.current = quickEditCell?.anchorEl || null;
  const [campaignSubtasksMap, setCampaignSubtasksMap] = useState<Record<string, any[]>>({});
  const [subtaskChecklistMap, setSubtaskChecklistMap] = useState<Record<string, any[]>>({});
  const [subtaskCommentMap, setSubtaskCommentMap] = useState<Record<string, number>>({});

  // Inline Creation: Subtask
  const [creatingSubtaskCampaignId, setCreatingSubtaskCampaignId] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskPic, setNewSubtaskPic] = useState('');
  const [newSubtaskDue, setNewSubtaskDue] = useState('');
  const [newSubtaskPriority, setNewSubtaskPriority] = useState('medium');

  // Quick Edit States (Subtask & Checklist Title)
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemTitle, setEditingItemTitle] = useState('');

  const toIsoDate = (val?: string) => {
    if (!val) return null;
    if (val.includes('/')) return val.split('/').reverse().join('-');
    return val;
  };

  // Inline Creation: Đầu việc (Checklist item)
  const [creatingItemSubtaskId, setCreatingItemSubtaskId] = useState<string | null>(null);
  const [quickEditChecklistItem, setQuickEditChecklistItem] = useState<{ subtaskId: string; itemId: string; field: 'pic' | 'priority' } | null>(null);
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemDue, setNewItemDue] = useState('');
  const [newItemPriority, setNewItemPriority] = useState('medium');
  const [newItemQuantity, setNewItemQuantity] = useState('');

  const toggleCampaignExpand = (id: string) => {
    setExpandedCampaigns(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSubtaskExpand = (id: string) => {
    setExpandedSubtasks(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const load = async (force = false) => {
    const token = ++request.current;
    if (!profile) { setCampaigns([]); setSubtaskMap({}); return; }
    const curScope = workspaceScope();
    const curEpoch = getKnownServerEpoch();
    if (!force) {
      const cached = readCampaignPanelCache(curScope, curEpoch);
      if (cached) {
        if (cached.peopleData?.length) setPeople(cached.peopleData);
        setSubtaskMap(cached.stMap);
        setCampaignSubtasksMap(cached.cSubMap);
        setSubtaskCommentMap(cached.cMap);
        setSubtaskChecklistMap(cached.chkMap);
        setHasComments(cached.commentMap);
        setHasUnread(cached.unreadMap);
        setCampaigns(cached.campaignsData);
        return;
      }
    }
    const notifHistory = useNotificationStore.getState().history || [];
    const unreadCampNotifs = notifHistory.filter((n: any) => !n.is_read && n.entity_type === 'campaign');
    let query = supabase.from('campaigns').select('*, lead:lead_id(name,avatar_url), creator:created_by(name,avatar_url)').neq('status', 'archived').neq('status', 'deleted').order('created_at', { ascending: false });
    const [{ data, error }, { data: allSubtasks }, { data: canonicalTasks }, { data: members }, { data: commentsData }, { data: unreadData }, { data: peopleData }] = await Promise.all([
      query,
      supabase.from('campaign_subtasks').select('*, assignee:assignee_id(id,name,avatar_url)').neq('status', 'deleted').neq('status', 'archived').order('created_at', { ascending: true }),
      supabase.from('tasks').select('campaign_id, assignee:assignee_id(id,name,avatar_url)').not('campaign_id', 'is', null).is('project_id', null).neq('status', 'deleted').neq('status', 'archived'),
      supabase.from('campaign_members').select('campaign_id, assignee:user_id(id,name,avatar_url)'),
      supabase.from('activity_log').select('entity_id').eq('entity_type', 'campaign').eq('action', 'comment'),
      Promise.resolve({ data: unreadCampNotifs } as any),
      propPeople?.length ? Promise.resolve({ data: propPeople } as any) : supabase.from('users').select('id, name, avatar_url').eq('is_active', true)
    ]);
    if (token !== request.current) return;
    if (error) { toast.error('Không thể tải Campaign'); return; }
    if (peopleData?.length) setPeople(peopleData);

    const stMap: Record<string, any[]> = {};
    [...(allSubtasks || []), ...(canonicalTasks || []), ...(members || [])].forEach(st => {
      if (!st.assignee) return;
      if (!stMap[st.campaign_id]) stMap[st.campaign_id] = [];
      if (!stMap[st.campaign_id].find(x => x.id === (st.assignee as any).id)) stMap[st.campaign_id].push(st.assignee);
    });
    setSubtaskMap(stMap);

    // Group full subtasks per campaign
    const cSubMap: Record<string, any[]> = {};
    (allSubtasks || []).forEach((st: any) => {
      if (!cSubMap[st.campaign_id]) cSubMap[st.campaign_id] = [];
      cSubMap[st.campaign_id].push(st);
    });
    setCampaignSubtasksMap(cSubMap);

    // Fetch checklist items (đầu việc) for all subtasks
    const subtaskIds = (allSubtasks || []).map((s: any) => s.id);
    let cMap: Record<string, number> = {};
    let chkMap: Record<string, any[]> = {};
    if (subtaskIds.length > 0) {
      const [{ data: detailsData }, { data: stCommentsData }] = await Promise.all([
        supabase
          .from('activity_log')
          .select('entity_id, metadata, created_at')
          .eq('entity_type', 'campaign_subtask')
          .eq('action', 'details_updated')
          .in('entity_id', subtaskIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('activity_log')
          .select('entity_id')
          .eq('entity_type', 'campaign_subtask')
          .eq('action', 'comment')
          .in('entity_id', subtaskIds),
      ]);

      (stCommentsData || []).forEach((row: any) => {
        cMap[row.entity_id] = (cMap[row.entity_id] || 0) + 1;
      });
      setSubtaskCommentMap(cMap);

      (detailsData || []).forEach((row: any) => {
        if (!chkMap[row.entity_id] && row.metadata && Array.isArray(row.metadata.checklist_items)) {
          chkMap[row.entity_id] = row.metadata.checklist_items;
        }
      });
      setSubtaskChecklistMap(chkMap);
    }

    const commentMap: Record<string, boolean> = {};
    (commentsData || []).forEach((c: any) => { if (c.entity_id) commentMap[c.entity_id] = true; });
    setHasComments(commentMap);

    const unreadMap: Record<string, boolean> = {};
    (unreadData || []).forEach((n: any) => { if (n.entity_id) unreadMap[n.entity_id] = true; });
    setHasUnread(unreadMap);
    
    const campaignsData = data || [];
    setCampaigns(campaignsData);
    writeCampaignPanelCache(curScope, getKnownServerEpoch(), {
      peopleData: peopleData || [],
      stMap,
      cSubMap,
      cMap,
      chkMap,
      commentMap,
      unreadMap,
      campaignsData,
    });
  };

  const handleQuickCreateSubtask = async (campaignId: string, customTitle: string) => {
    if (!customTitle.trim()) return;
    const { error } = await supabase.from('campaign_subtasks').insert({
      campaign_id: campaignId,
      title: customTitle.trim(),
      priority: 'medium',
      status: 'planning',
    });
    if (error) { toast.error(error.message); return; }
    toast.success(lang === 'en' ? 'Subtask created' : 'Đã tạo subtask');
    setExpandedCampaigns(prev => ({ ...prev, [campaignId]: true }));
    await load(true);
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleQuickCreateChecklistItem = async (subtaskId: string, customTitle: string) => {
    if (!customTitle.trim() || !profile?.id) return;
    const currentList = subtaskChecklistMap[subtaskId] || [];
    const newItem: any = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: customTitle.trim(),
      completed: false,
      priority: 'medium',
      created_by: profile.id,
      created_by_name: profile.name || (lang === 'en' ? 'Member' : 'Thành viên'),
      created_at: new Date().toISOString(),
    };
    const nextItems = [...currentList, newItem];
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
      user_id: profile.id,
      action: 'details_updated',
      entity_type: 'campaign_subtask',
      entity_id: subtaskId,
      metadata: { checklist_items: nextItems, is_internal_detail_sync: true },
    });
    if (error) { toast.error(lang === 'en' ? 'Cannot save subtask' : 'Không thể lưu subtask'); return; }
    toast.success(lang === 'en' ? 'Subtask added' : 'Đã thêm subtask');
    setExpandedSubtasks(prev => ({ ...prev, [subtaskId]: true }));
    setSubtaskChecklistMap(prev => ({ ...prev, [subtaskId]: nextItems }));
    window.dispatchEvent(new Event('tasks:changed'));
  };
  const handleSaveEditSubtask = async (subtaskId: string) => {
    if (!editingSubtaskTitle.trim()) { setEditingSubtaskId(null); return; }
    const { error } = await supabase.from('campaign_subtasks').update({ title: editingSubtaskTitle.trim() }).eq('id', subtaskId);
    if (error) { toast.error(lang === 'en' ? 'Cannot update task title' : 'Không thể cập nhật tên task'); return; }
    setEditingSubtaskId(null);
    await load(true);
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleSaveEditChecklistItem = async (subtaskId: string, itemId: string) => {
    if (!editingItemTitle.trim() || !profile?.id) { setEditingItemId(null); return; }
    const currentList = subtaskChecklistMap[subtaskId] || [];
    const nextItems = currentList.map(item => item.id === itemId ? { ...item, title: editingItemTitle.trim() } : item);
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
      user_id: profile.id,
      action: 'details_updated',
      entity_type: 'campaign_subtask',
      entity_id: subtaskId,
      metadata: { checklist_items: nextItems, is_internal_detail_sync: true },
    });
    if (error) { toast.error(lang === 'en' ? 'Cannot update subtask' : 'Không thể cập nhật subtask'); return; }
    setEditingItemId(null);
    setSubtaskChecklistMap(prev => ({ ...prev, [subtaskId]: nextItems }));
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleQuickUpdateChecklistItem = async (subtaskId: string, itemId: string, patch: Record<string, any>, successMsg?: string) => {
    if (!profile?.id) return;
    const currentList = subtaskChecklistMap[subtaskId] || [];
    const nextItems = currentList.map(item => item.id === itemId ? { ...item, ...patch } : item);
    setSubtaskChecklistMap(prev => ({ ...prev, [subtaskId]: nextItems }));
    setQuickEditChecklistItem(null);
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
      user_id: profile.id,
      action: 'details_updated',
      entity_type: 'campaign_subtask',
      entity_id: subtaskId,
      metadata: { checklist_items: nextItems, is_internal_detail_sync: true },
    });
    if (error) {
      setSubtaskChecklistMap(prev => ({ ...prev, [subtaskId]: currentList }));
      toast.error(lang === 'en' ? 'Cannot update subtask' : 'Không thể cập nhật subtask');
      return;
    }
    if (successMsg) toast.success(successMsg);
    window.dispatchEvent(new Event('tasks:changed'));
  };


  const handleCreateSubtask = async (campaignId: string) => {
    if (!newSubtaskTitle.trim()) {
      toast.error(lang === 'en' ? 'Please enter task title' : 'Vui lòng nhập tên task');
      return;
    }
    const { data, error } = await supabase.from('campaign_subtasks').insert({
      campaign_id: campaignId,
      title: newSubtaskTitle.trim(),
      assignee_id: newSubtaskPic ? Number(newSubtaskPic) : null,
      due_date: toIsoDate(newSubtaskDue),
      priority: newSubtaskPriority || 'medium',
      status: 'planning',
    }).select('*, assignee:assignee_id(id,name,avatar_url)').single();

    if (error || !data) {
      toast.error(error?.message || (lang === 'en' ? 'Cannot create task' : 'Không thể tạo task'));
      return;
    }
    toast.success(lang === 'en' ? 'Task created' : 'Đã tạo task thành công');
    setCreatingSubtaskCampaignId(null);
    setNewSubtaskTitle('');
    setNewSubtaskPic('');
    setNewSubtaskDue('');
    setNewSubtaskPriority('medium');
    setExpandedCampaigns(prev => ({ ...prev, [campaignId]: true }));
    await load(true);
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    const { error } = await supabase.from('campaign_subtasks').update({ status: 'deleted' }).eq('id', subtaskId);
    if (error) {
      toast.error(lang === 'en' ? 'Cannot delete task' : 'Không thể xóa task');
      return;
    }
    toast.success(lang === 'en' ? 'Task deleted' : 'Đã xóa task');
    await load(true);
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleQuickChangeCampaignStatus = async (campaignId: string, nextStatus: string) => {
    const { error } = await supabase.from('campaigns').update({ status: nextStatus }).eq('id', campaignId);
    if (error) {
      toast.error(lang === 'en' ? 'Failed to update status' : 'Không thể cập nhật trạng thái');
      return;
    }
    toast.success(lang === 'en' ? 'Status updated' : 'Đã cập nhật trạng thái');
    await load(true);
    window.dispatchEvent(new Event('campaigns:changed'));
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleQuickChangeCampaignSubtaskStatus = async (subtaskId: string, nextStatus: string) => {
    const { error } = await supabase.from('campaign_subtasks').update({ status: nextStatus }).eq('id', subtaskId);
    if (error) {
      toast.error(lang === 'en' ? 'Failed to update status' : 'Không thể cập nhật trạng thái');
      return;
    }
    toast.success(lang === 'en' ? 'Status updated' : 'Đã cập nhật trạng thái');
    await load(true);
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const campaignStatusOptions = useMemo(() => [
    { value: 'draft', label: lang === 'en' ? 'Draft / To-do' : 'Bản nháp', dotColor: 'bg-slate-400' },
    { value: 'planning', label: lang === 'en' ? 'Planning' : 'Lên kế hoạch', dotColor: 'bg-purple-500' },
    { value: 'active', label: lang === 'en' ? 'In Progress' : 'Đang thực hiện', dotColor: 'bg-sky-500' },
    { value: 'pending_approval', label: lang === 'en' ? 'Pending Approval' : 'Chờ duyệt', dotColor: 'bg-amber-500' },
    { value: 'on_hold', label: lang === 'en' ? 'On Hold' : 'Tạm dừng', dotColor: 'bg-amber-500' },
    { value: 'completed', label: lang === 'en' ? 'Completed' : 'Hoàn thành', dotColor: 'bg-emerald-500' },
  ], [lang]);

  const campaignSubtaskStatusOptions = useMemo(() => [
    { value: 'todo', label: lang === 'en' ? 'Draft / To-do' : 'Chưa bắt đầu', dotColor: 'bg-slate-400' },
    { value: 'planning', label: lang === 'en' ? 'Planning' : 'Lên kế hoạch', dotColor: 'bg-purple-500' },
    { value: 'in_progress', label: lang === 'en' ? 'In Progress' : 'Đang thực hiện', dotColor: 'bg-sky-500' },
    { value: 'pending_approval', label: lang === 'en' ? 'Pending Approval' : 'Chờ duyệt', dotColor: 'bg-amber-500' },
    { value: 'on_hold', label: lang === 'en' ? 'On Hold' : 'Tạm dừng', dotColor: 'bg-amber-500' },
    { value: 'completed', label: lang === 'en' ? 'Completed' : 'Hoàn thành', dotColor: 'bg-emerald-500' },
  ], [lang]);

  const handleCreateChecklistItem = async (subtaskId: string) => {
    if (!newItemTitle.trim() || !profile?.id) {
      toast.error(lang === 'en' ? 'Please enter subtask title' : 'Vui lòng nhập tên subtask');
      return;
    }
    const currentList = subtaskChecklistMap[subtaskId] || [];
    const numQ = Number(newItemQuantity);
    const newItem: any = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: newItemTitle.trim(),
      completed: false,
      priority: newItemPriority || 'medium',
      due_date: toIsoDate(newItemDue),
      created_by: profile.id,
      created_by_name: profile.name || (lang === 'en' ? 'Member' : 'Thành viên'),
      created_at: new Date().toISOString(),
      quantity: Number.isFinite(numQ) && numQ > 0 ? numQ : null,
    };
    const nextItems = [...currentList, newItem];
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
      user_id: profile.id,
      action: 'details_updated',
      entity_type: 'campaign_subtask',
      entity_id: subtaskId,
      metadata: {
        checklist_items: nextItems,
        is_internal_detail_sync: true,
      },
    });
    if (error) {
      toast.error(lang === 'en' ? 'Cannot save subtask' : 'Không thể lưu subtask');
      return;
    }
    toast.success(lang === 'en' ? 'Subtask added' : 'Đã thêm subtask thành công');
    setCreatingItemSubtaskId(null);
    setNewItemTitle('');
    setNewItemDue('');
    setNewItemPriority('medium');
    setNewItemQuantity('');
    setExpandedSubtasks(prev => ({ ...prev, [subtaskId]: true }));
    setSubtaskChecklistMap(prev => ({ ...prev, [subtaskId]: nextItems }));
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleToggleChecklistItem = async (subtaskId: string, itemId: string) => {
    if (!profile?.id) return;
    const currentList = subtaskChecklistMap[subtaskId] || [];
    const nextItems = currentList.map(item => item.id === itemId ? { ...item, completed: !item.completed } : item);
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
      user_id: profile.id,
      action: 'details_updated',
      entity_type: 'campaign_subtask',
      entity_id: subtaskId,
      metadata: {
        checklist_items: nextItems,
        is_internal_detail_sync: true,
      },
    });
    if (error) {
      toast.error(lang === 'en' ? 'Cannot update subtask' : 'Không thể cập nhật subtask');
      return;
    }
    setSubtaskChecklistMap(prev => ({ ...prev, [subtaskId]: nextItems }));
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const handleDeleteChecklistItem = async (subtaskId: string, itemId: string) => {
    if (!profile?.id) return;
    const currentList = subtaskChecklistMap[subtaskId] || [];
    const nextItems = currentList.filter(item => item.id !== itemId);
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
      user_id: profile.id,
      action: 'details_updated',
      entity_type: 'campaign_subtask',
      entity_id: subtaskId,
      metadata: {
        checklist_items: nextItems,
        is_internal_detail_sync: true,
      },
    });
    if (error) {
      toast.error(lang === 'en' ? 'Cannot delete subtask' : 'Không thể xóa subtask');
      return;
    }
    toast.success(lang === 'en' ? 'Subtask deleted' : 'Đã xóa subtask');
    setSubtaskChecklistMap(prev => ({ ...prev, [subtaskId]: nextItems }));
    window.dispatchEvent(new Event('tasks:changed'));
  };

  useEffect(() => {
    void load(false);
    const handleChanged = () => { void load(true); };
    window.addEventListener('campaigns:changed', handleChanged);
    window.addEventListener('tasks:changed', handleChanged);
    return () => {
      request.current++;
      window.removeEventListener('campaigns:changed', handleChanged);
      window.removeEventListener('tasks:changed', handleChanged);
    };
  }, [profile?.id, profile?.department_id]);
  useWorkspaceRealtime(['campaigns', 'campaign_members', 'campaign_subtasks', 'tasks', 'workflow_phase_members', 'activity_log', 'notifications', 'users'], () => void load(true), profile?.id,
    change => change.table !== 'users' || workspaceChangeRelevant('workflow',change,profile));

  
  
  const executeHide = async () => {
    if (!campaignToHide) return;
    if (!canHideOrDelete) { toast.error('Chỉ Quản lý hoặc Trưởng bộ phận mới có quyền ẩn Campaign.'); setCampaignToHide(null); return; }
    const { data, error } = await supabase.from('campaigns').update({ status: 'archived' }).eq('id', campaignToHide.id).select('id').maybeSingle();
    if (error || !data) {
      toast.error('Không thể ẩn Campaign');
    } else {
      await load(true);
      toast.success('Đã ẩn Campaign');
    }
    setCampaignToHide(null);
    setConfirmAnchor(null);
  };

  void 0; const _archive = (campaign: any, anchorEl?: HTMLElement | null) => {
    if (!canHideOrDelete) return toast.error('Chỉ Quản lý hoặc Trưởng bộ phận mới có quyền ẩn Campaign.');
    setConfirmAnchor(anchorEl ? { el: anchorEl, rect: captureAnchorRect(anchorEl) } : null);
    setCampaignToHide(campaign);
  };


  
  const executeRemove = async () => {
    if (!campaignToDelete) return;
    if (!canHideOrDelete) { toast.error('Chỉ Quản lý hoặc Trưởng bộ phận mới có quyền xóa Campaign.'); setCampaignToDelete(null); return; }
    setDeletingIds(prev => [...prev, campaignToDelete.id]);
    const cached = campaignToDelete;
    setCampaignToDelete(null);
    setConfirmAnchor(null);
    setTimeout(async () => {
      const { data, error } = await supabase.from('campaigns').update({ status: 'deleted' }).eq('id', cached.id).select('id').maybeSingle();
      if (!error && data) {
        await supabase.from('campaign_subtasks').update({ status: 'deleted' }).eq('campaign_id', cached.id);
        toast.success('Đã chuyển Campaign vào thùng rác');
        await load(true);
        window.dispatchEvent(new Event('tasks:changed'));
      } else {
        toast.error('Lỗi khi xóa Campaign');
      }
      setDeletingIds(prev => prev.filter(id => id !== cached.id));
    }, 300);
  };

  const _remove = (campaign: any, anchorEl?: HTMLElement | null) => {
    if (!canHideOrDelete) return toast.error('Chỉ Quản lý hoặc Trưởng bộ phận mới có quyền xóa Campaign.');
    setConfirmAnchor(anchorEl ? { el: anchorEl, rect: captureAnchorRect(anchorEl) } : null);
    setCampaignToDelete(campaign);
  };


  const isCompleted = (c: any) => ['done', 'complete', 'completed'].includes((c.status || '').toLowerCase());

  const visibleCampaigns = useMemo(() => {
    const { searchTerm, status, picId, calendar, customStartDate, customEndDate, priority, departmentId } = filters || {};
    const term = (searchTerm || '').trim().toLowerCase();

    return campaigns.filter(c => {
      // 0. Phân quyền tầm view theo 3 cấp: Manager/Admin -> Leader -> Staff
      if (!isManager) {
        const myId = profile?.id != null ? Number(profile.id) : null;
        const isLead = myId && Number(c.lead_id) === myId;
        const isCreator = myId && Number(c.creator?.id) === myId;
        const isSub = myId && (subtaskMap[c.id] || []).some((a: any) => Number(a.id) === myId);

        if (isStaff) {
          // Staff thường: KHÔNG dùng inDept, chỉ thấy khi được giao / tham gia
          if (!isLead && !isCreator && !isSub) return false;
        }
      }

      if (!filters) return true;

      // 1. Search filter
      if (term) {
        const nameMatch = (c.name || '').toLowerCase().includes(term);
        const objMatch = (c.objective || '').toLowerCase().includes(term);
        if (!nameMatch && !objMatch) return false;
      }

      // 2. Status filter
      if (status === 'open' && isTaskDone(c.status)) return false;
      if (status && status !== 'all' && status !== 'open') {
        const norm = (c.status || 'planning').toLowerCase();
        if (status === 'in_progress') {
          if (!['active', 'in_progress', 'in-progress'].includes(norm)) return false;
        } else if (status === 'completed') {
          if (!['done', 'complete', 'completed'].includes(norm)) return false;
        } else if (status === 'planning') {
          if (!['planning', 'draft', 'pending'].includes(norm)) return false;
        } else if (status !== norm) {
          return false;
        }
      }

      // 3. PIC filter
      if (picId && picId !== 'all') {
        if (picId === 'me') {
          const myId = profile?.id;
          const isLead = myId && Number(c.lead_id) === Number(myId);
          const isCreator = myId && Number(c.creator?.id) === Number(myId);
          const isSub = myId && (subtaskMap[c.id] || []).some((a: any) => Number(a.id) === Number(myId));
          if (!isLead && !isCreator && !isSub) return false;
        } else if (picId === 'unassigned') {
          if (c.lead_id || c.lead?.name) return false;
        } else {
          const targetId = Number(picId);
          const isLead = Number(c.lead_id) === targetId;
          const isCreator = Number(c.creator?.id) === targetId;
          const isSub = (subtaskMap[c.id] || []).some((a: any) => Number(a.id) === targetId);
          if (!isLead && !isCreator && !isSub) return false;
        }
      }

      // 4. Priority filter
      if (priority && priority !== 'all') {
        const p = campaignPriority(c).toLowerCase();
        if (p !== priority.toLowerCase()) return false;
      }

      // 5. Calendar filter
      if (calendar && calendar !== 'all') {
        if (!checkDateMatch(c.start_date, c.end_date, calendar, customStartDate, customEndDate, isCompleted(c))) {
          return false;
        }
      } else if (customStartDate || customEndDate) {
        if (!checkDateMatch(c.start_date, c.end_date, 'custom', customStartDate, customEndDate, isCompleted(c))) {
          return false;
        }
      }

      // 6. Department filter
      if (departmentId) {
        if (String(c.department_id || '') !== String(departmentId)) {
          return false;
        }
      }

      return true;
    });
  }, [campaigns, filters, subtaskMap, profile?.id, profile?.department_name, isManager, isLeader, isStaff, resolvedDeptId, people, userIsRestricted]);

  const activeCampaignsCount = useMemo(() => (visibleCampaigns || []).filter(c => !isTaskDone(c.status) && c.status !== 'deleted').length, [visibleCampaigns]);

  void _archive; void _remove;
  return (
    <section className="card-hub rounded-[8px] overflow-hidden shrink-0 min-w-0 max-w-full">
      <div className="grid grid-cols-[1fr_auto] items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-slate-700">
        <button onClick={() => setExpanded(value => !value)} aria-expanded={expanded} className="inline-grid grid-flow-col auto-cols-max items-center gap-2 text-sm font-bold text-gray-900 dark:text-white cursor-pointer">
          <ChevronDown className={`text-gray-500 transition-transform ${expanded ? '' : '-rotate-90'}`} size={17} />
          <Megaphone className="text-amber-500" size={16} /> {t('projects.campaignsAccordion')}
          <span className="rounded-full bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400">
            {activeCampaignsCount}
          </span>
        </button>
      </div>
      {expanded && <>
      <div className="space-y-3 p-3 xl:hidden">
        {visibleCampaigns.map(c => {
          const isCampaignExpanded = Boolean(expandedCampaigns[c.id]);
          const rawSubtasks = campaignSubtasksMap[c.id] || [];
          const subtasks = filterCampaignSubtasksForUser(rawSubtasks, c);
          const campNote = getCachedNote('campaign', c.id);
          const isNoteOpen = Boolean(openNoteEntityIds[c.id]);
          const leadPerson = c.lead || (c.creator ? { name: c.creator.name, avatar_url: c.creator.avatar_url } : null);
          const campaignTrack = workflowTracks?.find(t => t.entity_type === 'campaign' && String(t.entity_id).trim() === String(c.id).trim());
          const campaignPics = (campaignTrack?.pics && campaignTrack.pics.length > 0) ? campaignTrack.pics : (leadPerson ? [leadPerson] : []);
          const hasPhases = (campaignTrack?.phases?.length || 0) > 0;

          return (
            <article key={c.id} className={`min-w-0 rounded-[8px] border border-gray-200/90 bg-white/90 p-3 dark:border-slate-800 dark:bg-[#071325]/70 shadow-xs ${deletingIds.includes(c.id) ? 'animate-fade-out' : ''}`}>
              {/* Hàng 1: Expand chevron, Title + subtask count + note icon, Status ở góc phải */}
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleCampaignExpand(c.id)}
                  className="p-1 -ml-1 text-slate-400 hover:text-amber-500 rounded-[6px] transition-transform cursor-pointer shrink-0"
                  title={isCampaignExpanded ? (lang === 'en' ? 'Collapse tasks' : 'Thu gọn task') : (lang === 'en' ? 'Expand tasks' : 'Mở rộng task')}
                >
                  <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isCampaignExpanded ? 'rotate-90 text-amber-500' : ''}`} />
                </button>
                <div className="grid grid-cols-[minmax(0,auto)_auto] justify-start items-center gap-1.5 min-w-0 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onSelect?.(c)}
                    className="font-bold text-sm text-gray-900 dark:text-white truncate cursor-pointer text-left min-w-0"
                  >
                    {c.name}
                  </button>
                  <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
                    {(() => {
                      const phases = campaignTrack?.phases || [];
                      const phaseCount = phases.length;
                      const unassignedSubtasks = subtasks.filter(s => s.status !== 'deleted' && (!phaseCount || !s.workflow_phase_id));
                      const unassignedCount = unassignedSubtasks.length;
                      const isAllUnassignedDone = unassignedCount > 0 && unassignedSubtasks.every(s => isTaskDone(s.status));

                      return (
                        <>
                          {unassignedCount > 0 && (
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-[4px] font-bold shrink-0 ${
                              isAllUnassignedDone
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}>
                              ({unassignedCount} Tasks)
                            </span>
                          )}
                        </>
                      );
                    })()}
                    {hasComments[c.id] && (
                      <CommentPreviewPopover
                        entityType="campaign"
                        entityId={c.id}
                        entityTitle={c.name}
                        hasUnreadDot={Boolean(Number(c.lead_id) === Number(profile?.id) || hasUnread[c.id])}
                      />
                    )}
                    {Boolean(campNote && campNote.trim()) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenNoteEntityIds(prev => ({ ...prev, [c.id]: !prev[c.id] }));
                        }}
                        className="p-0.5 text-blue-500 hover:text-blue-600 dark:text-blue-400 shrink-0 cursor-pointer"
                        title="Xem ghi chú"
                      >
                        <FileText size={13} />
                      </button>
                    )}
                  </div>
                </div>
                {/* Status badge đưa lên góc phải */}
                <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                  <QuickStatusDropdown
                    currentStatus={c.status || 'planning'}
                    options={campaignStatusOptions}
                    onSelect={(nextStatus) => handleQuickChangeCampaignStatus(c.id, nextStatus)}
                    disabled={!canManage(c)}
                  />
                </div>
              </div>

              {/* Hàng 2: Timeline và PIC */}
              <div className="mt-2 grid grid-cols-[1fr_auto] items-center gap-2 text-[11px] text-gray-500 dark:text-slate-400">
                <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                  <span className="min-w-0 truncate">
                    {c.end_date ? `${t('common.due')} ${formatDate(c.end_date)}` : t('common.noDueDate')}
                  </span>
                  {c.end_date && getDueStatusLabel(c.end_date, c.status, lang === 'en')}
                  {hasPhases && (
                    <EntityInfoPopover
                      entityType="campaign"
                      entity={c}
                      track={campaignTrack}
                      leadPerson={leadPerson}
                      subPersons={(() => {
                        const primaryPicIds = new Set(campaignPics.map((p: any) => String(p.id)));
                        const primaryPicNames = new Set(campaignPics.map((p: any) => String(p.name || '').trim().toLowerCase()));
                        return (subtaskMap[c.id] || []).filter((assignee: any) => {
                          if (primaryPicIds.has(String(assignee.id))) return false;
                          if (primaryPicNames.has(String(assignee.name || '').trim().toLowerCase())) return false;
                          return true;
                        });
                      })()}
                    />
                  )}
                </div>
                {campaignPics.length > 0 && (
                  <div className="grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
                    <div className="grid grid-flow-col auto-cols-max -space-x-1.5">
                      {campaignPics.slice(0, 3).map((pic: any, picIdx: number) => (
                        <Avatar key={pic.id ? `pic-${pic.id}-${picIdx}` : `pic-${picIdx}`} name={pic.name} src={pic.avatar_url} className="w-5 h-5 text-[8.5px] border border-white dark:border-slate-900" />
                      ))}
                    </div>
                    {campaignPics.length > 3 && (
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        +{campaignPics.length - 3}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Dropdown nội dung ghi chú nếu được bấm mở */}
              {isNoteOpen && campNote && (
                <div className="mt-2.5 p-2 rounded-[6px] bg-blue-50/70 dark:bg-[#071325] border border-blue-200/60 dark:border-slate-800 text-xs text-gray-700 dark:text-gray-300 animate-in fade-in duration-150">
                  <div className="text-[10px] uppercase font-bold text-blue-600 dark:text-blue-400 mb-0.5 grid grid-flow-col auto-cols-max items-center gap-1">
                    <FileText size={10} />
                    <span>{lang === 'en' ? 'Note' : 'Ghi chú'}</span>
                  </div>
                  <div className="text-xs leading-relaxed whitespace-pre-wrap">{campNote}</div>
                </div>
              )}

              {/* Mobile Subtasks List (KHÔNG có gạch phân cấp) */}
              {isCampaignExpanded && (
                <div className="mt-3 pt-3 border-t border-amber-200/50 dark:border-slate-800 space-y-2">
                  {subtasks.map((st) => {
                    const items = subtaskChecklistMap[st.id] || [];
                    const isSubtaskExpanded = Boolean(expandedSubtasks[st.id]);

                    return (
                      <div key={st.id} className="p-2.5 rounded-[8px] bg-amber-50/40 dark:bg-[#071325] border border-amber-200/60 dark:border-slate-800 text-xs space-y-2">
                        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleSubtaskExpand(st.id)}
                            className="p-1 text-slate-400 hover:text-amber-600 rounded transition-transform cursor-pointer"
                            title={isSubtaskExpanded ? (lang === 'en' ? 'Collapse subtasks' : 'Thu gọn subtask') : (lang === 'en' ? 'Expand subtasks' : 'Xem các subtask')}
                          >
                            <ChevronRight className={`w-3.5 h-3.5 transition-transform duration-200 ${isSubtaskExpanded ? 'rotate-90 text-amber-600' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenSubtask) onOpenSubtask(st);
                              else onSelect?.(c);
                            }}
                            className="font-semibold text-slate-900 dark:text-white truncate text-left cursor-pointer"
                          >
                            {st.title}
                          </button>
                          <div onClick={(e) => e.stopPropagation()}>
                            <QuickStatusDropdown
                              currentStatus={st.status || 'planning'}
                              options={campaignSubtaskStatusOptions}
                              onSelect={(nextStatus) => handleQuickChangeCampaignSubtaskStatus(st.id, nextStatus)}
                            />
                          </div>
                        </div>
                        <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {st.assignee?.name && (
                            <Avatar name={st.assignee.name} src={st.assignee.avatar_url} className="w-4 h-4 text-[7.5px]" />
                          )}
                          <span>{st.due_date ? formatDate(st.due_date) : '—'}</span>
                        </div>

                        {/* Mobile Checklist Items (KHÔNG có gạch phân cấp, tick hình tròn) */}
                        {isSubtaskExpanded && (
                          <div className="mt-2 pt-2 border-t border-amber-200/40 dark:border-slate-800/80 space-y-1.5">
                            {items.map((it) => (
                              <div key={it.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-1.5 text-[11.5px]">
                                <button
                                  type="button"
                                  onClick={() => handleToggleChecklistItem(st.id, it.id)}
                                  className={`w-4 h-4 rounded-full border grid place-items-center transition-colors cursor-pointer ${
                                    it.completed
                                      ? 'bg-emerald-500 border-emerald-500 text-white'
                                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0a192f] hover:border-emerald-400'
                                  }`}
                                >
                                  {it.completed && <Check size={10} className="stroke-[3]" />}
                                </button>
                                <span className={it.completed ? 'line-through text-slate-400 dark:text-slate-500 truncate' : 'text-slate-800 dark:text-slate-200 truncate'}>
                                  {it.title}
                                </span>
                                <button type="button" onClick={() => handleDeleteChecklistItem(st.id, it.id)} className="text-slate-400 hover:text-red-500 p-0.5 cursor-pointer">
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            ))}
                            {/* Mobile Thêm subtask */}
                            {inlineChecklistSubtaskId === st.id ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const title = inlineChecklistDraft.trim();
                                  if (!title) return;
                                  void handleQuickCreateChecklistItem(st.id, title);
                                  setInlineChecklistDraft('');
                                  setInlineChecklistSubtaskId(null);
                                }}
                                className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5 mt-1"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={inlineChecklistDraft}
                                  onChange={(e) => setInlineChecklistDraft(e.target.value)}
                                  placeholder={lang === 'en' ? 'Subtask title...' : 'Nhập tên Subtask...'}
                                  className="h-7 px-2 rounded-[7px] border border-amber-300 dark:border-amber-500/50 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none min-w-0"
                                />
                                <button
                                  type="submit"
                                  className="h-7 px-2 rounded-[7px] bg-[#002e6d] text-white dark:bg-sky-500 dark:text-slate-950 text-[11px] font-bold cursor-pointer"
                                >
                                  <Check size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineChecklistSubtaskId(null);
                                    setInlineChecklistDraft('');
                                  }}
                                  className="h-7 w-7 rounded-[7px] grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                >
                                  <X size={12} />
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setInlineChecklistSubtaskId(st.id);
                                  setInlineChecklistDraft('');
                                }}
                                className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1 rounded-[8px] border border-dashed border-slate-300/80 dark:border-slate-700/80 bg-transparent text-slate-400 dark:text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:border-amber-400 dark:hover:border-amber-500 hover:bg-amber-50/60 dark:hover:bg-amber-950/30 text-[11px] font-semibold transition-all cursor-pointer mt-1"
                              >
                                <Plus size={11} />
                                <span>{lang === 'en' ? 'Add Subtask' : 'Thêm Subtask'}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {/* Mobile Thêm task */}
                  {inlineTaskParentId === c.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const title = inlineTaskDraft.trim();
                        if (!title) return;
                        void handleQuickCreateSubtask(c.id, title);
                        setInlineTaskDraft('');
                        setInlineTaskParentId(null);
                      }}
                      className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={inlineTaskDraft}
                        onChange={(e) => setInlineTaskDraft(e.target.value)}
                        placeholder={lang === 'en' ? 'Task title...' : 'Nhập tên Task...'}
                        className="h-8 px-2.5 rounded-[8px] border border-amber-300 dark:border-amber-500/50 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none min-w-0"
                      />
                      <button
                        type="submit"
                        className="h-8 px-2.5 rounded-[8px] bg-[#002e6d] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        <Check size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInlineTaskParentId(null);
                          setInlineTaskDraft('');
                        }}
                        className="h-8 w-8 rounded-[8px] grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setInlineTaskParentId(c.id);
                        setInlineTaskDraft('');
                      }}
                      className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] border border-dashed border-slate-300/80 dark:border-slate-700/80 bg-transparent text-slate-400 dark:text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:border-amber-400 dark:hover:border-amber-500 hover:bg-amber-50/60 dark:hover:bg-amber-950/30 text-xs font-semibold transition-all cursor-pointer"
                    >
                      <Plus size={13} />
                      <span>{lang === 'en' ? 'Add Task' : 'Thêm Task'}</span>
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {!visibleCampaigns.length && (
          <p className="p-6 text-center text-sm text-gray-500">
            {campaigns.length > 0 ? (lang === 'en' ? 'No campaigns match current filters.' : 'Không có chiến dịch phù hợp bộ lọc.') : t('projects.noCampaigns')}
          </p>
        )}
      </div>
      <div className="hidden overflow-x-auto xl:block min-w-0 max-w-full">
        <table ref={campaignTableRef} className="w-full table-fixed text-left border-collapse">
          {(() => {
            const totalCampaignColWidth = campaignColWidths.reduce((sum, w) => sum + w, 0) || 1;
            return (
              <colgroup>
                {campaignColWidths.map((w, idx) => (
                  <col key={idx} style={{ width: `${((w / totalCampaignColWidth) * 100).toFixed(3)}%` }} />
                ))}
              </colgroup>
            );
          })()}
          <thead className="bg-gray-50 dark:bg-slate-800 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="p-4 relative text-left">
                <span className="truncate block text-left">{t('projects.col.campaign')}</span>
                <div onMouseDown={(e) => startCampaignColResize(0, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
              </th>
              <th className="p-4 relative text-center">
                <span className="truncate block text-center">{t('projects.col.owner')}</span>
                <div onMouseDown={(e) => startCampaignColResize(1, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
              </th>
              <th className="p-4 relative text-center">
                <span className="truncate block text-center">{t('projects.col.dates')}</span>
                <div onMouseDown={(e) => startCampaignColResize(2, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
              </th>
              <th className="p-4 relative text-center">
                <span className="truncate block text-center">{t('projects.col.priority')}</span>
                <div onMouseDown={(e) => startCampaignColResize(3, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
              </th>
              <th className="p-4 relative text-center">
                <span className="truncate block text-center">{t('projects.col.status')}</span>
                <div onMouseDown={(e) => startCampaignColResize(4, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
              </th>
              <th className="p-4 relative text-center">
                <span className="truncate block text-center">{t('projects.col.notes')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
  {visibleCampaigns.map(c => {
    const isCampaignExpanded = Boolean(expandedCampaigns[c.id]);
    const rawSubtasks = campaignSubtasksMap[c.id] || [];
    const subtasks = filterCampaignSubtasksForUser(rawSubtasks, c);

    return (
      <React.Fragment key={c.id}>
        {/* Cấp 1: Hàng Campaign */}
        <tr
          onClick={() => onSelect?.(c)}
          className={`group border-t border-gray-100 dark:border-slate-800 hover-row-effect hover-row-campaign transition-all duration-200 ${onSelect ? 'cursor-pointer' : ''} ${deletingIds.includes(c.id) ? 'animate-fade-out' : ''} ${isCampaignExpanded ? 'bg-amber-50/20 dark:bg-[#071325]/50' : ''}`}
        >
          {/* Cột 1: Title có icon dropdown trước title */}
          <td className="p-4 relative overflow-hidden">
            <div className={`grid ${editingTitleId === String(c.id) ? 'grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-[auto_minmax(0,auto)_auto] justify-start'} items-center gap-1.5 min-w-0 max-w-full`}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCampaignExpand(c.id);
                }}
                className="p-1 -ml-1 text-slate-400 hover:text-amber-500 rounded-[6px] transition-transform hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer shrink-0"
                title={isCampaignExpanded ? (lang === 'en' ? 'Collapse tasks' : 'Thu gọn task') : (lang === 'en' ? 'Expand tasks' : 'Xem các task')}
                aria-label={isCampaignExpanded ? 'Collapse tasks' : 'Expand tasks'}
              >
                <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isCampaignExpanded ? 'rotate-90 text-amber-500' : ''}`} />
              </button>
              <InlineDirectText
                value={c.name}
                canEdit={canManage(c)}
                disableOnMobile
                title={canManage(c) ? (lang === 'en' ? 'Click to edit name (Enter = Save, Esc = Cancel)' : 'Bấm để sửa nhanh tên (Enter = Lưu, Esc = Hủy)') : c.name}
                className="font-bold truncate text-gray-900 dark:text-white max-w-full"
                inputClassName="text-sm font-bold"
                onEditingChange={(editing) => setEditingTitleId(editing ? String(c.id) : null)}
                onSave={async (nextName) => {
                  const { data: updatedRow, error } = await supabase.from('campaigns').update({ name: nextName }).eq('id', c.id).select('id').single();
                  if (error || !updatedRow) return toast.error(lang === 'en' ? 'Failed to update campaign' : 'Lỗi cập nhật chiến dịch');
                  setCampaigns((items) => items.map((item) => (String(item.id) === String(c.id) ? { ...item, name: nextName } : item)));
                  window.dispatchEvent(new Event('campaigns:changed'));
                  toast.success(lang === 'en' ? 'Campaign name updated' : 'Đã cập nhật tên chiến dịch');
                }}
              />
              {editingTitleId !== String(c.id) && (
              <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
              {(() => {
                const track = workflowTracks?.find(t => t.entity_type === 'campaign' && String(t.entity_id).trim() === String(c.id).trim());
                const phases = track?.phases || [];
                const phaseCount = phases.length;
                const unassignedSubtasks = subtasks.filter(s => s.status !== 'deleted' && (!phaseCount || !s.workflow_phase_id));
                const unassignedCount = unassignedSubtasks.length;
                const isAllUnassignedDone = unassignedCount > 0 && unassignedSubtasks.every(s => isTaskDone(s.status));

                return (
                  <>
                    {unassignedCount > 0 && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-[5px] font-bold shrink-0 ${
                        isAllUnassignedDone
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                          : 'bg-amber-100/90 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60'
                      }`}>
                        ({unassignedCount} Tasks)
                      </span>
                    )}
                  </>
                );
              })()}
              {hasComments[c.id] && (
                <CommentPreviewPopover
                  entityType="campaign"
                  entityId={c.id}
                  entityTitle={c.name}
                  hasUnreadDot={Boolean(Number(c.lead_id) === Number(profile?.id) || hasUnread[c.id])}
                />
              )}
              </div>
              )}
            </div>
            {c.objective?.trim() ? <p className="text-xs text-gray-500 truncate mt-1 pl-6">{c.objective}</p> : null}

          </td>

          {/* Cột 2: OWNER / PIC */}
          <td className="p-4 overflow-hidden text-center">
            <div className="grid place-items-center min-w-0 max-w-full w-full">
              <button
                type="button"
                disabled={!canManage(c)}
                onClick={(e) => {
                  if (!canManage(c)) return;
                  e.stopPropagation();
                  const anchorEl = e.currentTarget;
                  setQuickEditCell((prev) =>
                    prev?.id === String(c.id) && prev?.field === 'owner'
                      ? null
                      : { id: String(c.id), field: 'owner', anchorEl }
                  );
                }}
                title={canManage(c) ? (lang === 'en' ? 'Click to change Owner / Sub-PIC' : 'Bấm để đổi Owner / Sub-PIC') : undefined}
                className={`grid grid-flow-col auto-cols-max items-center justify-center gap-2 overflow-hidden max-w-full mx-auto crop-blur-edge rounded-full p-0.5 ${canManage(c) ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 transition-all' : 'cursor-default'}`}
              >
                {(() => {
                  const cTrack = (workflowTracks || []).find((t: any) => t.entity_type === 'campaign' && String(t.entity_id).trim() === String(c.id).trim());
                  const campaignPics = (cTrack?.pics && cTrack.pics.length > 0) ? cTrack.pics : (c.lead ? [c.lead] : []);
                  const primaryPicIds = new Set(campaignPics.map((p: any) => String(p.id)));
                  const primaryPicNames = new Set(campaignPics.map((p: any) => String(p.name || '').trim().toLowerCase()));

                  const rawSubs = [
                    ...(cTrack?.sub_pics || []),
                    ...(subtaskMap[c.id] || []),
                  ];
                  const seenSubIds = new Set<string>();
                  const filteredSubs = rawSubs.filter((assignee: any) => {
                    const idStr = String(assignee.id);
                    if (seenSubIds.has(idStr)) return false;
                    if (primaryPicIds.has(idStr)) return false;
                    if (primaryPicNames.has(String(assignee.name || '').trim().toLowerCase())) return false;
                    seenSubIds.add(idStr);
                    return true;
                  });

                  return (
                    <>
                      <div className="grid grid-flow-col auto-cols-max -space-x-2 shrink-0">
                        {campaignPics.length > 0 ? (
                          campaignPics.slice(0, 4).map((pic: any, picIdx: number) => (
                            <Avatar
                              key={pic.id ? `pic-${pic.id}-${picIdx}` : `pic-${picIdx}`}
                              name={pic.name || t('common.unassigned')}
                              src={pic.avatar_url || undefined}
                              className="w-7 h-7 text-[10px] border-2 border-white dark:border-slate-900 shadow-sm z-10"
                            />
                          ))
                        ) : (
                          <Avatar
                            name={t('common.unassigned')}
                            className="w-7 h-7 text-[10px] border-2 border-white dark:border-slate-900 shadow-sm z-10"
                          />
                        )}
                      </div>

                      {filteredSubs.length > 0 && (
                        <>
                          <span className="text-gray-300 dark:text-gray-600 px-1 shrink-0">|</span>
                          <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 bg-amber-50 dark:bg-amber-900/30 px-1.5 py-0.5 rounded-full border border-amber-100 dark:border-amber-800 shrink-0">
                            <span className="text-[9px] font-bold text-amber-700 dark:text-amber-400">SUB</span>
                            <div className="grid grid-flow-col auto-cols-max -space-x-2">
                              {filteredSubs.slice(0, 4).map((assignee: any, subIdx: number) => (
                                <Avatar
                                  key={`s-${assignee.id || subIdx}-${subIdx}`}
                                  name={(assignee.name || 'Unknown') + ' (Subtask)'}
                                  src={assignee.avatar_url || undefined}
                                  className="w-6 h-6 text-[9px] border-2 border-white dark:border-slate-900 shadow-sm z-10 opacity-90"
                                />
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </>
                  );
                })()}
              </button>
            </div>
          </td>

          {/* Cột 3: DATES */}
          <td className="p-3 sm:p-4 overflow-hidden text-center text-sm text-gray-600 dark:text-gray-300">
            <div className="grid justify-items-center gap-1 min-w-0">
              <div className="inline-grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 max-w-full min-w-0">
                {(() => {
                  const track = workflowTracks?.find(t => t.entity_type === 'campaign' && String(t.entity_id).trim() === String(c.id).trim());
                  const leadIdStr = c.lead_id ? String(c.lead_id) : '';
                  const leadName = String(c.lead?.name || '').trim().toLowerCase();
                  const filteredSubs = (subtaskMap[c.id] || []).filter((assignee: any) => {
                    if (leadIdStr && String(assignee.id) === leadIdStr) return false;
                    if (leadName && String(assignee.name || '').trim().toLowerCase() === leadName) return false;
                    return true;
                  });
                  return (track?.phases?.length || 0) > 0 ? (
                    <EntityInfoPopover
                      entityType="campaign"
                      entity={c}
                      track={track}
                      leadPerson={c.lead || (c.creator ? { name: c.creator.name, avatar_url: c.creator.avatar_url } : null)}
                      subPersons={filteredSubs}
                    />
                  ) : null;
                })()}
                <div className="inline-grid grid-flow-col auto-cols-max items-center justify-center gap-2 whitespace-nowrap max-w-full">
                  <div className="min-w-0">
                    {canManage(c) ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQuickEditCell({ id: String(c.id), field: 'dates', anchorEl: e.currentTarget });
                        }}
                        title={lang === 'en' ? 'Click to quick-edit dates' : 'Bấm để sửa nhanh ngày'}
                        className="whitespace-nowrap leading-snug text-xs sm:text-sm hover:text-primary dark:hover:text-amber-300 transition-colors cursor-pointer rounded-[5px] px-1.5 py-0.5 hover:bg-slate-100/80 dark:hover:bg-slate-800/70"
                      >
                        {formatDate(c.start_date)} – {formatDate(c.end_date)}
                      </button>
                    ) : (
                      <span className="whitespace-nowrap leading-snug text-xs sm:text-sm">{formatDate(c.start_date)} – {formatDate(c.end_date)}</span>
                    )}
                  </div>
                  {c.end_date && (
                    <div className="inline-grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 shrink-0">
                      {getDueStatusLabel(c.end_date, c.status, lang === 'en')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </td>

          {/* Cột 4: PRIORITY */}
          <td className="p-4 overflow-hidden text-center" onClick={(e) => { if (canManage(c)) e.stopPropagation(); }}>
            <div className="grid place-items-center">
              {canManage(c) ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setQuickEditCell({ id: String(c.id), field: 'priority', anchorEl: e.currentTarget });
                  }}
                  title={lang === 'en' ? 'Click to change priority' : 'Bấm để đổi độ ưu tiên'}
                  className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold capitalize whitespace-nowrap cursor-pointer hover:ring-2 hover:ring-primary/25 transition-all ${priorityClass(campaignPriority(c))}`}
                >
                  {campaignPriority(c)}
                </button>
              ) : (
                <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold capitalize whitespace-nowrap ${priorityClass(campaignPriority(c))}`}>
                  {campaignPriority(c)}
                </span>
              )}
            </div>
          </td>

          {/* Cột 6: STATUS */}
          <td className="p-4 overflow-hidden text-center" onClick={(e) => e.stopPropagation()}>
            <div className="grid place-content-center">
              <QuickStatusDropdown
                currentStatus={c.status || 'planning'}
                options={campaignStatusOptions}
                onSelect={(nextStatus) => handleQuickChangeCampaignStatus(c.id, nextStatus)}
                disabled={!canManage(c)}
              />
            </div>
          </td>

          {/* Cột 7: NOTES */}
          <td className="p-4 overflow-hidden text-center">
            <EntityNoteCell
              entityId={c.id}
              entityType="campaign"
              workspaceId={c.workspace_id}
              canEdit={canManage(c)}
              alignCenter={true}
            />
          </td>
        </tr>

        {/* Tree view lồng cấp 2 & cấp 3 khi Campaign được mở rộng */}
        {isCampaignExpanded && (
          <>
            {subtasks.map((st: any) => {
              const items = subtaskChecklistMap[st.id] || [];
              const doneCount = items.filter((i: any) => i.completed).length;
              const isSubtaskExpanded = Boolean(expandedSubtasks[st.id]);

              return (
                <React.Fragment key={st.id}>
                  {/* Cấp 2: Hàng Subtask */}
                  <tr
                    onClick={() => onOpenSubtask?.(st)}
                    className="group bg-amber-50/20 dark:bg-[#071325]/70 hover:bg-amber-50/40 dark:hover:bg-[#0c1f3b] border-t border-dashed border-amber-200/50 dark:border-slate-800/80 transition-colors cursor-pointer"
                  >
                    {/* Cột 1: Title subtask thụt lề pl-12, dây dọc left-6 */}
                    <td className="p-3 relative overflow-hidden">
                      <div className="pl-7 grid grid-flow-col auto-cols-max items-center gap-1.5 overflow-hidden">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSubtaskExpand(st.id);
                          }}
                          className="p-1 text-slate-400 hover:text-amber-600 rounded-[5px] transition-transform cursor-pointer shrink-0"
                          title={isSubtaskExpanded ? (lang === 'en' ? 'Collapse subtasks' : 'Thu gọn subtask') : (lang === 'en' ? 'Expand subtasks' : 'Xem các subtask')}
                        >
                          <ChevronRight className={`w-3.5 h-3.5 transition-transform duration-200 ${isSubtaskExpanded ? 'rotate-90 text-amber-600' : ''}`} />
                        </button>
                        <ListTodo className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        
                        {editingSubtaskId === st.id ? (
                          <input
                            type="text"
                            value={editingSubtaskTitle}
                            onChange={(e) => setEditingSubtaskTitle(e.target.value)}
                            onBlur={() => void handleSaveEditSubtask(st.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveEditSubtask(st.id);
                              if (e.key === 'Escape') setEditingSubtaskId(null);
                            }}
                            autoFocus
                            onClick={(e) => e.stopPropagation()}
                            className="px-2 py-0.5 text-xs font-semibold rounded border border-amber-400 bg-white dark:bg-[#0a192f] text-slate-900 dark:text-white outline-none"
                          />
                        ) : (
                          <>
                            <span className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                              {st.title}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingSubtaskId(st.id);
                                setEditingSubtaskTitle(st.title);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition-opacity cursor-pointer shrink-0"
                              title={lang === 'en' ? 'Quick edit title' : 'Chỉnh sửa nhanh tên'}
                            >
                              <Pencil size={11} />
                            </button>
                          </>
                        )}

                        {Boolean(st.quantity) && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded-[4px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                            SL: {st.quantity}
                          </span>
                        )}

                        {items.length > 0 && (
                          <span className={`text-[10px] px-1.5 py-0.2 rounded-[4px] font-bold ${doneCount === items.length ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100/90 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'}`}>
                            ({doneCount}/{items.length} Subtasks)
                          </span>
                        )}

                        {(subtaskCommentMap[st.id] || 0) > 0 && (
                          <CommentPreviewPopover
                            entityType="campaign_subtask"
                            entityId={st.id}
                            entityTitle={st.title}
                            count={subtaskCommentMap[st.id]}
                            onOpenFull={() => onOpenSubtask?.(st)}
                          />
                        )}

                        {Array.isArray(st.tags) && st.tags.map((tag: string, tIdx: number) => (
                          <span
                            key={tIdx}
                            className="px-1.5 py-0.2 rounded-[4px] bg-amber-100/80 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[10px] font-semibold border border-amber-200/60 dark:border-amber-800/60 shrink-0"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>

                      {/* Hover action overlay on Column 1 */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-white/95 dark:bg-[#0a192f]/95 shadow-sm rounded-lg px-1 py-0.5 border border-gray-200/80 dark:border-slate-700/80 z-10 grid grid-flow-col auto-cols-max items-center gap-0.5"
                      >
                        {onOpenSubtask && (
                          <button
                            type="button"
                            onClick={() => onOpenSubtask(st)}
                            className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded transition-colors"
                            title={lang === 'en' ? 'View details' : 'Xem chi tiết'}
                          >
                            <Eye size={13} />
                          </button>
                        )}
                        {canManage(c) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSubtask(st.id)}
                            className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors"
                            title={lang === 'en' ? 'Delete task' : 'Xóa task'}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Cột 2: OWNER / PIC */}
                    <td className="p-3 overflow-hidden text-center">
                      <div className="grid place-content-center">
                        <div className="grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 mx-auto">
                          <Avatar name={st.assignee?.name || t('common.unassigned')} src={st.assignee?.avatar_url} className="w-6 h-6 text-[9px] border-2 border-white dark:border-slate-900 shadow-xs" />
                          <span className="text-xs text-slate-700 dark:text-slate-300 truncate max-w-[110px]">{st.assignee?.name || '—'}</span>
                        </div>
                      </div>
                    </td>

                    {/* Cột 3: DATES */}
                    <td className="p-3 overflow-hidden text-center text-xs text-slate-600 dark:text-slate-300">
                      <div className="grid place-content-center">
                        <div className="grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 mx-auto">
                          <span className="truncate">{st.start_date ? formatDate(st.start_date) : '—'} – {st.due_date ? formatDate(st.due_date) : '—'}</span>
                          {st.due_date && getDueStatusLabel(st.due_date, st.status, lang === 'en')}
                        </div>
                      </div>
                    </td>

                    {/* Cột 4: PRIORITY */}
                    <td className="p-3 overflow-hidden text-center">
                      <div className="grid place-content-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize whitespace-nowrap ${priorityClass(st.priority || 'medium')}`}>
                          {st.priority || 'medium'}
                        </span>
                      </div>
                    </td>

                    {/* Cột 6: STATUS */}
                    <td className="p-3 overflow-hidden text-center" onClick={(e) => e.stopPropagation()}>
                      <div className="grid place-content-center">
                        <QuickStatusDropdown
                          currentStatus={st.status || 'planning'}
                          options={campaignSubtaskStatusOptions}
                          onSelect={(nextStatus) => handleQuickChangeCampaignSubtaskStatus(st.id, nextStatus)}
                        />
                      </div>
                    </td>

                    {/* Cột 7: GHI CHÚ (EntityNoteCell) */}
                    <td className="p-3 overflow-hidden text-center">
                      <EntityNoteCell
                        entityId={st.id}
                        entityType="campaign_subtask"
                        workspaceId={c.workspace_id}
                        canEdit={canManage(c)}
                        alignCenter={true}
                      />
                    </td>
                  </tr>

                  {/* Cấp 3: Danh sách Đầu việc (Checklist Items bên trong Subtask) */}
                  {isSubtaskExpanded && (
                    <>
                      {items.map((item: any) => (
                        <tr
                          key={item.id}
                          onClick={() => onOpenSubtask?.({ ...st, checklist_item_id: item.id })}
                          className="group bg-amber-50/40 dark:bg-[#06101e] hover:bg-amber-50/60 dark:hover:bg-[#0a1e38] border-t border-dotted border-slate-200/80 dark:border-slate-800/80 transition-colors cursor-pointer"
                        >
                          {/* Cột 1: Title đầu việc thụt lề sâu pl-20, dây nối left-6 & left-14 */}
                          <td className="py-2 px-4 relative overflow-hidden">
                            <div className="relative pl-16 grid grid-flow-col auto-cols-max items-center gap-2 overflow-hidden before:content-[''] before:absolute before:left-10 before:-top-2 before:-bottom-2 before:w-px before:bg-amber-300/70 dark:before:bg-slate-700/80 after:content-[''] after:absolute after:left-10 after:top-1/2 after:w-4 after:h-px after:bg-amber-300/70 dark:after:bg-slate-700/80">
                              {/* Vòng tròn checkmark */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleToggleChecklistItem(st.id, item.id);
                                }}
                                className={`w-4 h-4 rounded-full border transition-all grid place-items-center cursor-pointer shrink-0 ${
                                  item.completed
                                    ? 'bg-emerald-500 border-emerald-500 text-white shadow-2xs'
                                    : 'border-slate-300 dark:border-slate-600 hover:border-emerald-500 bg-white dark:bg-transparent'
                                }`}
                                title={item.completed ? (lang === 'en' ? 'Completed' : 'Hoàn thành') : (lang === 'en' ? 'Todo' : 'Cần làm')}
                              >
                                {item.completed && <Check size={10} strokeWidth={3} className="text-white" />}
                              </button>

                              {editingItemId === item.id ? (
                                <input
                                  type="text"
                                  value={editingItemTitle}
                                  onChange={(e) => setEditingItemTitle(e.target.value)}
                                  onBlur={() => void handleSaveEditChecklistItem(st.id, item.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void handleSaveEditChecklistItem(st.id, item.id);
                                    if (e.key === 'Escape') setEditingItemId(null);
                                  }}
                                  autoFocus
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-2 py-0.5 text-xs rounded border border-amber-400 bg-white dark:bg-[#0a192f] text-slate-900 dark:text-white outline-none"
                                />
                              ) : (
                                <>
                                  <span className={`text-xs truncate ${item.completed ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-200 font-medium'}`}>
                                    {item.title}
                                  </span>
                                  {Boolean(item.quantity) && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded-[4px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                                      SL: {item.quantity}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingItemId(item.id);
                                      setEditingItemTitle(item.title);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition-opacity cursor-pointer shrink-0"
                                    title={lang === 'en' ? 'Quick edit' : 'Chỉnh sửa nhanh'}
                                  >
                                    <Pencil size={11} />
                                  </button>
                                </>
                              )}
                            </div>

                            {/* Hover delete button on Title cell */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteChecklistItem(st.id, item.id);
                              }}
                              className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-opacity cursor-pointer"
                              title={lang === 'en' ? 'Delete subtask' : 'Xóa subtask'}
                            >
                              <Trash2 size={12} />
                            </button>
                          </td>

                          {/* Cột 2: OWNER / PIC (Quick Edit) */}
                          <td className="py-2 px-4 overflow-hidden text-center" onClick={(e) => e.stopPropagation()}>
                            <div className="grid place-content-center">
                              {canManage(c) && quickEditChecklistItem?.itemId === item.id && quickEditChecklistItem?.field === 'pic' ? (
                                <select
                                  autoFocus
                                  value={String(item.assignee_id || '')}
                                  onBlur={() => setQuickEditChecklistItem(null)}
                                  onChange={(e) => {
                                    const picked = (people || []).find((p: any) => String(p.id) === e.target.value);
                                    void handleQuickUpdateChecklistItem(
                                      st.id,
                                      item.id,
                                      picked
                                        ? { assignee_id: picked.id, assignee_name: picked.name, assignee_avatar: picked.avatar_url || null }
                                        : { assignee_id: null, assignee_name: null, assignee_avatar: null },
                                      lang === 'en' ? 'PIC updated' : 'Đã cập nhật người phụ trách'
                                    );
                                  }}
                                  className="px-2 py-0.5 text-[11px] rounded-[6px] border border-amber-400 bg-white dark:bg-[#0a192f] text-slate-900 dark:text-white outline-none max-w-[140px]"
                                >
                                  <option value="">{lang === 'en' ? '-- Unassigned --' : '-- Chưa giao --'}</option>
                                  {(people || []).map((p: any) => (
                                    <option key={p.id} value={String(p.id)}>{p.name}</option>
                                  ))}
                                </select>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canManage(c)}
                                  onClick={() => canManage(c) && setQuickEditChecklistItem({ subtaskId: st.id, itemId: item.id, field: 'pic' })}
                                  title={canManage(c) ? (lang === 'en' ? 'Click to change PIC' : 'Bấm để đổi người phụ trách') : undefined}
                                  className={`grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 mx-auto rounded-[6px] px-1.5 py-0.5 ${canManage(c) ? 'cursor-pointer hover:bg-amber-100/60 dark:hover:bg-slate-800/80 transition-colors' : 'cursor-default'}`}
                                >
                                  <Avatar
                                    name={item.assignee_name || item.created_by_name || 'ADMIN'}
                                    src={item.assignee_avatar || item.created_by_avatar || (people || []).find((p: any) => p.id === (item.assignee_id || item.created_by) || p.name === (item.assignee_name || item.created_by_name))?.avatar_url}
                                    className="w-5 h-5 text-[8.5px] border border-white dark:border-slate-900 shadow-2xs"
                                  />
                                  <span className="text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[110px]">
                                    {item.assignee_name || item.created_by_name || 'ADMIN'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Cột 3: DATES (Quick Edit) */}
                          <td className="py-2 px-4 overflow-hidden text-center text-[11px] text-slate-500 dark:text-slate-400" onClick={(e) => e.stopPropagation()}>
                            <div className="grid place-content-center">
                              <div className="tw-calendar-picker relative grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 mx-auto">
                                <input
                                  type="text"
                                  id={`camp-chk-due-${item.id}`}
                                  readOnly
                                  disabled={!canManage(c)}
                                  value={item.due_date ? formatDate(item.due_date) : (item.created_at ? formatDate(item.created_at) : '—')}
                                  onClick={(e) => {
                                    if (!canManage(c)) return;
                                    e.stopPropagation();
                                    (window as any).openCalendar?.({ displayId: `camp-chk-due-${item.id}`, mode: 'single' }, e);
                                  }}
                                  onChange={(e) => {
                                    const iso = toIsoDate(e.target.value);
                                    if (iso) {
                                      void handleQuickUpdateChecklistItem(st.id, item.id, { due_date: iso }, lang === 'en' ? 'Due date updated' : 'Đã cập nhật hạn chót');
                                    }
                                  }}
                                  title={canManage(c) ? (lang === 'en' ? 'Click to change due date' : 'Bấm để đổi hạn chót') : undefined}
                                  className={`w-[78px] bg-transparent text-center text-[11px] text-slate-600 dark:text-slate-300 rounded-[5px] px-1 py-0.5 outline-none ${canManage(c) ? 'cursor-pointer hover:bg-amber-100/60 dark:hover:bg-slate-800/80 hover:text-amber-600 dark:hover:text-amber-300 transition-colors' : 'cursor-default'}`}
                                />
                                {item.due_date && getDueStatusLabel(item.due_date, item.completed ? 'completed' : 'todo', lang === 'en')}
                              </div>
                            </div>
                          </td>

                          {/* Cột 4: PRIORITY (Quick Edit) */}
                          <td className="py-2 px-4 overflow-hidden text-center" onClick={(e) => e.stopPropagation()}>
                            <div className="grid place-content-center">
                              {canManage(c) && quickEditChecklistItem?.itemId === item.id && quickEditChecklistItem?.field === 'priority' ? (
                                <select
                                  autoFocus
                                  value={item.priority || 'medium'}
                                  onBlur={() => setQuickEditChecklistItem(null)}
                                  onChange={(e) => void handleQuickUpdateChecklistItem(st.id, item.id, { priority: e.target.value }, lang === 'en' ? 'Priority updated' : 'Đã cập nhật ưu tiên')}
                                  className="px-2 py-0.5 text-[10px] font-semibold rounded-[6px] border border-amber-400 bg-white dark:bg-[#0a192f] text-slate-900 dark:text-white outline-none"
                                >
                                  <option value="low">Low</option>
                                  <option value="medium">Medium</option>
                                  <option value="high">High</option>
                                  <option value="urgent">Urgent</option>
                                </select>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canManage(c)}
                                  onClick={() => canManage(c) && setQuickEditChecklistItem({ subtaskId: st.id, itemId: item.id, field: 'priority' })}
                                  title={canManage(c) ? (lang === 'en' ? 'Click to change priority' : 'Bấm để đổi ưu tiên') : undefined}
                                  className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-semibold capitalize whitespace-nowrap ${canManage(c) ? 'cursor-pointer hover:ring-2 hover:ring-amber-400/40 transition-all' : 'cursor-default'} ${priorityClass(item.priority || 'medium')}`}
                                >
                                  {item.priority || 'medium'}
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Cột 6: STATUS (Quick Toggle) */}
                          <td className="py-2 px-4 overflow-hidden text-center" onClick={(e) => e.stopPropagation()}>
                            <div className="grid place-content-center">
                              <button
                                type="button"
                                onClick={() => void handleToggleChecklistItem(st.id, item.id)}
                                title={lang === 'en' ? 'Click to toggle status' : 'Bấm để đổi trạng thái'}
                                className={`px-2 py-0.5 rounded-[6px] text-[10px] font-bold cursor-pointer transition-all hover:opacity-85 ${item.completed ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50' : 'bg-slate-100 text-slate-600 dark:bg-[#0a192f] dark:text-slate-300 border border-slate-200 dark:border-slate-700/80'}`}
                              >
                                {item.completed ? (lang === 'en' ? 'Done' : 'Đã xong') : (lang === 'en' ? 'Todo' : 'Cần làm')}
                              </button>
                            </div>
                          </td>

                          {/* Cột 7: GHI CHÚ (EntityNoteCell) */}
                          <td className="py-2 px-4 overflow-hidden text-center">
                            <EntityNoteCell
                              entityId={item.id}
                              entityType="campaign_item"
                              workspaceId={c.workspace_id}
                              canEdit={canManage(c)}
                              alignCenter={true}
                            />
                          </td>
                        </tr>
                      ))}

                      {/* Thanh tạo đầu việc mới */}
                      <tr className="bg-amber-50/20 dark:bg-[#06101e] border-t border-dotted border-slate-200/60 dark:border-slate-800/60">
                        <td colSpan={6} className="py-2 px-4 relative">
                          <div className="relative pl-16 before:content-[''] before:absolute before:left-10 before:-top-2 before:h-[calc(50%+0.5rem)] before:w-px before:bg-amber-300/70 dark:before:bg-slate-700/80 after:content-[''] after:absolute after:left-10 after:top-1/2 after:w-4 after:h-px after:bg-amber-300/70 dark:after:bg-slate-700/80">
                          {creatingItemSubtaskId === st.id ? (
                            <div
                              style={panelOpen ? { maxWidth: `max(320px, calc(100vw - ${detailPanelWidth + 380}px))` } : undefined}
                              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 w-full"
                            >
                              <input
                                type="text"
                                value={newItemTitle}
                                onChange={(e) => setNewItemTitle(e.target.value)}
                                placeholder={lang === 'en' ? 'Subtask title...' : 'Tiêu đề subtask mới...'}
                                className="w-full min-w-0 px-2.5 py-1.5 text-xs rounded-[6px] border border-slate-300/90 dark:border-slate-700 bg-white/70 dark:bg-[#0a192f]/70 text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && newItemTitle.trim() && newItemDue) void handleCreateChecklistItem(st.id);
                                  if (e.key === 'Escape') setCreatingItemSubtaskId(null);
                                }}
                              />
                              <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
                                <div className="tw-calendar-picker relative">
                                  <input
                                    type="text"
                                    id={`inline-camp-chk-due-${st.id}`}
                                    readOnly
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if ((window as any).openCalendar) {
                                        (window as any).openCalendar({ displayId: `inline-camp-chk-due-${st.id}`, mode: 'single' }, e);
                                      }
                                    }}
                                    value={newItemDue}
                                    onChange={(e) => setNewItemDue(e.target.value)}
                                    placeholder="dd/mm/yyyy"
                                    className="w-28 px-2 py-1.5 text-[11px] rounded-[6px] border border-slate-300/90 dark:border-slate-700 bg-white/70 dark:bg-[#0a192f]/70 text-slate-700 dark:text-slate-300 cursor-pointer text-center"
                                  />
                                </div>
                                <select
                                  value={newItemPriority}
                                  onChange={(e) => setNewItemPriority(e.target.value)}
                                  className="px-2 py-1.5 text-[11px] rounded-[6px] border border-slate-300/90 dark:border-slate-700 bg-white/70 dark:bg-[#0a192f]/70 text-slate-700 dark:text-slate-300"
                                >
                                  <option value="low">Low</option>
                                  <option value="medium">Medium</option>
                                  <option value="high">High</option>
                                  <option value="urgent">Urgent</option>
                                </select>
                                <input
                                  type="number"
                                  value={newItemQuantity}
                                  onChange={(e) => setNewItemQuantity(e.target.value)}
                                  placeholder="SL"
                                  className="w-14 px-2 py-1.5 text-[11px] rounded-[6px] border border-slate-300/90 dark:border-slate-700 bg-white/70 dark:bg-[#0a192f]/70 text-slate-700 dark:text-slate-300"
                                  title="Sản lượng"
                                />
                                {Boolean(newItemTitle.trim() && newItemDue) && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCreateChecklistItem(st.id)}
                                    className="px-3 py-1.5 rounded-[6px] bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors shadow-2xs cursor-pointer"
                                  >
                                    {lang === 'en' ? 'Add' : 'Thêm'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCreatingItemSubtaskId(null);
                                    setNewItemTitle('');
                                  }}
                                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setCreatingItemSubtaskId(st.id);
                                setNewItemTitle('');
                                setNewItemDue('');
                                setNewItemPriority('medium');
                                setNewItemQuantity('');
                              }}
                              className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1 rounded-[8px] border border-dashed border-slate-300/80 dark:border-slate-700/80 bg-transparent text-slate-400 dark:text-slate-500 hover:text-amber-600 dark:hover:text-amber-300 hover:border-amber-400 dark:hover:border-amber-500 hover:bg-amber-50/60 dark:hover:bg-amber-950/30 text-[11px] font-semibold transition-all cursor-pointer"
                            >
                              <Plus size={12} />
                              <span>{lang === 'en' ? '+ Add Subtask' : '+ Thêm Subtask'}</span>
                            </button>
                          )}
                          </div>
                        </td>
                      </tr>
                    </>
                  )}
                </React.Fragment>
              );
            })}

            {/* Thanh tạo task mới cho Campaign */}
            <tr className="bg-amber-50/15 dark:bg-[#071325]/50 border-t border-dashed border-amber-200/50 dark:border-slate-800/80">
              <td colSpan={6} className="py-2.5 px-4 relative">
                <div className="pl-7">
                {creatingSubtaskCampaignId === c.id ? (
                  <div
                    style={panelOpen ? { maxWidth: `max(320px, calc(100vw - ${detailPanelWidth + 340}px))` } : undefined}
                    className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto_auto] items-center gap-2 w-full"
                  >
                    <input
                      type="text"
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                      placeholder={lang === 'en' ? 'Task title...' : 'Tiêu đề task mới...'}
                      className="px-2.5 py-1 text-xs rounded-[6px] border border-slate-300 dark:border-slate-700 bg-transparent text-slate-900 dark:text-white focus:outline-none focus:ring-0"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleCreateSubtask(c.id);
                        if (e.key === 'Escape') setCreatingSubtaskCampaignId(null);
                      }}
                    />
                    <select
                      value={newSubtaskPic}
                      onChange={(e) => setNewSubtaskPic(e.target.value)}
                      className="px-2 py-1 text-[11px] rounded-[6px] border border-slate-300 dark:border-slate-700 bg-transparent text-slate-700 dark:text-slate-300"
                    >
                      <option value="">{lang === 'en' ? '-- Select PIC --' : '-- Chọn PIC --'}</option>
                      {(people || []).map((p: any) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <div className="tw-calendar-picker relative">
                      <input
                        type="text"
                        id={`inline-camp-st-due-${c.id}`}
                        readOnly
                        onClick={(e) => {
                          e.stopPropagation();
                          if ((window as any).openCalendar) {
                            (window as any).openCalendar({ displayId: `inline-camp-st-due-${c.id}`, mode: 'single' }, e);
                          }
                        }}
                        value={newSubtaskDue}
                        onChange={(e) => setNewSubtaskDue(e.target.value)}
                        placeholder="dd/mm/yyyy"
                        className="w-28 px-2 py-1 text-[11px] rounded-[6px] border border-slate-300 dark:border-slate-700 bg-transparent text-slate-700 dark:text-slate-300 cursor-pointer text-center"
                      />
                    </div>
                    <select
                      value={newSubtaskPriority}
                      onChange={(e) => setNewSubtaskPriority(e.target.value)}
                      className="px-2 py-1 text-[11px] rounded-[6px] border border-slate-300 dark:border-slate-700 bg-transparent text-slate-700 dark:text-slate-300"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleCreateSubtask(c.id)}
                      className="px-3 py-1 rounded-[6px] bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors shadow-2xs cursor-pointer"
                    >
                      {lang === 'en' ? 'Save Task' : 'Lưu Task'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingSubtaskCampaignId(null);
                        setNewSubtaskTitle('');
                      }}
                      className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingSubtaskCampaignId(c.id);
                      setNewSubtaskTitle('');
                      setNewSubtaskPic('');
                      setNewSubtaskDue('');
                      setNewSubtaskPriority('medium');
                    }}
                    className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] border border-dashed border-slate-300/80 dark:border-slate-700/80 bg-transparent text-slate-400 dark:text-slate-500 hover:text-amber-600 dark:hover:text-amber-300 hover:border-amber-400 dark:hover:border-amber-500 hover:bg-amber-50/60 dark:hover:bg-amber-950/30 text-xs font-semibold transition-all cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>{lang === 'en' ? '+ Add Task' : '+ Thêm Task'}</span>
                  </button>
                )}
              </div>
              </td>
            </tr>
          </>
        )}
      </React.Fragment>
    );
  })}
</tbody>
        </table>
        {!visibleCampaigns.length && (
          <p className="p-8 text-center text-sm text-gray-400">
            {campaigns.length > 0 ? (lang === 'en' ? 'No campaigns match current filters.' : 'Không có chiến dịch phù hợp bộ lọc.') : t('projects.noCampaigns')}
          </p>
        )}
      </div></>}
    {(() => {
      if (!quickEditCell) return null;
      const camp = campaigns.find((item) => String(item.id) === quickEditCell.id);
      if (!camp) return null;
      const closePopover = () => setQuickEditCell(null);
      const applyCampaignPatch = async (patch: Record<string, unknown>, successMsg: string) => {
        const { data: updatedRow, error } = await supabase.from('campaigns').update(patch).eq('id', camp.id).select('id').single();
        if (error || !updatedRow) {
          toast.error(lang === 'en' ? 'Failed to update campaign' : 'Lỗi cập nhật chiến dịch');
          return;
        }
        setCampaigns((items) => items.map((item) => (String(item.id) === String(camp.id) ? { ...item, ...patch } : item)));
        window.dispatchEvent(new Event('campaigns:changed'));
        toast.success(successMsg);
      };

      if (quickEditCell.field === 'priority') {
        return (
          <InlinePriorityPopover
            key={`${quickEditCell.id}-${quickEditCell.field}`}
            anchorRef={quickEditAnchorRef}
            value={campaignPriority(camp)}
            onSelect={async (nextPriority) => {
              setCachedCampaignPriority(camp.id, nextPriority);
              setCampaigns((items) => items.map((item) => (String(item.id) === String(camp.id) ? { ...item, priority: nextPriority } : item)));
              window.dispatchEvent(new Event('campaigns:changed'));
              toast.success(lang === 'en' ? 'Priority updated' : 'Đã cập nhật mức ưu tiên');
            }}
            onClose={closePopover}
          />
        );
      }
      if (quickEditCell.field === 'dates') {
        return (
          <InlineDatePopover
            key={`${quickEditCell.id}-${quickEditCell.field}`}
            anchorRef={quickEditAnchorRef}
            startDate={camp.start_date}
            endDate={camp.end_date}
            mode="range"
            onSave={(nextStart, nextEnd) =>
              applyCampaignPatch(
                { start_date: nextStart || null, end_date: nextEnd || null },
                lang === 'en' ? 'Dates updated' : 'Đã cập nhật thời gian'
              )
            }
            onClose={closePopover}
          />
        );
      }
      if (quickEditCell.field === 'owner') {
        const cTrack = (workflowTracks || []).find((tr: any) => tr.entity_type === 'campaign' && String(tr.entity_id).trim() === String(camp.id).trim());
        const existingPicIds = Array.from(new Set([
          ...(camp.lead_id ? [String(camp.lead_id)] : []),
          ...((cTrack?.pics || []).map((p: any) => String(p.id))),
        ]));
        const existingSubIds = Array.from(new Set(
          (cTrack?.sub_pics || []).map((sp: any) => String(sp.id)).filter(id => !existingPicIds.includes(id))
        ));
        return (
          <InlinePeoplePopover
            key={`${quickEditCell.id}-${quickEditCell.field}`}
            anchorRef={quickEditAnchorRef}
            title={t('common.owner')}
            multiple
            showPrimarySubRoles
            entityKind="campaign"
            people={workAssignmentPeople(profile, people, camp.department_id).map((person: any) => ({
              id: person.id,
              name: person.name,
              avatar_url: person.avatar_url,
              departmentName: person.departments?.name,
            }))}
            selectedIds={existingPicIds}
            subSelectedIds={existingSubIds}
            onSave={() => {}}
            onSaveRoles={async (picIds, subIds) => {
              const { error } = await saveParentPicAndSubRoles('campaign', String(camp.id), picIds, subIds);
              if (error) {
                toast.error(lang === 'en' ? 'Failed to update PIC / Sub-PIC' : 'Lỗi cập nhật PIC / Sub-PIC');
                return;
              }
              const nextLeadId = picIds[0] ? Number(picIds[0]) : null;
              const nextLeadObj = people.find((person: any) => String(person.id) === String(nextLeadId)) || null;
              setCampaigns((items) => items.map((item) => (String(item.id) === String(camp.id) ? { ...item, lead_id: nextLeadId, lead: nextLeadObj } : item)));
              window.dispatchEvent(new Event('campaigns:changed'));
              toast.success(lang === 'en' ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC');
            }}
            onClose={closePopover}
          />
        );
      }
      return null;
    })()}
    <ConfirmDeleteModal isOpen={!!campaignToDelete} title="Xóa Chiến dịch" message={`Bạn có chắc muốn xóa "${campaignToDelete?.name}"? Tất cả subtask thuộc chiến dịch này cũng sẽ bị xóa.`} anchorEl={confirmAnchor?.el} anchorRect={confirmAnchor?.rect} onConfirm={executeRemove} onCancel={() => { setCampaignToDelete(null); setConfirmAnchor(null); }} />
    <ConfirmHideModal isOpen={!!campaignToHide} title="Ẩn Chiến dịch" message={`Bạn có chắc muốn ẩn chiến dịch "${campaignToHide?.name}"? Chiến dịch sẽ được đưa vào lưu trữ và có thể khôi phục sau.`} anchorEl={confirmAnchor?.el} anchorRect={confirmAnchor?.rect} onConfirm={executeHide} onCancel={() => { setCampaignToHide(null); setConfirmAnchor(null); }} />
    </section>
  );
};
