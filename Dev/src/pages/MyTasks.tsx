import {useSearchParams} from 'react-router-dom';
import { ProjectCampaignDetailPanel } from '../components/features/projects/ProjectCampaignDetailPanel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, RotateCcw, X } from 'lucide-react';
import { useTranslation } from '../i18n/translations';
import { DepartmentFilterDropdown, PicFilterDropdown } from '../components/common/filters';

import { ProfileHeader } from '../components/features/profile/ProfileHeader';
import { ProfileCalendar } from '../components/features/profile/ProfileCalendar';
import { TaskDetailPanel } from '../components/features/tasks/TaskDetailPanel';
import { SubtaskDetailPanel } from '../components/features/projects/SubtaskDetailPanel';
import { useProfileCalendar } from '../hooks/useProfileCalendar';
import { useAuthStore } from '../store/authStore';
import {canViewPersonInTeam,canViewTeamManagement,isDepartmentLeader,isGlobalManager} from '../lib/roleScope';
import {useWorkspaceDirectory} from '../hooks/useWorkspaceData';
import { useRememberedState } from '../hooks/useRememberedState';
import type { CalendarItem } from '../lib/profileCalendar';

export const MyTasks: React.FC = () => {
  const { t, lang } = useTranslation();
  const profile = useAuthStore(state => state.profile);
  const globalScope = isGlobalManager(profile);
  const leaderScope = isDepartmentLeader(profile);
  const isManager = canViewTeamManagement(profile);
  const role = isManager ? 'manager' : 'staff';
  const directory = useWorkspaceDirectory(isManager);
  const departments = useMemo(() => (directory.data?.departments || []).filter(department => globalScope || (leaderScope && department.id === profile?.department_id)), [directory.data, globalScope, leaderScope, profile?.department_id]);
  const users = useMemo(() => (directory.data?.users || []).filter(user => canViewPersonInTeam(profile, user)), [directory.data, profile]);
  const [filterDept, setFilterDept] = useRememberedState('profile.departmentFilter', '');
  const [filterPic, setFilterPic] = useRememberedState('profile.picFilter', '');
  const [activeDropdown, setActiveDropdown] = useState<'dept' | 'pic' | null>(null);

  useEffect(() => {
    if (!directory.data) return;
    if (filterDept && !departments.some(department => String(department.id) === filterDept)) setFilterDept('');
    if (filterPic && !users.some(user => String(user.id) === filterPic)) setFilterPic('');
  }, [directory.data, filterDept, filterPic, departments, users, setFilterDept, setFilterPic]);

  const visibleUsers = useMemo(() => {
    if (!filterDept) return users;
    return users.filter(u => String(u.department_id) === filterDept);
  }, [filterDept, users]);

  const selectedPicId = isManager && filterPic && visibleUsers.some(user => String(user.id) === String(filterPic) && canViewPersonInTeam(profile, user)) ? filterPic : '';
  const targetUserId = selectedPicId || profile?.id;
  const scopeAllVisible = isManager && !selectedPicId;
  const calendar = useProfileCalendar(targetUserId, { scopeAllVisible });

  const scopedCalendarItems = useMemo(() => {
    if (!isManager || !filterDept || selectedPicId) return calendar.items;
    const parentDeptByKey = new Map<string, string>();
    calendar.items.forEach(item => {
      if ((item.kind === 'project' || item.kind === 'campaign') && item.record?.department_id) {
        parentDeptByKey.set(`${item.kind}:${item.id}`, String(item.record.department_id));
      }
    });
    return calendar.items.filter(item => {
      const fallbackParentDept =
        item.kind === 'campaign_subtask' && item.parentId
          ? parentDeptByKey.get(`campaign:${item.parentId}`)
          : item.kind === 'project_subtask' && item.parentId
            ? parentDeptByKey.get(`project:${item.parentId}`)
            : item.kind === 'task'
              ? (item.record?.project_id ? parentDeptByKey.get(`project:${item.record.project_id}`) : undefined) ||
                (item.record?.campaign_id ? parentDeptByKey.get(`campaign:${item.record.campaign_id}`) : undefined)
              : undefined;
      const deptId =
        item.record?.department_id ||
        item.record?.project?.department_id ||
        item.record?.campaign?.department_id ||
        item.record?.departments?.id ||
        fallbackParentDept;
      return deptId && String(deptId) === String(filterDept);
    });
  }, [calendar.items, isManager, filterDept, selectedPicId]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [drawerHistory, setDrawerHistory] = useState<string[]>([]);
  const [externalParent, setExternalParent] = useState<{ kind: 'project' | 'campaign'; id: string; name?: string } | null>(null);
  const [externalParents, setExternalParents] = useState<Record<string, { kind: 'project' | 'campaign'; id: string; name?: string }>>({});
  const [externalItems, setExternalItems] = useState<Record<string, CalendarItem>>({});
  const [searchParams, setSearchParams] = useSearchParams();
  const [reportOpen, setReportOpen] = useState(searchParams.get("report")==="1");
  const reportRef = useRef<HTMLDivElement>(null);
  useEffect(()=>{if(searchParams.get("report")==="1")setReportOpen(true);},[searchParams]);
  useEffect(() => { if (reportOpen) reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [reportOpen]);

  const urlWorkKey = searchParams.get('work');
  const syncWorkParam = (workKey: string | null) => {
    const nextParams = new URLSearchParams(searchParams);
    if (workKey) nextParams.set('work', workKey);
    else nextParams.delete('work');
    setSearchParams(nextParams, { replace: true });
  };

  const findCalendarItem = (targetKey: string) =>
    scopedCalendarItems.find(item => item.key === targetKey)
    ?? calendar.items.find(item => item.key === targetKey)
    ?? externalItems[targetKey];

  const resolvedSelectedKey = selectedKey ?? (urlWorkKey && findCalendarItem(urlWorkKey) ? urlWorkKey : null);
  const selected = resolvedSelectedKey ? findCalendarItem(resolvedSelectedKey) : undefined;

  const urlParentMatch =
    !selected && !externalParent && urlWorkKey && !findCalendarItem(urlWorkKey)
      ? urlWorkKey.match(/^(project|campaign):(.+)$/)
      : null;

  const activeParentPanel = externalParent
    ? {
        kind: externalParent.kind,
        item: {
          id: externalParent.id,
          name: externalParent.name || (externalParent.kind === 'campaign' ? t('projects.campaigns') : t('projects.projects')),
        },
      }
    : selected && (selected.kind === 'project' || selected.kind === 'campaign')
    ? { kind: selected.kind, item: selected.record }
    : urlParentMatch
    ? {
        kind: urlParentMatch[1] as 'project' | 'campaign',
        item: {
          id: urlParentMatch[2],
          name: urlParentMatch[1] === 'campaign' ? t('projects.campaigns') : t('projects.projects'),
        },
      }
    : null;

  const openParentInPage = ({ kind, id, name }: { kind: 'project' | 'campaign'; id: string; name?: string }) => {
    const targetKey = `${kind}:${id}`;
    const targetItem = findCalendarItem(targetKey);
    if (resolvedSelectedKey && resolvedSelectedKey !== targetKey) {
      setDrawerHistory(prev => [...prev, resolvedSelectedKey]);
    }
    if (targetItem) {
      setExternalParent(null);
      setSelectedKey(targetItem.key);
      syncWorkParam(targetItem.key);
      return;
    }
    setExternalParents(prev => ({ ...prev, [targetKey]: { kind, id, name } }));
    setExternalParent({ kind, id, name });
    syncWorkParam(targetKey);
  };

  const openChildWorkInPage = (targetKey: string, fallbackItem: CalendarItem) => {
    const currentKey = externalParent
      ? `${externalParent.kind}:${externalParent.id}`
      : activeParentPanel
      ? `${activeParentPanel.kind}:${activeParentPanel.item.id}`
      : resolvedSelectedKey;
    if (externalParent) {
      setExternalParents(prev => ({ ...prev, [`${externalParent.kind}:${externalParent.id}`]: externalParent }));
    } else if (activeParentPanel && !findCalendarItem(`${activeParentPanel.kind}:${activeParentPanel.item.id}`)) {
      const parentKey = `${activeParentPanel.kind}:${activeParentPanel.item.id}`;
      setExternalParents(prev => ({
        ...prev,
        [parentKey]: {
          kind: activeParentPanel.kind as 'project' | 'campaign',
          id: String(activeParentPanel.item.id),
          name: activeParentPanel.item.name,
        },
      }));
    }
    if (currentKey && currentKey !== targetKey) {
      setDrawerHistory(prev => [...prev, currentKey]);
    }
    setExternalParent(null);
    const targetItem = findCalendarItem(targetKey);
    if (targetItem) {
      setSelectedKey(targetItem.key);
      syncWorkParam(targetItem.key);
      return;
    }
    setExternalItems(prev => ({ ...prev, [targetKey]: fallbackItem }));
    setSelectedKey(targetKey);
    syncWorkParam(targetKey);
  };

  const handleDrawerClose = () => {
    setExternalParent(null);
    setExternalParents({});
    setExternalItems({});
    setSelectedKey(null);
    setDrawerHistory([]);
    syncWorkParam(null);
  };

  const handleDrawerBack = () => {
    if (drawerHistory.length > 0) {
      const prevKey = drawerHistory[drawerHistory.length - 1];
      setDrawerHistory(prev => prev.slice(0, -1));
      const prevCalendarItem =
        scopedCalendarItems.find(item => item.key === prevKey)
        ?? calendar.items.find(item => item.key === prevKey)
        ?? externalItems[prevKey];
      if (prevCalendarItem) {
        setExternalParent(null);
        setSelectedKey(prevKey);
        syncWorkParam(prevKey);
        return;
      }
      const prevExternalParent = externalParents[prevKey];
      if (prevExternalParent) {
        setExternalParent(prevExternalParent);
        syncWorkParam(prevKey);
        return;
      }
      setExternalParent(null);
      setSelectedKey(prevKey);
      syncWorkParam(prevKey);
      return;
    }
    handleDrawerClose();
  };

  const backLabel = drawerHistory.length > 0
    ? (lang === 'en' ? 'Back to previous item' : 'Quay lại mục trước')
    : (lang === 'en' ? 'Back' : 'Quay lại');

  return (
    <div className="relative grid grid-cols-[minmax(0,1fr)] min-h-full min-w-0">
      <div className={`min-w-0 space-y-6 pb-6 transition-all duration-300 ${selected || activeParentPanel ? 'hidden xl:block xl:mr-[516px] pr-2' : 'pr-0 lg:pr-4'}`}>
        <ProfileHeader role={role} />
        {/* ActivityTaskCard and ReportHistoryModal are temporarily replaced, retained for later use. */}
        <ProfileCalendar 
          {...calendar} 
          items={scopedCalendarItems}
          onRefresh={calendar.refresh} 
          onOpen={item => {
            setExternalParent(null);
            setExternalParents({});
            setExternalItems({});
            setSelectedKey(item.key);
            setDrawerHistory([]);
            syncWorkParam(item.key);
          }} 
          onReport={() => setReportOpen(value => !value)} 
          reportOpen={reportOpen} 
          includeTeamNotifications={isManager}
          extraFilters={
            isManager && (
              <div className="mobile-actions-row flex items-center gap-2">
                <DepartmentFilterDropdown
                  value={filterDept}
                  onChange={val => {
                    setFilterDept(val);
                    setFilterPic('');
                  }}
                  departments={departments}
                  isOpen={activeDropdown === 'dept'}
                  onToggle={() => setActiveDropdown(activeDropdown === 'dept' ? null : 'dept')}
                  onClose={() => setActiveDropdown(null)}
                />
                <PicFilterDropdown
                  value={filterPic || ''}
                  onChange={val => setFilterPic(val)}
                  people={visibleUsers}
                  allKey=""
                  allLabel={t('common.selectPic')}
                  label={t('common.selectPic')}
                  showMe={false}
                  showUnassigned={false}
                  isOpen={activeDropdown === 'pic'}
                  onToggle={() => setActiveDropdown(activeDropdown === 'pic' ? null : 'pic')}
                  onClose={() => setActiveDropdown(null)}
                />
                {(Boolean(filterDept) || Boolean(filterPic)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterDept('');
                      setFilterPic('');
                    }}
                    className="h-9 px-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-500 hover:text-gray-900 dark:hover:text-white text-xs font-medium flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                    title={t('projects.clearFilters')}
                  >
                    <RotateCcw size={13} />
                  </button>
                )}
              </div>
            )
          }
        />
        {reportOpen && <div ref={reportRef} role="status" className="card-hub flex min-h-40 items-center gap-4 rounded-[8px] border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[8px] bg-blue-50 text-primary dark:bg-slate-700 dark:text-blue-300"><FileText size={22} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-gray-900 dark:text-white">{t('profile.myReport')}</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('profile.reportComingSoon')}</p>
          </div>
          <button type="button" onClick={() => setReportOpen(false)} aria-label={t('common.close')} className="rounded-[8px] p-2 text-gray-500 transition-colors hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-slate-700"><X size={18} /></button>
        </div>}
      </div>
      <TaskDetailPanel
        task={!externalParent && selected?.kind === 'task' ? selected.record : null}
        isOpen={Boolean(!externalParent && selected?.kind === 'task')}
        onClose={handleDrawerClose}
        onBack={drawerHistory.length > 0 ? handleDrawerBack : undefined}
        backLabel={backLabel}
        onOpenParent={openParentInPage}
        onTaskUpdated={calendar.refresh}
      />
      {activeParentPanel && (
        <ProjectCampaignDetailPanel
          item={activeParentPanel.item}
          kind={activeParentPanel.kind}
          onClose={handleDrawerClose}
          onBack={handleDrawerBack}
          backLabel={backLabel}
          onOpenSubtask={(subtask, subKind) => {
            const rawId = String(subtask.id).replace(/^(ps|cs)-/, '');
            const targetKey = `${subKind}:${rawId}`;
            openChildWorkInPage(targetKey, {
              key: targetKey,
              id: rawId,
              kind: subKind,
              title: subtask.title || '',
              status: subtask.status || null,
              priority: subtask.priority || null,
              description: subtask.description || null,
              start: subtask.start_date || null,
              end: subtask.due_date || null,
              due: subtask.due_date || null,
              dateBasis: 'none',
              parentId: String(activeParentPanel.item.id),
              parentName: activeParentPanel.item.name,
              record: {
                ...subtask,
                id: rawId,
                ...(activeParentPanel.kind === 'campaign'
                  ? { campaign_id: activeParentPanel.item.id }
                  : { project_id: activeParentPanel.item.id }),
              },
            });
          }}
          onOpenTask={(task) => {
            const taskId = String(task.id);
            const isProjectSub = taskId.startsWith('ps-');
            const isCampaignSub = taskId.startsWith('cs-');
            const tKind = isProjectSub ? 'project_subtask' : isCampaignSub ? 'campaign_subtask' : 'task';
            const rawId = taskId.replace(/^(ps|cs)-/, '');
            const targetKey = `${tKind}:${rawId}`;
            openChildWorkInPage(targetKey, {
              key: targetKey,
              id: rawId,
              kind: tKind,
              title: task.title || '',
              status: task.status || null,
              priority: task.priority || null,
              description: task.description || null,
              start: task.start_date || null,
              end: task.due_date || null,
              due: task.due_date || null,
              dateBasis: 'none',
              parentId: String(activeParentPanel.item.id),
              parentName: activeParentPanel.item.name,
              record: {
                ...task,
                id: rawId,
                ...(activeParentPanel.kind === 'campaign'
                  ? { campaign_id: activeParentPanel.item.id, campaign: task.campaign || { id: activeParentPanel.item.id, name: activeParentPanel.item.name } }
                  : { project_id: activeParentPanel.item.id, project: task.project || { id: activeParentPanel.item.id, name: activeParentPanel.item.name } }),
              },
            });
          }}
          onUpdated={calendar.refresh}
        />
      )}
      {!externalParent && selected && (selected.kind === 'project_subtask' || selected.kind === 'campaign_subtask') && (
        <SubtaskDetailPanel
          subtask={selected.record as any}
          entityType={selected.kind}
          parentName={selected.parentName || undefined}
          profile={profile}
          people={users}
          onClose={handleDrawerClose}
          onBack={drawerHistory.length > 0 ? handleDrawerBack : undefined}
          backLabel={backLabel}
          onOpenParent={openParentInPage}
          onUpdated={calendar.refresh}
        />
      )}
    </div>
  );
};
