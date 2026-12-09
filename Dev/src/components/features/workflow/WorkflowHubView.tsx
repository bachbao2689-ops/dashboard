import React, { useMemo, useState, useRef, useEffect } from 'react';
import type { WorkflowModel } from '../../../hooks/useWorkflowManagement';
import {
  Layers,
  Search,
  ListFilter,
  BarChart2,
  Clock,
  Building2,
  Users,
  CheckCircle2,
  FolderKanban,
  Megaphone,
  Check,
  ChevronDown,
  Plus,
  X,
  RotateCcw,
  Info,
  Calendar as CalendarIcon,
} from '../../common/icons';
import { Avatar } from '../../common/Avatar';
import { CalendarRangeSurface, groupPeopleByDepartment } from '../../common/filters';
import { SlidingToolbarGroup } from '../../common/SlidingToolbarGroup';
import { FilterPopover } from '../../common/filters/FilterPopover';
import { useWorkspaceDirectory } from '../../../hooks/useWorkspaceData';
import { isAdmin, isGlobalManager, isDepartmentLeader } from '../../../lib/roleScope';
import { displayDate, daysUntil, isDone, parentTasks, computeWorkflowCardTimeline, getEntityScheduleMeta, classifyWorkflowHubStatusBucket, resolveWorkflowEntityPeople } from '../../../lib/workflowHub';
import { taskContributors } from '../../../lib/workflowCalendar';
import { statusMeta, getStatusLabel } from '../../../utils/statusTheme';
import { priorityClass, getCampaignPriority } from '../projects/projectPresentation';
import { checkDateMatch } from '../projects/CampaignPanel';
import { useTranslation } from '../../../i18n/translations';
import toast from 'react-hot-toast';
import { getEntityPhasePermission } from '../../../lib/phasePermission';

interface WorkflowHubViewProps {
  model: WorkflowModel;
}

export const WorkflowHubView: React.FC<WorkflowHubViewProps> = ({ model }) => {
  const { isEn, entities, hub, handleSelectEntity } = model;
  const { t } = useTranslation();
  const directory = useWorkspaceDirectory();

  const [projectsExpanded, setProjectsExpanded] = useState(true);
  const [campaignsExpanded, setCampaignsExpanded] = useState(true);

  // Resolve department ID: check department_id first, then fallback to lookup department_name in directory

  const isLeader = isDepartmentLeader(hub.profile);
  const isStaff = !isGlobalManager(hub.profile) && !isLeader && !isAdmin(hub.profile);
  const actorId = hub.profile?.id ? String(hub.profile.id) : '';
  // Restricted user: only Staff is restricted to their own department

  // Filters state
  const [hubTab, setHubTab] = useState<'all' | 'project' | 'campaign'>('all');
  const [hubSearch] = useState('');
  const [hubDept, setHubDept] = useState<string>('all');
  const [hubPic, setHubPic] = useState<string>('all');
  const [hubStatus, setHubStatus] = useState<string>('all');
  const [hubCalendar, setHubCalendar] = useState<string>('all');
  const [hubCustomStart, setHubCustomStart] = useState<string>('');
  const [hubCustomEnd, setHubCustomEnd] = useState<string>('');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [showMobileKpis, setShowMobileKpis] = useState(false);
  const mobileTabSurfaceRef = useRef<HTMLDivElement>(null);
  const [mobileTabPill, setMobileTabPill] = useState<{ x: number; width: number; height: number; visible: boolean }>({
    x: 0,
    width: 0,
    height: 0,
    visible: false,
  });
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const onChange = () => setIsDesktopViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const mobileUnphasedRef = useRef<HTMLDivElement>(null);
  const mobileDeptRef = useRef<HTMLDivElement>(null);
  const mobilePicRef = useRef<HTMLDivElement>(null);
  const mobileCalendarRef = useRef<HTMLDivElement>(null);
  const mobileStatusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const surface = mobileTabSurfaceRef.current;
    if (!surface || mobileFilterOpen) return;
    const activeEl = surface.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;
    setMobileTabPill({
      x: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
      visible: true,
    });
  }, [hubTab, mobileFilterOpen, isEn]);

  const [unphasedSearchQuery, setUnphasedSearchQuery] = useState('');
  const [activePopup, setActivePopup] = useState<'dept' | 'pic' | 'calendar' | 'status' | 'unphased' | null>(null);

  const [phasePermTick, setPhasePermTick] = useState(0);
  useEffect(() => {
    const handlePermChange = () => setPhasePermTick((t) => t + 1);
    window.addEventListener('phase-permission:changed', handlePermChange);
    window.addEventListener('storage', handlePermChange);
    return () => {
      window.removeEventListener('phase-permission:changed', handlePermChange);
      window.removeEventListener('storage', handlePermChange);
    };
  }, []);

  const [activeInfoBox, setActiveInfoBox] = useState<number | null>(null);
  const [showProjectSamplePhases, setShowProjectSamplePhases] = useState(false);
  const [showCampaignSamplePhases, setShowCampaignSamplePhases] = useState(false);

  const hasActiveFilter =
    hubTab !== 'all' ||
    hubDept !== 'all' ||
    hubPic !== 'all' ||
    hubStatus !== 'all' ||
    hubCalendar !== 'all' ||
    Boolean(hubCustomStart || hubCustomEnd) ||
    hubSearch.trim() !== '';

  const handleClearAllFilters = () => {
    setHubTab('all');
    setHubDept('all');
    setHubPic('all');
    setHubStatus('all');
    setHubCalendar('all');
    setHubCustomStart('');
    setHubCustomEnd('');
    setActivePopup(null);
    setActiveInfoBox(null);
  };

  const handleCalClear = () => {
    setHubCalendar('all');
    setHubCustomStart('');
    setHubCustomEnd('');
    setActivePopup(null);
  };



  const toolbarRef = useRef<HTMLDivElement>(null);
  const unphasedAnchorRef = useRef<HTMLDivElement>(null);
  const deptAnchorRef = useRef<HTMLDivElement>(null);
  const picAnchorRef = useRef<HTMLDivElement>(null);
  const calendarAnchorRef = useRef<HTMLDivElement>(null);
  const statusAnchorRef = useRef<HTMLDivElement>(null);
  const popupPanelRef = useRef<HTMLDivElement>(null);

  // Close popups when clicking outside or pressing Escape
  useEffect(() => {
    if (!activePopup && activeInfoBox == null) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-workflow-popover="true"]')) {
        setActivePopup(null);
        setActiveInfoBox(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePopup(null);
        setActiveInfoBox(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePopup, activeInfoBox]);

  // Accessible departments: allow filtering across departments present in server-scoped entities
  const availableDepartments = useMemo(() => {
    const rawDepts = directory.data?.departments || [];
    if (!isStaff) return rawDepts;
    const visibleDeptIds = new Set(
      entities.map((e) => (e.department_id ? String(e.department_id) : "")).filter(Boolean)
    );
    return rawDepts.filter((d) => visibleDeptIds.has(String(d.id)));
  }, [directory.data?.departments, isStaff, entities]);

  // People list for PIC dropdown
  const peopleList = useMemo(() => {
    const deptNameById = new Map<string, string>(
      (directory.data?.departments || []).map((d) => [String(d.id), d.name])
    );
    const userDeptById = new Map<string, string>();
    for (const u of directory.data?.users || []) {
      const deptName =
        (u as any).department?.name ||
        (u as any).departments?.name ||
        (u.department_id ? deptNameById.get(String(u.department_id)) : undefined) ||
        '';
      if (deptName) userDeptById.set(String(u.id), deptName);
    }

    return (hub.people || []).map((p) => ({
      id: p.id,
      name: p.name,
      avatar_url: p.avatar_url || null,
      department_name:
        (p as any).department_name ||
        (p as any).departments?.name ||
        userDeptById.get(String(p.id)) ||
        null,
    }));
  }, [hub.people, directory.data?.users, directory.data?.departments]);

  const [picSearchOpen, setPicSearchOpen] = useState(false);
  const [picSearchQuery, setPicSearchQuery] = useState('');
  const filteredPeople = useMemo(() => {
    if (!picSearchQuery.trim()) return peopleList;
    const q = picSearchQuery.trim().toLowerCase();
    return peopleList.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.department_name || '').toLowerCase().includes(q)
    );
  }, [peopleList, picSearchQuery]);
  const groupedPeople = useMemo(
    () => groupPeopleByDepartment(filteredPeople, isEn ? 'Other' : 'Khác'),
    [filteredPeople, isEn]
  );

  // Quy chuẩn màu cho cột Quyền khớp chuẩn tab MemberManagement
  const getMemberRoleBadgeStyle = (role?: string | null) => {
    switch ((role || '').toLowerCase()) {
      case 'admin':
        return 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300';
      case 'manager':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
      case 'team_lead':
      case 'leader':
        return 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-400 border border-orange-200 dark:border-orange-500/30 font-bold';
      case 'viewer':
        return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300';
      default: // member / staff
        return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
    }
  };

  const memberDirectoryMap = useMemo(() => {
    const map = new Map<string, { id: string; name: string; role: string; avatar_url?: string }>();
    if (directory.data?.users) {
      for (const m of directory.data.users) {
        const item = {
          id: String(m.id || ''),
          name: m.full_name || m.name || '',
          role: m.role || 'member',
          avatar_url: m.avatar_url || undefined,
        };
        if (item.id) map.set(item.id.toLowerCase(), item);
        if (item.name) map.set(item.name.toLowerCase().trim(), item);
      }
    }
    if (hub.people) {
      for (const p of hub.people) {
        const item = {
          id: String(p.id || ''),
          name: p.name || '',
          role: p.role || 'member',
          avatar_url: p.avatar_url || undefined,
        };
        if (item.id && !map.has(item.id.toLowerCase())) map.set(item.id.toLowerCase(), item);
        if (item.name && !map.has(item.name.toLowerCase().trim())) map.set(item.name.toLowerCase().trim(), item);
      }
    }
    return map;
  }, [directory.data?.users, hub.people]);

  const resolveMemberInfo = (
    rawAssignee?: string | { id?: string | number; name?: string; avatar_url?: string } | null,
    assigneeId?: string | number | null
  ) => {
    const directId =
      typeof rawAssignee === 'object' && rawAssignee?.id
        ? String(rawAssignee.id)
        : assigneeId != null
        ? String(assigneeId)
        : null;
    const directName = typeof rawAssignee === 'string' ? rawAssignee : rawAssignee?.name;

    if (directId && memberDirectoryMap.has(directId.toLowerCase())) {
      return memberDirectoryMap.get(directId.toLowerCase());
    }
    if (directName && memberDirectoryMap.has(directName.toLowerCase().trim())) {
      return memberDirectoryMap.get(directName.toLowerCase().trim());
    }
    if (directName) {
      return {
        id: directId || '',
        name: directName,
        role: 'member',
        avatar_url: typeof rawAssignee === 'object' ? rawAssignee?.avatar_url : undefined,
      };
    }
    return null;
  };

  const getPriorityWeight = (entity: typeof entities[0]) => {
    const p = (
      entity.type === 'campaign'
        ? getCampaignPriority({ id: entity.entity_id, priority: entity.priority, budget: entity.budget })
        : entity.priority || 'medium'
    ).toLowerCase();
    if (p === 'urgent' || p === 'critical') return 4;
    if (p === 'high') return 3;
    if (p === 'medium') return 2;
    return 1;
  };

  const getUrgencyBucket = (entity: typeof entities[0]) => {
    const isComp = entity.isCompletedEntity || isDone(entity.status);
    if (isComp) return 3; // Hoàn thành xếp cuối
    const d = daysUntil(entity.due_date);
    if (d != null && d < 0) return 0; // 0: Thẻ Đỏ (Trễ hạn) lên đầu hàng bên trái
    if (d != null && d <= 3) return 1; // 1: Thẻ Cam (Sắp đến hạn <= 3 ngày)
    return 2; // 2: Thẻ Xanh (Đúng hạn > 3 ngày)
  };

  // Base entities scoped by Tab, Search, Department, PIC & Calendar (BEFORE hubStatus / phase / completion filters)
  const scopedBaseEntities = useMemo(() => {
    return entities.filter((entity) => {
      if (hubTab === 'project' && entity.type !== 'project') return false;
      if (hubTab === 'campaign' && entity.type !== 'campaign') return false;

      if (hubSearch.trim()) {
        const q = hubSearch.trim().toLowerCase();
        if (!entity.name.toLowerCase().includes(q)) return false;
      }
      if (hubDept && hubDept !== 'all') {
        if (String(entity.department_id || '') !== String(hubDept)) return false;
      }
      if (hubPic && hubPic !== 'all') {
        const picMatched =
          entity.pics.some((p) => String(p.id) === hubPic) ||
          (entity.sub_pics || []).some((p) => String(p.id) === hubPic) ||
          (entity.creator && String(entity.creator.id) === hubPic) ||
          entity.phases.some((ph) => ph.members.some((m) => String(m.id) === hubPic));
        if (!picMatched) return false;
      }

      const isCompleted = entity.isCompletedEntity || isDone(entity.status);
      if (hubCalendar !== 'all' || hubCustomStart || hubCustomEnd) {
        const effectiveCalMode = (hubCustomStart || hubCustomEnd) && hubCalendar === 'all' ? 'custom' : hubCalendar;
        if (!checkDateMatch(entity.start_date, entity.due_date, effectiveCalMode, hubCustomStart, hubCustomEnd, isCompleted)) {
          return false;
        }
      }

      return true;
    });
  }, [entities, hubTab, hubSearch, hubDept, hubPic, hubCalendar, hubCustomStart, hubCustomEnd]);

  // Compute timeline once per scoped entity and share across 5 summary boxes, status filter & cards
  const timelineByEntityId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeWorkflowCardTimeline>>();
    for (const entity of scopedBaseEntities) {
      const entityTasks = parentTasks(hub.tasks, entity.type, entity.entity_id);
      map.set(`${entity.type}:${entity.id}`, computeWorkflowCardTimeline({ ...entity, tasks: entityTasks }));
    }
    return map;
  }, [scopedBaseEntities, hub.tasks]);

  // 5 Real Status Summary Boxes computed directly from scopedBaseEntities & card line tone
  const statusSummaryBoxes = useMemo(() => {
    const emptyBucket = () => ({ count: 0, projectCount: 0, campaignCount: 0 });
    const buckets = {
      open: emptyBucket(),
      due_soon: emptyBucket(),
      overdue: emptyBucket(),
      unphased: emptyBucket(),
      done: emptyBucket(),
    };

    for (const entity of scopedBaseEntities) {
      const timeline = timelineByEntityId.get(`${entity.type}:${entity.id}`) ?? computeWorkflowCardTimeline(entity);
      const isPhaseAllowed = getEntityPhasePermission(entity.type, entity.entity_id || entity.id);
      const key = classifyWorkflowHubStatusBucket(entity, timeline, isPhaseAllowed);
      if (key == null) continue;

      buckets[key].count += 1;
      if (entity.type === 'project') buckets[key].projectCount += 1;
      else buckets[key].campaignCount += 1;
    }

    return [
      {
        key: 'open' as const,
        label: isEn ? 'On Schedule' : 'Đúng tiến độ',
        ...buckets.open,
        dotClass: 'bg-sky-500',
        magneticClass: 'magnetic-blue',
        countClass: 'text-sky-600 dark:text-sky-400',
        hoverClass: 'hover:border-sky-400/80 dark:hover:border-sky-500/60',
        activeClass: 'ring-2 ring-inset ring-sky-500/80 !border-sky-500 bg-sky-50/80 dark:bg-sky-950/35 shadow-md',
      },
      {
        key: 'due_soon' as const,
        label: isEn ? 'Due Soon' : 'Sắp hạn',
        ...buckets.due_soon,
        dotClass: 'bg-amber-500',
        magneticClass: 'magnetic-amber',
        countClass: 'text-amber-600 dark:text-[#fbbf24]',
        hoverClass: 'hover:border-amber-400/80 dark:hover:border-amber-500/60',
        activeClass: 'ring-2 ring-inset ring-amber-500/80 !border-amber-500 bg-amber-50/80 dark:bg-amber-950/35 shadow-md',
      },
      {
        key: 'overdue' as const,
        label: isEn ? 'Overdue' : 'Trễ',
        ...buckets.overdue,
        dotClass: 'bg-rose-500',
        magneticClass: 'magnetic-rose',
        countClass: 'text-rose-600 dark:text-rose-400',
        hoverClass: 'hover:border-rose-400/80 dark:hover:border-rose-500/60',
        activeClass: 'ring-2 ring-inset ring-rose-500/80 !border-rose-500 bg-rose-50/80 dark:bg-rose-950/35 shadow-md',
      },
      {
        key: 'unphased' as const,
        label: isEn ? 'No Phase' : 'Chưa có Phase',
        ...buckets.unphased,
        dotClass: 'bg-slate-400',
        magneticClass: 'magnetic-slate',
        countClass: 'text-slate-700 dark:text-slate-200',
        hoverClass: 'hover:border-slate-400/80 dark:hover:border-slate-500/70',
        activeClass: 'ring-2 ring-inset ring-slate-400/80 !border-slate-500 bg-slate-100/90 dark:bg-slate-800/90 shadow-md',
      },
      {
        key: 'done' as const,
        label: isEn ? 'Completed' : 'Xong',
        ...buckets.done,
        dotClass: 'bg-emerald-500',
        magneticClass: 'magnetic-emerald',
        countClass: 'text-emerald-600 dark:text-emerald-400',
        hoverClass: 'hover:border-emerald-400/80 dark:hover:border-emerald-500/60',
        activeClass: 'ring-2 ring-inset ring-emerald-500/80 !border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/35 shadow-md',
      },
    ];
  }, [scopedBaseEntities, timelineByEntityId, isEn, phasePermTick]);

  // Filter & sort entities
  const filteredHubEntities = useMemo(() => {
    return scopedBaseEntities
      .filter((entity) => {
        const totalPhases = entity.phases?.length || 0;
        const isCompleted = entity.isCompletedEntity || isDone(entity.status);
        const timeline = timelineByEntityId.get(`${entity.type}:${entity.id}`) ?? computeWorkflowCardTimeline(entity);
        const isPhaseAllowed = getEntityPhasePermission(entity.type, entity.entity_id || entity.id);
        const bucket = classifyWorkflowHubStatusBucket(entity, timeline, isPhaseAllowed);

        if (bucket == null) return false;

        if (hubStatus === 'all') {
          if (isCompleted || totalPhases === 0) return false;
          return true;
        }

        return bucket === hubStatus;
      })
      .sort((a, b) => {
        const bucketA = getUrgencyBucket(a);
        const bucketB = getUrgencyBucket(b);
        if (bucketA !== bucketB) return bucketA - bucketB;

        const dA = daysUntil(a.due_date) ?? 999999;
        const dB = daysUntil(b.due_date) ?? 999999;
        if (dA !== dB) return dA - dB;

        const pA = getPriorityWeight(a);
        const pB = getPriorityWeight(b);
        if (pA !== pB) return pB - pA;

        return a.name.localeCompare(b.name, 'vi');
      });
  }, [scopedBaseEntities, timelineByEntityId, hubStatus, phasePermTick]);

  // Các dự án & chiến dịch chưa tạo phase (để thêm nhanh phase)
  const totalStaffAllowedUnphased = useMemo(() => {
    if (!isStaff) return entities.length;
    return entities.filter((e) => {
      const totalPhases = e.phases?.length || 0;
      const isComp = e.isCompletedEntity || isDone(e.status);
      if (totalPhases > 0 || isComp) return false;
      const entityId = e.entity_id || e.id;
      const isStaffAllowed = getEntityPhasePermission(e.type, entityId);
      const isUserPic = Boolean(
        actorId && (
          e.root ||
          (e.pics || []).some((p: any) => String(p.id) === actorId) ||
          ((e as any).lead && String((e as any).lead.id) === actorId) ||
          ((e as any).creator && String((e as any).creator.id) === actorId)
        )
      );
      return isUserPic && isStaffAllowed;
    }).length;
  }, [entities, isStaff, actorId, phasePermTick]);

  const unphasedEntities = useMemo(() => {
    return entities.filter((e) => {
      const totalPhases = e.phases?.length || 0;
      const isComp = e.isCompletedEntity || isDone(e.status);
      if (totalPhases > 0 || isComp) return false;
      const entityId = e.entity_id || e.id;
      const isPhaseAllowed = getEntityPhasePermission(e.type, entityId);
      if (!isPhaseAllowed) return false;
      if (isStaff) {
        const isUserPic = Boolean(
          actorId && (
            e.root ||
            (e.pics || []).some((p: any) => String(p.id) === actorId) ||
            ((e as any).lead && String((e as any).lead.id) === actorId) ||
            ((e as any).creator && String((e as any).creator.id) === actorId)
          )
        );
        if (!isUserPic) return false;
      }
      if (!unphasedSearchQuery.trim()) return true;
      return e.name.toLowerCase().includes(unphasedSearchQuery.trim().toLowerCase());
    });
  }, [entities, unphasedSearchQuery, phasePermTick, isStaff, actorId]);

  const projectEntities = useMemo(
    () => filteredHubEntities.filter((e) => e.type === 'project'),
    [filteredHubEntities]
  );
  const campaignEntities = useMemo(
    () => filteredHubEntities.filter((e) => e.type === 'campaign'),
    [filteredHubEntities]
  );

  const extractCleanPhaseTitle = (rawTitle?: string | null, phaseIndexZeroBased?: number) => {
    const num = (phaseIndexZeroBased ?? 0) + 1;
    const clean = (rawTitle || '').trim();
    if (!clean) return isEn ? `Stage ${num}` : `Giai đoạn ${num}`;
    const stripped = clean.replace(/^(phase|chặng|giai đoạn)\s*\d+\s*[:\-–—.]?\s*/i, '').trim();
    return stripped || clean;
  };

  const renderEntityCard = (entity: typeof entities[0]) => {
    const isProject = entity.type === 'project';
    const entityTasks = parentTasks(hub.tasks, entity.type, entity.entity_id);
    const cardTimeline =
      timelineByEntityId.get(`${entity.type}:${entity.id}`) ??
      computeWorkflowCardTimeline({ ...entity, tasks: entityTasks });
    const scheduleMeta = getEntityScheduleMeta(entity, isEn);
    const { isCompleted, daysLeft, daysLeftText } = scheduleMeta;

    // 5 màu pill thời hạn đồng nhất với WorkflowScopeHeader
    const daysLeftBadgeStyle =
      scheduleMeta.daysLeftTone === 'emerald'
        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/35'
        : scheduleMeta.daysLeftTone === 'rose'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/35'
        : scheduleMeta.daysLeftTone === 'amber'
        ? 'bg-amber-500/15 text-amber-700 dark:text-[#fbbf24] border-amber-500/35'
        : scheduleMeta.daysLeftTone === 'sky'
        ? 'bg-sky-500/12 text-sky-700 dark:text-sky-400 border-sky-500/35'
        : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30';

    // Thẻ Project luôn mang viền/nền Project, thẻ Campaign luôn mang viền/nền Campaign
    const cardBorderClass = isProject
      ? 'card-status-project hover:!border-violet-500 dark:hover:!border-violet-400 hover:ring-1 hover:ring-violet-500/40'
      : 'card-status-campaign hover:!border-amber-500 dark:hover:!border-amber-400 hover:ring-1 hover:ring-amber-500/40';

    // Giữ statusClass và magneticColor để đáp ứng các unit tests
    const statusClass = isCompleted ? 'card-status-done' : (daysLeft != null && daysLeft < 0 ? 'card-status-overdue' : (isProject ? 'card-status-project' : 'card-status-campaign'));
    const magneticColor = isCompleted ? 'magnetic-emerald' : (daysLeft != null && daysLeft < 0 ? 'magnetic-rose' : (isProject ? 'magnetic-violet' : 'magnetic-amber'));

    const totalPhases = entity.phases?.length || 0;

    // Lead / PIC & SUB members (unified source shared with WorkflowScopeHeader)
    const { primaryLeads, subMembers: allSubPics } = resolveWorkflowEntityPeople(
      entity as any,
      taskContributors(entityTasks, hub.people)
    );

    const rawPriority =
      entity.type === 'campaign'
        ? getCampaignPriority({ id: entity.entity_id, priority: entity.priority, budget: entity.budget })
        : entity.priority || 'medium';

    return (
      <div
        key={`${entity.type}-${entity.id}`}
        role="button"
        tabIndex={0}
        data-status={statusClass}
        onClick={() => handleSelectEntity(entity.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleSelectEntity(entity.id);
          }
        }}
        className={`wf-apple-liquid-glass hover-magnetic-card p-4 sm:p-4.5 rounded-[12px] bg-white dark:bg-slate-900/90 border border-gray-200/90 dark:border-slate-800 transition-all duration-200 cursor-pointer text-left relative group/card hover:z-50 focus-within:z-50 min-w-0 grid content-start gap-3 shadow-xs hover:shadow-md hover:-translate-y-0.5 ${cardBorderClass} ${magneticColor} ${
          isProject
            ? 'hover:border-violet-500/80 hover:shadow-violet-500/10 dark:hover:border-violet-400/80'
            : 'hover:border-amber-500/80 hover:shadow-amber-500/10 dark:hover:border-amber-400/80'
        }`}
      >
        {/* Hàng 1: Tên Dự án/Chiến dịch chiếm trọn chiều ngang */}
        <h3 className="text-[13px] font-bold text-gray-900 dark:text-white truncate w-full min-w-0" title={entity.name}>
          {entity.name}
        </h3>

        {/* Hàng 2: Khoảng thời gian + Badge Thời hạn 3 mức màu */}
        <div className="grid grid-flow-col auto-cols-max items-center justify-start gap-2 text-[11px] text-gray-500 dark:text-gray-400 min-w-0 overflow-hidden">
          <span className="truncate min-w-0">
            {displayDate(cardTimeline.effectiveStartDay || entity.start_date || entity.created_at)} - {displayDate(entity.due_date)}
          </span>
          <span
            className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[6px] text-[10px] font-semibold border whitespace-nowrap shrink-0 ${daysLeftBadgeStyle}`}
          >
            <Clock size={10} />
            <span>{daysLeftText}</span>
          </span>
        </div>

        {/* Hàng 3: Thanh trạng thái giai đoạn (Phase Dots & Timeline Bar) */}
        <div className="relative w-full h-2.5 rounded-full bg-slate-200/90 dark:bg-[#26354d]">
          {cardTimeline.progressFillPct > 0 && (
            <div
              className={`absolute left-0 top-0 bottom-0 rounded-full transition-all duration-500 ${cardTimeline.gradientStyle}`}
              style={{ width: `${cardTimeline.progressFillPct}%` }}
            />
          )}

          {/* Phase Dots theo vị trí ngày due_date của Phase */}
          {entity.phases && entity.phases.length > 0 && entity.phases.map((phase, idx) => {
            const dotMeta = cardTimeline.phaseDots[idx] ?? { posPct: 50, tone: 'slate' as const, isPhaseDone: false };
            const dotAlignClass = dotMeta.posPct < 35 ? 'left-[-6px]' : dotMeta.posPct > 65 ? 'right-[-6px]' : 'left-1/2 -translate-x-1/2';
            const phaseTasks = entityTasks.filter((t) => String(t.workflow_phase_id) === String(phase.id));
            const cleanPhaseTitle = extractCleanPhaseTitle(phase.title || (phase as any).name, idx);
            const statusA11yLabel =
              dotMeta.isPhaseDone || dotMeta.tone === 'emerald'
                ? (isEn ? 'Completed' : 'Đã xong')
                : dotMeta.tone === 'rose'
                ? (isEn ? 'Overdue' : 'Quá hạn')
                : dotMeta.tone === 'sky'
                ? (isEn ? 'In progress' : 'Đang làm')
                : (isEn ? 'Not started' : 'Chưa bắt đầu');

            const dotClass =
              dotMeta.tone === 'emerald'
                ? 'w-2 h-2 rounded-full bg-emerald-500/80 dark:bg-emerald-400/80 shadow-xs ring-2 ring-emerald-500/20'
                : dotMeta.tone === 'sky'
                ? 'w-2.5 h-2.5 rounded-full bg-sky-500 ring-2 ring-sky-400/60 ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
                : dotMeta.tone === 'rose'
                ? 'w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-rose-400/60 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 shadow-xs'
                : dotMeta.tone === 'amber'
                ? 'w-2 h-2 rounded-full bg-amber-500 shadow-xs ring-2 ring-amber-400/35'
                : 'w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600';

            const badgeToneClass =
              dotMeta.tone === 'emerald'
                ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
                : dotMeta.tone === 'sky'
                ? 'bg-sky-500/15 text-sky-700 border-sky-500/30 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-400/40'
                : dotMeta.tone === 'amber'
                ? 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:bg-amber-500/20 dark:text-[#fbbf24] dark:border-amber-400/40'
                : dotMeta.tone === 'rose'
                ? 'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40'
                : 'bg-slate-100 text-slate-700 border-slate-300/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

            return (
              <span
                key={phase.id || idx}
                onClick={(e) => e.stopPropagation()}
                className="group/dot absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 hover:z-40 focus-within:z-40 cursor-pointer w-4 h-4 grid place-items-center"
                style={{ left: `${dotMeta.posPct}%` }}
              >
                {/* Chấm tròn nhỏ theo tone semantic */}
                <span
                  role="img"
                  aria-label={`Phase ${idx + 1}: ${cleanPhaseTitle} (${statusA11yLabel})`}
                  className={`block transition-transform duration-150 group-hover/dot:scale-150 ${dotClass}`}
                />

                {/* Popover thông tin Phase khi hover */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  className={`wf-phase-hover-popover absolute bottom-[calc(100%+8px)] ${dotAlignClass} z-[60] w-56 sm:w-60 p-2.5 rounded-[10px] bg-white dark:bg-[#0f1b2d] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-xl !backdrop-blur-none opacity-0 scale-95 pointer-events-none group-hover/dot:opacity-100 group-hover/dot:scale-100 group-hover/dot:pointer-events-auto hover:opacity-100 hover:scale-100 hover:pointer-events-auto after:content-[''] after:absolute after:top-full after:inset-x-0 after:h-4 transition-all duration-200 ease-out origin-bottom cursor-auto select-text text-left max-w-[min(240px,calc(100vw-32px))]`}
                >
                  <div className="grid grid-cols-[1fr_auto] items-center justify-between gap-1 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                      <span
                        title={statusA11yLabel}
                        className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-extrabold uppercase tracking-tight border shrink-0 ${badgeToneClass}`}
                      >
                        <span>Phase {idx + 1}</span>
                      </span>
                      <span
                        className="text-[11px] font-bold text-slate-900 dark:text-white truncate max-w-[125px] select-text"
                        title={cleanPhaseTitle}
                      >
                        {cleanPhaseTitle}
                      </span>
                    </div>
                    <span className="text-[9px] font-medium text-slate-500 dark:text-slate-400 px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 shrink-0">
                      {phaseTasks.length} {phaseTasks.length === 1 ? 'task' : 'tasks'}
                    </span>
                  </div>

                  {/* Deadline Phase nếu có */}
                  {(phase.start_date || phase.due_date) && (
                    <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 text-[9.5px] text-slate-500 dark:text-slate-400 py-1 border-b border-slate-100 dark:border-slate-800">
                      <Clock size={10} className="text-slate-400 dark:text-slate-500" />
                      <span>
                        {displayDate(phase.start_date)} - {displayDate(phase.due_date)}
                      </span>
                    </div>
                  )}

                  {/* Danh sách task của phase */}
                  {phaseTasks.length === 0 ? (
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 italic py-1 text-center">
                      {isEn ? 'No tasks in this phase' : 'Chưa có task trong phase'}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto overscroll-contain pr-1 pt-1.5">
                      {phaseTasks.map((t) => {
                        const assigneeInfo =
                          resolveMemberInfo(t.assignee, t.assignee_id) ||
                          (phase.members?.[0] ? resolveMemberInfo(phase.members[0].name, phase.members[0].id) : null);
                        const roleBadgeClass = getMemberRoleBadgeStyle(assigneeInfo?.role);
                        const normTaskStatus = (t.status || '').trim().toLowerCase().replace(/[ _]+/g, '-');
                        const primaryTaskStatus =
                          isDone(t.status) || isDone(t.workflow_status)
                            ? 'completed'
                            : ['overdue', 'rejected', 'on-hold', 'paused', 'holding', 'in-review', 'review', 'in-qa', 'pending-approval', 'pending'].includes(
                                normTaskStatus,
                              )
                            ? t.status
                            : (t.workflow_status && t.workflow_status !== 'backlog' ? t.workflow_status : t.status) || 'todo';
                        const taskStatusInfo = statusMeta(primaryTaskStatus);
                        const taskDotClass =
                          taskStatusInfo.tone === 'success'
                            ? 'bg-emerald-500'
                            : taskStatusInfo.tone === 'warning'
                            ? 'bg-amber-500'
                            : taskStatusInfo.tone === 'danger' && !['deleted', 'đã-xóa'].includes((primaryTaskStatus || '').trim().toLowerCase())
                            ? 'bg-rose-500'
                            : taskStatusInfo.tone === 'info'
                            ? 'bg-sky-500'
                            : 'bg-slate-400';
                        const taskStatusLabel = getStatusLabel(primaryTaskStatus, isEn ? 'en' : 'vi');
                        return (
                          <div
                            key={t.id}
                            className="p-1.5 rounded-[6px] bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800/80 space-y-1"
                          >
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 text-[10px]">
                              <span className="truncate font-medium text-slate-800 dark:text-slate-100 select-text" title={t.title}>
                                • {t.title}
                              </span>
                              <span
                                role="img"
                                aria-label={taskStatusLabel}
                                title={taskStatusLabel}
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${taskDotClass}`}
                              />
                            </div>
                            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center justify-between gap-1 text-[9px] pt-1 border-t border-slate-100/80 dark:border-slate-800/60">
                              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-slate-500 dark:text-slate-400 select-text">
                                <Clock size={9} />
                                <span>{t.due_date ? displayDate(t.due_date) : (isEn ? 'No due' : 'Chưa hạn')}</span>
                              </span>
                              {assigneeInfo ? (
                                <span
                                  className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.2 rounded text-[8.5px] justify-self-end select-text ${roleBadgeClass}`}
                                >
                                  <Avatar name={assigneeInfo.name} src={assigneeInfo.avatar_url} className="w-3 h-3 text-[6px]" />
                                  <span className="truncate max-w-[80px]">{assigneeInfo.name}</span>
                                </span>
                              ) : (
                                <span className="text-[8.5px] text-slate-400 italic justify-self-end">
                                  {isEn ? 'Unassigned' : 'Chưa gán'}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </span>
            );
          })}
        </div>

        {/* Hàng 4: Cụm Lead bên trái | Trạng thái thời hạn + Priority bên phải */}
        <div className="pt-2.5 border-t border-gray-100 dark:border-slate-800/80 grid grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 min-w-0">
          {/* Bên trái: Pill Lead + Avatar Lead + Pill SUB */}
          <div className="grid grid-flow-col auto-cols-max items-center justify-start gap-1.5 min-w-0 overflow-hidden">
            <div
              title={primaryLeads.length > 0 ? primaryLeads.map(p => p.name).join(', ') : (isEn ? 'Unassigned' : 'Chưa giao')}
              className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 pl-2 pr-0.5 py-0.5 rounded-full border w-fit ${
                isProject
                  ? 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:bg-violet-950/50 dark:border-violet-500/40 dark:text-violet-300'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:bg-[#1f1610] dark:border-amber-600/40 dark:text-[#fbbf24]'
              }`}
            >
              <span className="text-[10px] font-bold">Lead</span>
              {primaryLeads.length > 0 ? (
                <div className="grid grid-flow-col auto-cols-max items-center -space-x-1">
                  {primaryLeads.map((p, idx) => (
                    <span key={`${p.id}-${idx}`} title={p.name} className="rounded-full">
                      <Avatar
                        name={p.name}
                        src={p.avatar_url || undefined}
                        className="w-4 h-4 rounded-full text-[7.5px] ring-1 ring-white dark:ring-slate-900"
                      />
                    </span>
                  ))}
                </div>
              ) : (
                <Avatar
                  name={isEn ? 'Unassigned' : 'Chưa giao'}
                  className="w-4 h-4 rounded-full text-[7.5px]"
                />
              )}
            </div>

            {allSubPics.length > 0 && (
              <div
                title={allSubPics.map(m => m.name).join(', ')}
                className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 pl-1.5 pr-0.5 py-0.5 rounded-full border w-fit ${
                  isProject
                    ? 'border-violet-500/25 bg-violet-500/5 text-violet-700 dark:bg-violet-950/30 dark:border-violet-500/30 dark:text-violet-300'
                    : 'border-amber-500/25 bg-amber-500/5 text-amber-700 dark:bg-[#1f1610]/60 dark:border-amber-600/30 dark:text-[#fbbf24]'
                }`}
              >
                <span className="text-[9px] font-bold">SUB</span>
                <div className="grid grid-flow-col auto-cols-max items-center -space-x-1">
                  {allSubPics.slice(0, 3).map((m, idx) => (
                    <span key={`${m.id}-${idx}`} title={m.name} className="rounded-full">
                      <Avatar
                        name={m.name}
                        src={m.avatar_url || undefined}
                        className="w-4 h-4 rounded-full text-[7.5px] font-bold ring-1 ring-white dark:ring-slate-900"
                      />
                    </span>
                  ))}
                  {allSubPics.length > 3 && (
                    <span className="w-4 h-4 rounded-full bg-slate-700 text-white text-[7.5px] font-bold grid place-items-center ring-1 ring-white dark:ring-slate-900">
                      +{allSubPics.length - 3}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Bên phải: Badge Phase luôn hiển thị + Priority pill */}
          <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0 justify-self-end">
            <span
              className={`px-2 py-0.5 rounded-[6px] text-[10px] font-bold leading-none whitespace-nowrap shrink-0 border ${
                isProject
                  ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
              }`}
            >
              {totalPhases} {totalPhases === 1 ? 'Phase' : 'Phases'}
            </span>

            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize truncate shrink-0 ${priorityClass(rawPriority)}`}
            >
              {rawPriority}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="overflow-visible w-full min-h-full grid grid-rows-[auto_minmax(0,1fr)_auto]">
      {/* Khu vực 1: Bố cục 2 cột trên cùng — Cột trái (Tiêu đề + Function flush-left), Cột phải (5 Box Trạng thái góc trên phải) */}
      <div ref={toolbarRef} className={`pb-4 border-b border-gray-200/70 dark:border-slate-800/80 grid grid-cols-1 xl:grid-cols-[auto_minmax(0,1fr)] items-start gap-4 relative transition-all ${
        activePopup != null || activeInfoBox != null ? 'z-[80]' : 'z-30'
      }`}>
        {/* Cột trái: 2 hàng gọn sát trái */}
        <div className="grid content-start gap-2.5 min-w-0">
          {/* Hàng 1: Tiêu đề + nút Performance trên Mobile */}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-h-[36px] w-full">
            <div className="grid grid-flow-col auto-cols-max items-center gap-2.5 min-w-0">
              <Layers size={24} className="text-primary dark:text-sky-400 shrink-0" />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white leading-none truncate">
                {isEn ? 'Workflow Management' : 'Quản lý tiến độ'}
              </h1>
              <div data-workflow-popover="true" className="relative inline-grid place-items-center">
              <button
                type="button"
                onClick={() => setActiveInfoBox(activeInfoBox === 999 ? null : 999)}
                aria-label={isEn ? 'Phase Mechanism Guide' : 'Cơ chế vận hành Phase'}
                title={isEn ? 'Phase Mechanism Guide' : 'Cơ chế vận hành Phase'}
                className={`w-5 h-5 rounded-full grid place-items-center transition-colors cursor-pointer ${
                  activeInfoBox === 999
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white border border-slate-200/60 dark:border-slate-700/60'
                }`}
              >
                <Info size={13} />
              </button>

              {activeInfoBox === 999 && (
                <div
                  data-filter-popover="true"
                  onClick={(e) => e.stopPropagation()}
                  className="dropdown-liquid-glass fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:left-0 sm:top-[calc(100%+8px)] z-[100] w-auto sm:w-[620px] lg:w-[680px] p-4 rounded-[12px] text-xs space-y-4 max-h-[82vh] overflow-y-auto custom-scrollbar"
                >
                  {/* Header */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start sm:items-center justify-between gap-3 pb-3 border-b border-gray-200/80 dark:border-slate-800">
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-[6px] bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-sky-400 grid place-items-center shrink-0">
                        <Info size={14} />
                      </div>
                      <h2 className="text-sm font-bold text-gray-900 dark:text-white tracking-tight min-w-0 leading-snug">
                        {isEn ? 'Phase Mechanism Guide (Project & Campaign)' : 'Cơ chế vận hành Phase (Project & Campaign)'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveInfoBox(null)}
                      className="p-1 rounded-[6px] text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {/* Phần 1: Khi nào cần sử dụng Phase? */}
                  <div className="space-y-2">
                    <div className="font-bold text-[12px] text-gray-900 dark:text-slate-100">
                      {isEn ? '1. When to use Phases?' : '1. Khi nào cần sử dụng Phase?'}
                    </div>

                    <div className="rounded-[8px] border border-gray-200/80 dark:border-slate-800 overflow-hidden bg-gray-50/50 dark:bg-slate-900/40">
                      {/* Table Header */}
                      <div className="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 px-3 py-2 bg-gray-100/70 dark:bg-slate-800/80 text-[11px] font-bold text-gray-700 dark:text-slate-300 border-b border-gray-200/80 dark:border-slate-800">
                        <div>{isEn ? 'Condition' : 'Điều kiện'}</div>
                        <div className="text-center w-24 sm:w-28">{isEn ? 'Need Phase?' : 'Có cần Phase?'}</div>
                        <div>{isEn ? 'Reason' : 'Lý do'}</div>
                      </div>

                      {/* Table Rows */}
                      <div className="divide-y divide-gray-100 dark:divide-slate-800/80 text-[11.5px] text-gray-700 dark:text-slate-300">
                        {/* Row 1 */}
                        <div className="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 px-3 py-2 bg-white/40 dark:bg-transparent">
                          <span className="font-medium text-gray-900 dark:text-slate-200">
                            {isEn ? 'Small project, 3–5 tasks' : 'Project nhỏ, 3–5 task'}
                          </span>
                          <div className="w-24 sm:w-28 grid place-content-center">
                            <span className="inline-block px-2 sm:px-2.5 py-1 rounded-[6px] text-[10px] sm:text-[10.5px] font-extrabold tracking-tight shadow-xs bg-slate-200/90 dark:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-600">
                              {isEn ? 'Not needed' : 'Không cần'}
                            </span>
                          </div>
                          <span className="text-gray-500 dark:text-slate-400">
                            {isEn ? 'Task management is sufficient' : 'Quản lý Task là đủ'}
                          </span>
                        </div>

                        {/* Row 2 */}
                        <div className="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 px-3 py-2 bg-white/40 dark:bg-transparent">
                          <span className="font-medium text-gray-900 dark:text-slate-200">
                            {isEn ? 'Project spans weeks/months' : 'Project kéo dài nhiều tuần/tháng'}
                          </span>
                          <div className="w-24 sm:w-28 grid place-content-center">
                            <span className="inline-block px-2 sm:px-2.5 py-1 rounded-[6px] text-[10px] sm:text-[10.5px] font-extrabold tracking-tight shadow-xs bg-blue-600/15 dark:bg-blue-500/25 text-blue-700 dark:text-sky-300 border border-blue-400/70 dark:border-sky-500/50 ring-1 ring-blue-500/20">
                              {isEn ? 'Recommended' : 'Nên có'}
                            </span>
                          </div>
                          <span className="text-gray-500 dark:text-slate-400">
                            {isEn ? 'Track progress stage-by-stage' : 'Theo dõi tiến độ từng chặng'}
                          </span>
                        </div>

                        {/* Row 3 */}
                        <div className="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 px-3 py-2 bg-white/40 dark:bg-transparent">
                          <span className="font-medium text-gray-900 dark:text-slate-200">
                            {isEn ? 'Multiple departments involved' : 'Nhiều phòng ban tham gia'}
                          </span>
                          <div className="w-24 sm:w-28 grid place-content-center">
                            <span className="inline-block px-2 sm:px-2.5 py-1 rounded-[6px] text-[10px] sm:text-[10.5px] font-extrabold tracking-tight shadow-xs bg-blue-600/15 dark:bg-blue-500/25 text-blue-700 dark:text-sky-300 border border-blue-400/70 dark:border-sky-500/50 ring-1 ring-blue-500/20">
                              {isEn ? 'Recommended' : 'Nên có'}
                            </span>
                          </div>
                          <span className="text-gray-500 dark:text-slate-400">
                            {isEn ? 'Define ownership & handoff' : 'Xác định trách nhiệm và bàn giao'}
                          </span>
                        </div>

                        {/* Row 4 */}
                        <div className="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 px-3 py-2 bg-white/40 dark:bg-transparent">
                          <span className="font-medium text-gray-900 dark:text-slate-200">
                            {isEn ? 'Campaign with multiple waves' : 'Campaign có nhiều đợt triển khai'}
                          </span>
                          <div className="w-24 sm:w-28 grid place-content-center">
                            <span className="inline-block px-2 sm:px-2.5 py-1 rounded-[6px] text-[10px] sm:text-[10.5px] font-extrabold tracking-tight shadow-xs bg-blue-600/15 dark:bg-blue-500/25 text-blue-700 dark:text-sky-300 border border-blue-400/70 dark:border-sky-500/50 ring-1 ring-blue-500/20">
                              {isEn ? 'Recommended' : 'Nên có'}
                            </span>
                          </div>
                          <span className="text-gray-500 dark:text-slate-400">
                            {isEn ? 'Control each wave & outcome' : 'Kiểm soát từng đợt và kết quả'}
                          </span>
                        </div>

                        {/* Row 5 */}
                        <div className="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 px-3 py-2 bg-white/40 dark:bg-transparent">
                          <span className="font-medium text-gray-900 dark:text-slate-200">
                            {isEn ? 'Short, one-time campaign' : 'Campaign ngắn, triển khai một lần'}
                          </span>
                          <div className="w-24 sm:w-28 grid place-content-center">
                            <span className="inline-block px-2 sm:px-2.5 py-1 rounded-[6px] text-[10px] sm:text-[10.5px] font-extrabold tracking-tight shadow-xs bg-amber-500/15 dark:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-400/70 dark:border-amber-500/50 ring-1 ring-amber-500/20">
                              {isEn ? 'Optional' : 'Không bắt buộc'}
                            </span>
                          </div>
                          <span className="text-gray-500 dark:text-slate-400">
                            {isEn ? 'Avoid over-complicating workflow' : 'Tránh phức tạp hóa workflow'}
                          </span>
                        </div>

                        {/* Row 6 */}
                        <div className="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 px-3 py-2 bg-white/40 dark:bg-transparent">
                          <span className="font-medium text-gray-900 dark:text-slate-200">
                            {isEn ? 'Requires approval before proceeding' : 'Có bước phê duyệt trước khi tiếp tục'}
                          </span>
                          <div className="w-24 sm:w-28 grid place-content-center">
                            <span className="inline-block px-2 sm:px-2.5 py-1 rounded-[6px] text-[10px] sm:text-[10.5px] font-extrabold tracking-tight shadow-xs bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950 border border-emerald-700 dark:border-emerald-400 shadow-sm ring-2 ring-emerald-500/25">
                              {isEn ? 'Highly needed' : 'Rất cần'}
                            </span>
                          </div>
                          <span className="text-gray-500 dark:text-slate-400">
                            {isEn ? 'Phase acts as a checkpoint' : 'Phase đóng vai trò checkpoint'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Phần 2: Cơ chế Phase của Project và Campaign khác nhau thế nào? */}
                  <div className="space-y-2">
                    <div className="font-bold text-[12px] text-gray-900 dark:text-slate-100">
                      {isEn ? '2. How do Project & Campaign Phases differ?' : '2. Cơ chế Phase của Project và Campaign khác nhau thế nào?'}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                      {/* Card Trái: Mẫu Project */}
                      <div className="p-3.5 rounded-[8px] border border-gray-200/80 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900/40 grid content-between gap-3 transition-all">
                        <div className="space-y-2.5">
                          {/* Nút Header Dropdown Mẫu Project */}
                          <button
                            type="button"
                            onClick={() => setShowProjectSamplePhases((prev) => !prev)}
                            className="w-full grid grid-cols-[1fr_auto] items-center justify-between gap-2 p-1.5 -m-1.5 rounded-[6px] hover:bg-gray-100/70 dark:hover:bg-slate-800/70 transition-colors cursor-pointer text-left"
                            aria-expanded={showProjectSamplePhases}
                          >
                            <span className="font-bold text-[12.5px] text-gray-900 dark:text-white">
                              {isEn ? 'Project Sample' : 'Mẫu Project'}
                            </span>
                            <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold bg-blue-100/80 dark:bg-blue-900/40 text-blue-700 dark:text-sky-300">
                                5 Phases
                              </span>
                              <ChevronDown
                                size={14}
                                className={`text-gray-400 dark:text-slate-500 transition-transform duration-200 ${
                                  showProjectSamplePhases ? 'rotate-180 text-blue-600 dark:text-sky-400' : ''
                                }`}
                              />
                            </div>
                          </button>

                          {/* Dòng cơ chế chính in đậm nổi bật cho Staff đọc & hiểu */}
                          <div
                            onClick={() => setShowProjectSamplePhases((prev) => !prev)}
                            className="p-2.5 rounded-[6px] bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-900/60 font-bold text-[11.5px] text-gray-900 dark:text-white not-italic leading-relaxed cursor-pointer hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
                            title={isEn ? 'Click to toggle sample phases' : 'Bấm để mở/đóng danh sách các chặng mẫu'}
                          >
                            {isEn
                              ? '“Projects typically proceed from requirement definition to completion, with clear checkpoints and handoffs.”'
                              : '“Project thường đi từ xác định yêu cầu đến hoàn thành sản phẩm, với các điểm kiểm tra và bàn giao.”'}
                          </div>

                          {/* Danh sách 5 Phases mẫu (Dropdown xổ ra khi click) */}
                          {showProjectSamplePhases && (
                            <div className="space-y-1.5 pt-1 border-t border-gray-200/70 dark:border-slate-800 animate-in fade-in duration-200">
                              {/* Step 1 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                                  <Check size={12} strokeWidth={3} />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-900 dark:text-slate-200 leading-snug">
                                    Research & Planning
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'Requirement analysis, scope definition' : 'Phân tích yêu cầu, xác định scope'}
                                  </div>
                                </div>
                              </div>

                              {/* Step 2 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                                  <Check size={12} strokeWidth={3} />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-900 dark:text-slate-200 leading-snug">
                                    UI/UX Design
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'Wireframe, interface design' : 'Wireframe, thiết kế giao diện'}
                                  </div>
                                </div>
                              </div>

                              {/* Step 3 (Current) */}
                              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 p-1.5 rounded-[7px] bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60">
                                <div className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[10px] grid place-items-center shrink-0">
                                  03
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-blue-700 dark:text-sky-300 leading-snug">
                                    Development
                                  </div>
                                  <div className="text-[10.5px] text-blue-600/80 dark:text-sky-400/80">
                                    {isEn ? 'Frontend, backend, integration' : 'Frontend, backend, tích hợp'}
                                  </div>
                                </div>
                                <span className="px-1.5 py-0.5 rounded-[4px] text-[9.5px] font-bold bg-blue-600 text-white">
                                  Current
                                </span>
                              </div>

                              {/* Step 4 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-400 font-bold text-[10px] grid place-items-center shrink-0">
                                  04
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-700 dark:text-slate-300 leading-snug">
                                    Testing & QA
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'Testing, bug fixes' : 'Kiểm thử, sửa lỗi'}
                                  </div>
                                </div>
                              </div>

                              {/* Step 5 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-400 font-bold text-[10px] grid place-items-center shrink-0">
                                  05
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-700 dark:text-slate-300 leading-snug">
                                    Launch & Handover
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'Deployment & handover' : 'Triển khai và bàn giao'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Card Phải: Mẫu Campaign */}
                      <div className="p-3.5 rounded-[8px] border border-gray-200/80 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900/40 grid content-between gap-3 transition-all">
                        <div className="space-y-2.5">
                          {/* Nút Header Dropdown Mẫu Campaign */}
                          <button
                            type="button"
                            onClick={() => setShowCampaignSamplePhases((prev) => !prev)}
                            className="w-full grid grid-cols-[1fr_auto] items-center justify-between gap-2 p-1.5 -m-1.5 rounded-[6px] hover:bg-gray-100/70 dark:hover:bg-slate-800/70 transition-colors cursor-pointer text-left"
                            aria-expanded={showCampaignSamplePhases}
                          >
                            <span className="font-bold text-[12.5px] text-gray-900 dark:text-white">
                              {isEn ? 'Campaign Sample' : 'Mẫu Campaign'}
                            </span>
                            <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold bg-amber-100/80 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                                5 Phases
                              </span>
                              <ChevronDown
                                size={14}
                                className={`text-gray-400 dark:text-slate-500 transition-transform duration-200 ${
                                  showCampaignSamplePhases ? 'rotate-180 text-amber-600 dark:text-amber-400' : ''
                                }`}
                              />
                            </div>
                          </button>

                          {/* Dòng cơ chế chính in đậm nổi bật cho Staff đọc & hiểu */}
                          <div
                            onClick={() => setShowCampaignSamplePhases((prev) => !prev)}
                            className="p-2.5 rounded-[6px] bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-900/60 font-bold text-[11.5px] text-gray-900 dark:text-white not-italic leading-relaxed cursor-pointer hover:border-amber-300 dark:hover:border-amber-800 transition-colors"
                            title={isEn ? 'Click to toggle sample phases' : 'Bấm để mở/đóng danh sách các chặng mẫu'}
                          >
                            {isEn
                              ? '“Campaigns usually have launch milestones, performance optimizations, and recaps. Multiple Phases can run in parallel.”'
                              : '“Campaign thường có các mốc ra mắt, tối ưu hiệu suất và tổng kết. Nhiều Phase có thể chạy song song.”'}
                          </div>

                          {/* Danh sách 5 Phases mẫu (Dropdown xổ ra khi click) */}
                          {showCampaignSamplePhases && (
                            <div className="space-y-1.5 pt-1 border-t border-gray-200/70 dark:border-slate-800 animate-in fade-in duration-200">
                              {/* Step 1 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                                  <Check size={12} strokeWidth={3} />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-900 dark:text-slate-200 leading-snug">
                                    Planning
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'KPI, budget, target audience' : 'KPI, ngân sách, đối tượng mục tiêu'}
                                  </div>
                                </div>
                              </div>

                              {/* Step 2 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                                  <Check size={12} strokeWidth={3} />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-900 dark:text-slate-200 leading-snug">
                                    Creative & Production
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'Key visual, banners, videos' : 'Key visual, banner, video'}
                                  </div>
                                </div>
                              </div>

                              {/* Step 3 (Current) */}
                              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 p-1.5 rounded-[7px] bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60">
                                <div className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[10px] grid place-items-center shrink-0">
                                  03
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-blue-700 dark:text-sky-300 leading-snug">
                                    Pre-launch
                                  </div>
                                  <div className="text-[10.5px] text-blue-600/80 dark:text-sky-400/80">
                                    {isEn ? 'Setup ads, landing page, products' : 'Setup ads, landing page, sản phẩm'}
                                  </div>
                                </div>
                                <span className="px-1.5 py-0.5 rounded-[4px] text-[9.5px] font-bold bg-blue-600 text-white">
                                  Current
                                </span>
                              </div>

                              {/* Step 4 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-400 font-bold text-[10px] grid place-items-center shrink-0">
                                  04
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-700 dark:text-slate-300 leading-snug">
                                    Live & Optimization
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'Run ads, optimize conversions' : 'Chạy quảng cáo, tối ưu chuyển đổi'}
                                  </div>
                                </div>
                              </div>

                              {/* Step 5 */}
                              <div className="grid grid-cols-[auto_1fr] items-start gap-2 p-1.5 rounded-[6px]">
                                <div className="w-5 h-5 rounded-full bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-400 font-bold text-[10px] grid place-items-center shrink-0">
                                  05
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-gray-700 dark:text-slate-300 leading-snug">
                                    Reporting
                                  </div>
                                  <div className="text-[10.5px] text-gray-500 dark:text-slate-400">
                                    {isEn ? 'Audit results & evaluate ROI' : 'Đối soát kết quả và đánh giá ROI'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
            </div>

            {/* Mobile-only Performance toggle button */}
            <button
              type="button"
              onClick={() => setShowMobileKpis((v) => !v)}
              aria-expanded={showMobileKpis}
              className={`xl:hidden h-[30px] px-2.5 rounded-[8px] text-[11px] font-bold border shadow-2xs transition-colors inline-grid grid-flow-col auto-cols-max items-center gap-1 cursor-pointer shrink-0 ${
                showMobileKpis
                  ? 'bg-[#002e6d] text-white border-[#002e6d] dark:bg-[#0055b8] dark:border-[#0055b8]'
                  : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border-gray-200/80 dark:border-slate-700/80'
              }`}
            >
              <BarChart2 size={14} />
              <span>Performance</span>
              <ChevronDown size={12} className={`transition-transform duration-200 ${showMobileKpis ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Mobile Toolbar (Slide 6): 3 tabs trượt hoặc 1 box filter trượt */}
          <div className="grid xl:hidden grid-cols-[minmax(0,1fr)_auto] items-center gap-2 w-full min-h-[38px] py-0.5 no-crop-blur no-scroll-fade !backdrop-blur-none">
            <div className="grid grid-flow-col auto-cols-max items-center min-w-0 min-h-[38px] py-0.5 justify-self-start">
              <div
                ref={mobileTabSurfaceRef}
                className={`relative inline-grid grid-flow-col auto-cols-max items-center gap-1 rounded-[10px] bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 transition-[max-width,opacity,transform] duration-300 ease-out whitespace-nowrap ${
                  !mobileFilterOpen
                    ? 'p-1 max-w-[340px] opacity-100 translate-x-0 overflow-visible'
                    : 'h-0 max-w-0 opacity-0 -translate-x-4 overflow-hidden pointer-events-none !p-0 !border-0'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="sb-sliding-active-pill"
                  style={{
                    transform: `translate3d(${mobileTabPill.x}px, 0, 0)`,
                    width: `${mobileTabPill.width}px`,
                    height: `${mobileTabPill.height}px`,
                    opacity: mobileTabPill.visible ? 1 : 0,
                    top: '4px',
                    left: '0px',
                  }}
                />
                {(
                  [
                    { key: 'all', label: isEn ? 'All' : 'Tất cả' },
                    { key: 'project', label: 'Projects' },
                    { key: 'campaign', label: 'Campaigns' },
                  ] as const
                ).map((item) => {
                  const active = hubTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-active={active ? 'true' : 'false'}
                      onClick={() => setHubTab(item.key)}
                      className={`relative z-10 h-[26px] px-2.5 rounded-[7px] text-[11.5px] font-bold inline-grid grid-flow-col auto-cols-max items-center justify-center whitespace-nowrap transition-colors cursor-pointer ${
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

              <div
                className={`no-crop-blur no-scroll-fade !backdrop-blur-none transition-[max-width,opacity,transform] duration-300 ease-out overflow-hidden whitespace-nowrap ${
                  !mobileFilterOpen
                    ? 'h-0 max-w-0 opacity-0 translate-x-6 pointer-events-none !border-0 !p-0'
                    : 'h-[34px] max-w-[calc(100vw-64px)] opacity-100 translate-x-0 px-1 rounded-[10px] bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 inline-grid grid-flow-col auto-cols-max items-center divide-x divide-slate-200/80 dark:divide-slate-700/80 overflow-x-auto scrollbar-none [&_.filter-dropdown-trigger]:!border-0 [&_.filter-dropdown-trigger]:!bg-transparent [&_.filter-dropdown-trigger]:!shadow-none [&_.filter-dropdown-trigger]:!backdrop-blur-none [&_.filter-dropdown-trigger]:!h-[30px] [&_.filter-dropdown-trigger]:!rounded-none [&_.filter-dropdown-trigger]:!px-2'
                }`}
              >
                {/* + Tạo Phase */}
                <div ref={mobileUnphasedRef} className="relative" data-workflow-popover="true">
                  <button
                    type="button"
                    onClick={() => setActivePopup((prev) => (prev === 'unphased' ? null : 'unphased'))}
                    className="filter-dropdown-trigger inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-semibold text-[#002e6d] dark:text-sky-300 whitespace-nowrap cursor-pointer"
                  >
                    <Plus size={13} strokeWidth={2.5} />
                    <span>{isEn ? 'Create' : 'Tạo'}</span>
                  </button>
                  {!isDesktopViewport && activePopup === 'unphased' && (
                    <FilterPopover
                      anchorRef={mobileUnphasedRef}
                      panelRef={popupPanelRef}
                      onClose={() => setActivePopup(null)}
                      data-workflow-popover="true"
                      onClick={(e) => e.stopPropagation()}
                      className="w-72 p-3 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-2xl"
                    >
                      <div className="grid grid-cols-[1fr_auto] items-center pb-2 mb-2 border-b border-gray-100 dark:border-slate-800">
                        <span className="text-[11px] font-bold text-gray-900 dark:text-white">
                          {isEn ? 'Add Phase to Project / Campaign' : 'Tạo Phase cho Dự án / Chiến dịch'}
                        </span>
                        <button type="button" onClick={() => setActivePopup(null)} className="p-1 text-gray-400 cursor-pointer">
                          <X size={13} />
                        </button>
                      </div>
                      <div className="max-h-56 overflow-y-auto space-y-1">
                        {unphasedEntities.length === 0 ? (
                          <div className="py-4 text-center text-[11px] text-gray-400 italic">
                            {isEn ? 'No unphased project or campaign' : 'Không có dự án/chiến dịch nào chưa có phase'}
                          </div>
                        ) : (
                          unphasedEntities.map((e) => {
                            const entityId = e.entity_id || e.id;
                            const isStaffAllowed = getEntityPhasePermission(e.type, entityId);
                            const isUserPic = Boolean(
                              actorId &&
                                (e.root ||
                                  (e.pics || []).some((p: any) => String(p.id) === actorId) ||
                                  ((e as any).lead && String((e as any).lead.id) === actorId) ||
                                  ((e as any).creator && String((e as any).creator.id) === actorId))
                            );
                            const canUserCreatePhase = !isStaff || (isUserPic && isStaffAllowed);
                            return (
                              <button
                                key={`${e.type}-${entityId}`}
                                type="button"
                                disabled={!canUserCreatePhase}
                                onClick={() => {
                                  if (!canUserCreatePhase) return;
                                  handleSelectEntity(e.id);
                                  setActivePopup(null);
                                  setMobileFilterOpen(false);
                                }}
                                className={`w-full text-left p-2 rounded-[6px] text-xs grid grid-cols-[auto_1fr] items-center gap-2 ${
                                  canUserCreatePhase
                                    ? 'hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-800 dark:text-slate-200 cursor-pointer'
                                    : 'opacity-50 cursor-not-allowed text-gray-400'
                                }`}
                              >
                                {e.type === 'project' ? <FolderKanban size={14} className="text-violet-500" /> : <Megaphone size={14} className="text-amber-500" />}
                                <span className="truncate font-medium">{e.name}</span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </FilterPopover>
                  )}
                </div>

                {/* Phòng ban */}
                <div ref={mobileDeptRef} className="relative" data-workflow-popover="true">
                  <button
                    type="button"
                    disabled={!availableDepartments.length}
                    onClick={() => availableDepartments.length && setActivePopup((prev) => (prev === 'dept' ? null : 'dept'))}
                    className={`filter-dropdown-trigger inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      hubDept !== 'all' ? 'text-sky-600 dark:text-sky-400 font-semibold' : 'text-gray-600 dark:text-slate-300'
                    }`}
                  >
                    <Building2 size={12} />
                    <span>{isEn ? 'Dept' : 'Phòng ban'}</span>
                  </button>
                  {!isDesktopViewport && activePopup === 'dept' && (
                    <FilterPopover
                      anchorRef={mobileDeptRef}
                      panelRef={popupPanelRef}
                      onClose={() => setActivePopup(null)}
                      data-workflow-popover="true"
                      onClick={(e) => e.stopPropagation()}
                      className="w-52 p-1.5 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-xl"
                    >
                      <button
                        type="button"
                        onClick={() => { setHubDept('all'); setActivePopup(null); }}
                        className={`w-full text-left p-2 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center gap-2 cursor-pointer ${
                          hubDept === 'all' ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold' : 'text-gray-700 dark:text-slate-300'
                        }`}
                      >
                        <span>{isEn ? 'All Departments' : 'Tất cả phòng ban'}</span>
                        {hubDept === 'all' && <Check size={13} />}
                      </button>
                      {availableDepartments.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => { setHubDept(String(d.id)); setActivePopup(null); }}
                          className={`w-full text-left p-2 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center gap-2 cursor-pointer ${
                            String(hubDept) === String(d.id) ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold' : 'text-gray-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="truncate">{d.name}</span>
                          {String(hubDept) === String(d.id) && <Check size={13} />}
                        </button>
                      ))}
                    </FilterPopover>
                  )}
                </div>

                {/* PIC */}
                <div ref={mobilePicRef} className="relative" data-workflow-popover="true">
                  <button
                    type="button"
                    onClick={() => setActivePopup((prev) => (prev === 'pic' ? null : 'pic'))}
                    className={`filter-dropdown-trigger inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      hubPic !== 'all' ? 'text-sky-600 dark:text-sky-400 font-semibold' : 'text-gray-600 dark:text-slate-300'
                    }`}
                  >
                    <Users size={12} />
                    <span>PIC</span>
                  </button>
                  {!isDesktopViewport && activePopup === 'pic' && (
                    <FilterPopover
                      anchorRef={mobilePicRef}
                      panelRef={popupPanelRef}
                      onClose={() => setActivePopup(null)}
                      data-workflow-popover="true"
                      onClick={(e) => e.stopPropagation()}
                      className="w-56 p-1.5 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-xl max-h-64 overflow-y-auto"
                    >
                      <button
                        type="button"
                        onClick={() => { setHubPic('all'); setActivePopup(null); }}
                        className={`w-full text-left p-2 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center gap-2 cursor-pointer ${
                          hubPic === 'all' ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold' : 'text-gray-700 dark:text-slate-300'
                        }`}
                      >
                        <span>{isEn ? 'All PICs' : 'Tất cả nhân sự'}</span>
                        {hubPic === 'all' && <Check size={13} />}
                      </button>
                      {peopleList.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => { setHubPic(String(p.id)); setActivePopup(null); }}
                          className={`w-full text-left p-2 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center gap-2 cursor-pointer ${
                            String(hubPic) === String(p.id) ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold' : 'text-gray-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="truncate">{p.name}</span>
                          {String(hubPic) === String(p.id) && <Check size={13} />}
                        </button>
                      ))}
                    </FilterPopover>
                  )}
                </div>

                {/* Thời gian */}
                <div ref={mobileCalendarRef} className="relative" data-workflow-popover="true">
                  <button
                    type="button"
                    onClick={() => setActivePopup((prev) => (prev === 'calendar' ? null : 'calendar'))}
                    className={`filter-dropdown-trigger inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      hubCalendar !== 'all' || hubCustomStart || hubCustomEnd ? 'text-sky-600 dark:text-sky-400 font-semibold' : 'text-gray-600 dark:text-slate-300'
                    }`}
                  >
                    <CalendarIcon size={12} />
                    <span>{isEn ? 'Dates' : 'Thời gian'}</span>
                  </button>
                  {!isDesktopViewport && activePopup === 'calendar' && (
                    <FilterPopover
                      anchorRef={mobileCalendarRef}
                      panelRef={popupPanelRef}
                      onClose={() => setActivePopup(null)}
                      data-workflow-popover="true"
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-[12px] p-0 overflow-x-hidden custom-scrollbar"
                    >
                      <CalendarRangeSurface
                        calendarFilter={hubCalendar}
                        customStartDate={hubCustomStart}
                        customEndDate={hubCustomEnd}
                        onSelectPreset={(preset) => {
                          setHubCalendar(preset);
                          setHubCustomStart('');
                          setHubCustomEnd('');
                        }}
                        onSelectCustomRange={(start, end) => {
                          setHubCalendar('custom');
                          setHubCustomStart(start);
                          setHubCustomEnd(end);
                        }}
                        onClear={handleCalClear}
                        onClose={() => setActivePopup(null)}
                      />
                    </FilterPopover>
                  )}
                </div>

                {/* Trạng thái */}
                <div ref={mobileStatusRef} className="relative" data-workflow-popover="true">
                  <button
                    type="button"
                    onClick={() => setActivePopup((prev) => (prev === 'status' ? null : 'status'))}
                    className={`filter-dropdown-trigger inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      hubStatus !== 'all' ? 'text-sky-600 dark:text-sky-400 font-semibold' : 'text-gray-600 dark:text-slate-300'
                    }`}
                  >
                    <CheckCircle2 size={12} />
                    <span>{isEn ? 'Status' : 'Trạng thái'}</span>
                  </button>
                  {!isDesktopViewport && activePopup === 'status' && (
                    <FilterPopover
                      anchorRef={mobileStatusRef}
                      panelRef={popupPanelRef}
                      onClose={() => setActivePopup(null)}
                      data-workflow-popover="true"
                      onClick={(e) => e.stopPropagation()}
                      className="w-52 p-1.5 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-xl"
                    >
                      {[
                        { key: 'all', label: isEn ? 'All Statuses' : 'Tất cả trạng thái' },
                        { key: 'open', label: isEn ? 'On Schedule' : 'Đúng tiến độ' },
                        { key: 'due_soon', label: isEn ? 'Due Soon' : 'Sắp hạn' },
                        { key: 'overdue', label: isEn ? 'Overdue' : 'Trễ' },
                        { key: 'unphased', label: isEn ? 'No Phase' : 'Chưa có Phase' },
                        { key: 'done', label: isEn ? 'Completed' : 'Xong' },
                      ].map((s) => (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => { setHubStatus(s.key); setActivePopup(null); }}
                          className={`w-full text-left p-2 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center gap-2 cursor-pointer ${
                            hubStatus === s.key ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold' : 'text-gray-700 dark:text-slate-300'
                          }`}
                        >
                          <span>{s.label}</span>
                          {hubStatus === s.key && <Check size={13} />}
                        </button>
                      ))}
                    </FilterPopover>
                  )}
                </div>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="h-[30px] px-2 text-[11px] font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap cursor-pointer"
                  >
                    {isEn ? 'Reset' : 'Xóa lọc'}
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (mobileFilterOpen) setActivePopup(null);
                setMobileFilterOpen((v) => !v);
              }}
              aria-expanded={mobileFilterOpen}
              aria-label={mobileFilterOpen ? (isEn ? 'Close filters' : 'Đóng bộ lọc') : (isEn ? 'Filters' : 'Bộ lọc')}
              className="relative w-9 h-8 grid place-items-center bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white cursor-pointer"
            >
              {!mobileFilterOpen ? (
                <>
                  <ListFilter size={20} />
                  {hasActiveFilter && (
                    <span className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-[#002e6d] dark:bg-sky-400" />
                  )}
                </>
              ) : (
                <X size={18} />
              )}
            </button>
          </div>

          {/* Hàng 2: Segmented Tabs + Filter Icons sát trái ngay dưới tiêu đề (Desktop only) */}
          <div className="hidden xl:grid grid-cols-1 sm:grid-flow-col sm:auto-cols-max items-center justify-start gap-2 max-w-full overflow-x-auto scrollbar-none sm:overflow-visible">
          {/* Segmented Tabs Tất cả | Projects | Campaigns (không box vỏ ngoài) */}
          <div className="inline-grid grid-flow-col auto-cols-max items-center justify-start gap-2.5 shrink-0 max-w-full">
            <SlidingToolbarGroup
              className="wf-scope-switcher p-1 rounded-[9px] bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 shadow-2xs inline-grid grid-flow-col auto-cols-max items-center gap-0.5 shrink-0"
              activeKey={hubTab}
              showHoverPill={true}
              showActivePill={false}
            >
              {/* Nút Tất cả */}
              <button
                type="button"
                data-scope-kind="all"
                aria-pressed={hubTab === 'all'}
                onClick={() => setHubTab('all')}
                className={`wf-scope-btn h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-bold transition-all duration-200 inline-grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer z-10 ${
                  hubTab === 'all'
                    ? 'bg-gradient-to-b from-blue-100/95 to-blue-200/80 text-blue-700 ring-1 ring-inset ring-blue-300/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(195,231,255,0.22)] dark:bg-sky-500/20 dark:from-sky-500/35 dark:to-blue-500/20 dark:!text-sky-100 dark:ring-sky-400/40'
                    : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                }`}
              >
                <span>{isEn ? 'All' : 'Tất cả'}</span>
              </button>

              {/* Nút Projects */}
              <button
                type="button"
                data-scope-kind="project"
                aria-pressed={hubTab === 'project'}
                onClick={() => setHubTab('project')}
                className={`wf-scope-btn h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-bold transition-all duration-200 inline-grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer z-10 ${
                  hubTab === 'project'
                    ? 'bg-gradient-to-b from-blue-100/95 to-blue-200/80 text-blue-700 ring-1 ring-inset ring-blue-300/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(195,231,255,0.22)] dark:from-violet-500/35 dark:to-purple-500/20 dark:!text-violet-100 dark:ring-violet-400/40'
                    : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                }`}
              >
                <FolderKanban size={13} className="text-current" />
                <span>Projects</span>
              </button>

              {/* Nút Campaigns */}
              <button
                type="button"
                data-scope-kind="campaign"
                aria-pressed={hubTab === 'campaign'}
                onClick={() => setHubTab('campaign')}
                className={`wf-scope-btn h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-bold transition-all duration-200 inline-grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer z-10 ${
                  hubTab === 'campaign'
                    ? 'bg-gradient-to-b from-blue-100/95 to-blue-200/80 text-blue-700 ring-1 ring-inset ring-blue-300/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(195,231,255,0.22)] dark:from-amber-500/35 dark:to-orange-500/20 dark:!text-amber-100 dark:ring-amber-300/40'
                    : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                }`}
              >
                <Megaphone size={13} className="text-current" />
                <span>Campaigns</span>
              </button>
            </SlidingToolbarGroup>
          </div>

          <div className="w-px h-4 bg-gray-200 dark:bg-slate-700 mx-0.5 shrink-0" aria-hidden="true" />

          {/* Hàng 3: Cụm icon buttons (+ Tạo phase, Phòng ban, PIC, Trạng thái, Clear Filter) */}
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 relative">
            <SlidingToolbarGroup className="mobile-actions-row gap-1" showHoverPill={true} showActivePill={false}>
              {/* 1. Nút + tìm Projects & Campaigns chưa tạo phase */}
              <div ref={unphasedAnchorRef} className={`relative ${activePopup === 'unphased' ? 'z-[90]' : 'z-10'}`} data-workflow-popover="true">
                <button
                  type="button"
                  onClick={() => {
                    setActiveInfoBox(null);
                    setActivePopup((prev) => (prev === 'unphased' ? null : 'unphased'));
                  }}
                  title={isEn ? 'Add Phase to Project / Campaign' : 'Tạo Phase cho Dự án / Chiến dịch'}
                  className={`filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                    activePopup === 'unphased'
                      ? 'border-sky-400/60 text-sky-600 dark:text-sky-400 bg-sky-500/10 ring-1 ring-sky-400/50 font-semibold'
                      : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60'
                  }`}
                >
                  <Plus size={14} strokeWidth={2.5} />
                  <span>{isEn ? 'Create' : 'Tạo'}</span>
                </button>
              {isDesktopViewport && activePopup === 'unphased' && (
                <FilterPopover
                  anchorRef={unphasedAnchorRef}
                  panelRef={popupPanelRef}
                  onClose={() => setActivePopup(null)}
                  data-workflow-popover="true"
                  onClick={(e) => e.stopPropagation()}
                  className="w-72 sm:w-80 p-3 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-2xl"
                >
                  <div className="grid grid-cols-[1fr_auto] items-center justify-between pb-2 mb-2 border-b border-gray-100 dark:border-slate-800">
                    <span className="text-[11px] font-bold text-gray-900 dark:text-white">
                      {isEn ? 'Add Phase to Project / Campaign' : 'Tạo Phase cho Dự án / Chiến dịch'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePopup(null)}
                      className="p-1 rounded-[6px] text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  {isStaff && totalStaffAllowedUnphased === 0 ? (
                    <div className="p-4 rounded-[8px] bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-center space-y-1.5">
                      <div className="w-7 h-7 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 grid place-items-center mx-auto">
                        <Info size={15} />
                      </div>
                      <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                        {isEn ? 'You are not authorized to create Phases' : 'Bạn không được phân quyền tạo Phase'}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-slate-400 leading-relaxed">
                        {isEn
                          ? 'Only Managers and Department Leaders can create Phases for Projects / Campaigns.'
                          : 'Chỉ Quản lý và Trưởng bộ phận mới có quyền tạo Phase cho Dự án / Chiến dịch.'}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="relative mb-2">
                        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                        <input
                          type="text"
                          value={unphasedSearchQuery}
                          onChange={(e) => setUnphasedSearchQuery(e.target.value)}
                          placeholder={isEn ? 'Search unphased...' : 'Tìm dự án/chiến dịch chưa có phase...'}
                          className="w-full h-7.5 pl-7 pr-7 text-xs rounded-[6px] border border-gray-200 dark:border-slate-700 bg-gray-50/90 dark:bg-slate-800 text-gray-900 dark:text-white outline-none focus:border-sky-400"
                        />
                        {unphasedSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setUnphasedSearchQuery('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-1">
                        {unphasedEntities.length === 0 ? (
                          <div className="py-4 text-center text-[11px] text-gray-400 italic">
                            {isEn ? 'No unphased project or campaign' : 'Không có dự án/chiến dịch nào chưa có phase'}
                          </div>
                        ) : (
                          unphasedEntities.map((e) => {
                            const entityId = e.entity_id || e.id;
                            const isStaffAllowed = getEntityPhasePermission(e.type, entityId);
                            const isUserPic = Boolean(
                              actorId && (
                                e.root ||
                                (e.pics || []).some((p: any) => String(p.id) === actorId) ||
                                ((e as any).lead && String((e as any).lead.id) === actorId) ||
                                ((e as any).creator && String((e as any).creator.id) === actorId)
                              )
                            );
                            // Leader, Manager, Admin can always manage phases
                            const canUserCreatePhase = !isStaff || (isUserPic && isStaffAllowed);

                            return (
                              <button
                                key={`${e.type}-${entityId}`}
                                type="button"
                                disabled={!canUserCreatePhase}
                                onClick={() => {
                                  if (!canUserCreatePhase) {
                                    toast.error(isEn ? 'You are not authorized to create Phases' : 'Bạn không được phân quyền tạo Phase');
                                    return;
                                  }
                                  handleSelectEntity(e.id);
                                  setActivePopup(null);
                                }}
                                className={`w-full text-left p-2 rounded-[6px] text-xs grid grid-cols-[auto_1fr_auto] items-center gap-2 transition-colors ${
                                  canUserCreatePhase
                                    ? 'hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-800 dark:text-slate-200 cursor-pointer'
                                    : 'opacity-50 cursor-not-allowed bg-gray-50 dark:bg-slate-900/50 text-gray-400 dark:text-slate-500'
                                }`}
                              >
                                {e.type === 'project' ? (
                                  <FolderKanban size={14} className="text-violet-500 shrink-0" />
                                ) : (
                                  <Megaphone size={14} className="text-amber-500 shrink-0" />
                                )}
                                <span className="truncate font-medium">
                                  <span className="font-bold text-gray-500 dark:text-slate-400 mr-1">
                                    [{e.type === 'project' ? 'Project' : 'Campaign'}]
                                  </span>
                                  {e.name}
                                </span>
                                {!canUserCreatePhase ? (
                                  <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-[4px] bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                                    {isEn ? 'No permission' : 'Bạn không được phân quyền tạo Phase'}
                                  </span>
                                ) : !isStaffAllowed ? (
                                  <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-[4px] bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-400 shrink-0" title={isEn ? 'Staff phase creation is locked' : 'Đang khóa NV tạo Phase'}>
                                    {isEn ? 'Staff locked' : 'Khóa NV tạo Phase'}
                                  </span>
                                ) : null}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </>
                  )}
                </FilterPopover>
              )}
            </div>

            {/* Vạch ngăn cách nhẹ */}
            <span className="w-px h-4 bg-gray-200 dark:bg-slate-700/60 mx-0.5" />

            {/* 2. Nút Phòng ban */}
            <div ref={deptAnchorRef} className={`relative ${activePopup === 'dept' ? 'z-[90]' : 'z-10'}`} data-workflow-popover="true">
              <button
                type="button"
                aria-expanded={activePopup === 'dept'}
                data-filtered={Boolean(hubDept && hubDept !== 'all') ? 'true' : undefined}
                onClick={() => {
                  if (!availableDepartments.length) return;
                  setActiveInfoBox(null);
                  setActivePopup((prev) => (prev === 'dept' ? null : 'dept'));
                }}
                disabled={!availableDepartments.length}
                title={
                  !availableDepartments.length
                    ? (hub.profile?.department_name ? `Cố định: ${hub.profile.department_name}` : 'Cố định theo phòng ban')
                    : (isEn ? 'Filter by department' : 'Lọc theo phòng ban')
                }
                className={`filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all ${
                  !availableDepartments.length
                    ? 'opacity-50 cursor-not-allowed border-gray-200/70 dark:border-slate-700/70 text-gray-400 dark:text-slate-500'
                    : activePopup === 'dept' || (hubDept && hubDept !== 'all')
                    ? 'border-sky-400/50 text-sky-600 dark:text-sky-400 bg-sky-500/10 font-semibold cursor-pointer'
                    : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60 cursor-pointer'
                }`}
              >
                <Building2 size={13} />
                <span className="max-w-[96px] truncate">
                  {hubDept && hubDept !== 'all'
                    ? (availableDepartments.find((d) => String(d.id) === String(hubDept))?.name || (isEn ? 'Department' : 'Phòng ban'))
                    : (isEn ? 'Department' : 'Phòng ban')}
                </span>
              </button>
              {isDesktopViewport && activePopup === 'dept' && (
                <FilterPopover
                  anchorRef={deptAnchorRef}
                  panelRef={popupPanelRef}
                  onClose={() => setActivePopup(null)}
                  data-workflow-popover="true"
                  onClick={(e) => e.stopPropagation()}
                  className="w-60 p-1.5 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-[0_12px_36px_-6px_rgba(0,0,0,0.18)] dark:shadow-[0_16px_40px_-6px_rgba(0,0,0,0.7)]"
                >
                  <div className="grid grid-cols-1 divide-y divide-blue-100/80 dark:divide-sky-500/15">
                    <button
                      type="button"
                      onClick={() => {
                        setHubDept('all');
                        setActivePopup(null);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center cursor-pointer transition-colors ${
                        hubDept === 'all'
                          ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold'
                          : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{isEn ? 'All Departments' : 'Tất cả phòng ban'}</span>
                      {hubDept === 'all' && <Check size={13} />}
                    </button>
                    {availableDepartments.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setHubDept(String(d.id));
                          setActivePopup(null);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center cursor-pointer transition-colors ${
                          String(hubDept) === String(d.id)
                            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold'
                            : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{d.name}</span>
                        {String(hubDept) === String(d.id) && <Check size={13} />}
                      </button>
                    ))}
                  </div>
                </FilterPopover>
              )}
            </div>

            {/* 3. Nút PIC */}
            <div ref={picAnchorRef} className={`relative ${activePopup === 'pic' ? 'z-[90]' : 'z-10'}`} data-workflow-popover="true">
              <button
                type="button"
                aria-expanded={activePopup === 'pic'}
                data-filtered={Boolean(hubPic && hubPic !== 'all') ? 'true' : undefined}
                onClick={() => {
                  setActiveInfoBox(null);
                  setActivePopup((prev) => (prev === 'pic' ? null : 'pic'));
                }}
                title={isEn ? 'Filter by PIC' : 'Lọc theo PIC'}
                className={`filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  activePopup === 'pic' || (hubPic && hubPic !== 'all')
                    ? 'border-sky-400/50 text-sky-600 dark:text-sky-400 bg-sky-500/10 font-semibold'
                    : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60'
                }`}
              >
                <Users size={13} />
                <span className="max-w-[96px] truncate">
                  {hubPic && hubPic !== 'all'
                    ? (groupedPeople.flatMap((g) => g.members).find((p) => String(p.id) === String(hubPic))?.name || 'PIC')
                    : 'PIC'}
                </span>
              </button>
              {isDesktopViewport && activePopup === 'pic' && (
                <FilterPopover
                  anchorRef={picAnchorRef}
                  panelRef={popupPanelRef}
                  onClose={() => setActivePopup(null)}
                  data-workflow-popover="true"
                  onClick={(e) => e.stopPropagation()}
                  className="w-64 p-2 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-[0_12px_36px_-6px_rgba(0,0,0,0.18)] dark:shadow-[0_16px_40px_-6px_rgba(0,0,0,0.7)]"
                >
                  <div className="px-1 pb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-h-[30px]">
                    {picSearchOpen ? (
                      <>
                        <input
                          type="text"
                          value={picSearchQuery}
                          onChange={(e) => setPicSearchQuery(e.target.value)}
                          placeholder={isEn ? 'Filter PIC...' : 'Tìm nhân sự...'}
                          autoFocus
                          className="w-full min-w-0 h-7.5 px-2.5 text-xs rounded-[6px] border border-gray-200 dark:border-slate-700 bg-gray-50/90 dark:bg-slate-800 text-gray-900 dark:text-white outline-none focus:border-sky-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setPicSearchQuery('');
                            setPicSearchOpen(false);
                          }}
                          aria-label={isEn ? 'Close search' : 'Đóng tìm kiếm'}
                          className="p-1 rounded-[6px] text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer shrink-0"
                        >
                          <X size={12} />
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] font-bold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate">
                          {isEn ? 'PIC' : 'Nhân sự phụ trách'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPicSearchOpen(true)}
                          aria-label={isEn ? 'Filter PIC...' : 'Tìm nhân sự...'}
                          title={isEn ? 'Filter PIC...' : 'Tìm nhân sự...'}
                          className="p-1 rounded-[6px] text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer shrink-0"
                        >
                          <Search size={13} />
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setHubPic('all');
                      setActivePopup(null);
                    }}
                    className={`w-full text-left p-1.5 rounded-[6px] text-xs grid grid-cols-[1fr_auto] items-center cursor-pointer transition-colors ${
                      hubPic === 'all'
                        ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold'
                        : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{isEn ? 'All PICs' : 'Tất cả PIC'}</span>
                    {hubPic === 'all' && <Check size={13} />}
                  </button>
                  <div className="max-h-60 overflow-y-auto custom-scrollbar grid gap-0.5">
                    {groupedPeople.map((group) => (
                      <div key={group.isOther ? '__other__' : group.departmentName} className="grid gap-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-400 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2 pt-2 pb-1">
                          <span className="truncate">{group.departmentName}</span>
                          <span className="tabular-nums">{group.members.length}</span>
                        </div>
                        {group.members.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setHubPic(String(p.id));
                              setActivePopup(null);
                            }}
                            className={`w-full text-left p-1.5 rounded-[6px] text-xs grid grid-cols-[auto_1fr_auto] items-center gap-2 cursor-pointer transition-colors ${
                              String(hubPic) === String(p.id)
                                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 font-bold'
                                : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Avatar name={p.name} src={p.avatar_url || undefined} className="w-5 h-5 text-[9px]" />
                            <span className="truncate">{p.name}</span>
                            {String(hubPic) === String(p.id) && <Check size={13} />}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </FilterPopover>
              )}
            </div>

            {/* 4. Nút Lịch (Calendar Filter) */}
            <div ref={calendarAnchorRef} className={`relative ${activePopup === 'calendar' ? 'z-[90]' : 'z-10'}`} data-workflow-popover="true">
              <button
                type="button"
                aria-expanded={activePopup === 'calendar'}
                data-filtered={Boolean(hubCalendar !== 'all' || hubCustomStart || hubCustomEnd) ? 'true' : undefined}
                onClick={() => {
                  setActiveInfoBox(null);
                  setActivePopup((prev) => (prev === 'calendar' ? null : 'calendar'));
                }}
                title={isEn ? 'Filter by calendar' : 'Lọc theo lịch'}
                className={`filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  activePopup === 'calendar' || hubCalendar !== 'all' || hubCustomStart || hubCustomEnd
                    ? 'border-sky-400/50 text-sky-600 dark:text-sky-400 bg-sky-500/10 ring-1 ring-sky-400/40 font-semibold'
                    : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60'
                }`}
              >
                <CalendarIcon size={13} />
                <span className="max-w-[96px] truncate">
                  {hubCalendar !== 'all' || hubCustomStart || hubCustomEnd
                    ? (isEn ? 'Filtered' : 'Đã lọc')
                    : (isEn ? 'Dates' : 'Thời gian')}
                </span>
              </button>
              {isDesktopViewport && activePopup === 'calendar' && (
                <FilterPopover
                  anchorRef={calendarAnchorRef}
                  panelRef={popupPanelRef}
                  onClose={() => setActivePopup(null)}
                  data-workflow-popover="true"
                  onClick={(e) => e.stopPropagation()}
                  className="rounded-[12px] p-0 overflow-x-hidden custom-scrollbar"
                >
                  <CalendarRangeSurface
                    calendarFilter={hubCalendar}
                    customStartDate={hubCustomStart}
                    customEndDate={hubCustomEnd}
                    onSelectPreset={(preset) => {
                      setHubCalendar(preset);
                      setHubCustomStart('');
                      setHubCustomEnd('');
                    }}
                    onSelectCustomRange={(start, end) => {
                      setHubCalendar('custom');
                      setHubCustomStart(start);
                      setHubCustomEnd(end);
                    }}
                    onClear={handleCalClear}
                    onClose={() => setActivePopup(null)}
                  />
                </FilterPopover>
              )}
            </div>

            {/* 5. Nút Trạng thái */}
            <div ref={statusAnchorRef} className={`relative ${activePopup === 'status' ? 'z-[90]' : 'z-10'}`} data-workflow-popover="true">
              <button
                type="button"
                aria-expanded={activePopup === 'status'}
                data-filtered={Boolean(hubStatus && hubStatus !== 'all') ? 'true' : undefined}
                onClick={() => {
                  setActiveInfoBox(null);
                  setActivePopup((prev) => (prev === 'status' ? null : 'status'));
                }}
                title={isEn ? 'Filter by status' : 'Lọc theo trạng thái'}
                className={`filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  activePopup === 'status' || (hubStatus && hubStatus !== 'all')
                    ? 'border-sky-400/50 text-sky-600 dark:text-sky-400 bg-sky-500/10 font-semibold'
                    : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60'
                }`}
              >
                <CheckCircle2 size={13} />
                <span className="max-w-[96px] truncate">
                  {hubStatus === 'open'
                    ? (isEn ? 'On Schedule' : 'Đúng tiến độ')
                    : hubStatus === 'due_soon'
                      ? (isEn ? 'Due Soon' : 'Sắp hạn')
                      : hubStatus === 'overdue'
                        ? (isEn ? 'Overdue' : 'Trễ')
                        : hubStatus === 'unphased'
                          ? (isEn ? 'No Phase' : 'Chưa có Phase')
                          : hubStatus === 'done'
                            ? (isEn ? 'Completed' : 'Xong')
                            : (isEn ? 'Status' : 'Trạng thái')}
                </span>
              </button>
              {isDesktopViewport && activePopup === 'status' && (
                <FilterPopover
                  anchorRef={statusAnchorRef}
                  panelRef={popupPanelRef}
                  onClose={() => setActivePopup(null)}
                  data-workflow-popover="true"
                  onClick={(e) => e.stopPropagation()}
                  className="w-52 p-1.5 rounded-[10px] border border-gray-200/90 dark:border-slate-700/80 shadow-[0_12px_36px_-6px_rgba(0,0,0,0.18)] dark:shadow-[0_16px_40px_-6px_rgba(0,0,0,0.7)]"
                >
                  {[
                    { key: 'all', label: isEn ? 'All Statuses' : 'Tất cả trạng thái', dot: 'bg-slate-400', pill: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/25' },
                    { key: 'open', label: isEn ? 'On Schedule' : 'Đúng tiến độ', dot: 'bg-emerald-500', pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' },
                    { key: 'due_soon', label: isEn ? 'Due Soon' : 'Sắp hạn', dot: 'bg-amber-500', pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25' },
                    { key: 'overdue', label: isEn ? 'Overdue' : 'Trễ', dot: 'bg-rose-500', pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25' },
                    { key: 'unphased', label: isEn ? 'No Phase' : 'Chưa có Phase', dot: 'bg-purple-500', pill: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/25' },
                    { key: 'done', label: isEn ? 'Completed' : 'Xong', dot: 'bg-sky-500', pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25' },
                  ].map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => {
                        setHubStatus(s.key);
                        setActivePopup(null);
                      }}
                      className={`w-full text-left px-2 py-1.5 rounded-[7px] grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 cursor-pointer transition-colors ${
                        hubStatus === s.key
                          ? 'bg-primary/5 dark:bg-primary/15'
                          : 'hover:bg-slate-100/80 dark:hover:bg-slate-700/60'
                      }`}
                    >
                      <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border w-fit max-w-full justify-self-start whitespace-nowrap ${s.pill}`}>
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dot}`} />
                        <span>{s.label}</span>
                      </span>
                      {hubStatus === s.key && <Check size={13} className="text-primary dark:text-blue-400 shrink-0" />}
                    </button>
                  ))}
                </FilterPopover>
              )}
            </div>

            {/* 6. Nút Clear Filter (Xóa bộ lọc) */}
            <button
              type="button"
              onClick={handleClearAllFilters}
              title={isEn ? 'Clear all filters' : 'Xóa tất cả bộ lọc'}
              className={`filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                hasActiveFilter
                  ? 'text-rose-600 dark:text-rose-400 bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/50 font-semibold'
                  : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60'
              }`}
            >
              <RotateCcw size={13} className={hasActiveFilter ? 'animate-in spin-in-180 duration-200' : ''} />
              <span>{isEn ? 'Reset' : 'Xóa lọc'}</span>
            </button>
            </SlidingToolbarGroup>
          </div>
          </div>
        </div>

        {/* Cột phải: Cụm 5 Box Tổng hợp Trạng thái Thật ở góc trên phải */}
        <div className={`wf-status-boxes-host ${showMobileKpis ? 'grid' : 'hidden xl:grid'} gap-2 min-w-0 w-full xl:max-w-[780px] xl:justify-self-end relative`}>
          <div className="wf-status-boxes-grid gap-2 sm:gap-2.5 w-full">
            {statusSummaryBoxes.map((box, idx) => {
              const isActive = hubStatus === box.key;
              return (
                <button
                  key={box.key}
                  type="button"
                  aria-pressed={isActive}
                  data-filtered={isActive ? 'true' : undefined}
                  onClick={() => {
                    setActivePopup(null);
                    setActiveInfoBox(null);
                    setHubStatus((prev) => (prev === box.key ? 'all' : box.key));
                  }}
                  className={`wf-apple-liquid-glass hover-magnetic-card ${box.magneticClass} min-h-[44px] p-2 sm:px-2.5 sm:py-2 rounded-[10px] bg-slate-50/85 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80 grid grid-flow-row content-between gap-1 min-w-0 text-left shadow-2xs cursor-pointer transition-all hover:shadow-md hover:-translate-y-0.5 ${box.hoverClass} ${
                    idx === 4 ? 'wf-status-box-last' : ''
                  } ${isActive ? box.activeClass : ''}`}
                >
                  <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-1.5 w-full min-w-0">
                    <span className="text-[10.5px] font-bold text-gray-700 dark:text-slate-200 truncate">
                      {box.label}
                    </span>
                  </div>
                  <div className={`text-base sm:text-lg font-extrabold tracking-tight leading-none tabular-nums ${box.countClass}`}>
                    {box.count}
                  </div>
                  <div
                    className="text-[9.5px] font-medium text-slate-500 dark:text-slate-400 truncate tabular-nums"
                    title={`${box.projectCount} Project · ${box.campaignCount} Campaign`}
                  >
                    {box.projectCount} Project · {box.campaignCount} Campaign
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Khu vực 2: Lưới Thẻ Dự Án & Chiến Dịch (5 thẻ trên 1 hàng, tỉ lệ thoáng đãng chuẩn) */}
      <div className="pt-4 space-y-5">
        {filteredHubEntities.length === 0 ? (
          <div className="py-20 text-center text-xs text-gray-400">
            {isEn ? 'No projects or campaigns match your filter' : 'Không có dự án hoặc chiến dịch nào phù hợp bộ lọc'}
          </div>
        ) : (
          <>
            {/* Nhóm 1: Dự án (Projects) - hiển thị khi hubTab là 'all' hoặc 'project' */}
            {(hubTab === 'all' || hubTab === 'project') && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setProjectsExpanded((prev) => !prev)}
                  className="inline-grid grid-flow-col auto-cols-max items-center gap-2 text-sm font-bold text-gray-900 dark:text-white cursor-pointer select-none group/acc"
                >
                  <ChevronDown
                    size={17}
                    className={`text-gray-500 transition-transform duration-200 ${projectsExpanded ? '' : '-rotate-90'}`}
                  />
                  <FolderKanban size={16} className="text-violet-500" />
                  <span>{t('projects.projectsAccordion')}</span>
                  <span className="rounded-full bg-violet-100 dark:bg-violet-500/20 px-2 py-0.5 text-xs font-bold text-violet-600 dark:text-violet-400">
                    {projectEntities.length}
                  </span>
                </button>

                {projectsExpanded && (
                  projectEntities.length === 0 ? (
                    <div className="py-8 text-center text-xs text-gray-400">
                      {isEn ? 'No projects match your filter' : 'Không có dự án nào phù hợp bộ lọc'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5 sm:gap-6 px-1.5 py-1 overflow-visible">
                      {projectEntities.map(renderEntityCard)}
                    </div>
                  )
                )}
              </div>
            )}

            {/* Nhóm 2: Chiến dịch (Campaigns) - hiển thị khi hubTab là 'all' hoặc 'campaign' */}
            {(hubTab === 'all' || hubTab === 'campaign') && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setCampaignsExpanded((prev) => !prev)}
                  className="inline-grid grid-flow-col auto-cols-max items-center gap-2 text-sm font-bold text-gray-900 dark:text-white cursor-pointer select-none group/acc"
                >
                  <ChevronDown
                    size={17}
                    className={`text-gray-500 transition-transform duration-200 ${campaignsExpanded ? '' : '-rotate-90'}`}
                  />
                  <Megaphone size={16} className="text-amber-500" />
                  <span>{t('projects.campaignsAccordion')}</span>
                  <span className="rounded-full bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                    {campaignEntities.length}
                  </span>
                </button>

                {campaignsExpanded && (
                  campaignEntities.length === 0 ? (
                    <div className="py-8 text-center text-xs text-gray-400">
                      {isEn ? 'No campaigns match your filter' : 'Không có chiến dịch nào phù hợp bộ lọc'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5 sm:gap-6 px-1.5 py-1 overflow-visible">
                      {campaignEntities.map(renderEntityCard)}
                    </div>
                  )
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
