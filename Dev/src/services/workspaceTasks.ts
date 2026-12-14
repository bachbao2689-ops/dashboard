import {mapWorkspaceTasks} from '../lib/workspaceTaskMapping';
import {supabase} from './supabase';
import type {Task} from '../hooks/useTasks';
import {taskActive,taskKey,taskTarget} from '../lib/taskTracking';
import {deliverableHistory, patchChecklistItem} from '../lib/taskChecklist';
import {fetchTaskDeliverableMeta, saveTaskDeliverables} from '../lib/taskDeliverables';
import {useAuthStore} from '../store/authStore';
import {canCloseOrCancelTask, isRestrictedClosingStatus} from '../lib/roleScope';
export async function readAll(query:any):Promise<any[]> {
  const rows:any[]=[];
  for(let offset=0;;offset+=500){const {data,error}=await query.range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)return rows;}
}
export async function readWorkspaceTasks():Promise<Task[]> {
  const [real,projects,campaigns,projectMembers,campaignMembers]=await Promise.all([
    readAll(supabase.from('tasks').select('id,workspace_id,task_ref,title,status,priority,due_date,start_date,completed_at,updated_at,created_at,created_by,description,assignee_id,project_id,campaign_id,department_id,workflow_phase_id,workflow_status,custom_fields,project:project_id(id,name,status,department_id,department:department_id(name)),campaign:campaign_id(id,name,status,department_id,department:department_id(name)),assignee:assignee_id(id,name,avatar_url),department:department_id(id,name),column:column_id(name)').order('created_at',{ascending:false}).order('id')),
    readAll(supabase.from('project_subtasks').select('*,projects:project_id(id,name,status,priority,department_id,workspace_id,department:department_id(id,name)),assignee:assignee_id(id,name,avatar_url)').order('created_at',{ascending:false}).order('id')),
    readAll(supabase.from('campaign_subtasks').select('*,campaigns:campaign_id(id,name,status,department_id,workspace_id,department:department_id(id,name)),assignee:assignee_id(id,name,avatar_url)').order('created_at',{ascending:false}).order('id')),
    readAll(supabase.from('project_members').select('project_id,user_id,workflow_role')),
    readAll(supabase.from('campaign_members').select('campaign_id,user_id,workflow_role'))
  ]);
  const details = new Map<string, any>();
  const history = new Map<string, any[]>();
  const addDetail = (key: string, row: any) => { const rows = history.get(key) || []; rows.push(row); history.set(key, rows); };
  const isLive = (row: any) => !['deleted', 'archived'].includes(String(row.status || '').toLowerCase());
  const subtaskIds = [...new Set([...projects, ...campaigns].filter(isLive).map((row) => row.id))];
  const realIds = [...new Set(real.filter(isLive).map((row) => row.id))];

  const detailBatches: Promise<void>[] = [];
  for (let i = 0; i < subtaskIds.length; i += 200) {
    const chunk = subtaskIds.slice(i, i + 200);
    detailBatches.push(
      readAll(
        supabase
          .from('activity_log')
          .select('entity_type,entity_id,metadata,created_at')
          .eq('action', 'details_updated')
          .in('entity_type', ['project_subtask', 'campaign_subtask'])
          .in('entity_id', chunk)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false }),
      ).then((rows) => {
        rows.forEach((row) => addDetail(taskKey(row.entity_type, row.entity_id), row));
      }),
    );
  }
  for (let i = 0; i < realIds.length; i += 200) {
    const chunk = realIds.slice(i, i + 200);
    detailBatches.push(
      readAll(
        supabase
          .from('activity_log')
          .select('entity_type,entity_id,metadata,created_at')
          .eq('action', 'details_updated')
          .eq('entity_type', 'task')
          .in('entity_id', chunk)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false }),
      ).then((rows) => {
        rows.forEach((row) => addDetail(String(row.entity_id), row));
      }),
    );
  }
  await Promise.all(detailBatches);

  history.forEach((rows, key) => details.set(key, deliverableHistory(rows)));
  // Archived/deleted parents disappear consistently across the lists and analytics.
  // Cancelled work stays in lists/history; metrics exclude it with taskActive().
  // All three tables are scoped by the same server-side read helpers.
  return mapWorkspaceTasks(real, projects, campaigns, details).map(task=>({
    ...task,parent_pic_ids:(task.project_id?projectMembers.filter(m=>m.project_id===task.project_id):task.campaign_id?campaignMembers.filter(m=>m.campaign_id===task.campaign_id):[])
      .filter(m=>['pic','sub_pic'].includes(m.workflow_role)).map(m=>m.user_id),
  }));
}
async function isActorPhasePicForTask(target: ReturnType<typeof taskTarget>, actorId?: string | number | null): Promise<boolean> {
  if (!actorId) return false;
  const table = target.kind === 'task' ? 'tasks' : target.kind === 'project_subtask' ? 'project_subtasks' : 'campaign_subtasks';
  try {
    const { data: taskRow } = await supabase.from(table).select('workflow_phase_id').eq('id', target.id).maybeSingle();
    if (!taskRow?.workflow_phase_id) return false;
    const { data: picRow } = await supabase
      .from('workflow_phase_members')
      .select('id')
      .eq('phase_id', taskRow.workflow_phase_id)
      .eq('user_id', actorId)
      .eq('role', 'pic')
      .maybeSingle();
    return Boolean(picRow);
  } catch {
    return false;
  }
}

export async function updateTrackedTask(key:string,values:Record<string,unknown>, expectedUpdatedAt?: string | null, options?: { isPhasePic?: boolean; isCreator?: boolean; isParentPic?: boolean; isOwnTeamLeader?: boolean }) {
  const actorProfile = useAuthStore.getState().profile;
  const target=taskTarget(key);
  if (actorProfile && !canCloseOrCancelTask(actorProfile, options) && (isRestrictedClosingStatus(String(values.status ?? '')) || isRestrictedClosingStatus(String(values.workflow_status ?? '')))) {
    const allowed = (await isActorPhasePicForTask(target, actorProfile.id)) || (await canCompleteTrackedTask(key));
    if (!allowed) {
      throw new Error('Chỉ Admin, Manager, Leader đội sở hữu, Người tạo, PIC chính hoặc PIC Phase mới được thao tác trạng thái Hoàn thành / Hủy.');
    }
  }
  if (target.checklistItemId) {
    const access = target.kind === 'task'
      ? await supabase.rpc('workflow_task_access', {tid: target.id, editing: true})
      : await supabase.rpc('workflow_old_task_access', {k: target.kind === 'project_subtask' ? 'project' : 'campaign', tid: target.id, editing: true});
    if (access.error) throw access.error;
    if (access.data !== true && !(await canCompleteTrackedTask(key))) throw new Error('Không có quyền cập nhật đầu việc này.');
    const meta = await fetchTaskDeliverableMeta(target.kind, target.id, true);
    const items = patchChecklistItem(meta?.checklist_items || [], target.checklistItemId, values);
    await saveTaskDeliverables(target.kind, target.id, {checklist_items: items}, useAuthStore.getState().profile?.id, undefined, meta?.checklist_items || []);
    return;
  }
  let query = supabase.from(target.table).update(values).eq('id',target.id);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }
  const {data,error}=await query.select('id,updated_at').maybeSingle();
  if(error)throw error;
  if(!data) {
    if (expectedUpdatedAt) {
      throw new Error('Dữ liệu đã được người khác cập nhật trước đó. Vui lòng làm mới trang để xem phiên bản mới nhất.');
    }
    throw new Error('Không có quyền cập nhật công việc này.');
  }
  window.dispatchEvent(new Event('tasks:changed'));
  return data;
}
export async function canCompleteTrackedTask(key:string) {
 const target=taskTarget(key);
 const {data,error}=await supabase.rpc('can_complete_tracked_task',{p_kind:target.kind,p_id:target.id});
 if(error)throw error;
 return data===true;
}
export async function completeTrackedTask(key:string, options?: { isPhasePic?: boolean; isCreator?: boolean; isParentPic?: boolean; isOwnTeamLeader?: boolean }) {
 const actorProfile = useAuthStore.getState().profile;
 const target=taskTarget(key);
 if (actorProfile && !canCloseOrCancelTask(actorProfile, options)) {
  const allowed = (await isActorPhasePicForTask(target, actorProfile.id)) || (await canCompleteTrackedTask(key));
  if (!allowed) throw new Error('Chỉ Admin, Manager, Leader đội sở hữu, Người tạo, PIC chính hoặc PIC Phase mới được thao tác trạng thái Hoàn thành.');
 }
 if(target.checklistItemId){
  if(!(await canCompleteTrackedTask(key)))throw new Error('Bạn không có quyền hoàn thành đầu việc này.');
  return updateTrackedTask(key,{status:'done',workflow_status:'completed'});
 }
 const {data,error}=await supabase.rpc('complete_tracked_task',{p_kind:target.kind,p_id:target.id});
 if(error)throw error;
 if(data!==true)throw new Error('Bạn không có quyền hoàn thành công việc này.');
 window.dispatchEvent(new Event('tasks:changed'));
}
export const activeWorkspaceTasks=(tasks:Task[])=>tasks.filter(taskActive);

export async function completeTrackedTasks(keys:string[], options?: { isPhasePic?: boolean; isCreator?: boolean; isParentPic?: boolean; isOwnTeamLeader?: boolean }){
 const actorProfile = useAuthStore.getState().profile;
 const unique=[...new Set(keys)];
 if (actorProfile && !canCloseOrCancelTask(actorProfile, options)) {
  const checks = await Promise.all(unique.map(key => canCompleteTrackedTask(key)));
  if (checks.some(allowed => !allowed)) {
   throw new Error('Chỉ Admin, Manager, Leader hoặc PIC Phase mới được thao tác trạng thái Hoàn thành.');
  }
 }
 const regular=unique.filter(key=>!taskTarget(key).checklistItemId);
 if(regular.length){const {data,error}=await supabase.rpc('complete_tracked_tasks',{p_items:regular.map(key=>{const {kind,id}=taskTarget(key);return {kind,id};})});
 if(error)throw error;if(data!==regular.length)throw new Error('Chưa lưu đầy đủ trạng thái.');}
 // Sequential per item prevents sibling snapshots overwriting one another.
 for(const key of unique.filter(key=>taskTarget(key).checklistItemId))await completeTrackedTask(key, { isPhasePic: true });
 window.dispatchEvent(new Event('tasks:changed'));
}
