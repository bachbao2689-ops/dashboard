import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import '../styles/workflow.css';
import {useWorkflowManagement} from '../hooks/useWorkflowManagement';
import {WorkflowHeader} from '../components/features/workflow/WorkflowHeader';
import {WorkflowTimeline} from '../components/features/workflow/WorkflowTimeline';
import {WorkflowCharts} from '../components/features/workflow/WorkflowCharts';
import {WorkflowModals} from '../components/features/workflow/WorkflowModals';
import {WorkflowHubView} from '../components/features/workflow/WorkflowHubView';
import {TaskDetailPanel} from '../components/features/tasks/TaskDetailPanel';
import {SubtaskDetailPanel} from '../components/features/projects/SubtaskDetailPanel';
import {ProjectCampaignDetailPanel} from '../components/features/projects/ProjectCampaignDetailPanel';
import {useSmartDrawerOutsideClose} from '../hooks/useSmartDrawerOutsideClose';
import {taskKey} from '../lib/taskTracking';
import type {Task} from '../hooks/useTasks';
export {WORKFLOW_STATUS_CONFIG,MARKETING_STATUS_GUIDES,STATUS_MARKETING_SUBTITLE,WorkflowHexagonIcon} from '../components/features/tasks/WorkflowStatusPicker';
export type {WorkflowTaskStatus} from '../components/features/tasks/WorkflowStatusPicker';

export function WorkflowManagement() {
 const model=useWorkflowManagement();
 const {hub,currentEntity,selectedTask,setSelectedTask,commentsFocusToken}=model;
 const [parentDrawer, setParentDrawer] = useState<{ kind: 'project' | 'campaign'; id: string; name?: string } | null>(null);
 const activeParentDrawer = selectedTask ? parentDrawer : null;
 const detailDrawerOpen = Boolean(activeParentDrawer || selectedTask);
 const detailDrawerRef = useRef<HTMLDivElement>(null);
 const [drawerResizing, setDrawerResizing] = useState(false);
 const [drawerWidth, setDrawerWidth] = useState(() => {
  try {
   const saved = Number(localStorage.getItem('project_detail_panel_width') || localStorage.getItem('task_detail_panel_width'));
   return saved >= 420 && saved <= 960 ? saved : 540;
  } catch {
   return 540;
  }
 });

 useEffect(() => {
  setParentDrawer(null);
 }, [selectedTask?.id, currentEntity?.entity_id]);

 useEffect(() => {
  if (!drawerResizing) return;
  const handleMove = (e: MouseEvent) => {
   const next = Math.max(420, Math.min(window.innerWidth - 64, window.innerWidth - e.clientX));
   setDrawerWidth(next);
   try { localStorage.setItem('project_detail_panel_width', String(Math.round(next))); } catch {}
  };
  const handleUp = () => setDrawerResizing(false);
  window.addEventListener('mousemove', handleMove);
  window.addEventListener('mouseup', handleUp);
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
  return () => {
   window.removeEventListener('mousemove', handleMove);
   window.removeEventListener('mouseup', handleUp);
   document.body.style.cursor = '';
   document.body.style.userSelect = '';
  };
 }, [drawerResizing]);

 const closeDrawer = () => {
  setParentDrawer(null);
  setSelectedTask(null);
 };

 useSmartDrawerOutsideClose({
  isOpen: detailDrawerOpen,
  disabled: drawerResizing,
  drawerRef: detailDrawerRef,
  onClose: closeDrawer,
 });

 if (hub.error) return <div role="alert" className="card-hub p-6 m-4"><p className="text-red-500">{hub.error}</p><button onClick={()=>void hub.refresh()} className="mt-3 underline">Thử lại</button></div>;
 if (hub.loading) return <div className="p-6 space-y-5 animate-pulse"><div className="card-hub h-40"/><div className="card-hub h-64"/></div>;
 if (!currentEntity) {
  return (
   <div className="workflow-management-page w-full pb-12 space-y-4 relative">
    <WorkflowHubView model={model} />
   </div>
  );
 }

 return (
  <div className="workflow-management-page w-full grid grid-cols-1 pb-12 gap-4 relative">
   <div className={model.isDetailOpen && model.activePhase ? 'hidden xl:block' : ''}>
    <WorkflowHeader model={model}/>
   </div>
   <WorkflowTimeline model={model}/>
   <div className={model.isDetailOpen && model.activePhase ? 'hidden xl:block' : ''}>
    <WorkflowCharts model={model}/>
   </div>

   {typeof document !== 'undefined' && createPortal(
    <>
     {detailDrawerOpen && (
      <div
       data-drawer-backdrop="true"
       className="fixed inset-0 bg-slate-900/30 dark:bg-slate-900/60 z-[65] xl:hidden xl:backdrop-blur-xs transition-opacity"
       onClick={closeDrawer}
       aria-hidden="true"
      />
     )}

     {/* Persistent Right Detail Panel — synced with Projects/Campaigns (zero slide replay, no Back on root Project/Campaign) */}
     <div
      ref={detailDrawerRef}
      inert={!detailDrawerOpen}
      aria-hidden={!detailDrawerOpen}
      data-lg-tint={
        activeParentDrawer?.kind === 'campaign'
          ? 'campaign'
          : activeParentDrawer?.kind === 'project'
            ? 'project'
            : selectedTask?.status === 'done' || selectedTask?.status === 'completed'
              ? 'done'
              : 'task'
      }
      style={{ '--panel-width': `${drawerWidth}px` } as React.CSSProperties}
      className={`dashboard-detail-drawer bg-white dark:bg-[#0a192f] shrink-0 ${
       detailDrawerOpen
        ? 'w-full max-w-full xl:max-w-[min(var(--panel-width),50vw)] xl:w-[var(--panel-width)] opacity-100 pointer-events-auto border ' +
          (activeParentDrawer?.kind === 'campaign'
           ? 'shadow-drawer-campaign border-amber-500/20'
           : activeParentDrawer?.kind === 'project'
            ? 'shadow-drawer-project border-violet-500/20'
            : 'shadow-drawer-task border-blue-500/20')
        : 'w-0 min-w-0 shadow-none border-0 opacity-0 pointer-events-none'
      } z-[95] xl:z-[70] ${!drawerResizing ? 'transition-[width,opacity] duration-200 ease-out' : ''}`}
     >
    {detailDrawerOpen && (
     <div
      onMouseDown={(e) => { e.preventDefault(); setDrawerResizing(true); }}
      title={model.isEn ? 'Drag to resize panel' : 'Kéo để thay đổi độ rộng bảng'}
      className="hidden xl:grid place-items-center absolute left-0 inset-y-0 w-3.5 cursor-col-resize z-30 group/resize select-none"
     >
      <div className={`w-1 rounded-full transition-all duration-200 ${drawerResizing ? 'bg-blue-500 h-16 w-1.5 shadow-xs' : 'h-12 bg-slate-300/80 dark:bg-slate-600/80 group-hover/resize:bg-blue-500 group-hover/resize:h-16 group-hover/resize:w-1.5 shadow-xs'}`} />
     </div>
    )}

    {activeParentDrawer ? (
     <ProjectCampaignDetailPanel
      embedded
      item={{
       id: activeParentDrawer.id,
       name: activeParentDrawer.name || currentEntity.name || (activeParentDrawer.kind === 'campaign' ? 'Chiến dịch' : 'Dự án'),
      }}
      kind={activeParentDrawer.kind}
      onClose={closeDrawer}
      onOpenSubtask={(subtask, subKind) => {
       const rawId = String(subtask.id).replace(/^(ps|cs)-/, '');
       const prefixedId = taskKey(subKind, rawId);
       const matched = hub.tasks.find(t => String(t.id) === prefixedId || String(t.id) === rawId);
       setParentDrawer(null);
       setSelectedTask(
        matched || ({
         ...subtask,
         id: prefixedId,
         title: subtask.title || '',
         ...(subKind === 'campaign_subtask'
          ? { campaign_id: activeParentDrawer.id }
          : { project_id: activeParentDrawer.id }),
        } as Task)
       );
      }}
      onOpenTask={(task) => {
       const taskId = String(task.id);
       const matched = hub.tasks.find(t => String(t.id) === taskId);
       setParentDrawer(null);
       setSelectedTask(matched || task);
      }}
      onUpdated={() => void hub.refresh()}
     />
    ) : selectedTask ? (
     selectedTask.id.startsWith('ps-') || selectedTask.id.startsWith('cs-') ? (
      <SubtaskDetailPanel
       embedded
       commentsFocusToken={commentsFocusToken}
       subtask={{...selectedTask,id:selectedTask.id.slice(3),assignee_id:Number(selectedTask.assignee_id)}}
       profile={hub.profile}
       people={hub.people}
       assignablePeople={model.taskPeople}
       parentName={currentEntity.name}
       entityType={selectedTask.id.startsWith('ps-')?'project_subtask':'campaign_subtask'}
       onClose={closeDrawer}
       onOpenParent={({ kind, id, name }) => setParentDrawer({ kind, id, name })}
       onUpdated={updated=>{if(updated)setSelectedTask(current=>current?({...current,...updated,id:current.id,status:updated.status||current.status,due_date:updated.due_date||'',assignee_id:updated.assignee_id==null?undefined:String(updated.assignee_id),assignee:updated.assignee?{id:String(updated.assignee_id||''),name:updated.assignee.name||'',avatar_url:updated.assignee.avatar_url||''}:null} as Task):current);void hub.refresh();}}
      />
     ) : (
      <TaskDetailPanel
       embedded
       commentsFocusToken={commentsFocusToken}
       task={hub.tasks.find(t=>t.id===selectedTask.id) || selectedTask}
       assignablePeople={model.taskPeople}
       isOpen
       onClose={closeDrawer}
       onOpenParent={({ kind, id, name }) => setParentDrawer({ kind, id, name })}
       onTaskUpdated={updated=>{if(updated)setSelectedTask(current=>current?{...current,...updated}:current);void hub.refresh();}}
      />
     )
    ) : null}
     </div>
    </>,
    document.body
   )}

   <WorkflowModals model={model}/>
  </div>
 );
}
